<?php
// SF3AM backend configuration. Defaults live here; put deployment-specific
// overrides (credentials, API keys) in config.local.php, which is git-ignored.
// Relative paths are resolved against the project root (the folder holding this file).

$defaults = [
    'db' => [
        // 'sqlite' (default, zero-config), 'mysql' (MySQL/MariaDB) or 'file' (JSON flat file).
        // sqlite/mysql fall back to the flat file automatically when the PDO driver is unavailable.
        'driver'  => 'sqlite',
        'path'    => 'data_store/sf3am.sqlite', // sqlite only
        'host'    => 'localhost',               // mysql only from here down
        'port'    => 3306,
        'name'    => 'sf3am',
        'user'    => '',
        'pass'    => '',
        'charset' => 'utf8mb4',
    ],
    // Writable, non-public folder for the flat-file store, rate-limit counters and logs.
    'store_dir' => 'data_store',
    // Optional preferred PHP session directory (ideally above the web root). Empty = auto.
    'session_dir' => '',
    // Optional secret token (>= 16 chars) enabling api/debug.php diagnostics. Empty = disabled (404).
    'debug_token' => '',
    'ai' => [
        'ollama' => [
            'enabled' => true,
            'url'     => 'http://localhost:11434',
            'model'   => 'llama3.2',
            'timeout' => 8,
        ],
        'cloud' => [
            'enabled'  => false,
            'provider' => 'openai-compatible',
            'url'      => 'https://api.openai.com/v1/chat/completions',
            'key'      => '',
            'model'    => 'gpt-4o-mini',
            'timeout'  => 15,
        ],
        // Server AI requires a PHP session. Generous caps stop automated abuse
        // without interfering with normal guest or account play.
        'limits' => [
            'per_ip_minute' => 120,
            'per_guest_day' => 300,
            'per_user_day'  => 1000,
        ],
    ],
];

$local = __DIR__ . DIRECTORY_SEPARATOR . 'config.local.php';
if (is_file($local)) {
    $overrides = include $local;
    if (is_array($overrides)) {
        $defaults = array_replace_recursive($defaults, $overrides);
    }
}

return $defaults;
