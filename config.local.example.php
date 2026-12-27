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
    // 'debug_token' => '', // set a >= 16-char secret temporarily to enable api/debug.php

    // --- AI tiers: Ollama -> cloud -> deterministic client fallback ---
    // 'ai' => [
    //     'ollama' => ['enabled' => false],
    //     'cloud'  => [
    //         'enabled' => true,
    //         // Option A: OpenAI or any OpenAI-compatible endpoint (including Google AI Studio AIza... keys):
    //         'url'     => 'https://api.openai.com/v1/chat/completions',
    //         'key'     => 'sk-...', // or 'keys' => ['key-1', 'key-2'] for automatic failover
    //         'model'   => 'gpt-4o-mini',
    //         // Option B: Google Gemini native :generateContent (AI Studio AIza.../AQ.... keys; ~5x faster than /openai/ wrapper):
    //         // 'provider'  => 'gemini',
    //         // 'url'       => 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
    //         // 'keys'      => ['AQ....'],
    //         // 'model'     => 'gemini-3.5-flash-lite',
    //         // 'fallbacks' => [['model' => 'gemini-3.1-flash-lite']],
    //     ],
    //     // Generous defaults; server AI requests require a PHP session.
    //     'limits' => ['per_ip_minute' => 120, 'per_guest_day' => 300, 'per_user_day' => 1000],
    // ],
];
