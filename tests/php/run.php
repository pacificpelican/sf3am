<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

require dirname(__DIR__, 2) . '/api/bootstrap.php';

$tests = 0;
$failures = [];

function check(bool $condition, string $message): void
{
    global $tests, $failures;
    $tests++;
    if (!$condition) {
        $failures[] = $message;
        fwrite(STDOUT, "  FAIL  {$message}" . PHP_EOL);
    } else {
        fwrite(STDOUT, "  PASS  {$message}" . PHP_EOL);
    }
}

function same(mixed $expected, mixed $actual, string $message): void
{
    if ($expected === $actual) {
        check(true, $message);
        return;
    }
    check(false, $message . ': expected ' . var_export($expected, true) . ', got ' . var_export($actual, true));
}

function temporary_dir(): string
{
    $dir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'sf3am-tests-' . bin2hex(random_bytes(6));
    if (!mkdir($dir, 0700, true)) {
        throw new RuntimeException('Could not create temporary test directory');
    }
    return $dir;
}

$tmp = temporary_dir();
$oldSession = $tmp . DIRECTORY_SEPARATOR . 'sess_expired';
$freshSession = $tmp . DIRECTORY_SEPARATOR . 'sess_recent';
$unrelated = $tmp . DIRECTORY_SEPARATOR . 'keep.txt';
$marker = $tmp . DIRECTORY_SEPARATOR . '.session-gc';
$activeSession = $tmp . DIRECTORY_SEPARATOR . 'sess_cleanup-test';
try {
    foreach ([$oldSession, $freshSession, $unrelated] as $file) {
        touch($file);
    }
    touch($oldSession, time() - 1800);
    touch($unrelated, time() - 1800);
    session_id('cleanup-test');
    if (!session_start(['save_handler' => 'files', 'save_path' => $tmp, 'use_cookies' => 0,
        'cache_limiter' => '', 'gc_probability' => 0, 'gc_maxlifetime' => 1440])) {
        throw new RuntimeException('Could not start test file session');
    }

    maybe_collect_file_sessions();
    clearstatcache();
    check(!is_file($oldSession) && is_file($freshSession) && is_file($unrelated),
        'fallback garbage collection removes only expired session files');

    touch($oldSession, time() - 1800);
    maybe_collect_file_sessions();
    check(is_file($oldSession), 'fallback garbage collection skips a second scan within an hour');

    touch($marker, time() - 3601);
    maybe_collect_file_sessions();
    clearstatcache();
    check(!is_file($oldSession), 'fallback garbage collection scans again after the cooldown');
} finally {
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
    foreach ([$oldSession, $freshSession, $unrelated, $marker, $activeSession] as $file) {
        if (is_file($file)) {
            unlink($file);
        }
    }
    rmdir($tmp);
}

same(null, validate_credentials('Player 1', 'secret1'), 'valid credentials are accepted');
check(str_contains((string)validate_credentials('ab', 'secret1'), '3-24'), 'short username is rejected');
check(str_contains((string)validate_credentials('invalid!', 'secret1'), '3-24'), 'invalid username character is rejected');
check(str_contains((string)validate_credentials('player', '12345'), '6 characters'), 'short password is rejected');
check(str_contains((string)validate_credentials('player', str_repeat('x', 73)), '72 bytes'), 'overlong password is rejected');
same(null, validate_credentials(str_repeat('x', 24), str_repeat('x', 72)), 'maximum username and password lengths are accepted');
check(str_contains((string)validate_credentials(str_repeat('x', 25), 'secret1'), '3-24'), 'overlong username is rejected');
check(str_contains((string)validate_credentials('player', str_repeat("\xc3\xa9", 37)), '72 bytes'), 'password limit counts UTF-8 bytes');

same(['per_ip_minute' => 120, 'per_guest_day' => 400, 'per_user_day' => 1000],
    ai_limits_cfg([]),
    'AI rate limits use generous defaults');
same(['per_ip_minute' => 1, 'per_guest_day' => 21, 'per_user_day' => 42],
    ai_limits_cfg(['per_ip_minute' => 0, 'per_guest_day' => 21, 'per_user_day' => 42]),
    'AI rate limits reject disabled limits while retaining custom values');

$rateTmp = temporary_dir();
try {
    same(1, rate_hit_count('player:1', 60, $rateTmp), 'strict rate counter records the first hit');
    same(2, rate_hit_count('player:1', 60, $rateTmp), 'strict rate counter records repeated hits');
    same(1, rate_hit_count('player:2', 60, $rateTmp), 'strict rate counters separate identities');
    $blocked = $rateTmp . DIRECTORY_SEPARATOR . 'blocked';
    touch($blocked);
    same(null, rate_hit_count('player:3', 60, $blocked), 'strict rate counter reports unavailable storage');
} finally {
    if (isset($blocked) && is_file($blocked)) {
        unlink($blocked);
    }
    foreach (glob($rateTmp . DIRECTORY_SEPARATOR . 'rl' . DIRECTORY_SEPARATOR . '*.json') ?: [] as $file) {
        unlink($file);
    }
    if (is_dir($rateTmp . DIRECTORY_SEPARATOR . 'rl')) {
        rmdir($rateTmp . DIRECTORY_SEPARATOR . 'rl');
    }
    rmdir($rateTmp);
}

$tmp = temporary_dir();
try {
    $fileStore = new FileStore($tmp . DIRECTORY_SEPARATOR . 'store.json.php');
    $id = $fileStore->createUser('Case Sensitive', 'hash-one');
    same(1, $id, 'flat-file store assigns the first id');
    same('Case Sensitive', $fileStore->findUserByName('case sensitive')['username'] ?? null, 'user lookup is case insensitive');
    same($id, $fileStore->findUserById($id)['id'] ?? null, 'user can be found by id');

    $duplicate = false;
    try {
        $fileStore->createUser('CASE SENSITIVE', 'hash-two');
    } catch (DuplicateUser) {
        $duplicate = true;
    }
    check($duplicate, 'flat-file store rejects case-insensitive duplicate users');

    $fileStore->putSave($id, '{"level":7}', 123456);
    same(['state_json' => '{"level":7}', 'updated_at' => 123456], $fileStore->getSave($id), 'flat-file save is returned intact');
    $otherId = $fileStore->createUser('Other Player', 'hash-other');
    $fileStore->putSave($otherId, '{"level":3}', 123457);
    $fileStore->putSave($id, '{"level":8}', 123458);
    $fileStore = new FileStore($tmp . DIRECTORY_SEPARATOR . 'store.json.php');
    same(['state_json' => '{"level":8}', 'updated_at' => 123458], $fileStore->getSave($id), 'a reopened flat-file store returns the replacement save');
    $fileStore->deleteUser($id);
    same(null, $fileStore->findUserById($id), 'deleting a user removes the user');
    same(null, $fileStore->getSave($id), 'deleting a user removes the save');
    same(['state_json' => '{"level":3}', 'updated_at' => 123457], $fileStore->getSave($otherId), 'replacing or deleting one save leaves other users intact');
    check(str_starts_with((string)file_get_contents($tmp . DIRECTORY_SEPARATOR . 'store.json.php'), '<?php http_response_code(404);'), 'flat-file store has a PHP serving guard');

    if (in_array('sqlite', PDO::getAvailableDrivers(), true)) {
        $pdo = new PDO('sqlite::memory:');
        $pdoStore = new PdoStore($pdo, 'sqlite');
        $pdoStore->createSchema();
        $pdoId = $pdoStore->createUser('SqliteUser', 'hash');
        $pdoStore->putSave($pdoId, '{"money":250}', 789);
        same(['state_json' => '{"money":250}', 'updated_at' => 789], $pdoStore->getSave($pdoId), 'PDO store persists a save');
        same($pdoId, $pdoStore->findUserByName('sqliteuser')['id'] ?? null, 'SQLite user lookup is case insensitive');
    }
} finally {
    foreach (glob($tmp . DIRECTORY_SEPARATOR . '*') ?: [] as $file) {
        unlink($file);
    }
    rmdir($tmp);
}

// Cloud AI target expansion, Gemini native vs OpenAI-compatible request building, and response parsing.
$sampleCloud = [
    'enabled'   => true,
    'provider'  => 'gemini',
    'url'       => 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
    'keys'      => ['AQ.test-one', 'AQ.test-two', 'AQ.test-one'],
    'model'     => 'gemini-4-hydrogen',
    'fallbacks' => [['model' => 'gemini-2.5-flash']],
];
same([], cloud_targets($sampleCloud, false), 'cloud_targets skips https endpoints when PHP lacks curl and openssl');
$targets = cloud_targets($sampleCloud, true);
same(4, count($targets), 'cloud_targets expands deduplicated keys across primary and fallback models');

$aqReq = cloud_build_request(
    $targets[0],
    'Reply in JSON.',
    [
        ['role' => 'assistant', 'content' => 'Hey there!'],
        ['role' => 'user', 'content' => 'First try'],
        ['role' => 'user', 'content' => 'Second try'],
    ],
    500,
    true
);
same('gemini', $aqReq['mode'], 'Gemini provider selects native generateContent mode');
same('https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent', $aqReq['url'], 'Gemini native mode substitutes {model} on generativelanguage.googleapis.com');
check(in_array('x-goog-api-key: AQ.test-one', $aqReq['headers'], true), 'Gemini native mode authenticates with x-goog-api-key header');
$aqBody = json_decode($aqReq['body'], true);
same('LOW', $aqBody['generationConfig']['thinkingConfig']['thinkingLevel'] ?? null, 'Gemini 4 native requests set thinkingLevel LOW');
same(1524, $aqBody['generationConfig']['maxOutputTokens'] ?? null, 'Gemini 4 native requests add thinking token headroom');
same('application/json', $aqBody['generationConfig']['responseMimeType'] ?? null, 'Gemini native JSON mode sets responseMimeType');
same('user', $aqBody['contents'][0]['role'] ?? null, 'Gemini contents prepend user context when history starts with assistant');
same('model', $aqBody['contents'][1]['role'] ?? null, 'Gemini contents map assistant role to model');
same(2, count($aqBody['contents'][2]['parts'] ?? []), 'Gemini contents merge consecutive same-role messages');

$flash25Req = cloud_build_request($targets[2], '', [['role' => 'user', 'content' => 'Hi']], 90, false);
$flash25Body = json_decode($flash25Req['body'], true);
same(0, $flash25Body['generationConfig']['thinkingConfig']['thinkingBudget'] ?? null, 'Gemini 2.5 Flash disables thinking via thinkingBudget 0 instead of thinkingLevel');
same(90, $flash25Body['generationConfig']['maxOutputTokens'] ?? null, 'Gemini 2.5 Flash with 0 thinking budget keeps exact maxOutputTokens');

$oaiGemReq = cloud_build_request([
    'provider' => 'openai-compatible',
    'url'      => 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    'key'      => 'AIzaSyTestStudioKey',
    'model'    => 'gemini-4-hydrogen',
], 'Be brief.', [['role' => 'user', 'content' => 'Hello']], 160, true);
same('openai', $oaiGemReq['mode'], 'AIza Studio key with openai/chat/completions stays in OpenAI mode');
$oaiGemBody = json_decode($oaiGemReq['body'], true);
same('low', $oaiGemBody['reasoning_effort'] ?? null, 'OpenAI-compatible Gemini 4 sets reasoning_effort low');
same(1184, $oaiGemBody['max_tokens'] ?? null, 'OpenAI-compatible Gemini 4 adds thinking headroom to max_tokens');

$parsedGem = cloud_parse_response('gemini', json_encode([
    'candidates' => [[
        'content' => ['parts' => [
            ['thought' => true, 'text' => 'internal reasoning that must not leak'],
            ['text' => '{"say":"Calling a robotaxi.","actions":[],"done":true}'],
        ]],
        'finishReason' => 'STOP',
    ]],
    'modelVersion' => 'gemini-4-hydrogen-001',
]), 'gemini-4-hydrogen');
same('{"say":"Calling a robotaxi.","actions":[],"done":true}', $parsedGem['text'], 'Gemini parser skips thought parts and returns visible text');
same('gemini-4-hydrogen-001', $parsedGem['model'], 'Gemini parser captures modelVersion');

$parsedErr = cloud_parse_response('gemini', json_encode([
    'error' => ['code' => 429, 'message' => 'Resource has been exhausted (e.g. check quota).'],
]), 'gemini-3-flash-preview');
same('', $parsedErr['text'], 'error payload produces empty text');
check(str_contains($parsedErr['error'], 'Resource has been exhausted'), 'error payload surfaces upstream error message for logging');

if ($failures !== []) {
    fwrite(STDERR, PHP_EOL . "PHP tests failed:" . PHP_EOL);
    fwrite(STDERR, implode(PHP_EOL, $failures) . PHP_EOL);
    exit(1);
}

echo PHP_EOL . "PHP tests: {$tests} passed" . PHP_EOL;
