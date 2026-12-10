<?php
require __DIR__ . '/bootstrap.php';

// Saves include gallery art, photos, and illustrated weekly menus.
const SAVE_MAX_BYTES = 8 * 1024 * 1024;

require_method('POST');

// Raw body may carry JSON escapes/whitespace, so allow modest headroom; the state itself is checked below.
$body = read_json_body(SAVE_MAX_BYTES + 4096, false);
$action = is_object($body) && isset($body->action) && is_string($body->action) ? $body->action : '';

if (!start_session_with_fallback()) {
    json_fail('Session unavailable', 500);
}
$uid = (int)($_SESSION['uid'] ?? 0);
$store = store();
if ($uid <= 0 || !$store->findUserById($uid)) {
    json_fail('Not logged in', 401);
}
session_write_close();

if ($action === 'save') {
    $state = $body->state ?? null;
    if (!is_object($state)) {
        json_fail('state must be a JSON object', 400);
    }
    $json = json_encode($state, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        json_fail('state could not be encoded', 400);
    }
    if (strlen($json) > SAVE_MAX_BYTES) {
        json_fail('Save too large (8 MiB limit)', 413);
    }
    $now = time();
    $store->putSave($uid, $json, $now);
    json_out(['ok' => true, 'updated' => $now]);
}

if ($action === 'load') {
    $row = $store->getSave($uid);
    if (!$row) {
        json_out(['ok' => true, 'state' => null, 'updated' => null]);
    }
    json_out(['ok' => true, 'state' => json_decode($row['state_json']), 'updated' => $row['updated_at']]);
}

json_fail('Unknown action', 400);
