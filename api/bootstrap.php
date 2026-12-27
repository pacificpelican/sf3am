<?php
// SF3AM backend bootstrap: shared by every endpoint under api/. Always emits JSON.

declare(strict_types=1);

define('SF3AM_ROOT', dirname(__DIR__));

ini_set('display_errors', '0');
ini_set('html_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);
ob_start();

// ---------------------------------------------------------------- JSON output

function json_out(array $data, int $status = 200): never
{
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    if (!headers_sent()) {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
    }
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE) ?: '{"ok":false,"error":"Encoding error"}';
    exit;
}

function json_fail(string $error, int $status = 400, array $extra = []): never
{
    json_out(['ok' => false, 'error' => $error] + $extra, $status);
}

set_error_handler(static function (int $no, string $str, string $file, int $line): bool {
    error_log("SF3AM php[$no]: $str in $file:$line");
    return true; // never let PHP print warnings/notices
});

set_exception_handler(static function (Throwable $e): void {
    error_log('SF3AM uncaught: ' . get_class($e) . ': ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    json_fail('Server error', 500);
});

register_shutdown_function(static function (): void {
    $err = error_get_last();
    if ($err && in_array($err['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR], true)) {
        json_fail('Server error', 500);
    }
});

// ---------------------------------------------------------------- config / paths

function cfg(): array
{
    static $cfg = null;
    if ($cfg === null) {
        try {
            $c = require SF3AM_ROOT . '/config.php';
            $cfg = is_array($c) ? $c : [];
        } catch (Throwable $e) {
            error_log('SF3AM config error: ' . $e->getMessage());
            $cfg = [];
        }
    }
    return $cfg;
}

function resolve_path(string $p): string
{
    if ($p === '') {
        return $p;
    }
    $abs = $p[0] === '/' || $p[0] === '\\' || preg_match('/^[A-Za-z]:[\\\\\/]/', $p);
    return $abs ? $p : SF3AM_ROOT . DIRECTORY_SEPARATOR . $p;
}

// Creates a 0700 directory and writes a deny-all .htaccess into it.
function ensure_private_dir(string $dir): bool
{
    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
        return false;
    }
    $ht = $dir . DIRECTORY_SEPARATOR . '.htaccess';
    if (!is_file($ht)) {
        @file_put_contents($ht, "Require all denied\n<IfModule !mod_authz_core.c>\nOrder allow,deny\nDeny from all\n</IfModule>\n");
    }
    return is_writable($dir);
}

function store_dir(): ?string
{
    static $dir = false;
    if ($dir === false) {
        $d = resolve_path((string)(cfg()['store_dir'] ?? 'data_store'));
        $dir = ensure_private_dir($d) ? $d : null;
        if ($dir !== null) {
            ini_set('error_log', $dir . DIRECTORY_SEPARATOR . 'error.log');
        }
    }
    return $dir;
}

// ---------------------------------------------------------------- request helpers

function require_method(string ...$methods): void
{
    $m = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (!in_array($m, $methods, true)) {
        header('Allow: ' . implode(', ', $methods));
        json_fail('Method not allowed', 405);
    }
}

// Returns the decoded JSON body (assoc array by default). Fails the request on bad/oversized input.
function read_json_body(int $maxBytes = 1048576, bool $assoc = true): mixed
{
    $len = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($len > $maxBytes) {
        json_fail('Request too large', 413);
    }
    $raw = (string)file_get_contents('php://input', false, null, 0, $maxBytes + 1);
    if (strlen($raw) > $maxBytes) {
        json_fail('Request too large', 413);
    }
    if (trim($raw) === '') {
        return $assoc ? [] : new stdClass();
    }
    $data = json_decode($raw, $assoc, 64);
    if (json_last_error() !== JSON_ERROR_NONE || (!is_array($data) && !is_object($data))) {
        $why = json_last_error() !== JSON_ERROR_NONE ? json_last_error_msg() : 'not an object';
        error_log("SF3AM: rejected JSON body ($why)");
        json_fail('Invalid JSON body', 400);
    }
    return $data;
}

function client_ip(): string
{
    return (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
}

function validate_credentials(string $username, string $password): ?string
{
    if (!preg_match('/^[A-Za-z0-9_ -]{3,24}$/D', $username)) {
        return 'Username must be 3-24 characters: letters, numbers, space, underscore or hyphen';
    }
    if (strlen($password) < 6) {
        return 'Password must be at least 6 characters';
    }
    if (strlen($password) > 72) {
        return 'Password must be at most 72 bytes';
    }
    return null;
}

// Counts an event in a sliding window; null means the counter could not be stored.
function rate_hit_count(string $key, int $windowSeconds, ?string $base = null): ?int
{
    $base ??= store_dir();
    if ($base === null || !is_dir($base)) {
        return null;
    }
    $dir = $base . DIRECTORY_SEPARATOR . 'rl';
    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
        return null;
    }
    if (random_int(1, 100) === 1) {
        foreach (glob($dir . DIRECTORY_SEPARATOR . '*.json') ?: [] as $f) {
            if (@filemtime($f) < time() - 172800) {
                @unlink($f);
            }
        }
    }
    $fh = @fopen($dir . DIRECTORY_SEPARATOR . sha1($key) . '.json', 'c+');
    if (!$fh) {
        return null;
    }
    if (!flock($fh, LOCK_EX)) {
        fclose($fh);
        return null;
    }
    $hits = json_decode((string)stream_get_contents($fh), true);
    $now = time();
    $hits = array_values(array_filter(is_array($hits) ? $hits : [], static fn($t) => is_int($t) && $t > $now - $windowSeconds));
    $hits[] = $now;
    if (!ftruncate($fh, 0) || !rewind($fh) || fwrite($fh, json_encode($hits, JSON_THROW_ON_ERROR)) === false || !fflush($fh)) {
        flock($fh, LOCK_UN);
        fclose($fh);
        return null;
    }
    flock($fh, LOCK_UN);
    fclose($fh);
    return count($hits);
}

// Counts an event in a sliding window; returns 0 if storage unavailable.
function rate_hit(string $key, int $windowSeconds): int
{
    return rate_hit_count($key, $windowSeconds) ?? 0;
}

// ---------------------------------------------------------------- HTTP client (curl, else streams)

function http_last_error(): string
{
    return (string)($GLOBALS['sf3am_http_err'] ?? '');
}

// Returns [status, body] or null on transport failure.
function http_request(string $method, string $url, array $headers = [], ?string $body = null, float $timeout = 8.0): ?array
{
    $GLOBALS['sf3am_http_err'] = '';
    if (!preg_match('#^https?://#i', $url)) {
        $GLOBALS['sf3am_http_err'] = 'invalid scheme';
        return null;
    }
    $https = stripos($url, 'https://') === 0;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        $opts = [
            CURLOPT_CUSTOMREQUEST     => $method,
            CURLOPT_RETURNTRANSFER    => true,
            CURLOPT_HTTPHEADER        => $headers,
            CURLOPT_TIMEOUT_MS        => (int)($timeout * 1000),
            CURLOPT_CONNECTTIMEOUT_MS => (int)(min($timeout, 5.0) * 1000),
            CURLOPT_FOLLOWLOCATION    => false,
        ];
        if ($body !== null) {
            $opts[CURLOPT_POSTFIELDS] = $body;
        }
        curl_setopt_array($ch, $opts);
        $res = curl_exec($ch);
        if ($res === false) {
            $GLOBALS['sf3am_http_err'] = 'curl[' . curl_errno($ch) . ']: ' . curl_error($ch);
            unset($ch);
            return null;
        }
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        unset($ch);
        return [$status, (string)$res];
    }
    if ($https && !extension_loaded('openssl')) {
        $GLOBALS['sf3am_http_err'] = 'openssl extension not loaded';
        return null;
    }
    // Streams ignore connect timeouts on some platforms: probe the socket quickly first.
    $parts = parse_url($url);
    $host = $parts['host'] ?? '';
    if ($host === 'localhost') {
        $host = '127.0.0.1';
        $url = preg_replace('#//localhost#i', '//127.0.0.1', $url, 1);
    }
    $port = $parts['port'] ?? ($https ? 443 : 80);
    $sock = @fsockopen(($https ? 'ssl://' : '') . $host, (int)$port, $en, $es, min($timeout, 1.5));
    if (!$sock) {
        $GLOBALS['sf3am_http_err'] = "socket[$en]: $es";
        return null;
    }
    fclose($sock);
    $ctx = stream_context_create(['http' => [
        'method'          => $method,
        'header'          => implode("\r\n", $headers),
        'content'         => $body ?? '',
        'timeout'         => $timeout,
        'ignore_errors'   => true,
        'follow_location' => 0,
    ]]);
    $res = @file_get_contents($url, false, $ctx);
    if ($res === false) {
        $GLOBALS['sf3am_http_err'] = 'stream read failed';
        return null;
    }
    $status = 0;
    if (!empty($http_response_header[0]) && preg_match('#\s(\d{3})\b#', $http_response_header[0], $m)) {
        $status = (int)$m[1];
    }
    return [$status, $res];
}

function https_capable(): bool
{
    return function_exists('curl_init') || extension_loaded('openssl');
}

// ---------------------------------------------------------------- storage

class DuplicateUser extends RuntimeException
{
}

interface Store
{
    public function driver(): string;
    public function findUserByName(string $username): ?array;
    public function findUserById(int $id): ?array;
    public function createUser(string $username, string $hash): int; // throws DuplicateUser
    public function deleteUser(int $id): void; // purges user row AND save row
    public function getSave(int $userId): ?array;
    public function putSave(int $userId, string $json, int $ts): void;
}

class PdoStore implements Store
{
    public function __construct(private PDO $pdo, private string $kind)
    {
    }

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    public function driver(): string
    {
        return $this->kind;
    }

    public function createSchema(string $charset = 'utf8mb4'): void
    {
        if ($this->kind === 'sqlite') {
            $this->pdo->exec('CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE, pass_hash TEXT NOT NULL, created_at INTEGER NOT NULL)');
            $this->pdo->exec('CREATE TABLE IF NOT EXISTS saves (user_id INTEGER NOT NULL UNIQUE, state_json TEXT NOT NULL, updated_at INTEGER NOT NULL)');
        } else {
            $this->pdo->exec("CREATE TABLE IF NOT EXISTS users (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, username VARCHAR(24) NOT NULL UNIQUE, pass_hash VARCHAR(255) NOT NULL, created_at BIGINT NOT NULL) DEFAULT CHARSET=$charset");
            $this->pdo->exec("CREATE TABLE IF NOT EXISTS saves (user_id INT UNSIGNED NOT NULL UNIQUE, state_json MEDIUMTEXT NOT NULL, updated_at BIGINT NOT NULL) DEFAULT CHARSET=$charset");
        }
    }

    public function findUserByName(string $username): ?array
    {
        $st = $this->pdo->prepare('SELECT id, username, pass_hash FROM users WHERE username = ?');
        $st->execute([$username]);
        return $st->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    public function findUserById(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT id, username, pass_hash FROM users WHERE id = ?');
        $st->execute([$id]);
        return $st->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    public function createUser(string $username, string $hash): int
    {
        try {
            $st = $this->pdo->prepare('INSERT INTO users (username, pass_hash, created_at) VALUES (?, ?, ?)');
            $st->execute([$username, $hash, time()]);
        } catch (PDOException $e) {
            if ($this->findUserByName($username)) {
                throw new DuplicateUser();
            }
            throw $e;
        }
        return (int)$this->pdo->lastInsertId();
    }

    public function deleteUser(int $id): void
    {
        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare('DELETE FROM saves WHERE user_id = ?')->execute([$id]);
            $this->pdo->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
            $this->pdo->commit();
        } catch (Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    public function getSave(int $userId): ?array
    {
        $st = $this->pdo->prepare('SELECT state_json, updated_at FROM saves WHERE user_id = ?');
        $st->execute([$userId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        return $row ? ['state_json' => (string)$row['state_json'], 'updated_at' => (int)$row['updated_at']] : null;
    }

    public function putSave(int $userId, string $json, int $ts): void
    {
        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare('DELETE FROM saves WHERE user_id = ?')->execute([$userId]);
            $this->pdo->prepare('INSERT INTO saves (user_id, state_json, updated_at) VALUES (?, ?, ?)')->execute([$userId, $json, $ts]);
            $this->pdo->commit();
        } catch (Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }
}

// JSON flat-file store. The file starts with a PHP guard line so it is never served as plain text.
class FileStore implements Store
{
    private const GUARD = "<?php http_response_code(404); exit; ?>\n";

    public function __construct(private string $path)
    {
    }

    public function driver(): string
    {
        return 'file';
    }

    private function tx(callable $fn): mixed
    {
        $fh = fopen($this->path, 'c+');
        if (!$fh) {
            throw new RuntimeException('Cannot open store');
        }
        try {
            flock($fh, LOCK_EX);
            $raw = (string)stream_get_contents($fh);
            $data = $raw !== '' ? json_decode(substr($raw, strlen(self::GUARD)), true) : null;
            if (!is_array($data)) {
                $data = ['next_id' => 1, 'users' => [], 'saves' => []];
            }
            $before = $data;
            $result = $fn($data);
            if ($data !== $before || $raw === '') {
                ftruncate($fh, 0);
                rewind($fh);
                fwrite($fh, self::GUARD . json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
                fflush($fh);
            }
            return $result;
        } finally {
            flock($fh, LOCK_UN);
            fclose($fh);
        }
    }

    private static function userRow(array $u): array
    {
        return ['id' => (int)$u['id'], 'username' => $u['username'], 'pass_hash' => $u['pass_hash']];
    }

    public function findUserByName(string $username): ?array
    {
        return $this->tx(static function (array &$d) use ($username) {
            foreach ($d['users'] as $u) {
                if (strcasecmp($u['username'], $username) === 0) {
                    return self::userRow($u);
                }
            }
            return null;
        });
    }

    public function findUserById(int $id): ?array
    {
        return $this->tx(static fn(array &$d) => isset($d['users'][$id]) ? self::userRow($d['users'][$id]) : null);
    }

    public function createUser(string $username, string $hash): int
    {
        return $this->tx(static function (array &$d) use ($username, $hash) {
            foreach ($d['users'] as $u) {
                if (strcasecmp($u['username'], $username) === 0) {
                    throw new DuplicateUser();
                }
            }
            $id = (int)$d['next_id']++;
            $d['users'][$id] = ['id' => $id, 'username' => $username, 'pass_hash' => $hash, 'created_at' => time()];
            return $id;
        });
    }

    public function deleteUser(int $id): void
    {
        $this->tx(static function (array &$d) use ($id) {
            unset($d['users'][$id], $d['saves'][$id]);
        });
    }

    public function getSave(int $userId): ?array
    {
        return $this->tx(static fn(array &$d) => $d['saves'][$userId] ?? null);
    }

    public function putSave(int $userId, string $json, int $ts): void
    {
        $this->tx(static function (array &$d) use ($userId, $json, $ts) {
            $d['saves'][$userId] = ['state_json' => $json, 'updated_at' => $ts];
        });
    }
}

// Opens the configured store; degrades sqlite/mysql -> flat file when PDO or the server is unavailable.
function store(): Store
{
    static $store = null;
    if ($store !== null) {
        return $store;
    }
    $db = cfg()['db'] ?? [];
    $driver = strtolower((string)($db['driver'] ?? 'sqlite'));
    $drivers = class_exists('PDO') ? PDO::getAvailableDrivers() : [];
    $opts = [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC];

    try {
        if ($driver === 'sqlite' && in_array('sqlite', $drivers, true)) {
            $path = resolve_path((string)($db['path'] ?? 'data_store/sf3am.sqlite'));
            if (!ensure_private_dir(dirname($path))) {
                throw new RuntimeException('SQLite directory not writable');
            }
            $pdo = new PDO('sqlite:' . $path, null, null, $opts + [PDO::ATTR_TIMEOUT => 5]);
            $s = new PdoStore($pdo, 'sqlite');
            $s->createSchema();
            return $store = $s;
        }
        if ($driver === 'mysql' && in_array('mysql', $drivers, true)) {
            $charset = preg_replace('/[^A-Za-z0-9_]/', '', (string)($db['charset'] ?? 'utf8mb4')) ?: 'utf8mb4';
            $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=%s', $db['host'] ?? 'localhost', (int)($db['port'] ?? 3306), $db['name'] ?? 'sf3am', $charset);
            $pdo = new PDO($dsn, (string)($db['user'] ?? ''), (string)($db['pass'] ?? ''), $opts + [PDO::ATTR_TIMEOUT => 5]);
            $s = new PdoStore($pdo, 'mysql');
            $s->createSchema($charset);
            return $store = $s;
        }
    } catch (Throwable $e) {
        error_log('SF3AM db open failed, using file store: ' . $e->getMessage());
    }

    $dir = store_dir();
    if ($dir === null) {
        throw new RuntimeException('No writable storage');
    }
    return $store = new FileStore($dir . DIRECTORY_SEPARATOR . 'store.json.php');
}

// PDO factory (null when the flat-file store is the working driver).
function db(): ?PDO
{
    $s = store();
    return $s instanceof PdoStore ? $s->pdo() : null;
}

// ---------------------------------------------------------------- sessions

function maybe_collect_file_sessions(): void
{
    if (session_module_name() !== 'files' || (int)ini_get('session.gc_probability') !== 0) {
        return;
    }

    $marker = session_save_path() . DIRECTORY_SEPARATOR . '.session-gc';
    $cutoff = time() - 3600;
    if (is_file($marker) && filesize($marker) > 0 && filemtime($marker) > $cutoff) {
        return;
    }

    $lock = fopen($marker, 'c');
    if ($lock === false) {
        return; // The PHP error handler logs the filesystem failure.
    }
    try {
        if (!flock($lock, LOCK_EX | LOCK_NB, $wouldBlock)) {
            if (!$wouldBlock) {
                error_log('SF3AM: could not lock the session cleanup marker');
            }
            return;
        }
        $stat = fstat($lock);
        if ($stat === false) {
            error_log('SF3AM: could not read the session cleanup marker');
        } elseif ($stat['size'] === 0 || $stat['mtime'] <= $cutoff) {
            // Record the attempt even if GC fails, so failures do not cause a scan on every request.
            if (fwrite($lock, '1') !== 1 || !fflush($lock)) {
                error_log('SF3AM: could not update the session cleanup marker');
            } elseif (session_gc() === false) {
                error_log('SF3AM: PHP session cleanup failed');
            }
        }
    } finally {
        fclose($lock);
    }
}

function start_session_with_fallback(): bool
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return true;
    }
    $https = (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off')
        || (($_SERVER['SERVER_PORT'] ?? '') === '443');
    session_name('sf3am_sid');
    ini_set('session.use_strict_mode', '1');
    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'secure'   => $https,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);

    $candidates = [];
    $custom = (string)(cfg()['session_dir'] ?? '');
    if ($custom !== '') {
        $candidates[] = resolve_path($custom);
    }
    // Preferred: a tmp_sessions folder that already exists above the web root (never created here).
    $above = dirname(SF3AM_ROOT) . DIRECTORY_SEPARATOR . 'tmp_sessions';
    if (is_dir($above) && is_writable($above)) {
        $candidates[] = $above;
    }
    $candidates[] = SF3AM_ROOT . DIRECTORY_SEPARATOR . 'tmp_sessions';
    $candidates[] = SF3AM_ROOT . DIRECTORY_SEPARATOR . '.sessions';
    $candidates[] = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'sf3am_sessions';

    foreach ($candidates as $dir) {
        if (!ensure_private_dir($dir)) {
            continue;
        }
        session_save_path($dir);
        if (@session_start()) {
            maybe_collect_file_sessions();
            return true;
        }
    }

    session_save_path('');
    if (@session_start()) {
        return true;
    }
    error_log('SF3AM: no PHP session could be started');
    return false;
}

// ---------------------------------------------------------------- AI tier status

function ollama_cfg(): array
{
    return (cfg()['ai']['ollama'] ?? []) + ['enabled' => false, 'url' => '', 'model' => 'llama3.2', 'timeout' => 8];
}

function cloud_cfg(): array
{
    return (cfg()['ai']['cloud'] ?? []) + [
        'enabled'          => false,
        'provider'         => 'openai-compatible',
        'url'              => '',
        'key'              => '',
        'keys'             => [],
        'model'            => '',
        'timeout'          => 15,
        'reasoning_effort' => null,
        'fallbacks'        => [],
    ];
}

function ai_limits_cfg(?array $limits = null): array
{
    $limits ??= cfg()['ai']['limits'] ?? [];
    $limits = is_array($limits) ? $limits : [];
    return [
        'per_ip_minute' => max(1, min(10000, (int)($limits['per_ip_minute'] ?? 120))),
        'per_guest_day' => max(1, min(100000, (int)($limits['per_guest_day'] ?? 300))),
        'per_user_day'  => max(1, min(100000, (int)($limits['per_user_day'] ?? 1000))),
    ];
}

// Expands ai.cloud into an ordered list of usable provider targets (primary keys, then fallbacks).
function cloud_targets(?array $cloud = null, ?bool $httpsOk = null): array
{
    $httpsOk ??= https_capable();
    $c = ($cloud ?? cloud_cfg()) + [
        'enabled'          => false,
        'provider'         => 'openai-compatible',
        'url'              => '',
        'key'              => '',
        'keys'             => [],
        'model'            => '',
        'timeout'          => 15,
        'reasoning_effort' => null,
        'fallbacks'        => [],
    ];
    if (empty($c['enabled'])) {
        return [];
    }
    $entries = [$c];
    if (is_array($c['fallbacks'])) {
        foreach ($c['fallbacks'] as $fb) {
            if (is_array($fb)) {
                $entries[] = $fb + $c;
            }
        }
    }
    $out = [];
    $seen = [];
    foreach ($entries as $e) {
        $url = trim((string)($e['url'] ?? ''));
        $keys = [];
        if (is_array($e['keys'] ?? null)) {
            foreach ($e['keys'] as $k) {
                if (is_string($k) && trim($k) !== '') {
                    $keys[] = trim($k);
                }
            }
        }
        $single = trim((string)($e['key'] ?? ''));
        if ($single !== '' && !in_array($single, $keys, true)) {
            array_unshift($keys, $single);
        }
        if ($keys === [] && $url !== '') {
            $q = (string)(parse_url($url, PHP_URL_QUERY) ?? '');
            parse_str($q, $qp);
            if (!empty($qp['key']) && is_string($qp['key'])) {
                $keys[] = trim($qp['key']);
            }
        }
        $provider = strtolower(trim((string)($e['provider'] ?? 'openai-compatible')));
        $model = trim((string)($e['model'] ?? ''));
        $timeout = (float)($e['timeout'] ?? 15);
        $effort = isset($e['reasoning_effort']) && is_string($e['reasoning_effort']) ? strtolower(trim($e['reasoning_effort'])) : null;
        foreach ($keys as $k) {
            $effectiveUrl = $url !== '' ? $url : (str_starts_with($k, 'AQ.') || $provider === 'gemini'
                ? 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'
                : '');
            if ($effectiveUrl === '') {
                continue;
            }
            if (stripos($effectiveUrl, 'https://') === 0 && !$httpsOk) {
                continue;
            }
            $sig = $provider . '|' . $effectiveUrl . '|' . $k . '|' . $model;
            if (isset($seen[$sig])) {
                continue;
            }
            $seen[$sig] = true;
            $out[] = [
                'provider'         => $provider,
                'url'              => $effectiveUrl,
                'key'              => $k,
                'model'            => $model,
                'timeout'          => $timeout > 0 ? $timeout : 15.0,
                'reasoning_effort' => $effort,
            ];
        }
    }
    return $out;
}

function cloud_is_gemini_native(array $target): bool
{
    $provider = strtolower((string)($target['provider'] ?? ''));
    if ($provider === 'gemini') {
        return true;
    }
    if ($provider === 'openai' || $provider === 'openai-compatible') {
        $url = (string)($target['url'] ?? '');
        if (stripos($url, '/openai/') !== false || stripos($url, '/chat/completions') !== false) {
            return false;
        }
        if (str_starts_with((string)($target['key'] ?? ''), 'AQ.')) {
            return true;
        }
    }
    $url = (string)($target['url'] ?? '');
    if (stripos($url, ':generateContent') !== false || stripos($url, ':streamGenerateContent') !== false) {
        return true;
    }
    return stripos($url, '/openai/') === false
        && (stripos($url, 'aiplatform.googleapis.com') !== false || stripos($url, 'generativelanguage.googleapis.com/v1') !== false);
}

// Builds [mode, url, headers, body, model, host] for either native Gemini generateContent or OpenAI chat/completions.
function cloud_build_request(array $target, string $system, array $chatMessages, int $maxTokens, bool $wantJson): array
{
    $url = trim((string)($target['url'] ?? ''));
    $key = trim((string)($target['key'] ?? ''));
    $rawModel = trim((string)($target['model'] ?? ''));
    $effort = isset($target['reasoning_effort']) && is_string($target['reasoning_effort']) && $target['reasoning_effort'] !== ''
        ? strtolower($target['reasoning_effort'])
        : null;

    if (cloud_is_gemini_native($target)) {
        $model = (string)preg_replace('#^(?:publishers/google/models/|models/|google/)#i', '', $rawModel);
        if ($model === '' && preg_match('#/models/([^/:?]+):(?:stream)?generateContent#i', $url, $m)) {
            $model = rawurldecode($m[1]);
        }
        if ($model === '') {
            $model = 'gemini-3.5-flash-lite';
        }
        // Strip any ?key=... query parameter so credentials travel only in x-goog-api-key.
        $cleanUrl = (string)preg_replace('#([?&])key=[^&]*(&|$)#i', '$1', $url);
        $cleanUrl = rtrim($cleanUrl, '?&');
        $cleanUrl = str_ireplace(':streamGenerateContent', ':generateContent', $cleanUrl);

        if (stripos($cleanUrl, '{model}') !== false || stripos($cleanUrl, 'MODEL_ID') !== false) {
            $cleanUrl = str_ireplace(['{model}', 'MODEL_ID'], rawurlencode($model), $cleanUrl);
        } elseif (preg_match('#/models/[^/:?]+:generateContent#i', $cleanUrl)) {
            $cleanUrl = (string)preg_replace('#/models/[^/:?]+:generateContent#i', '/models/' . rawurlencode($model) . ':generateContent', $cleanUrl, 1);
        } elseif (stripos($cleanUrl, 'aiplatform.googleapis.com') !== false) {
            $cleanUrl = 'https://aiplatform.googleapis.com/v1/publishers/google/models/' . rawurlencode($model) . ':generateContent';
        } else {
            $cleanUrl = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent';
        }

        // Gemini generateContent requires user/model roles starting with user and alternating cleanly.
        $contents = [];
        foreach ($chatMessages as $m) {
            $gRole = ($m['role'] ?? '') === 'assistant' ? 'model' : 'user';
            $text = (string)($m['content'] ?? '');
            if ($text === '') {
                continue;
            }
            if ($contents === [] && $gRole === 'model') {
                $contents[] = ['role' => 'user', 'parts' => [['text' => '(Conversation context)']]] ;
            }
            $last = count($contents) - 1;
            if ($last >= 0 && $contents[$last]['role'] === $gRole) {
                $contents[$last]['parts'][] = ['text' => $text];
            } else {
                $contents[] = ['role' => $gRole, 'parts' => [['text' => $text]]];
            }
        }
        if ($contents === [] || $contents[count($contents) - 1]['role'] === 'model') {
            $contents[] = ['role' => 'user', 'parts' => [['text' => 'Continue.']]];
        }

        $outTokens = $maxTokens;
        $thinkingCfg = null;
        if (preg_match('/^gemini-([3-9])\b/i', $model, $gm) && stripos($model, '-image') === false) {
            $lvl = strtoupper($effort ?? 'low');
            if ((int)$gm[1] >= 4 && $lvl === 'MINIMAL') {
                $lvl = 'LOW';
            }
            if (!in_array($lvl, ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH', 'XHIGH'], true)) {
                $lvl = 'LOW';
            }
            $thinkingCfg = ['thinkingLevel' => $lvl];
            $outTokens = $maxTokens + 1024;
        } elseif (preg_match('/^gemini-2\.5-pro/i', $model)) {
            $thinkingCfg = ['thinkingBudget' => 256];
            $outTokens = $maxTokens + 512;
        } elseif (preg_match('/^gemini-2\.5\b/i', $model) && stripos($model, '-image') === false) {
            $thinkingCfg = ['thinkingBudget' => $effort === null || $effort === 'none' ? 0 : 256];
            $outTokens = $thinkingCfg['thinkingBudget'] > 0 ? $maxTokens + 512 : $maxTokens;
        }

        $genCfg = ['maxOutputTokens' => $outTokens];
        if ($wantJson) {
            $genCfg['responseMimeType'] = 'application/json';
        }
        if ($thinkingCfg !== null) {
            $genCfg['thinkingConfig'] = $thinkingCfg;
        }
        $payload = ['contents' => $contents, 'generationConfig' => $genCfg];
        if ($system !== '') {
            $payload['systemInstruction'] = ['parts' => [['text' => $system]]];
        }
        $host = (string)(parse_url($cleanUrl, PHP_URL_HOST) ?: 'gemini');
        return [
            'mode'    => 'gemini',
            'url'     => $cleanUrl,
            'headers' => ['Content-Type: application/json', 'x-goog-api-key: ' . $key],
            'body'    => (string)json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE),
            'model'   => $model,
            'host'    => $host,
        ];
    }

    $bareModel = (string)preg_replace('#^(?:models/|google/)#i', '', $rawModel);
    $isGemini = stripos($bareModel, 'gemini-') === 0 || stripos($url, 'googleapis.com') !== false;
    $messages = [];
    if ($system !== '') {
        $messages[] = ['role' => 'system', 'content' => $system];
    }
    if ($isGemini) {
        $norm = [];
        foreach ($chatMessages as $m) {
            $role = ($m['role'] ?? '') === 'assistant' ? 'assistant' : 'user';
            $text = (string)($m['content'] ?? '');
            if ($text === '') {
                continue;
            }
            if ($norm === [] && $role === 'assistant') {
                $norm[] = ['role' => 'user', 'content' => '(Conversation context)'];
            }
            $last = count($norm) - 1;
            if ($last >= 0 && $norm[$last]['role'] === $role) {
                $norm[$last]['content'] .= "\n" . $text;
            } else {
                $norm[] = ['role' => $role, 'content' => $text];
            }
        }
        $messages = array_merge($messages, $norm);
    } else {
        $messages = array_merge($messages, $chatMessages);
    }

    $outTokens = $maxTokens;
    $payload = [
        'model'    => $rawModel,
        'messages' => $messages,
    ];
    if ($isGemini && preg_match('/^gemini-[3-9]\b/i', $bareModel) && stripos($bareModel, '-image') === false) {
        $payload['reasoning_effort'] = $effort ?? 'low';
        $outTokens = $maxTokens + 1024;
    } elseif ($isGemini && preg_match('/^gemini-2\.5-pro/i', $bareModel)) {
        $payload['reasoning_effort'] = $effort ?? 'low';
        $outTokens = $maxTokens + 512;
    } elseif ($isGemini && preg_match('/^gemini-2\.5\b/i', $bareModel) && stripos($bareModel, '-image') === false) {
        $payload['reasoning_effort'] = $effort ?? 'none';
        $outTokens = $payload['reasoning_effort'] === 'none' ? $maxTokens : $maxTokens + 512;
    } elseif ($effort !== null) {
        $payload['reasoning_effort'] = $effort;
    }
    $payload['max_tokens'] = $outTokens;
    if ($wantJson) {
        $payload['response_format'] = ['type' => 'json_object'];
    }
    $host = (string)(parse_url($url, PHP_URL_HOST) ?: 'cloud');
    return [
        'mode'    => 'openai',
        'url'     => $url,
        'headers' => ['Content-Type: application/json', 'Authorization: Bearer ' . $key],
        'body'    => (string)json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE),
        'model'   => $rawModel,
        'host'    => $host,
    ];
}

// Extracts [text, model, finish, error] from either Gemini generateContent or OpenAI chat/completions JSON.
function cloud_parse_response(string $mode, string $rawBody, string $fallbackModel): array
{
    $d = json_decode($rawBody, true);
    if (!is_array($d)) {
        return ['text' => '', 'model' => $fallbackModel, 'finish' => 'invalid_json', 'error' => substr(trim($rawBody), 0, 240)];
    }
    $errNode = $d['error'] ?? ($d[0]['error'] ?? null);
    $error = '';
    if (is_array($errNode)) {
        $error = (string)($errNode['message'] ?? json_encode($errNode));
    } elseif (is_string($errNode)) {
        $error = $errNode;
    }

    if ($mode === 'gemini') {
        $parts = $d['candidates'][0]['content']['parts'] ?? null;
        $chunks = [];
        if (is_array($parts)) {
            foreach ($parts as $p) {
                if (is_array($p) && empty($p['thought']) && isset($p['text']) && is_string($p['text'])) {
                    $chunks[] = $p['text'];
                }
            }
        }
        $text = trim(implode('', $chunks));
        $model = !empty($d['modelVersion']) && is_string($d['modelVersion']) ? $d['modelVersion'] : $fallbackModel;
        $finish = (string)($d['candidates'][0]['finishReason'] ?? ($d['promptFeedback']['blockReason'] ?? 'empty'));
        return ['text' => $text, 'model' => $model, 'finish' => $finish, 'error' => $error];
    }

    $rawContent = $d['choices'][0]['message']['content'] ?? '';
    $text = '';
    if (is_string($rawContent)) {
        $text = trim($rawContent);
    } elseif (is_array($rawContent)) {
        $chunks = [];
        foreach ($rawContent as $item) {
            if (is_array($item) && isset($item['text']) && is_string($item['text'])) {
                $chunks[] = $item['text'];
            }
        }
        $text = trim(implode('', $chunks));
    }
    $model = !empty($d['model']) && is_string($d['model']) ? $d['model'] : $fallbackModel;
    $finish = (string)($d['choices'][0]['finish_reason'] ?? 'empty');
    return ['text' => $text, 'model' => $model, 'finish' => $finish, 'error' => $error];
}

function ollama_reachable(): bool
{
    $o = ollama_cfg();
    if (empty($o['enabled']) || $o['url'] === '') {
        return false;
    }
    $r = http_request('GET', rtrim((string)$o['url'], '/') . '/api/tags', [], null, 1.0);
    return $r !== null && $r[0] >= 200 && $r[0] < 300;
}

function cloud_usable(): bool
{
    return cloud_targets() !== [];
}
