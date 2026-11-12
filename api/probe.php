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
if (ollama_reachable()) {
    $ai = 'ollama';
} elseif (cloud_usable()) {
    $ai = 'cloud';
}

json_out([
    'ok'      => true,
    'php'     => true,
    'version' => PHP_VERSION,
    'driver'  => $driver,
    'session' => 'php',
    'ai'      => $ai,
]);
