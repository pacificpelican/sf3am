<?php
// throwaway test helper (module group C): saves a posted base64 jpeg
$d = file_get_contents('php://input');
$n = isset($_GET['n']) ? preg_replace('/\W/', '', $_GET['n']) : '';
file_put_contents(__DIR__ . '/_c_shot' . $n . '.jpg', base64_decode($d));
echo 'ok';
