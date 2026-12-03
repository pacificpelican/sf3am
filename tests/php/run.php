<?php
declare(strict_types=1);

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

same(null, validate_credentials('Player 1', 'secret1'), 'valid credentials are accepted');
check(str_contains((string)validate_credentials('ab', 'secret1'), '3-24'), 'short username is rejected');
check(str_contains((string)validate_credentials('invalid!', 'secret1'), '3-24'), 'invalid username character is rejected');
check(str_contains((string)validate_credentials('player', '12345'), '6 characters'), 'short password is rejected');
check(str_contains((string)validate_credentials('player', str_repeat('x', 73)), '72 bytes'), 'overlong password is rejected');
same(null, validate_credentials(str_repeat('x', 24), str_repeat('x', 72)), 'maximum username and password lengths are accepted');
check(str_contains((string)validate_credentials(str_repeat('x', 25), 'secret1'), '3-24'), 'overlong username is rejected');
check(str_contains((string)validate_credentials('player', str_repeat("\xc3\xa9", 37)), '72 bytes'), 'password limit counts UTF-8 bytes');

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

if ($failures !== []) {
    fwrite(STDERR, PHP_EOL . "PHP tests failed:" . PHP_EOL);
    fwrite(STDERR, implode(PHP_EOL, $failures) . PHP_EOL);
    exit(1);
}

echo PHP_EOL . "PHP tests: {$tests} passed" . PHP_EOL;
