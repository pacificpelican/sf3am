<?php
// Token-gated deployment & AI diagnostics endpoint. Returns 404 unless debug_token (>= 16 chars)
// is configured in config.local.php and matched via X-SF3AM-Debug header (or ?token=).
require __DIR__ . '/bootstrap.php';

require_method('GET');

$expected = trim((string)(cfg()['debug_token'] ?? ''));
if (strlen($expected) < 16) {
    json_fail('Not found', 404);
}

$given = trim((string)($_SERVER['HTTP_X_SF3AM_DEBUG'] ?? ($_GET['token'] ?? '')));
if ($given === '' || !hash_equals($expected, $given)) {
    rate_hit('debug_fail:' . client_ip(), 60);
    json_fail('Not found', 404);
}

if (rate_hit('debug_ok:' . client_ip(), 60) > 30) {
    json_fail('Rate limited', 429);
}

function mask_secret(string $s): string
{
    $s = trim($s);
    $len = strlen($s);
    if ($len === 0) {
        return '(empty)';
    }
    if ($len <= 10) {
        return substr($s, 0, 2) . '***';
    }
    return substr($s, 0, 6) . '...' . substr($s, -4) . " (len=$len)";
}

// Scrubs any configured secret strings from diagnostic text excerpts.
function scrub_text(string $text, array $secrets): string
{
    foreach ($secrets as $sec) {
        if (is_string($sec) && strlen($sec) >= 6) {
            $text = str_replace($sec, '[REDACTED]', $text);
        }
    }
    return $text;
}

function tail_lines(string $file, int $maxLines = 40): array
{
    if (!is_file($file) || !is_readable($file)) {
        return [];
    }
    $size = (int)@filesize($file);
    $readBytes = min($size, 16384);
    if ($readBytes <= 0) {
        return [];
    }
    $fh = @fopen($file, 'rb');
    if (!$fh) {
        return [];
    }
    if ($size > $readBytes) {
        fseek($fh, -$readBytes, SEEK_END);
    }
    $chunk = (string)fread($fh, $readBytes);
    fclose($fh);
    $lines = preg_split('/\r\n|\r|\n/', trim($chunk)) ?: [];
    return array_slice($lines, -$maxLines);
}

$secrets = [$expected, (string)(cfg()['db']['pass'] ?? '')];
$rawTargets = cloud_targets();
foreach ($rawTargets as $rt) {
    $secrets[] = (string)($rt['key'] ?? '');
}

$storeDirCfg = resolve_path((string)(cfg()['store_dir'] ?? 'data_store'));
$resolvedStore = store_dir();
$sessionDirCfg = resolve_path((string)(cfg()['session_dir'] ?? ''));

$driver = 'unknown';
$dbErr = null;
try {
    $driver = store()->driver();
} catch (Throwable $e) {
    $dbErr = scrub_text($e->getMessage(), $secrets);
}

$curlInfo = function_exists('curl_version') ? curl_version() : null;

$targetSummaries = [];
foreach ($rawTargets as $idx => $t) {
    $preview = cloud_build_request($t, 'Reply briefly.', [['role' => 'user', 'content' => 'ping']], 32, false);
    $targetSummaries[] = [
        'index'    => $idx,
        'mode'     => $preview['mode'],
        'provider' => $t['provider'],
        'model'    => $preview['model'],
        'url'      => $preview['url'],
        'key'      => mask_secret((string)$t['key']),
        'timeout'  => $t['timeout'],
    ];
}

$probeResults = null;
if (!empty($_GET['probe'])) {
    // Optional safe preset endpoint / model overrides for live Gemini troubleshooting without SSRF risk.
    $presetUrls = [
        'aiplatform_v1'             => 'https://aiplatform.googleapis.com/v1/publishers/google/models/{model}:generateContent',
        'aiplatform_v1beta1'        => 'https://aiplatform.googleapis.com/v1beta1/publishers/google/models/{model}:generateContent',
        'generativelanguage_v1beta' => 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
        'generativelanguage_openai' => 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    ];
    $presetKey = (string)($_GET['endpoint'] ?? '');
    $overrideModel = preg_replace('/[^A-Za-z0-9._\/-]/', '', (string)($_GET['model'] ?? '')) ?: '';
    $wantJson = !empty($_GET['json']);
    $onlyFirstKey = !empty($_GET['first_key']);

    $probeTargets = $rawTargets;
    if ($presetKey !== '' && isset($presetUrls[$presetKey]) && $rawTargets !== []) {
        $base = $rawTargets[0];
        $base['url'] = $presetUrls[$presetKey];
        $base['provider'] = $presetKey === 'generativelanguage_openai' ? 'openai' : 'gemini';
        if ($overrideModel !== '') {
            $base['model'] = $overrideModel;
        }
        $probeTargets = [$base];
    } elseif ($overrideModel !== '' && $rawTargets !== []) {
        $base = $rawTargets[0];
        $base['model'] = $overrideModel;
        $probeTargets = [$base];
    } elseif ($onlyFirstKey && $rawTargets !== []) {
        $probeTargets = [$rawTargets[0]];
    }

    $sysPrompt = $wantJson
        ? 'Reply with ONE JSON object only: {"say":"pong","actions":[],"done":true}'
        : 'Reply with the single word pong.';
    $userMsg = [['role' => 'user', 'content' => 'ping']];

    $probeResults = [];
    foreach ($probeTargets as $idx => $t) {
        $req = cloud_build_request($t, $sysPrompt, $userMsg, $wantJson ? 160 : 32, $wantJson);
        $t0 = microtime(true);
        $r = http_request('POST', $req['url'], $req['headers'], $req['body'], 15.0);
        $ms = (int)round((microtime(true) - $t0) * 1000);
        if ($r === null) {
            $probeResults[] = [
                'index'      => $idx,
                'mode'       => $req['mode'],
                'model'      => $req['model'],
                'url'        => $req['url'],
                'key'        => mask_secret((string)$t['key']),
                'elapsed_ms' => $ms,
                'transport'  => 'failed',
                'curl_error' => scrub_text(http_last_error(), $secrets),
            ];
            continue;
        }
        $parsed = cloud_parse_response($req['mode'], $r[1], $req['model']);
        $probeResults[] = [
            'index'       => $idx,
            'mode'        => $req['mode'],
            'model'       => $req['model'],
            'url'         => $req['url'],
            'key'         => mask_secret((string)$t['key']),
            'http_status' => $r[0],
            'elapsed_ms'  => $ms,
            'ok'          => $r[0] >= 200 && $r[0] < 300 && $parsed['text'] !== '',
            'parsed'      => [
                'text'   => $parsed['text'],
                'model'  => $parsed['model'],
                'finish' => $parsed['finish'],
                'error'  => scrub_text($parsed['error'], $secrets),
            ],
            'raw_excerpt' => scrub_text(substr(trim($r[1]), 0, 800), $secrets),
        ];
    }
}

$storeLog = $resolvedStore !== null ? $resolvedStore . DIRECTORY_SEPARATOR . 'error.log' : '';
$localApiLog = __DIR__ . DIRECTORY_SEPARATOR . 'error_log';

json_out([
    'ok'   => true,
    'time' => gmdate('c'),
    'env'  => [
        'php_version'   => PHP_VERSION,
        'sapi'          => PHP_SAPI,
        'https_capable' => https_capable(),
        'curl_version'  => is_array($curlInfo) ? ($curlInfo['version'] ?? null) : null,
        'ssl_version'   => is_array($curlInfo) ? ($curlInfo['ssl_version'] ?? null) : null,
        'openssl'       => extension_loaded('openssl'),
    ],
    'storage' => [
        'driver'               => $driver,
        'db_error'             => $dbErr,
        'store_dir_configured' => $storeDirCfg,
        'store_dir_active'     => $resolvedStore,
        'store_dir_writable'   => $resolvedStore !== null && is_writable($resolvedStore),
        'session_dir_cfg'      => $sessionDirCfg,
        'session_dir_exists'   => $sessionDirCfg !== '' && is_dir($sessionDirCfg),
        'session_dir_writable' => $sessionDirCfg !== '' && is_writable($sessionDirCfg),
    ],
    'targets'        => $targetSummaries,
    'probe'          => $probeResults,
    'store_log_tail' => $storeLog !== '' ? array_map(static fn(string $l) => scrub_text($l, $secrets), tail_lines($storeLog, 40)) : [],
    'api_log_tail'   => array_map(static fn(string $l) => scrub_text($l, $secrets), tail_lines($localApiLog, 25)),
]);
