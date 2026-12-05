<?php
require __DIR__ . '/bootstrap.php';

require_method('POST');

const AI_MAX_SYSTEM = 4000;
const AI_MAX_MESSAGES = 20;
const AI_MAX_CONTENT = 4000;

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

$in = read_json_body(65536);

$system = ai_str($in['system'] ?? '', AI_MAX_SYSTEM);
$wantJson = !empty($in['json']);
$maxTokens = max(16, min(1024, (int)($in['max_tokens'] ?? 256)));
// Slow background jobs (e.g. gallery drawings) may ask for more than the configured timeout, up to AI_MAX_TIMEOUT.
const AI_MAX_TIMEOUT = 90;
$wantTimeout = min(AI_MAX_TIMEOUT, max(0, (float)($in['timeout'] ?? 0)));
@set_time_limit((int)ceil(max($wantTimeout, 30)) + 15);

$messages = [];
if ($system !== '') {
    $messages[] = ['role' => 'system', 'content' => $system];
}
$given = is_array($in['messages'] ?? null) ? array_slice(array_values($in['messages']), -AI_MAX_MESSAGES) : [];
foreach ($given as $m) {
    if (!is_array($m)) {
        continue;
    }
    $role = $m['role'] ?? '';
    $content = ai_str($m['content'] ?? '', AI_MAX_CONTENT);
    if (in_array($role, ['user', 'assistant'], true) && $content !== '') {
        $messages[] = ['role' => $role, 'content' => $content];
    }
}
if (count($messages) === ($system !== '' ? 1 : 0)) {
    json_fail('messages required', 400, ['tier' => 'fallback']);
}

// Protects local compute and any cloud key from being hammered.
if (rate_hit('ai:' . client_ip(), 60) > 60) {
    ai_fallback();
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

if (cloud_usable()) {
    $c = cloud_cfg();
    $payload = [
        'model'      => (string)$c['model'],
        'messages'   => $messages,
        'max_tokens' => $maxTokens,
    ];
    if ($wantJson) {
        $payload['response_format'] = ['type' => 'json_object'];
    }
    $r = http_request('POST', (string)$c['url'], [
        'Content-Type: application/json',
        'Authorization: Bearer ' . $c['key'],
    ], json_encode($payload), max((float)$c['timeout'], $wantTimeout));
    if ($r !== null && $r[0] >= 200 && $r[0] < 300) {
        $d = json_decode($r[1], true);
        $text = is_array($d) ? trim((string)($d['choices'][0]['message']['content'] ?? '')) : '';
        if ($text !== '') {
            $model = is_array($d) && !empty($d['model']) ? (string)$d['model'] : (string)$c['model'];
            json_out(['ok' => true, 'text' => $text, 'tier' => 'cloud', 'model' => $model]);
        }
    }
}

ai_fallback();
