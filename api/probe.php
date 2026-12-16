<?php
require __DIR__ . '/bootstrap.php';

require_method('GET', 'HEAD');

$driver = 'file';
try {
    $driver = store()->driver();
} catch (Throwable $e) {
    error_log('SF3AM probe storage: ' . $e->getMessage());
}

$ai = 'fallback';
$aiModel = null;
if (ollama_reachable()) {
    $ai = 'ollama';
    $aiModel = (string)ollama_cfg()['model'];
} elseif (cloud_usable()) {
    $ai = 'cloud';
    $first = cloud_targets()[0] ?? cloud_cfg();
    $aiModel = (string)($first['model'] ?? '');
}

json_out([
    'ok'      => true,
    'php'     => true,
    'version' => PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION,
    'driver'  => $driver,
    'session' => 'php',
    'ai'      => $ai,
    'aiModel' => $aiModel !== '' ? $aiModel : null,
]);
