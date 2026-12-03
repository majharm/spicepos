<?php
@set_time_limit(180);
@ini_set("memory_limit", "256M");
@ini_set("display_errors", "0");
header("Access-Control-Allow-Credentials: true");
if (!empty($_SERVER["HTTP_ORIGIN"])) {
  header("Access-Control-Allow-Origin: " . $_SERVER["HTTP_ORIGIN"]);
}
if (($_SERVER["REQUEST_METHOD"] ?? "") === "OPTIONS") {
  http_response_code(204);
  exit;
}

$path = $_GET["p"] ?? $_GET["path"] ?? ($_SERVER["HTTP_X_POS_PATH"] ?? "health");
$path = preg_replace("#^/+#", "", (string) $path);
$path = preg_replace("#^api/#", "", $path);
$path = rtrim($path, "/");
if ($path === "" || !preg_match("#^[A-Za-z0-9][A-Za-z0-9/_-]*$#", $path)) {
  http_response_code(400);
  header("Content-Type: application/json; charset=utf-8");
  echo json_encode(["error" => "Bad API path"]);
  exit;
}

$q = $_GET;
unset($q["p"], $q["path"]);
$qs = http_build_query($q);
$method = $_SERVER["REQUEST_METHOD"] ?? "GET";
$body = file_get_contents("php://input");
$cookie = $_SERVER["HTTP_COOKIE"] ?? "";

if ($path === "health" && $method === "GET") {
  require __DIR__ . "/api/health/index.php";
  exit;
}

if ($path === "cron" || $path === "cron/automation") {
  require __DIR__ . "/api/cron/index.php";
  exit;
}

pos_arm_background_cron();

function pos_arm_background_cron() {
  static $armed = false;
  if ($armed) return;
  $armed = true;
  $root = __DIR__;
  require_once $root . "/pos-cron-lock.php";
  if (!pos_cron_claim($root, 300)) return;
  register_shutdown_function(function () use ($root) {
    if (function_exists("fastcgi_finish_request")) @fastcgi_finish_request();
    @set_time_limit(40);
    try {
      if (!function_exists("pos_db")) require_once $root . "/pos-php-core.php";
      require_once $root . "/pos-automation.php";
      if (function_exists("pos_cron_run")) pos_cron_run();
    } catch (Throwable $e) {
      error_log("cron kick: " . $e->getMessage());
    }
  });
}

function pos_send_result($status, $contentType, $setCookies, $body) {
  http_response_code($status > 0 ? $status : 502);
  header("Content-Type: " . ($contentType ?: "application/json; charset=utf-8"));
  foreach ($setCookies as $c) header("Set-Cookie: " . $c, false);
  echo $body;
}

function pos_parse_http($raw, $headerSize, $fallbackStatus) {
  $headerBlob = substr($raw, 0, $headerSize);
  $respBody = substr($raw, $headerSize);
  $contentType = "";
  $setCookies = [];
  foreach (preg_split("/\r\n|\n|\r/", $headerBlob) as $line) {
    if (stripos($line, "Content-Type:") === 0) $contentType = trim(substr($line, 13));
    if (stripos($line, "Set-Cookie:") === 0) $setCookies[] = trim(substr($line, 11));
  }
  return [$fallbackStatus, $contentType, $setCookies, $respBody];
}

function pos_looks_json($body) {
  $t = ltrim((string) $body);
  return $t !== "" && ($t[0] === "{" || $t[0] === "[");
}

function pos_port_cache_file() {
  return rtrim((string) ($_SERVER["DOCUMENT_ROOT"] ?? __DIR__), "/") . "/pos-api-port.cache";
}

function pos_cached_port() {
  $p = (int) trim((string) @file_get_contents(pos_port_cache_file()));
  return ($p > 0 && $p < 65536) ? $p : 0;
}

function pos_remember_port($port) {
  $p = (int) $port;
  if ($p > 0 && $p < 65536) @file_put_contents(pos_port_cache_file(), (string) $p);
}

function pos_is_mutating($method) {
  $m = strtoupper((string) $method);
  return $m !== "GET" && $m !== "HEAD" && $m !== "OPTIONS";
}

function pos_node_down_file() {
  return rtrim((string) ($_SERVER["DOCUMENT_ROOT"] ?? __DIR__), "/") . "/pos-api-node-down.cache";
}

function pos_node_down_fresh($ttl = 90) {
  $t = (int) trim((string) @file_get_contents(pos_node_down_file()));
  return $t > 0 && (time() - $t) < $ttl;
}

function pos_mark_node_down() {
  @file_put_contents(pos_node_down_file(), (string) time());
}

function pos_clear_node_down() {
  $f = pos_node_down_file();
  if (is_file($f)) @unlink($f);
}

function pos_is_login_fast_path($path, $method) {
  $p = strtolower((string) $path);
  $m = strtoupper((string) $method);
  if ($m === "GET" && ($p === "health" || $p === "login-page" || strpos($p, "login-page/") === 0)) return true;
  if ($m === "POST" && ($p === "auth/login" || $p === "auth/master-login" || $p === "auth/signup")) return true;
  return false;
}

function pos_is_growth_path($path) {
  $p = strtolower((string) $path);
  return $p === "growth" || strpos($p, "growth/") === 0;
}

function pos_is_jarvis_path($path) {
  $p = strtolower((string) $path);
  return $p === "jarvis" || strpos($p, "jarvis/") === 0;
}

function pos_is_jarvis_google_path($path) {
  $p = strtolower((string) $path);
  return $p === "jarvis-google" || strpos($p, "jarvis-google/") === 0;
}

function pos_is_automation_path($path) {
  $p = strtolower((string) $path);
  return $p === "automation/settings" || $p === "master/automation" || strpos($p, "master/automation/") === 0;
}

function pos_curl($url, $method, $body, $cookie, $hostHeader = "", &$dispatched = null, $timeoutSec = 5, $connectMs = 250) {
  if (!function_exists("curl_init")) return null;
  $ch = curl_init($url);
  $headers = ["Accept: application/json"];
  if ($hostHeader) $headers[] = "Host: " . $hostHeader;
  if ($cookie) $headers[] = "Cookie: " . $cookie;
  if ($body !== false && $body !== "") {
    $headers[] = "Content-Type: application/json";
    curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
  }
  $timeout = ((int) $timeoutSec) > 0 ? (int) $timeoutSec : 5;
  $connect = ((int) $connectMs) > 0 ? (int) $connectMs : 250;
  $opts = [
    CURLOPT_CUSTOMREQUEST => $method,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HEADER => true,
    CURLOPT_CONNECTTIMEOUT => 1,
    CURLOPT_TIMEOUT => $timeout,
    CURLOPT_HTTPHEADER => $headers,
  ];
  if (defined("CURLOPT_CONNECTTIMEOUT_MS")) $opts[CURLOPT_CONNECTTIMEOUT_MS] = $connect;
  curl_setopt_array($ch, $opts);
  $raw = curl_exec($ch);
  $errno = curl_errno($ch);
  $headerSize = (int) curl_getinfo($ch, CURLINFO_HEADER_SIZE);
  $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
  $total = (float) curl_getinfo($ch, CURLINFO_TOTAL_TIME);
  // Timeout after connect, or a dropped HTTP reply, means Node may already have saved.
  if ($status > 0 || $errno === 52 || $errno === 56 || ($errno === 28 && $total >= 1.0)) {
    $dispatched = true;
  }
  if ($raw === false) return null;
  return pos_parse_http($raw, $headerSize, $status);
}

function pos_collect_files() {
  $doc = rtrim((string) ($_SERVER["DOCUMENT_ROOT"] ?? __DIR__), "/");
  $home = (string) (getenv("HOME") ?: "");
  $out = [];
  $add = function ($p) use (&$out) {
    if ($p && is_file($p)) $out[$p] = $p;
  };
  foreach ([$doc, __DIR__, dirname(__DIR__), getcwd(), dirname($doc)] as $dir) {
    if (!$dir) continue;
    $add($dir . "/pos-node.json");
    $add($dir . "/pos-bridge.json");
    $add($dir . "/pos-port.txt");
    $add($dir . "/.env");
  }
  if ($home) {
    foreach (glob($home . "/domains/*/public_html/pos-bridge.json") ?: [] as $f) $add($f);
    foreach (glob($home . "/domains/*/public_html/pos-node.json") ?: [] as $f) $add($f);
    foreach (glob($home . "/domains/*/public_html/.env") ?: [] as $f) $add($f);
    foreach (glob($home . "/domains/*/public_html/pos-port.txt") ?: [] as $f) $add($f);
  }
  return array_values($out);
}

function pos_ports_from_file($file) {
  $ports = [];
  $raw = (string) @file_get_contents($file);
  $base = basename($file);
  if ($base === "pos-port.txt") {
    $ports[] = (int) trim($raw);
    return $ports;
  }
  if (substr($base, -5) === ".json") {
    $cfg = json_decode($raw, true);
    if (!empty($cfg["port"])) $ports[] = (int) $cfg["port"];
    return $ports;
  }
  foreach (preg_split("/\r\n|\n|\r/", $raw) as $line) {
    $line = trim($line);
    if ($line === "" || $line[0] === "#") continue;
    if (preg_match("/^(?:PORT|POS_BRIDGE_PORT|NODE_PORT)\\s*=\\s*(\\d+)/i", $line, $m)) {
      $ports[] = (int) $m[1];
    }
  }
  return $ports;
}

function pos_read_ports() {
  $ports = [];
  $cached = pos_cached_port();
  if ($cached) $ports[] = $cached;
  foreach (pos_collect_files() as $file) {
    foreach (pos_ports_from_file($file) as $p) $ports[] = $p;
  }
  foreach ([getenv("PORT"), getenv("POS_BRIDGE_PORT"), getenv("NODE_PORT"), 3000, 3001, 5000, 5173, 8000, 8080, 8081, 4173, 38473, 10000, 12000, 16000] as $p) {
    $ports[] = (int) $p;
  }
  $out = [];
  foreach ($ports as $p) {
    if ($p > 0 && $p < 65536) $out[$p] = $p;
  }
  return array_values($out);
}

function pos_offer_profit_retry($suffix, $got) {
  if (strpos((string) $suffix, "offer-profit") === false) return false;
  $status = (int) ($got[0] ?? 0);
  return $status === 404 || $status >= 500;
}

function pos_try_proxy($suffix, $method, $body, $cookie, &$dispatched = null) {
  $mutating = pos_is_mutating($method);
  foreach (pos_read_ports() as $port) {
    $sent = false;
    $timeout = strpos($suffix, "offer-profit") !== false ? 20 : 5;
    $got = pos_curl("http://127.0.0.1:" . $port . "/api/" . $suffix, $method, $body, $cookie, "", $sent, $timeout);
    if ($sent) $dispatched = true;
    if ($got && pos_looks_json($got[3])) {
      if (!pos_offer_profit_retry($suffix, $got)) pos_remember_port($port);
      return $got;
    }
    if ($mutating && $sent) return $got;
  }
  return null;
}

function pos_which_node() {
  foreach (["/opt/alt/alt-nodejs22/root/usr/bin/node", "/opt/alt/alt-nodejs20/root/usr/bin/node", "/opt/alt/alt-nodejs18/root/usr/bin/node", "/usr/bin/node", "/usr/local/bin/node"] as $p) {
    if (is_executable($p)) return $p;
  }
  if (!function_exists("shell_exec")) return "";
  foreach (["node", "nodejs"] as $bin) {
    $p = trim((string) @shell_exec("command -v " . escapeshellarg($bin) . " 2>/dev/null"));
    if ($p !== "" && is_executable($p)) return $p;
  }
  return "";
}

function pos_try_start_node() {
  $root = rtrim((string) ($_SERVER["DOCUMENT_ROOT"] ?? __DIR__), "/");
  if (!is_file($root . "/server.js")) return "missing server.js";
  $lock = $root . "/pos-node.startlock";
  if (is_file($lock) && filemtime($lock) > time() - 20) return "start already attempted";
  @touch($lock);
  $node = pos_which_node();
  if ($node === "") return "node binary not found";
  if (!function_exists("exec") && !function_exists("shell_exec")) return "PHP exec is disabled";
  $port = 38473;
  $log = $root . "/pos-node.log";
  $cmd = "cd " . escapeshellarg($root) . " && HOST=127.0.0.1 PORT=" . $port . " nohup " . escapeshellarg($node) . " server.js >> " . escapeshellarg($log) . " 2>&1 & echo \$!";
  $pid = "";
  if (function_exists("exec")) {
    $out = [];
    @exec($cmd, $out);
    $pid = trim((string) ($out[0] ?? ""));
  } else {
    $pid = trim((string) @shell_exec($cmd));
  }
  @file_put_contents($root . "/pos-node.json", json_encode(["host" => "127.0.0.1", "port" => $port]));
  usleep(1500000);
  return $pid !== "" ? "started pid " . $pid : "start command ran";
}

$suffix = $path . ($qs !== "" ? "?" . $qs : "");
$mutating = pos_is_mutating($method);
$fastLogin = pos_is_login_fast_path($path, $method);
$dispatched = false;
$got = null;
$start = "skipped";
$canExec = function_exists("exec") || function_exists("shell_exec");

if ($fastLogin) {
  $start = "skipped login fast-path";
  if (!pos_node_down_fresh()) {
    $cached = pos_cached_port();
    if ($cached) {
      $sent = false;
      $got = pos_curl("http://127.0.0.1:" . $cached . "/api/" . $suffix, $method, $body, $cookie, "", $sent, 1, 150);
      if ($sent) $dispatched = true;
      if ($got && pos_looks_json($got[3])) {
        pos_remember_port($cached);
        pos_clear_node_down();
        pos_send_result($got[0], $got[1], $got[2], $got[3]);
        exit;
      }
      if ($mutating && $sent) {
        http_response_code(($got && !empty($got[0])) ? (int) $got[0] : 504);
        header("Content-Type: application/json; charset=utf-8");
        echo json_encode([
          "error" => "POS Node took the save but did not reply. Refresh the catalog before saving again.",
          "php" => true,
        ]);
        exit;
      }
    }
    pos_mark_node_down();
  }
} elseif (pos_is_growth_path($path)) {
  $start = "skipped growth fast-path";
} elseif (pos_is_jarvis_path($path)) {
  $start = "skipped jarvis fast-path";
} elseif (pos_is_jarvis_google_path($path)) {
  $start = "skipped jarvis google fast-path";
} elseif (pos_is_automation_path($path)) {
  $start = "skipped automation fast-path";
} elseif (!pos_node_down_fresh()) {
  $got = pos_try_proxy($suffix, $method, $body, $cookie, $dispatched);
  if ($got && pos_looks_json($got[3]) && !pos_offer_profit_retry($suffix, $got)) {
    pos_clear_node_down();
    pos_send_result($got[0], $got[1], $got[2], $got[3]);
    exit;
  }
  if ($mutating && $dispatched) {
    http_response_code(($got && !empty($got[0])) ? (int) $got[0] : 504);
    header("Content-Type: application/json; charset=utf-8");
    echo json_encode([
      "error" => "POS Node took the save but did not reply. Refresh the catalog before saving again.",
      "php" => true,
    ]);
    exit;
  }

  $offerFallback = is_array($got) && pos_offer_profit_retry($suffix, $got);
  if (!$offerFallback && !$mutating && $canExec) {
    $start = pos_try_start_node();
    $sent = false;
    $got = pos_curl("http://127.0.0.1:38473/api/" . $suffix, $method, $body, $cookie, "", $sent, strpos($suffix, "offer-profit") !== false ? 20 : 5);
    if ($got && pos_looks_json($got[3]) && !pos_offer_profit_retry($suffix, $got)) {
      pos_remember_port(38473);
      pos_clear_node_down();
      pos_send_result($got[0], $got[1], $got[2], $got[3]);
      exit;
    }
    $got = pos_try_proxy($suffix, $method, $body, $cookie);
    if ($got && pos_looks_json($got[3]) && !pos_offer_profit_retry($suffix, $got)) {
      pos_clear_node_down();
      pos_send_result($got[0], $got[1], $got[2], $got[3]);
      exit;
    }
  } elseif ($offerFallback) {
    $start = "offer-profit php";
  } elseif (!$canExec) {
    $start = "PHP exec is disabled";
  } else {
    $start = "skipped mutating";
  }
  if (!$offerFallback) pos_mark_node_down();
} else {
  $start = "skipped node-down";
}

$hint = "";
$logFile = rtrim((string) ($_SERVER["DOCUMENT_ROOT"] ?? __DIR__), "/") . "/pos-node.log";
if (is_file($logFile)) {
  $tail = trim((string) substr((string) @file_get_contents($logFile), -400));
  $tail = preg_replace("/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/", "[email]", $tail);
  $tail = preg_replace("/password\\s*[=:]\\s*\\S+/i", "password=***", $tail);
  if ($tail !== "") $hint = $tail;
}

$coreFile = __DIR__ . "/pos-php-core.php";
if (!is_file($coreFile)) {
  http_response_code(503);
  header("Content-Type: application/json; charset=utf-8");
  echo json_encode(["error" => "pos-php-core.php missing on server", "php" => true]);
  exit;
}
$coreSrc = (string) @file_get_contents($coreFile);
if (!preg_match('/function\s+pos_send\s*\(/', $coreSrc)) {
  http_response_code(503);
  header("Content-Type: application/json; charset=utf-8");
  echo json_encode([
    "error" => "pos-php-core.php on server is broken. Re-upload pos-php-core.php from the latest deploy bundle.",
    "php" => true,
    "health" => "/api/health/",
  ]);
  exit;
}

require_once $coreFile;
register_shutdown_function(function () {
  $e = error_get_last();
  if (!$e || !in_array($e["type"], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) return;
  if (headers_sent()) return;
  http_response_code(500);
  header("Content-Type: application/json; charset=utf-8");
  $msg = trim((string) preg_replace("/\s+/", " ", (string) ($e["message"] ?? "")));
  echo json_encode(["error" => $msg !== "" ? $msg : "PHP stopped while answering", "php" => true]);
});
try {
  pos_php_dispatch($path, $method, $body);
} catch (Throwable $e) {
  http_response_code(503);
  header("Content-Type: application/json; charset=utf-8");
  echo json_encode([
    "error" => $e->getMessage(),
    "php" => true,
    "nodeStart" => $start,
    "log" => $hint,
  ]);
}
