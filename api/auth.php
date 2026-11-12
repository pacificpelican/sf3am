<?php
require __DIR__ . '/bootstrap.php';

require_method('POST', 'GET');

$body = $_SERVER['REQUEST_METHOD'] === 'POST' ? read_json_body(8192) : [];
$action = (string)($body['action'] ?? 'me');
$username = isset($body['username']) && is_string($body['username']) ? trim($body['username']) : '';
$password = isset($body['password']) && is_string($body['password']) ? $body['password'] : '';

if (!start_session_with_fallback()) {
    json_fail('Session unavailable', 500);
}

$store = store();

function auth_ok(?string $username, array $extra = []): never
{
    json_out(['ok' => true, 'loggedIn' => $username !== null, 'username' => $username] + $extra);
}

// Throttle repeated failures: slows down brute force from one session and one IP.
function failure_delay(): void
{
    $_SESSION['fails'] = (int)($_SESSION['fails'] ?? 0) + 1;
    $ipFails = rate_hit('authfail:' . client_ip(), 300);
    usleep(min(1500000, 150000 * max($_SESSION['fails'], $ipFails)));
}

function end_session(): void
{
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', ['expires' => time() - 42000, 'path' => $p['path'], 'secure' => $p['secure'], 'httponly' => true, 'samesite' => 'Lax']);
    }
    session_destroy();
}

function login_session(int $uid): void
{
    session_regenerate_id(true);
    $_SESSION = ['uid' => $uid];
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

function current_user(Store $store): ?array
{
    $uid = (int)($_SESSION['uid'] ?? 0);
    return $uid > 0 ? $store->findUserById($uid) : null;
}

switch ($action) {
    case 'me':
        $u = current_user($store);
        auth_ok($u ? $u['username'] : null);

    case 'register':
        if (rate_hit('register:' . client_ip(), 3600) > 20) {
            json_fail('Too many registrations, try again later', 429);
        }
        if ($err = validate_credentials($username, $password)) {
            json_fail($err, 400);
        }
        try {
            $uid = $store->createUser($username, password_hash($password, PASSWORD_DEFAULT));
        } catch (DuplicateUser $e) {
            json_fail('Username already taken', 409);
        }
        login_session($uid);
        auth_ok($username);

    case 'login':
        if (rate_hit('login:' . client_ip(), 300) > 30) {
            usleep(1000000);
            json_fail('Too many attempts, try again later', 429);
        }
        $u = $username !== '' ? $store->findUserByName($username) : null;
        // Always run a hash check so timing doesn't reveal whether the user exists.
        $hash = $u['pass_hash'] ?? '$2y$12$WhhrpAjZi.4wASfxvcMFH.iuhmUPWYRBoH7z4gNlpQsIae0dm8c3W';
        if (!password_verify($password, $hash) || !$u) {
            failure_delay();
            json_fail('Invalid username or password', 401);
        }
        login_session((int)$u['id']);
        auth_ok($u['username']);

    case 'logout':
        end_session();
        auth_ok(null);

    case 'delete':
        $u = current_user($store);
        if (!$u) {
            json_fail('Not logged in', 401);
        }
        if ($password === '' || !password_verify($password, $u['pass_hash'])) {
            failure_delay();
            json_fail('Password incorrect', 403);
        }
        $store->deleteUser((int)$u['id']);
        end_session();
        auth_ok(null, ['deleted' => true]);

    default:
        json_fail('Unknown action', 400);
}
