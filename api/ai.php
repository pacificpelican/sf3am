<?php
require __DIR__ . '/bootstrap.php';

require_method('POST');

const AI_MAX_SYSTEM = 4000;
const AI_MAX_MESSAGES = 20;
const AI_MAX_CONTENT = 4000;
const AI_RATE_WINDOW = 60;
const AI_DAILY_WINDOW = 86400;

// Anything that prevents an AI answer is reported as the deterministic-fallback tier (HTTP 200).
function ai_fallback(): never
{
    json_out(['ok' => false, 'tier' => 'fallback']);
}

function ai_str(mixed $v, int $max): string
{
    $s = is_string($v) ? $v : '';
    return strlen($s) > $max ? substr($s, 0, $max) : $s;
}

session_name('sf3am_sid');
$sessionId = $_COOKIE[session_name()] ?? '';
if (!is_string($sessionId) || !preg_match('/^[A-Za-z0-9,-]{1,128}$/D', $sessionId)) {
    json_fail('Game session required for server AI', 401, ['tier' => 'fallback']);
}
if (!start_session_with_fallback()) {
    json_fail('Session unavailable', 500, ['tier' => 'fallback']);
}
$uid = (int)($_SESSION['uid'] ?? 0);
$authenticated = $uid > 0 && store()->findUserById($uid) !== null;
session_write_close();

$in = read_json_body(65536);

$system = ai_str($in['system'] ?? '', AI_MAX_SYSTEM);
$wantJson = !empty($in['json']);
$maxTokens = max(16, min(1024, (int)($in['max_tokens'] ?? 256)));
// Slow background jobs (e.g. gallery drawings) may ask for more than the configured timeout, up to AI_MAX_TIMEOUT.
const AI_MAX_TIMEOUT = 90;
$wantTimeout = min(AI_MAX_TIMEOUT, max(0, (float)($in['timeout'] ?? 0)));
@set_time_limit((int)ceil(max($wantTimeout, 30)) + 15);

$chatMessages = [];
$given = is_array($in['messages'] ?? null) ? array_slice(array_values($in['messages']), -AI_MAX_MESSAGES) : [];
foreach ($given as $m) {
    if (!is_array($m)) {
        continue;
    }
    $role = $m['role'] ?? '';
    $content = ai_str($m['content'] ?? '', AI_MAX_CONTENT);
    if (in_array($role, ['user', 'assistant'], true) && $content !== '') {
        $chatMessages[] = ['role' => $role, 'content' => $content];
    }
}
if ($chatMessages === []) {
    json_fail('messages required', 400, ['tier' => 'fallback']);
}
$messages = $system !== '' ? array_merge([['role' => 'system', 'content' => $system]], $chatMessages) : $chatMessages;

// Record both short-term and per-account limits before calling local or cloud compute.
$limits = ai_limits_cfg();
$ipHits = rate_hit_count('ai-ip:' . client_ip(), AI_RATE_WINDOW);
$subjectKey = $authenticated
    ? 'ai-user:' . $uid
    : 'ai-guest:' . hash('sha256', $sessionId);
$subjectHits = rate_hit_count($subjectKey . ':' . gmdate('Y-m-d'), AI_DAILY_WINDOW);
if ($ipHits === null || $subjectHits === null) {
    json_fail('AI rate limiting unavailable; try again later', 503, ['tier' => 'fallback']);
}
if ($ipHits > $limits['per_ip_minute']) {
    json_fail('Too many AI requests; try again shortly', 429, ['tier' => 'fallback']);
}
if ($subjectHits > $limits[$authenticated ? 'per_user_day' : 'per_guest_day']) {
    json_fail('Daily AI request limit reached', 429, ['tier' => 'fallback']);
}

$o = ollama_cfg();
if (!empty($o['enabled']) && $o['url'] !== '') {
    $payload = [
        'model'    => (string)$o['model'],
        'messages' => $messages,
        'stream'   => false,
        'options'  => ['num_predict' => $maxTokens],
    ];
    if ($wantJson) {
        $payload['format'] = 'json';
    }
    $r = http_request('POST', rtrim((string)$o['url'], '/') . '/api/chat', ['Content-Type: application/json'], json_encode($payload), max((float)$o['timeout'], $wantTimeout));
    if ($r !== null && $r[0] >= 200 && $r[0] < 300) {
        $d = json_decode($r[1], true);
        $text = is_array($d) ? trim((string)($d['message']['content'] ?? '')) : '';
        if ($text !== '') {
            $model = is_array($d) && !empty($d['model']) ? (string)$d['model'] : (string)$o['model'];
            json_out(['ok' => true, 'text' => $text, 'tier' => 'ollama', 'model' => $model]);
        }
    }
}

$deadModelHosts = [];
foreach (cloud_targets() as $t) {
    $req = cloud_build_request($t, $system, $chatMessages, $maxTokens, $wantJson);
    $mhKey = $req['host'] . '|' . strtolower($req['model']);
    if (isset($deadModelHosts[$mhKey])) {
        continue;
    }
    $r = http_request('POST', $req['url'], $req['headers'], $req['body'], max((float)$t['timeout'], $wantTimeout));
    if ($r === null) {
        error_log("SF3AM cloud AI transport error ({$req['model']} @ {$req['host']}): " . http_last_error());
        continue;
    }
    $parsed = cloud_parse_response($req['mode'], $r[1], $req['model']);
    if ($r[0] >= 200 && $r[0] < 300) {
        if ($parsed['text'] !== '') {
            json_out(['ok' => true, 'text' => $parsed['text'], 'tier' => 'cloud', 'model' => $parsed['model']]);
        }
        error_log("SF3AM cloud AI empty reply ({$req['model']} @ {$req['host']}, finish={$parsed['finish']})");
        continue;
    }
    $why = $parsed['error'] !== '' ? substr((string)preg_replace('/\s+/', ' ', $parsed['error']), 0, 240) : "HTTP {$r[0]}";
    error_log("SF3AM cloud AI HTTP {$r[0]} ({$req['model']} @ {$req['host']}): {$why}");
    $keyErr = stripos($why, 'API key') !== false || stripos($why, 'API_KEY') !== false;
    if ($r[0] === 404 || ($r[0] === 400 && !$keyErr)) {
        $deadModelHosts[$mhKey] = true;
    }
}

ai_fallback();
