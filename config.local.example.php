<?php
// Copy to config.local.php (git-ignored) and keep only what you want to override.
// Values are merged over config.php with array_replace_recursive().

return [
    // --- Production MySQL / MariaDB instead of local SQLite ---
    // 'db' => [
    //     'driver'  => 'mysql',
    //     'host'    => 'localhost',
    //     'port'    => 3306,
    //     'name'    => 'sf3am',
    //     'user'    => 'sf3am_user',
    //     'pass'    => 'change-me',
    //     'charset' => 'utf8mb4',
    // ],

    // --- Move local storage elsewhere (ideally outside the web root) ---
    // 'store_dir'   => '/home/me/sf3am_data',
    // 'session_dir' => '/home/me/sf3am_sessions',

    // --- AI tiers: Ollama -> cloud -> deterministic client fallback ---
    // 'ai' => [
    //     'ollama' => ['enabled' => false],
    //     'cloud'  => [
    //         'enabled' => true,
    //         'url'     => 'https://api.openai.com/v1/chat/completions', // any OpenAI-compatible endpoint
    //         'key'     => 'sk-...',
    //         'model'   => 'gpt-4o-mini',
    //     ],
    // ],
];
