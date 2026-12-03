<?php
require_once __DIR__ . "/pos-php-scrypt.php";

function pos_env($key, $default = "") {
  foreach ([getenv($key), $_ENV[$key] ?? null, $_SERVER[$key] ?? null] as $v) {
    if ($v !== false && $v !== null && $v !== "") return (string) $v;
  }
  return $default;
}

function pos_set_env($key, $value) {
  $key = trim((string) $key);
  if ($key === "" || $value === null) return;
  $value = (string) $value;
  if (pos_env($key) !== "") return;
  putenv($key . "=" . $value);
  $_ENV[$key] = $value;
}

function pos_parse_env_text($raw) {
  foreach (preg_split("/\r\n|\n|\r/", (string) $raw) as $line) {
    $line = trim($line);
    if ($line === "" || $line[0] === "#") continue;
    if (stripos($line, "export ") === 0) $line = trim(substr($line, 7));
    if (strpos($line, "=") === false) continue;
    [$k, $v] = explode("=", $line, 2);
    $k = trim($k);
    $v = trim($v);
    if ($v !== "" && (($v[0] === '"' && substr($v, -1) === '"') || ($v[0] === "'" && substr($v, -1) === "'"))) {
      $v = substr($v, 1, -1);
    }
    pos_set_env($k, $v);
  }
}

function pos_config_roots() {
  $out = [];
  $add = function ($p) use (&$out) {
    $p = rtrim(str_replace("\\", "/", (string) $p), "/");
    if ($p !== "" && is_dir($p)) $out[$p] = $p;
  };
  $add(__DIR__);
  $add($_SERVER["DOCUMENT_ROOT"] ?? "");
  if (!empty($_SERVER["SCRIPT_FILENAME"])) $add(dirname($_SERVER["SCRIPT_FILENAME"]));
  $add(getcwd());
  $home = (string) (getenv("HOME") ?: ($_SERVER["HOME"] ?? ""));
  $add($home);
  $add($home . "/public_html");
  if ($home) {
    foreach (glob($home . "/domains/*/public_html") ?: [] as $d) $add($d);
  }
  return array_values($out);
}

function pos_apply_db_map($map) {
  if (!is_array($map)) return;
  foreach ($map as $k => $v) pos_set_env($k, $v);
}

function pos_include_db_php($file) {
  if (!is_file($file) || !is_readable($file)) return;
  $map = null;
  try {
    $map = include $file;
  } catch (Throwable $e) {
    $map = null;
  }
  if (is_array($map)) {
    pos_apply_db_map($map);
    return;
  }
  pos_parse_env_text((string) @file_get_contents($file));
}

function pos_load_dotenv($force = false) {
  static $done = false;
  if ($done && !$force) return;
  $done = true;
  $roots = pos_config_roots();
  foreach ($roots as $root) {
    pos_include_db_php($root . "/pos-db.php");
    foreach (["/.env", "/pos.env", "/pos-db.json"] as $rel) {
      $file = $root . $rel;
      if (!is_file($file) || !is_readable($file)) continue;
      if (substr($file, -5) === ".json") {
        $j = json_decode((string) @file_get_contents($file), true);
        pos_apply_db_map(is_array($j) ? $j : []);
      } else {
        pos_parse_env_text((string) @file_get_contents($file));
      }
    }
    pos_include_db_php($root . "/pos-smtp.php");
  }
}

function pos_write_dir() {
  foreach (pos_config_roots() as $root) {
    if (is_writable($root)) return $root;
  }
  return __DIR__;
}

function pos_mysql_configured($c) {
  return ($c["name"] ?? "") !== "" && ($c["user"] ?? "") !== "";
}

function pos_setup_payload($error) {
  return [
    "error" => $error,
    "php" => true,
    "setup" => "/setup.html",
    "hint" => "Open /setup.html on this domain, enter localhost plus the MySQL name, user and password from hPanel → Databases, then Save.",
  ];
}

function pos_db_cfg() {
  pos_load_dotenv();
  $url = pos_env("DATABASE_URL", pos_env("MYSQL_URL"));
  $cfg = [
    "host" => pos_env("DB_HOST", pos_env("MYSQL_HOST", "localhost")),
    "port" => (int) pos_env("DB_PORT", pos_env("MYSQL_PORT", "3306")),
    "name" => pos_env("DB_NAME", pos_env("MYSQL_DATABASE", pos_env("MYSQL_DB"))),
    "user" => pos_env("DB_USER", pos_env("MYSQL_USER")),
    "pass" => pos_env("DB_PASSWORD", pos_env("DB_PASS", pos_env("MYSQL_PASSWORD"))),
  ];
  if ($url && preg_match("#^mysql://#i", $url)) {
    $p = parse_url($url);
    if (!empty($p["host"])) $cfg["host"] = $p["host"];
    if (!empty($p["port"])) $cfg["port"] = (int) $p["port"];
    if (!empty($p["user"])) $cfg["user"] = urldecode($p["user"]);
    if (isset($p["pass"])) $cfg["pass"] = urldecode($p["pass"]);
    $cfg["name"] = ltrim((string) ($p["path"] ?? ""), "/");
  }
  if ($cfg["host"] === "" || $cfg["host"] === "127.0.0.1") $cfg["host"] = "localhost";
  return $cfg;
}

function pos_shop_timezone() {
  return pos_env("POS_TIMEZONE", "Asia/Kolkata");
}

require_once __DIR__ . "/pos-mail.php";
if (is_file(__DIR__ . "/pos-alerts.php")) require_once __DIR__ . "/pos-alerts.php";
if (is_file(__DIR__ . "/pos-admin-security.php")) require_once __DIR__ . "/pos-admin-security.php";
if (is_file(__DIR__ . "/pos-owner-otp.php")) require_once __DIR__ . "/pos-owner-otp.php";
if (is_file(__DIR__ . "/pos-invoice-whatsapp.php")) require_once __DIR__ . "/pos-invoice-whatsapp.php";

function pos_shop_tz_offset() {
  return pos_env("POS_TZ_OFFSET", "+05:30");
}

function pos_shop_today() {
  $zone = pos_shop_timezone();
  try {
    return (new DateTime("now", new DateTimeZone($zone)))->format("Y-m-d");
  } catch (Exception $e) {
    return (new DateTime("now", new DateTimeZone("Asia/Kolkata")))->format("Y-m-d");
  }
}

function pos_ymd($value) {
  $s = trim((string) $value);
  if (preg_match("/^(\d{4}-\d{2}-\d{2})/", $s, $m)) return $m[1];
  return "";
}

function pos_normalize_range($from, $to, $today = "") {
  $day = pos_ymd($today) ?: pos_shop_today();
  $start = pos_ymd($from) ?: $day;
  $end = pos_ymd($to) ?: $start;
  if ($start > $end) {
    $swap = $start;
    $start = $end;
    $end = $swap;
  }
  return [$start, $end];
}

function pos_timezone_options() {
  return [
    ["Asia/Kolkata", "India (IST, UTC+5:30)", "+05:30"],
    ["Asia/Dubai", "UAE (UTC+4)", "+04:00"],
    ["Asia/Singapore", "Singapore (UTC+8)", "+08:00"],
    ["Asia/Colombo", "Sri Lanka (UTC+5:30)", "+05:30"],
    ["Asia/Kathmandu", "Nepal (UTC+5:45)", "+05:45"],
    ["UTC", "UTC", "+00:00"],
  ];
}

function pos_tz_offset_for($timezone) {
  foreach (pos_timezone_options() as $row) {
    if ($row[0] === $timezone) return $row[2];
  }
  return pos_shop_tz_offset();
}

function pos_normalize_timezone($timezone) {
  $id = trim((string) $timezone);
  foreach (pos_timezone_options() as $row) {
    if ($row[0] === $id) return $id;
  }
  return pos_shop_timezone();
}

function pos_company_timezone($company = []) {
  $tz = !empty($company["timezone"]) ? (string) $company["timezone"] : pos_shop_timezone();
  $tz = pos_normalize_timezone($tz);
  $off = !empty($company["tz_offset"]) ? (string) $company["tz_offset"] : pos_tz_offset_for($tz);
  return ["timezone" => $tz, "tz_offset" => $off];
}

function pos_apply_business_timezone($businessId) {
  pos_ensure_company_timezone_columns();
  try { pos_ensure_business_columns(); } catch (Throwable $e) { /* businesses table optional during setup */ }
  try { pos_ensure_item_unit_columns(); } catch (Throwable $e) { /* items table optional during setup */ }
  try { pos_ensure_rate_precision(); } catch (Throwable $e) { /* rate columns optional during setup */ }
  $unitsFile = __DIR__ . "/pos-units.php";
  if (is_file($unitsFile)) {
    require_once $unitsFile;
    try { pos_ensure_inventory_units_schema($businessId); } catch (Throwable $e) { /* unit master optional */ }
  }
  $taxFile = __DIR__ . "/pos-taxes.php";
  if (is_file($taxFile)) {
    require_once $taxFile;
    try { pos_ensure_tax_schema($businessId); } catch (Throwable $e) { /* tax master optional */ }
  }
  $brandsFile = __DIR__ . "/pos-brands.php";
  if (is_file($brandsFile)) {
    require_once $brandsFile;
    try { pos_ensure_brand_schema(); } catch (Throwable $e) { /* brand master optional */ }
  }
  $rows = pos_q("SELECT timezone, tz_offset FROM company_settings WHERE business_id = ? LIMIT 1", "s", [$businessId]);
  $meta = pos_company_timezone($rows[0] ?? []);
  $GLOBALS["pos_active_timezone"] = $meta["timezone"];
  $db = pos_db();
  $off = $meta["tz_offset"];
  if ($off !== "") @$db->query("SET time_zone = '" . $db->real_escape_string($off) . "'");
  return $meta;
}

function pos_ensure_company_timezone_columns() {
  static $done = false;
  if ($done) return;
  $done = true;
  $db = pos_db();
  foreach (["timezone" => "VARCHAR(64) NULL", "tz_offset" => "VARCHAR(8) NULL"] as $name => $def) {
    $res = $db->query("SHOW COLUMNS FROM company_settings LIKE '" . $db->real_escape_string($name) . "'");
    if ($res && $res->num_rows === 0) {
      @$db->query("ALTER TABLE company_settings ADD COLUMN `{$name}` {$def}");
    }
    if ($res) $res->free();
  }
}

function pos_ensure_business_presence() {
  static $done = false;
  if ($done) return;
  $done = true;
  $db = pos_db();
  @$db->query(
    "CREATE TABLE IF NOT EXISTS business_admin_presence (
      staff_user_id VARCHAR(255) NOT NULL PRIMARY KEY,
      business_id VARCHAR(255) NOT NULL,
      ip VARCHAR(64) NULL,
      login_at DATETIME NULL,
      heartbeat_at DATETIME NULL,
      logout_at DATETIME NULL,
      country VARCHAR(80) NULL,
      region VARCHAR(80) NULL,
      city VARCHAR(80) NULL,
      lat DECIMAL(9,5) NULL,
      lon DECIMAL(9,5) NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_bap_business (business_id),
      KEY idx_bap_heartbeat (heartbeat_at)
    )"
  );
  if (function_exists("pos_ensure_columns")) {
    pos_ensure_columns("business_admin_presence", [
      "location_source" => "VARCHAR(16) NULL",
      "accuracy_m" => "INT NULL",
      "device_id" => "VARCHAR(64) NOT NULL DEFAULT ''",
      "device_label" => "VARCHAR(40) NULL",
    ]);
  }
  $res = $db->query("SHOW INDEX FROM business_admin_presence WHERE Key_name = 'PRIMARY'");
  $cols = [];
  if ($res) {
    while ($row = $res->fetch_assoc()) $cols[] = (string) ($row["Column_name"] ?? "");
    $res->free();
  }
  $cols = array_values(array_unique(array_filter($cols)));
  sort($cols);
  if ($cols === ["staff_user_id"]) {
    @$db->query("ALTER TABLE business_admin_presence DROP PRIMARY KEY, ADD PRIMARY KEY (staff_user_id, device_id)");
  }
}

function pos_device_id($body) {
  $raw = is_array($body) ? trim((string) ($body["deviceId"] ?? $body["device_id"] ?? "")) : "";
  return preg_match('/^[A-Za-z0-9_-]{8,64}$/', $raw) ? $raw : "";
}

function pos_device_label($body) {
  $raw = is_array($body) ? trim((string) ($body["deviceLabel"] ?? $body["device_label"] ?? "")) : "";
  $raw = preg_replace('/\s+/', " ", $raw);
  return substr($raw, 0, 40);
}

function pos_drop_blank_device($userId, $device) {
  if ($device === "") return;
  try {
    pos_q("DELETE FROM business_admin_presence WHERE staff_user_id = ? AND device_id = ''", "s", [(string) $userId]);
  } catch (Exception $e) { /* the legacy row can stay until the next heartbeat */ }
}

function pos_device_point($body) {
  if (!is_array($body)) return null;
  if (!isset($body["lat"]) || !isset($body["lon"])) return null;
  $lat = (float) $body["lat"];
  $lon = (float) $body["lon"];
  if ($lat == 0.0 && $lon == 0.0) return null;
  if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) return null;
  $accuracy = isset($body["accuracy"]) ? (int) round((float) $body["accuracy"]) : 0;
  if ($accuracy < 0 || $accuracy > 100000) $accuracy = 0;
  return ["lat" => round($lat, 5), "lon" => round($lon, 5), "accuracy" => $accuracy];
}

function pos_admin_role($role) {
  return in_array((string) $role, ["business_admin", "resort_owner"], true);
}

function pos_record_admin_login($user, $ip, $body = null) {
  if (!is_array($user) || !pos_admin_role($user["role"] ?? "")) return;
  $id = (string) ($user["id"] ?? "");
  $biz = (string) ($user["business_id"] ?? "");
  if ($id === "" || $biz === "") return;
  try {
    pos_ensure_business_presence();
    $device = pos_device_id($body);
    pos_q(
      "INSERT INTO business_admin_presence (staff_user_id, business_id, device_id, device_label, ip, login_at, heartbeat_at, logout_at)
       VALUES (?, ?, ?, ?, ?, NOW(), NULL, NULL)
       ON DUPLICATE KEY UPDATE
         business_id = VALUES(business_id),
         device_label = IF(VALUES(device_label) = '', device_label, VALUES(device_label)),
         country = IF(ip <=> VALUES(ip), country, NULL),
         region = IF(ip <=> VALUES(ip), region, NULL),
         city = IF(ip <=> VALUES(ip), city, NULL),
         lat = IF(IFNULL(location_source, '') = 'device', lat, IF(ip <=> VALUES(ip), lat, NULL)),
         lon = IF(IFNULL(location_source, '') = 'device', lon, IF(ip <=> VALUES(ip), lon, NULL)),
         ip = VALUES(ip),
         login_at = NOW(),
         heartbeat_at = NULL,
         logout_at = NULL,
         updated_at = NOW()",
      "sssss",
      [$id, $biz, $device, pos_device_label($body), substr(trim((string) $ip), 0, 64)]
    );
    pos_drop_blank_device($id, $device);
  } catch (Exception $e) { /* presence must not block sign-in */ }
}

function pos_record_admin_heartbeat($user, $ip, $body = null) {
  if (!is_array($user) || !pos_admin_role($user["role"] ?? "")) return ["ok" => true, "tracked" => false];
  pos_ensure_business_presence();
  $id = (string) $user["id"];
  $biz = (string) $user["business_id"];
  $clean = substr(trim((string) $ip), 0, 64);
  $deviceId = pos_device_id($body);
  $label = pos_device_label($body);
  $device = pos_device_point($body);
  if ($device) {
    pos_q(
      "INSERT INTO business_admin_presence
         (staff_user_id, business_id, device_id, device_label, ip, login_at, heartbeat_at, logout_at, lat, lon, location_source, accuracy_m)
       VALUES (?, ?, ?, ?, ?, NULL, NOW(), NULL, ?, ?, 'device', ?)
       ON DUPLICATE KEY UPDATE
         business_id = VALUES(business_id),
         device_label = IF(VALUES(device_label) = '', device_label, VALUES(device_label)),
         heartbeat_at = IF(heartbeat_at IS NULL OR heartbeat_at < DATE_SUB(NOW(), INTERVAL 20 SECOND), NOW(), heartbeat_at),
         logout_at = NULL,
         ip = VALUES(ip),
         lat = VALUES(lat),
         lon = VALUES(lon),
         location_source = 'device',
         accuracy_m = VALUES(accuracy_m),
         country = NULL,
         region = NULL,
         city = NULL,
         updated_at = NOW()",
      "sssssddi",
      [$id, $biz, $deviceId, $label, $clean, $device["lat"], $device["lon"], $device["accuracy"]]
    );
  } else {
    pos_q(
      "INSERT INTO business_admin_presence (staff_user_id, business_id, device_id, device_label, ip, login_at, heartbeat_at, logout_at)
       VALUES (?, ?, ?, ?, ?, NULL, NOW(), NULL)
       ON DUPLICATE KEY UPDATE
         business_id = VALUES(business_id),
         device_label = IF(VALUES(device_label) = '', device_label, VALUES(device_label)),
         heartbeat_at = IF(heartbeat_at IS NULL OR heartbeat_at < DATE_SUB(NOW(), INTERVAL 20 SECOND), NOW(), heartbeat_at),
         logout_at = NULL,
         country = IF(IFNULL(location_source, '') = 'device', country, IF(ip <=> VALUES(ip), country, NULL)),
         region = IF(IFNULL(location_source, '') = 'device', region, IF(ip <=> VALUES(ip), region, NULL)),
         city = IF(IFNULL(location_source, '') = 'device', city, IF(ip <=> VALUES(ip), city, NULL)),
         lat = IF(IFNULL(location_source, '') = 'device', lat, IF(ip <=> VALUES(ip), lat, NULL)),
         lon = IF(IFNULL(location_source, '') = 'device', lon, IF(ip <=> VALUES(ip), lon, NULL)),
         ip = VALUES(ip),
         updated_at = NOW()",
      "sssss",
      [$id, $biz, $deviceId, $label, $clean]
    );
  }
  pos_drop_blank_device($id, $deviceId);
  return ["ok" => true, "tracked" => true, "onlineWindowSeconds" => 90];
}

function pos_record_admin_logout($user, $body = null) {
  if (!is_array($user) || !pos_admin_role($user["role"] ?? "")) return;
  try {
    pos_ensure_business_presence();
    $device = pos_device_id($body);
    if ($device !== "") {
      pos_q(
        "UPDATE business_admin_presence SET logout_at = NOW(), updated_at = NOW() WHERE staff_user_id = ? AND device_id = ?",
        "ss",
        [(string) $user["id"], $device]
      );
    } else {
      pos_q("UPDATE business_admin_presence SET logout_at = NOW(), updated_at = NOW() WHERE staff_user_id = ?", "s", [(string) $user["id"]]);
    }
  } catch (Exception $e) { /* presence must not block sign-out */ }
}

function pos_ensure_staff_session_columns() {
  static $done = false;
  if ($done) return;
  $done = true;
  $db = pos_db();
  foreach ([
    "ip" => "VARCHAR(64) NULL",
    "user_agent" => "VARCHAR(255) NULL",
    "branch_id" => "VARCHAR(255) NULL",
    "impersonator_admin_id" => "VARCHAR(255) NULL",
    "last_seen_at" => "TIMESTAMP(3) NULL",
  ] as $name => $def) {
    $res = $db->query("SHOW COLUMNS FROM staff_sessions LIKE '" . $db->real_escape_string($name) . "'");
    if ($res && $res->num_rows === 0) {
      @$db->query("ALTER TABLE staff_sessions ADD COLUMN `{$name}` {$def}");
    }
    if ($res) $res->free();
  }
}

function pos_issue_staff_session($user, $branchId, $impersonatorAdminId = null) {
  if (($user["status"] ?? "") !== "active") throw new Exception("User is inactive");
  $open = pos_q("SELECT status FROM businesses WHERE id = ? LIMIT 1", "s", [$user["business_id"] ?? ""]);
  if (!$open || (($open[0]["status"] ?? "") === "deleted")) throw new Exception("User is inactive");
  pos_ensure_staff_session_columns();
  $oldSid = pos_cookie("pos_sid");
  if ($oldSid !== "") {
    try {
      pos_q("UPDATE staff_sessions SET revoked_at = NOW() WHERE token_hash = ?", "s", [pos_sha256($oldSid)]);
    } catch (Exception $e) { /* ignore */ }
  }
  $token = pos_new_token();
  $sid = pos_uuid();
  $ttl = 12 * 3600;
  if ($impersonatorAdminId) {
    pos_q(
      "INSERT INTO staff_sessions (id, staff_user_id, token_hash, expires_at, business_id, ip, user_agent, branch_id, impersonator_admin_id)
       VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL ? SECOND),?,?,?,?,?)",
      "sssisssss",
      [$sid, $user["id"], pos_sha256($token), $ttl, $user["business_id"], pos_ip(), pos_ua(), $branchId, $impersonatorAdminId]
    );
  } else {
    pos_q(
      "INSERT INTO staff_sessions (id, staff_user_id, token_hash, expires_at, business_id, ip, user_agent, branch_id)
       VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL ? SECOND),?,?,?,?)",
      "sssissss",
      [$sid, $user["id"], pos_sha256($token), $ttl, $user["business_id"], pos_ip(), pos_ua(), $branchId]
    );
  }
  pos_set_cookie("pos_sid", $token, $ttl);
  try { pos_q("UPDATE staff_sessions SET last_seen_at = NOW() WHERE token_hash = ?", "s", [pos_sha256($token)]); } catch (Exception $e) { /* seen-at is optional */ }
  return $token;
}

function pos_db() {
  static $db = null;
  if ($db instanceof mysqli) return $db;
  if (!class_exists("mysqli")) throw new Exception("PHP mysqli is not enabled");
  $c = pos_db_cfg();
  if (!pos_mysql_configured($c)) {
    throw new Exception("Open /setup.html and save MySQL settings (DB_HOST=localhost, database name, user, password from hPanel).");
  }
  mysqli_report(MYSQLI_REPORT_OFF);
  $db = @new mysqli($c["host"], $c["user"], $c["pass"], $c["name"], $c["port"] ?: 3306);
  if ($db->connect_errno) {
    throw new Exception("MySQL connect failed. Check DB_* in .env (host is usually localhost on Hostinger).");
  }
  $db->set_charset("utf8mb4");
  $tz = pos_shop_tz_offset();
  if ($tz !== "") @$db->query("SET time_zone = '" . $db->real_escape_string($tz) . "'");
  return $db;
}

function pos_q($sql, $types = "", $params = []) {
  $db = pos_db();
  foreach ($params as $i => $p) {
    if ($p === null) $params[$i] = "";
  }
  if ($types === "") {
    $res = $db->query($sql);
    if ($res === false) throw new Exception($db->error ?: "SQL error");
    if ($res === true) return [];
    $rows = $res->fetch_all(MYSQLI_ASSOC);
    $res->free();
    return $rows;
  }
  if (strlen($types) !== count($params)) {
    throw new Exception(
      "SQL bind mismatch: " . strlen($types) . " types vs " . count($params) . " values"
    );
  }
  $st = $db->prepare($sql);
  if (!$st) throw new Exception($db->error ?: "SQL error");
  $bind = [];
  foreach ($params as $i => $p) {
    $params[$i] = $p;
    $bind[] = &$params[$i];
  }
  array_unshift($bind, $types);
  call_user_func_array([$st, "bind_param"], $bind);
  if (!$st->execute()) {
    $err = $st->error;
    $st->close();
    throw new Exception($err ?: "SQL error");
  }
  $res = $st->get_result();
  $rows = $res ? $res->fetch_all(MYSQLI_ASSOC) : [];
  $st->close();
  return $rows;
}

function pos_created_today($alias = "") {
  $col = $alias !== "" ? "{$alias}.created_at" : "created_at";
  return "{$col} >= CURDATE() AND {$col} < DATE_ADD(CURDATE(), INTERVAL 1 DAY)";
}

function pos_sale_not_void($alias = "") {
  $col = $alias !== "" ? "{$alias}.status" : "status";
  return "LOWER(COALESCE({$col},'')) NOT IN ('cancelled','void')";
}

function pos_created_yesterday($alias = "") {
  $col = $alias !== "" ? "{$alias}.created_at" : "created_at";
  return "{$col} >= DATE_SUB(CURDATE(), INTERVAL 1 DAY) AND {$col} < CURDATE()";
}

function pos_created_since_days($days, $alias = "") {
  $n = (int) $days;
  $col = $alias !== "" ? "{$alias}.created_at" : "created_at";
  return "{$col} >= DATE_SUB(CURDATE(), INTERVAL {$n} DAY)";
}

function pos_created_between($alias = "") {
  $col = $alias !== "" ? "{$alias}.created_at" : "created_at";
  return "{$col} >= ? AND {$col} < DATE_ADD(?, INTERVAL 1 DAY)";
}

function pos_ledger_event_expr($alias = "") {
  $p = $alias !== "" ? "{$alias}." : "";
  return "COALESCE(NULLIF({$p}payment_date, '0000-00-00'), {$p}created_at)";
}

function pos_ledger_event_between($alias = "") {
  $expr = pos_ledger_event_expr($alias);
  return "{$expr} >= ? AND {$expr} < DATE_ADD(?, INTERVAL 1 DAY)";
}

function pos_ledger_event_before_day($alias = "") {
  return pos_ledger_event_expr($alias) . " < ?";
}

function pos_ledger_event_order_asc($alias = "") {
  $p = $alias !== "" ? "{$alias}." : "";
  $expr = pos_ledger_event_expr($alias);
  return "{$expr} ASC, CASE WHEN {$p}entry_type IN ('sale_credit','purchase_credit') THEN 0 ELSE 1 END ASC, {$p}created_at ASC, {$p}entry_no ASC";
}

function pos_created_this_month($alias = "") {
  $col = $alias !== "" ? "{$alias}.created_at" : "created_at";
  return "{$col} >= DATE_FORMAT(CURDATE(), '%Y-%m-01') AND {$col} < DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 1 MONTH)";
}

function pos_created_prev_month($alias = "") {
  $col = $alias !== "" ? "{$alias}.created_at" : "created_at";
  return "{$col} >= DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 1 MONTH), '%Y-%m-01') AND {$col} < DATE_FORMAT(CURDATE(), '%Y-%m-01')";
}

function pos_with_transaction(callable $fn) {
  $db = pos_db();
  $db->begin_transaction();
  try {
    $out = $fn();
    $db->commit();
    return $out;
  } catch (Throwable $e) {
    $db->rollback();
    throw $e;
  }
}

function pos_widen_decimal($table, $column, $def) {
  $db = pos_db();
  $safeTable = preg_replace("/[^a-z0-9_]/i", "", (string) $table);
  $safeCol = preg_replace("/[^a-z0-9_]/i", "", (string) $column);
  if ($safeTable === "" || $safeCol === "") return;
  $res = @$db->query(
    "SELECT NUMERIC_SCALE AS scale FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '{$safeTable}' AND COLUMN_NAME = '{$safeCol}' LIMIT 1"
  );
  $row = $res ? $res->fetch_assoc() : null;
  if ($res) $res->free();
  if (!$row) return;
  if ((int) ($row["scale"] ?? 0) >= 8) return;
  @$db->query("ALTER TABLE `{$safeTable}` MODIFY COLUMN `{$safeCol}` {$def}");
}

function pos_ensure_rate_precision($force = false) {
  static $done = false;
  if ($done && !$force) return;
  $done = true;
  $money8 = "DECIMAL(20,8) NOT NULL DEFAULT 0";
  $money8Null = "DECIMAL(20,8) NULL";
  pos_widen_decimal("items", "purchase_rate", $money8);
  pos_widen_decimal("items", "retail_rate", $money8);
  pos_widen_decimal("items", "b2b_rate", $money8);
  pos_widen_decimal("items", "mrp", $money8Null);
  pos_widen_decimal("pack_items", "retail_rate", $money8);
  pos_widen_decimal("pack_items", "b2b_rate", $money8);
  pos_widen_decimal("purchase_lines", "rate_per_kg", $money8);
  pos_widen_decimal("purchase_lines", "amount", $money8);
  pos_widen_decimal("purchase_lines", "gst_amount", $money8);
  pos_widen_decimal("purchase_lines", "total_amount", $money8);
  pos_widen_decimal("purchase_lines", "mrp", $money8Null);
  pos_widen_decimal("purchases", "subtotal", $money8);
  pos_widen_decimal("purchases", "gst", $money8);
  pos_widen_decimal("purchases", "total", $money8);
  if (function_exists("pos_ensure_purchase_line_columns")) pos_ensure_purchase_line_columns();
  pos_widen_decimal("sales_order_lines", "rate_per_kg", $money8);
  pos_widen_decimal("sales_order_lines", "amount", $money8);
  pos_widen_decimal("sales_order_lines", "discount", $money8);
  pos_widen_decimal("sales_order_lines", "discount_value", $money8);
  pos_widen_decimal("sales_order_lines", "mrp", $money8);
  pos_widen_decimal("sales_order_lines", "cost", $money8);
  pos_widen_decimal("sales_order_lines", "profit", $money8);
  pos_widen_decimal("sales_orders", "subtotal", $money8);
  pos_widen_decimal("sales_orders", "discount", $money8);
  pos_widen_decimal("sales_orders", "discount_value", $money8);
  pos_widen_decimal("sales_orders", "gst", $money8);
  pos_widen_decimal("sales_orders", "total", $money8);
  pos_widen_decimal("sales_orders", "extra_charges", $money8);
  pos_widen_decimal("sales_orders", "loyalty_discount", $money8);
  pos_widen_decimal("stock_batches", "unit_cost", $money8);
  pos_widen_decimal("stock_batches", "mrp", $money8Null);
  pos_widen_decimal("stock_movements", "unit_cost", $money8);
  pos_widen_decimal("qr_order_lines", "rate_per_kg", $money8);
  pos_widen_decimal("qr_order_lines", "amount", $money8);
  pos_widen_decimal("qr_order_lines", "gst_amount", $money8);
  pos_widen_decimal("qr_orders", "subtotal", $money8);
  pos_widen_decimal("qr_orders", "gst", $money8);
  pos_widen_decimal("qr_orders", "total", $money8);
}

function pos_schema_stamp_file() {
  return rtrim((string) ($_SERVER["DOCUMENT_ROOT"] ?? __DIR__), "/") . "/pos-schema.stamp";
}

function pos_schema_stamp_fresh() {
  static $fresh = null;
  if ($fresh !== null) return $fresh;
  $want = (string) ((int) @filemtime(__DIR__ . "/pos-php-core.php"));
  $raw = trim((string) @file_get_contents(pos_schema_stamp_file()));
  if ($raw === "" || $want === "0") {
    $fresh = false;
    return false;
  }
  $parts = explode(":", $raw, 2);
  $have = (string) ($parts[0] ?? "");
  $at = (int) ($parts[1] ?? 0);
  $fresh = $have === $want && $at > (time() - 21600);
  return $fresh;
}

function pos_schema_stamp_mark() {
  $want = (string) ((int) @filemtime(__DIR__ . "/pos-php-core.php"));
  if ($want === "0") return;
  @file_put_contents(pos_schema_stamp_file(), $want . ":" . time());
}

function pos_ensure_columns($table, $cols) {
  $db = pos_db();
  foreach ($cols as $name => $def) {
    $res = $db->query("SHOW COLUMNS FROM `{$table}` LIKE '" . $db->real_escape_string($name) . "'");
    if ($res && $res->num_rows === 0) {
      @$db->query("ALTER TABLE `{$table}` ADD COLUMN `{$name}` {$def}");
    }
    if ($res) $res->free();
  }
}

function pos_ensure_hot_indexes() {
  static $done = false;
  if ($done) return;
  $done = true;
  $db = pos_db();
  $indexes = [
    ["sales_orders", "idx_so_biz_created", "business_id, created_at"],
    ["sales_orders", "idx_so_biz_customer", "business_id, customer_id"],
    ["sales_order_lines", "idx_sol_biz_order", "business_id, order_id"],
    ["items", "idx_items_biz_name", "business_id, name"],
    ["customers", "idx_cust_biz_name", "business_id, name"],
    ["purchases", "idx_po_biz_date", "business_id, purchase_date"],
    ["stock_movements", "idx_sm_biz_created", "business_id, created_at"],
  ];
  foreach ($indexes as [$table, $name, $cols]) {
    $safeTable = preg_replace("/[^a-z0-9_]/i", "", $table);
    $safeName = preg_replace("/[^a-z0-9_]/i", "", $name);
    if ($safeTable === "" || $safeName === "") continue;
    $res = @$db->query(
      "SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '{$safeTable}' AND INDEX_NAME = '{$safeName}' LIMIT 1"
    );
    $exists = $res && $res->num_rows > 0;
    if ($res) $res->free();
    if ($exists) continue;
    @$db->query("ALTER TABLE `{$safeTable}` ADD INDEX `{$safeName}` ({$cols})");
  }
}

function pos_ensure_barcode_varchar($table, $notNull = false) {
  $db = pos_db();
  $safe = preg_replace("/[^a-z0-9_]/i", "", (string) $table);
  if ($safe === "") return;
  $res = @$db->query(
    "SELECT CHARACTER_MAXIMUM_LENGTH AS len, DATA_TYPE AS typ
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" . $db->real_escape_string($safe) . "' AND COLUMN_NAME = 'barcode'"
  );
  if (!$res) return;
  $row = $res->fetch_assoc();
  $res->free();
  if (!$row) return;
  $typ = strtolower((string) ($row["typ"] ?? ""));
  $len = (int) ($row["len"] ?? 0);
  if ($typ === "varchar" && $len >= 64) return;
  $nullSql = $notNull ? "NOT NULL" : "NULL";
  @$db->query("ALTER TABLE `{$safe}` MODIFY COLUMN barcode VARCHAR(64) {$nullSql}");
}

function pos_normalize_locale($raw) {
  $s = strtolower(trim(str_replace("_", "-", (string) $raw)));
  if ($s === "" || $s === "shop" || $s === "default") return "";
  $base = explode("-", $s)[0];
  $ok = ["en","hi","mr","gu","bn","ta","te","kn","ml","pa","or","as","ur"];
  if (in_array($base, $ok, true)) return $base;
  if (strpos($s, "en") === 0) return "en";
  return "";
}

function pos_normalize_invoice_language($raw) {
  $s = strtolower(trim((string) $raw));
  return in_array($s, ["en", "bilingual", "shop"], true) ? $s : "shop";
}

function pos_normalize_whatsapp_language($raw) {
  $s = strtolower(trim((string) $raw));
  return in_array($s, ["customer", "shop", "en"], true) ? $s : "customer";
}

function pos_clip_invoice_text($raw, $max = 4000) {
  $s = (string) ($raw ?? "");
  return strlen($s) > $max ? substr($s, 0, $max) : $s;
}

function pos_invoice_mark_url($raw, $label) {
  $url = trim((string) ($raw ?? ""));
  if ($url === "") return null;
  if (!preg_match('#^data:image/(png|jpeg);#i', $url)) {
    pos_send(400, ["error" => $label . " must be a PNG or JPEG image"]);
  }
  if (strlen($url) > 2000000) pos_send(400, ["error" => $label . " is too large"]);
  return $url;
}

function pos_attach_invoice_text($company, $business) {
  $row = is_array($company) ? $company : ["name" => $business["name"] ?? "POS"];
  if (!array_key_exists("invoice_footer", $row) || $row["invoice_footer"] === null) {
    $row["invoice_footer"] = $business["invoice_footer"] ?? "";
  }
  if (!array_key_exists("invoice_terms", $row) || $row["invoice_terms"] === null) {
    $row["invoice_terms"] = $business["invoice_terms"] ?? "";
  }
  if (!array_key_exists("payment_qr_url", $row) || $row["payment_qr_url"] === null) {
    $row["payment_qr_url"] = $business["payment_qr_url"] ?? "";
  }
  if (!array_key_exists("payment_upi", $row) || $row["payment_upi"] === null) {
    $row["payment_upi"] = $business["payment_upi"] ?? "";
  }
  return $row;
}

function pos_ensure_i18n_columns() {
  static $done = false;
  if ($done) return;
  $done = true;
  if (pos_schema_stamp_fresh()) return;
  pos_ensure_columns("company_settings", [
    "locale" => "VARCHAR(16) NULL",
    "invoice_language" => "VARCHAR(16) NULL",
    "whatsapp_language" => "VARCHAR(16) NULL",
    "email_language" => "VARCHAR(16) NULL",
    "ai_language" => "VARCHAR(16) NULL",
    "invoice_footer" => "TEXT NULL",
    "invoice_terms" => "TEXT NULL",
    "payment_qr_url" => "MEDIUMTEXT NULL",
    "payment_upi" => "VARCHAR(160) NULL",
    "dining_tables_json" => "TEXT NULL",
    "table_shifting_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "scale_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "camera_scanner_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "purchase_barcode_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "invoice_signature_url" => "MEDIUMTEXT NULL",
    "invoice_stamp_url" => "MEDIUMTEXT NULL",
    "invoice_signature_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "invoice_stamp_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "recurring_invoices_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "quotations_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "crm_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "quotation_valid_days" => "INT NOT NULL DEFAULT 15",
    "quotation_terms" => "TEXT NULL",
    "receipt_printer_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "cash_drawer_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "quick_add_enabled" => "TINYINT(1) NOT NULL DEFAULT 1",
    "fast_mode_enabled" => "TINYINT(1) NOT NULL DEFAULT 1",
    "low_stock_threshold" => "INT NOT NULL DEFAULT 5",
    "drug_licence_no" => "VARCHAR(80) NULL",
    "fssai_licence_no" => "VARCHAR(32) NULL",
    "ndps_licence_no" => "VARCHAR(80) NULL",
  ]);
  pos_ensure_columns("staff_users", ["locale" => "VARCHAR(16) NULL"]);
  pos_ensure_columns("customers", ["locale" => "VARCHAR(16) NULL", "address" => "VARCHAR(500) NULL", "doctor_rx" => "VARCHAR(180) NULL"]);
  pos_ensure_columns("items", ["local_name" => "VARCHAR(255) NULL"]);
  pos_ensure_columns("notifications", ["locale" => "VARCHAR(16) NULL"]);
  pos_ensure_columns("sales_orders", [
    "due_date" => "DATE NULL",
    "recurring_schedule_id" => "VARCHAR(36) NULL",
  ]);
}

function pos_clip_floor_id($raw) {
  $id = strtolower(trim((string) $raw));
  $id = preg_replace("/\s+/", "-", $id);
  $id = preg_replace("/[^a-z0-9_-]/", "", $id);
  $id = preg_replace("/-+/", "-", $id);
  $id = trim($id, "-");
  return substr($id, 0, 32);
}

function pos_clip_dining_tables_json($raw) {
  if (is_array($raw)) {
    $parsed = $raw;
  } else {
    $parsed = json_decode((string) $raw, true);
  }
  if (!is_array($parsed)) return json_encode(["floors" => [["id" => "ground", "name" => "Ground"]], "tables" => []], JSON_UNESCAPED_UNICODE);

  $isLayout = isset($parsed["floors"]) || isset($parsed["tables"]);
  $floorRows = $isLayout ? (is_array($parsed["floors"] ?? null) ? $parsed["floors"] : []) : [];
  $tableRows = $isLayout ? (is_array($parsed["tables"] ?? null) ? $parsed["tables"] : []) : $parsed;

  $floors = [];
  $seenFloors = [];
  foreach (array_slice($floorRows, 0, 12) as $row) {
    if (is_string($row) || is_numeric($row)) {
      $name = trim((string) $row);
      $id = pos_clip_floor_id($name);
    } else {
      $name = trim((string) ($row["name"] ?? $row["id"] ?? ""));
      $id = pos_clip_floor_id($row["id"] ?? $name);
    }
    $name = substr($name, 0, 32);
    if ($id === "" || $id === "parcel" || isset($seenFloors[$id]) || $name === "") continue;
    $seenFloors[$id] = true;
    $floors[] = ["id" => $id, "name" => $name];
  }

  $tables = [];
  $seen = [];
  $fallback = $floors[0]["id"] ?? "ground";
  foreach (array_slice($tableRows, 0, 40) as $row) {
    if (is_string($row) || is_numeric($row)) {
      $id = trim((string) $row);
      $name = $id;
      $floor = $fallback;
    } else {
      $id = trim((string) ($row["id"] ?? $row["name"] ?? ""));
      $name = trim((string) ($row["name"] ?? $id));
      $floor = pos_clip_floor_id($row["floor"] ?? $fallback);
    }
    $id = substr($id, 0, 32);
    if ($id === "" || strcasecmp($id, "Parcel") === 0 || isset($seen[$id])) continue;
    if ($floor === "" || $floor === "parcel") $floor = $fallback;
    $seen[$id] = true;
    $name = substr($name !== "" ? $name : $id, 0, 32);
    $tables[] = ["id" => $id, "name" => $name, "floor" => $floor];
    if (!isset($seenFloors[$floor])) {
      $seenFloors[$floor] = true;
      $label = $floor === "ground" ? "Ground" : ucwords(str_replace(["-", "_"], " ", $floor));
      $floors[] = ["id" => $floor, "name" => substr($label, 0, 32)];
    }
  }
  if (!$floors) $floors[] = ["id" => "ground", "name" => "Ground"];
  return json_encode(["floors" => $floors, "tables" => $tables], JSON_UNESCAPED_UNICODE);
}

function pos_ensure_staff_lock_columns() {
  static $done = false;
  if ($done) return;
  $done = true;
  if (pos_schema_stamp_fresh()) return;
  pos_ensure_columns("staff_users", [
    "failed_logins" => "INT NOT NULL DEFAULT 0",
    "locked_until" => "TIMESTAMP(3) NULL",
  ]);
}

function pos_ensure_password_reset_columns() {
  static $done = false;
  if ($done) return;
  $done = true;
  pos_ensure_columns("staff_users", [
    "password_reset_hash" => "VARCHAR(128) NULL",
    "password_reset_expires" => "TIMESTAMP(3) NULL",
  ]);
}

function pos_find_staff_by_identifier($identifier) {
  $id = trim((string) $identifier);
  if ($id === "") return null;
  $low = strtolower($id);
  $rows = pos_q(
    "SELECT * FROM staff_users WHERE LOWER(email) = ? OR LOWER(IFNULL(username,'')) = ? OR mobile = ? OR clerk_user_id = ? LIMIT 1",
    "ssss",
    [$low, $low, $id, $id]
  );
  return $rows[0] ?? null;
}

function pos_staff_email($user) {
  $email = trim((string) ($user["email"] ?? ""));
  if ($email !== "" && filter_var($email, FILTER_VALIDATE_EMAIL)) return $email;
  return "";
}

function pos_forgot_password_start($identifier) {
  pos_ensure_password_reset_columns();
  $generic = [
    "ok" => true,
    "message" => "If that account has an email, a sign-in code is on the way. Enter it below with a new password.",
  ];
  $user = pos_find_staff_by_identifier($identifier);
  if (!$user || ($user["status"] ?? "") !== "active") return $generic;
  $email = pos_staff_email($user);
  if ($email === "") {
    return [
      "ok" => true,
      "needsSupport" => true,
      "message" => "This account has no email. Use the support links below to reset the password.",
    ];
  }
  $expires = (string) ($user["password_reset_expires"] ?? "");
  if ($expires !== "" && strtotime($expires) > time() + 14 * 60) {
    return [
      "ok" => true,
      "message" => "A code was just sent. Check your email, then enter it with a new password.",
    ];
  }
  $code = str_pad((string) random_int(0, 999999), 6, "0", STR_PAD_LEFT);
  $hash = pos_sha256($user["id"] . ":" . $code);
  $until = date("Y-m-d H:i:s", time() + 15 * 60);
  pos_q(
    "UPDATE staff_users SET password_reset_hash = ?, password_reset_expires = ? WHERE id = ?",
    "sss",
    [$hash, $until, $user["id"]]
  );
  $text = "Your ATAV POS sign-in code is {$code}. It expires in 15 minutes. If you did not ask for this, ignore this email.";
  $html = "<p>Your ATAV POS sign-in code is <strong>" . htmlspecialchars($code, ENT_QUOTES, "UTF-8") . "</strong>.</p><p>It expires in 15 minutes. If you did not ask for this, ignore this email.</p>";
  $sent = pos_send_mail($email, "ATAV POS sign-in code", $text, $html);
  if (empty($sent["ok"])) {
    pos_q(
      "UPDATE staff_users SET password_reset_hash = NULL, password_reset_expires = NULL WHERE id = ?",
      "s",
      [$user["id"]]
    );
    throw new Exception("Could not email a sign-in code. Use Contact Support if you still cannot sign in.");
  }
  return $generic;
}

function pos_forgot_password_confirm($identifier, $code, $password) {
  pos_ensure_password_reset_columns();
  $user = pos_find_staff_by_identifier($identifier);
  $code = preg_replace("/\\D/", "", (string) $code);
  $expires = (string) ($user["password_reset_expires"] ?? "");
  $hash = (string) ($user["password_reset_hash"] ?? "");
  $expect = $user ? pos_sha256($user["id"] . ":" . $code) : "";
  $fresh = $expires !== "" && strtotime($expires) >= time();
  $match = $hash !== "" && strlen($hash) === strlen($expect) && hash_equals($hash, $expect);
  if (!$user || ($user["status"] ?? "") !== "active" || strlen($code) !== 6 || !$match || !$fresh) {
    throw new Exception("That code does not match. Request a new one.");
  }
  if (strlen((string) $password) < 8) throw new Exception("Password must be 8+ characters");
  pos_set_staff_password($user["id"], $password);
  pos_q(
    "UPDATE staff_users SET password_reset_hash = NULL, password_reset_expires = NULL WHERE id = ?",
    "s",
    [$user["id"]]
  );
  return ["ok" => true, "message" => "Password saved. Sign in with the new password."];
}

function pos_unlock_staff_user($id) {
  pos_ensure_staff_lock_columns();
  $rows = pos_q("SELECT id, email, status FROM staff_users WHERE id = ? LIMIT 1", "s", [$id]);
  if (!$rows) throw new Exception("User not found");
  if (($rows[0]["status"] ?? "") === "deleted") throw new Exception("This user belongs to a deleted business.");
  pos_q("UPDATE staff_users SET failed_logins = 0, locked_until = NULL WHERE id = ?", "s", [$id]);
  return $rows[0];
}

function pos_set_staff_password($id, $password) {
  pos_ensure_staff_lock_columns();
  if (strlen((string) $password) < 8) throw new Exception("Password must be 8+ characters");
  $rows = pos_q(
    "SELECT id, email, first_name, username, role, business_id, mobile, status FROM staff_users WHERE id = ? LIMIT 1",
    "s",
    [$id]
  );
  if (!$rows) throw new Exception("User not found");
  if (($rows[0]["status"] ?? "") === "deleted") throw new Exception("This user belongs to a deleted business.");
  pos_q(
    "UPDATE staff_users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?",
    "ss",
    [pos_hash_password($password), $id]
  );
  return $rows[0];
}

function pos_ensure_business_columns() {
  static $done = false;
  if ($done) return;
  $done = true;
  if (pos_schema_stamp_fresh()) return;
  $db = pos_db();
  $qrRes = $db->query("SHOW COLUMNS FROM `businesses` LIKE 'qr_module'");
  $qrModuleWasNew = !$qrRes || $qrRes->num_rows === 0;
  if ($qrRes) $qrRes->free();
  pos_ensure_columns("businesses", [
    "owner_name" => "VARCHAR(255) NULL",
    "mobile" => "VARCHAR(32) NULL",
    "email" => "VARCHAR(255) NULL",
    "address" => "TEXT NULL",
    "gstin" => "VARCHAR(32) NULL",
    "business_type" => "VARCHAR(64) NULL",
    "logo_url" => "MEDIUMTEXT NULL",
    "plan_id" => "VARCHAR(255) NULL",
    "subscription_expires_at" => "DATE NULL",
    "invoice_footer" => "TEXT NULL",
    "invoice_terms" => "TEXT NULL",
    "payment_qr_url" => "MEDIUMTEXT NULL",
    "payment_upi" => "VARCHAR(160) NULL",
    "max_branches" => "INT NULL",
    "max_users" => "INT NULL",
    "max_devices" => "INT NULL",
    "category" => "VARCHAR(128) NULL",
    "pan" => "VARCHAR(16) NULL",
    "city" => "VARCHAR(128) NULL",
    "state" => "VARCHAR(64) NULL",
    "pin_code" => "VARCHAR(12) NULL",
    "account_manager_id" => "VARCHAR(255) NULL",
    "dsa_code" => "VARCHAR(32) NULL",
    "bar_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "resort_enabled" => "TINYINT(1) NOT NULL DEFAULT 0",
    "zomato_allowed" => "TINYINT(1) NOT NULL DEFAULT 0",
    "swiggy_allowed" => "TINYINT(1) NOT NULL DEFAULT 0",
    "qr_module" => "TINYINT(1) NOT NULL DEFAULT 0",
    "online_store" => "TINYINT(1) NOT NULL DEFAULT 0",
    "ecommerce_store" => "TINYINT(1) NOT NULL DEFAULT 0",
    "store_banner_allowed" => "TINYINT(1) NOT NULL DEFAULT 1",
    "created_at" => "TIMESTAMP(3) NULL",
    "updated_at" => "TIMESTAMP(3) NULL",
  ]);
  if ($qrModuleWasNew) {
    @$db->query("UPDATE businesses SET qr_module = 1");
  }
}

function pos_ensure_account_managers() {
  static $done = false;
  if ($done) return;
  $done = true;
  pos_ensure_business_columns();
  $db = pos_db();
  @$db->query(
    "CREATE TABLE IF NOT EXISTS account_managers (
      id VARCHAR(255) PRIMARY KEY,
      name VARCHAR(128) NOT NULL,
      mobile VARCHAR(32) NULL,
      email VARCHAR(255) NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'active',
      notes VARCHAR(255) NULL,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      INDEX (status)
    )"
  );
}

function pos_normalize_manager($body) {
  $name = trim((string) ($body["name"] ?? ""));
  $mobile = preg_replace("/\D/", "", (string) ($body["mobile"] ?? ""));
  $email = strtolower(trim((string) ($body["email"] ?? "")));
  $notes = trim((string) ($body["notes"] ?? ""));
  $status = strtolower((string) ($body["status"] ?? "active")) === "inactive" ? "inactive" : "active";
  if ($name === "") throw new Exception("Account manager name is required");
  if (strlen($mobile) < 10) throw new Exception("Enter a valid mobile number");
  if ($email !== "" && !preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $email)) {
    throw new Exception("Enter a valid email ID");
  }
  return ["name" => $name, "mobile" => $mobile, "email" => $email, "notes" => $notes, "status" => $status];
}

function pos_list_account_managers() {
  pos_ensure_account_managers();
  $rows = pos_q(
    "SELECT m.*,
            (SELECT COUNT(*) FROM businesses b WHERE b.account_manager_id = m.id) AS shops
     FROM account_managers m
     ORDER BY m.status ASC, m.name ASC"
  );
  $shops = [];
  try {
    $shops = pos_q(
      "SELECT id, name, city, account_manager_id FROM businesses
       WHERE account_manager_id IS NOT NULL AND account_manager_id <> ''
       ORDER BY name"
    );
  } catch (Exception $e) {
    $shops = [];
  }
  foreach ($rows as &$m) {
    $m["shops"] = (int) ($m["shops"] ?? 0);
    $m["businesses"] = [];
    foreach ($shops as $b) {
      if (($b["account_manager_id"] ?? "") === $m["id"]) $m["businesses"][] = $b;
    }
  }
  return $rows;
}

function pos_shop_support($bid) {
  $platform = pos_platform_settings();
  if (!$bid) return $platform;
  try {
    pos_ensure_account_managers();
    $biz = pos_q("SELECT account_manager_id FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]);
    $amId = $biz[0]["account_manager_id"] ?? "";
    if ($amId === "") return $platform;
    $am = pos_q("SELECT name, mobile, email, status FROM account_managers WHERE id = ? LIMIT 1", "s", [$amId]);
    $row = $am[0] ?? null;
    if (!$row || ($row["status"] ?? "") !== "active") return $platform;
    $phone = trim((string) ($row["mobile"] ?? ""));
    $email = trim((string) ($row["email"] ?? ""));
    return [
      "support_phone" => $phone !== "" ? $phone : ($platform["support_phone"] ?? ""),
      "support_email" => $email !== "" ? $email : ($platform["support_email"] ?? ""),
      "account_manager_name" => trim((string) ($row["name"] ?? "")),
    ];
  } catch (Exception $e) {
    return $platform;
  }
}

function pos_is_footwear_shop($biz) {
  $text = strtolower(trim((string) (($biz["category"] ?? "") . " " . ($biz["business_type"] ?? ""))));
  return (bool) preg_match("/(^|[^a-z])(footwear|shoes?)([^a-z]|$)/", $text);
}

function pos_is_apparel_shop($biz) {
  if (pos_is_footwear_shop($biz)) return false;
  $text = strtolower(trim((string) (($biz["category"] ?? "") . " " . ($biz["business_type"] ?? ""))));
  return (bool) preg_match("/(apparel|garment|clothing|boutique|saree|fashion|dress|textile)/", $text);
}

function pos_garment_normalize_size($raw) {
  $s = strtoupper(preg_replace("/\s+/", "", trim((string) $raw)));
  if ($s === "") return "";
  if ($s === "3XL" || $s === "XXXL") return "XXXL";
  if ($s === "2XL" || $s === "XXL") return "XXL";
  if (preg_match("/^(\d+)X[L]?$/", $s, $m)) {
    $n = (int) $m[1];
    if ($n === 2) return "XXL";
    if ($n >= 3) return "XXXL";
  }
  return $s;
}

function pos_garment_sizes_equal($a, $b) {
  $left = pos_garment_normalize_size($a);
  $right = pos_garment_normalize_size($b);
  return $left !== "" && $left === $right;
}

function pos_garment_normalize_color($raw) {
  $text = trim((string) preg_replace('/\s+/', ' ', (string) $raw));
  if ($text === "") return "";
  $known = ["Black", "White", "Red", "Blue", "Green", "Pink", "Yellow", "Maroon", "Grey", "Beige", "Brown", "Navy", "Orange", "Purple", "Gold", "Silver", "Cream", "Tan", "Multi"];
  foreach ($known as $name) {
    if (strcasecmp($name, $text) === 0) return $name;
  }
  return preg_replace_callback('/\b\p{L}/u', function ($m) {
    $ch = $m[0];
    return function_exists("mb_strtoupper") ? mb_strtoupper($ch, "UTF-8") : strtoupper($ch);
  }, $text);
}

function pos_garment_plan_size_lines($sizeQtys, $opts = []) {
  if (!is_array($sizeQtys)) return [];
  $merged = [];
  foreach ($sizeQtys as $raw => $qtyRaw) {
    $size = pos_garment_normalize_size($raw);
    $qty = (int) round((float) $qtyRaw);
    if ($size === "" || $qty <= 0) continue;
    $merged[$size] = ($merged[$size] ?? 0) + $qty;
  }
  $out = [];
  $bySize = $opts["barcodes_by_size"] ?? $opts["barcodesBySize"] ?? [];
  $generate = !empty($opts["generate_barcodes"]) || !empty($opts["generateBarcodes"]);
  $allowEmpty = !empty($opts["allow_empty_barcodes"]) || !empty($opts["allowEmptyBarcodes"]);
  foreach ($merged as $size => $qty) {
    $rawCodes = [];
    if (is_array($bySize)) {
      foreach ($bySize as $key => $val) {
        if (pos_garment_sizes_equal($key, $size)) {
          $rawCodes = $val;
          break;
        }
      }
    }
    $codes = function_exists("pos_parse_manual_barcodes") ? pos_parse_manual_barcodes($rawCodes) : [];
    if ($generate) {
      if (count($codes) > $qty) throw new Exception("{$size}: too many barcodes for {$qty} pcs");
    } elseif ($codes && count($codes) !== $qty) {
      throw new Exception("{$size}: enter {$qty} barcodes for {$qty} pcs (entered " . count($codes) . ")");
    }
    $out[] = [
      "size" => $size,
      "qty" => $qty,
      "rate" => $opts["rate"] ?? null,
      "barcodes" => $codes,
      "generate_barcodes" => $generate,
      "allow_empty_barcodes" => $allowEmpty,
    ];
  }
  return $out;
}

function pos_shop_kind($biz) {
  $type = strtolower(trim((string) ($biz["business_type"] ?? "")));
  if ($type === "restaurant" || $type === "cafe" || $type === "bakery" || $type === "bar & lounge") return "restaurant";
  if ($type === "resort" || $type === "resort & restaurant" || $type === "resort and restaurant") return "restaurant";
  if ($type === "bar" || $type === "pub") return "bar";
  $cat = strtolower(trim((string) ($biz["category"] ?? "")));
  if ($cat === "bar & lounge" || $cat === "food & beverage") return "restaurant";
  if ($cat === "resort & restaurant with room booking" || $cat === "resort & restaurant" || $cat === "resort") return "restaurant";
  if ($type === "printing business" || $type === "printing") return "printing";
  if ($type === "gym" || $type === "gym & fitness center" || $type === "fitness") return "gym";
  if (pos_is_footwear_shop($biz)) return "footwear";
  if (pos_is_apparel_shop($biz)) return "apparel";
  $text = strtolower(trim((string) (($biz["category"] ?? "") . " " . ($biz["business_type"] ?? "") . " " . ($biz["name"] ?? ""))));
  if (preg_match("/(flex\\s*&\\s*printing|flex printing|banner printing|large format printing)/", $text)) return "printing";
  if (preg_match("/(gym|fitness center|fitness centre|health club|workout studio|\\bfitness\\b)/", $text)) return "gym";
  if (!preg_match("/(juice\\s*bar|coffee\\s*bar|snack\\s*bar|salad\\s*bar|milk\\s*bar)/", $text) && preg_match("/(\\bbar\\b|\\bpub\\b|\\blounge\\b|\\bbrewery\\b|\\btaproom\\b|\\bnightclub\\b|\\bliquor\\b)/", $text)) return "bar";
  if (preg_match("/(spice|masala)/", $text)) return "spice";
  if (preg_match("/(kirana|fmcg|grocery|supermarket|general trade)/", $text)) return "grocery";
  if (preg_match("/(restaurant|cafe|bakery|food)/", $text)) return "restaurant";
  if (preg_match("/(pharmacy|medical)/", $text)) return "pharmacy";
  if (preg_match("/(electronic|mobile)/", $text)) return "electronics";
  if (preg_match("/(jewel)/", $text)) return "jewellery";
  if (preg_match("/(hardware)/", $text)) return "hardware";
  if (preg_match("/(service|salon|spa|repair|consult)/", $text)) return "services";
  return "general";
}

function pos_is_services_shop($biz) {
  return pos_shop_kind($biz) === "services";
}

function pos_is_print_shop($biz) {
  return pos_shop_kind($biz) === "printing";
}

function pos_is_gym_shop($biz) {
  return pos_shop_kind($biz) === "gym";
}

function pos_is_bar_shop($biz) {
  $flag = $biz["bar_enabled"] ?? 0;
  if ($flag === 1 || $flag === "1" || $flag === true) return true;
  $type = strtolower(trim((string) ($biz["business_type"] ?? "")));
  $cat = strtolower(trim((string) ($biz["category"] ?? "")));
  if ($type === "bar" || $type === "pub") return true;
  if ($cat === "bar & lounge" || $cat === "bar" || $cat === "liquor" || $type === "bar & lounge") return true;
  if ($type === "restaurant" || $type === "cafe" || $type === "bakery") return false;
  return pos_shop_kind($biz) === "bar";
}

function pos_is_resort_shop($biz) {
  $flag = $biz["resort_enabled"] ?? 0;
  if ($flag === 1 || $flag === "1" || $flag === true) return true;
  $type = strtolower(trim((string) ($biz["business_type"] ?? "")));
  $cat = strtolower(trim((string) ($biz["category"] ?? "")));
  if ($type === "resort" || $type === "resort & restaurant" || $type === "resort and restaurant") return true;
  if ($cat === "resort & restaurant with room booking" || $cat === "resort & restaurant" || $cat === "resort") return true;
  return false;
}

function pos_tax_code_label($biz) {
  $kind = pos_shop_kind($biz);
  return ($kind === "services" || $kind === "gym") ? "SAC" : "HSN";
}

function pos_is_spice_shop($biz) {
  return pos_shop_kind($biz) === "spice";
}

function pos_is_variant_shop($biz) {
  return pos_is_footwear_shop($biz) || pos_is_apparel_shop($biz);
}

function pos_item_code_prefix($biz) {
  $map = [
    "footwear" => "FW-",
    "apparel" => "AP-",
    "spice" => "SP-",
    "grocery" => "GR-",
    "restaurant" => "FD-",
    "pharmacy" => "PH-",
    "electronics" => "EL-",
    "jewellery" => "JW-",
    "hardware" => "HW-",
    "services" => "SV-",
    "printing" => "FP-",
    "gym" => "GY-",
    "bar" => "BR-",
    "general" => "IT-",
  ];
  $kind = pos_shop_kind($biz);
  return $map[$kind] ?? "IT-";
}

function pos_default_item_category($biz) {
  $kind = pos_shop_kind($biz);
  if ($kind === "spice") return "Whole Spices";
  if ($kind === "footwear") return "Footwear";
  if ($kind === "restaurant") return "Menu";
  $cat = trim((string) ($biz["category"] ?? ""));
  if ($cat !== "" && strcasecmp($cat, "other") !== 0) return $cat;
  $fallback = [
    "apparel" => "Garments",
    "grocery" => "Grocery",
    "restaurant" => "Menu",
    "pharmacy" => "Medicine",
    "electronics" => "Electronics",
    "jewellery" => "Jewellery",
    "hardware" => "Hardware",
    "services" => "Service",
    "printing" => "Flex & Printing",
    "gym" => "Membership",
    "bar" => "Whisky",
    "general" => "General",
  ];
  return $fallback[$kind] ?? "General";
}

function pos_default_item_unit($biz) {
  $kind = pos_shop_kind($biz);
  if ($kind === "printing") return "SQFT";
  if ($kind === "bar") return "ML";
  return ($kind === "spice" || $kind === "grocery") ? "GM" : "PCS";
}

function pos_ensure_item_unit_columns() {
  static $done = false;
  if ($done) return;
  $done = true;
  pos_ensure_columns("items", [
    "base_unit" => "VARCHAR(32) NOT NULL DEFAULT 'GM'",
    "unit" => "VARCHAR(32) NULL",
    "hsn" => "VARCHAR(32) NULL",
    "image_url" => "MEDIUMTEXT NULL",
    "color" => "VARCHAR(64) NULL",
    "color_image" => "MEDIUMTEXT NULL",
    "size" => "VARCHAR(32) NULL",
    "wearer_type" => "VARCHAR(16) NULL",
    "barcode" => "VARCHAR(64) NULL",
    "barcode_tracked" => "TINYINT(1) NOT NULL DEFAULT 0",
    "mrp" => "DECIMAL(12,2) NULL",
    "brand" => "VARCHAR(128) NULL",
    "brand_id" => "VARCHAR(255) NULL",
    "min_billing_qty" => "DECIMAL(12,4) NOT NULL DEFAULT 0",
    "custom_unit" => "VARCHAR(32) NULL",
  ]);
  try { pos_ensure_rate_precision(); } catch (Throwable $e) { /* rate precision optional */ }
}

function pos_item_image_url($body) {
  if (!is_array($body) || !array_key_exists("image_url", $body)) return null;
  $img = (string) $body["image_url"];
  if ($img === "") return "";
  if (strpos($img, "data:image/") !== 0) pos_send(400, ["error" => "Item image must be an uploaded image"]);
  if (strlen($img) > 6000000) pos_send(400, ["error" => "Item image is too large"]);
  return $img;
}

function pos_slim_catalog_item($row) {
  if (!is_array($row)) return $row;
  $url = (string) ($row["image_url"] ?? "");
  $flag = $row["has_image"] ?? false;
  $has = $url !== "" || $flag === true || $flag === 1 || $flag === "1";
  if (strpos($url, "data:") === 0) {
    unset($row["image_url"]);
    $has = true;
  }
  $row["has_image"] = $has;
  if (array_key_exists("barcode", $row) && $row["barcode"] !== null && $row["barcode"] !== "") {
    $row["barcode"] = (string) $row["barcode"];
  }
  return $row;
}

function pos_slim_catalog_items($rows) {
  if (!is_array($rows)) return [];
  $out = [];
  foreach ($rows as $row) $out[] = pos_slim_catalog_item($row);
  return $out;
}

function pos_catalog_item_select_sql() {
  return "id, code, name, local_name, category, subcategory, color, size, wearer_type, base_unit, unit, purchase_rate, retail_rate, b2b_rate, gst_rate, hsn, barcode, barcode_tracked, mrp, brand, brand_id, stock_gm, reorder_level_gm, status, business_id, generic_name, medicine_type, manufacturer, pack_size, pack_unit, units_per_pack, batch_no, default_expiry, (image_url IS NOT NULL AND image_url <> '') AS has_image";
}

function pos_catalog_items($bid) {
  try {
    $items = pos_slim_catalog_items(pos_q(
      "SELECT " . pos_catalog_item_select_sql() . " FROM items WHERE business_id = ? ORDER BY category, subcategory, name",
      "s",
      [$bid]
    ));
  } catch (Exception $e) {
    $items = pos_slim_catalog_items(pos_q("SELECT * FROM items WHERE business_id = ? ORDER BY category, subcategory, name", "s", [$bid]));
  }
  try {
    $batches = pos_q(
      "SELECT item_id, batch_no, DATE_FORMAT(expiry_date, '%Y-%m-%d') AS expiry_date
       FROM stock_batches
       WHERE business_id = ? AND remaining_gm > 0
       ORDER BY (expiry_date IS NULL), expiry_date ASC, created_at ASC",
      "s",
      [$bid]
    );
    $first = [];
    foreach ($batches as $row) {
      $id = $row["item_id"] ?? "";
      if ($id !== "" && !isset($first[$id])) $first[$id] = $row;
    }
    foreach ($items as &$item) {
      $batch = $first[$item["id"] ?? ""] ?? null;
      if (!$batch) continue;
      if (trim((string) ($item["batch_no"] ?? "")) === "") $item["batch_no"] = $batch["batch_no"] ?? "";
      if (trim((string) ($item["default_expiry"] ?? "")) === "") $item["default_expiry"] = $batch["expiry_date"] ?? "";
      $item["primary_batch_no"] = $batch["batch_no"] ?? "";
      $item["primary_expiry"] = $batch["expiry_date"] ?? "";
    }
    unset($item);
  } catch (Exception $e) { /* optional */ }
  try {
    $codes = pos_q("SELECT item_id, barcode, kind, status FROM item_barcodes WHERE business_id = ?", "s", [$bid]);
    $byItem = [];
    foreach ($codes as $row) {
      $id = $row["item_id"] ?? "";
      if ($id === "") continue;
      if (!isset($byItem[$id])) $byItem[$id] = [];
      $byItem[$id][] = [
        "barcode" => (string) ($row["barcode"] ?? ""),
        "kind" => $row["kind"] ?? "own",
        "status" => $row["status"] ?? "active",
      ];
    }
    foreach ($items as &$item) {
      $extra = $byItem[$item["id"] ?? ""] ?? [];
      $item["barcodes"] = $extra;
      $own = "";
      foreach ($extra as $bc) {
        if (strtolower((string) ($bc["kind"] ?? "")) === "own" && ($bc["barcode"] ?? "") !== "") {
          $own = $bc["barcode"];
          break;
        }
      }
      if ($own === "" && $extra) $own = $extra[0]["barcode"] ?? "";
      $cur = trim((string) ($item["barcode"] ?? ""));
      $item["barcode"] = $cur !== "" ? $cur : $own;
    }
    unset($item);
  } catch (Exception $e) { /* optional */ }
  return $items;
}

function pos_customer_label($customer) {
  if (!is_array($customer)) return "Walk-in";
  $biz = trim((string) ($customer["business_name"] ?? ""));
  if ($biz !== "") return $biz;
  $name = trim((string) ($customer["name"] ?? ""));
  if ($name !== "") return $name;
  return "Walk-in";
}

function pos_item_wearer_label($raw) {
  $v = pos_item_wearer($raw);
  if ($v === "girls") return "Girls";
  if ($v === "boys") return "Boys";
  if ($v === "female") return "Female";
  if ($v === "male") return "Male";
  if ($v === "kids") return "Kids";
  if ($v === "unisex") return "Unisex";
  return "";
}

function pos_item_bill_name($item) {
  if (!is_array($item)) return "Item";
  $name = trim((string) ($item["name"] ?? "Item"));
  if ($name === "") $name = "Item";
  $wear = pos_item_wearer_label($item["wearer_type"] ?? "");
  $color = trim((string) ($item["color"] ?? ""));
  $size = trim((string) ($item["size"] ?? ""));
  $bits = [];
  if ($wear !== "") $bits[] = $wear;
  if ($color !== "") $bits[] = $color;
  if ($size !== "") $bits[] = "Sz " . $size;
  return $bits ? $name . " (" . implode(" · ", $bits) . ")" : $name;
}

function pos_item_wearer($raw) {
  $v = strtolower(trim((string) $raw));
  if ($v === "girl" || $v === "girls") return "girls";
  if ($v === "boy" || $v === "boys") return "boys";
  if ($v === "female" || $v === "women" || $v === "woman" || $v === "ladies" || $v === "lady") return "female";
  if ($v === "male" || $v === "men" || $v === "man" || $v === "gents" || $v === "gent") return "male";
  if ($v === "kids" || $v === "kid" || $v === "children" || $v === "child") return "kids";
  if ($v === "unisex") return "unisex";
  return "";
}

function pos_item_status($raw) {
  return strtolower(trim((string) $raw)) === "inactive" ? "inactive" : "active";
}

function pos_item_unit($item) {
  $raw = is_array($item) ? ($item["base_unit"] ?? $item["unit"] ?? "GM") : $item;
  if (function_exists("pos_unit_code")) return pos_unit_code($raw);
  $key = strtoupper(preg_replace("/[^A-Z0-9]/", "", (string) $raw));
  $alias = [
    "G" => "GM", "GRAM" => "GM", "GRAMS" => "GM", "GM" => "GM",
    "KG" => "KG", "KILO" => "KG", "KILOGRAM" => "KG",
    "ML" => "ML", "MILLILITRE" => "ML", "MILLILITER" => "ML",
    "L" => "LTR", "LTR" => "LTR", "LITRE" => "LTR", "LITER" => "LTR",
    "PCS" => "PCS", "PC" => "PCS", "QTY" => "PCS", "NOS" => "PCS", "NO" => "PCS",
    "COUNT" => "PCS", "UNIT" => "PCS", "UNITS" => "PCS",
  ];
  if (isset($alias[$key])) return $alias[$key];
  return $key !== "" ? $key : "GM";
}

function pos_line_amount($quantityGm, $ratePerKg, $unit = "GM") {
  $q = (float) $quantityGm;
  $r = (float) $ratePerKg;
  $code = pos_item_unit($unit);
  if (function_exists("pos_unit_is_count") && pos_unit_is_count($code)) return $q * $r;
  if ($code === "PCS") return $q * $r;
  return ($q / 1000) * $r;
}

function pos_line_amount_for_item($quantityGm, $rate, $item) {
  $code = pos_item_unit($item);
  if (function_exists("pos_unit_is_count") && pos_unit_is_count($code, $item)) {
    return ((float) $quantityGm) * (float) $rate;
  }
  return pos_line_amount($quantityGm, $rate, $code);
}

function pos_stock_value_sql() {
  return "SELECT COALESCE(SUM(CASE WHEN LOWER(COALESCE(u.family,'')) = 'count' OR UPPER(REPLACE(COALESCE(i.base_unit, i.unit, 'GM'), ' ', '')) IN ('PCS','PC','QTY','NOS','NO','COUNT','UNIT','UNITS') THEN i.stock_gm * i.purchase_rate ELSE i.stock_gm/1000.0 * i.purchase_rate END),0) AS value FROM items i LEFT JOIN inventory_units u ON u.business_id = i.business_id AND u.code = COALESCE(i.base_unit, i.unit) WHERE i.business_id = ?";
}

function pos_indian_fy($ymd = null) {
  $s = substr((string) ($ymd ?: date("Y-m-d")), 0, 10);
  if (!preg_match("/^(\\d{4})-(\\d{2})-(\\d{2})$/", $s, $m)) {
    $s = date("Y-m-d");
    preg_match("/^(\\d{4})-(\\d{2})-(\\d{2})$/", $s, $m);
  }
  $year = (int) $m[1];
  $month = (int) $m[2];
  $startYear = $month >= 4 ? $year : $year - 1;
  $endYear = $startYear + 1;
  return [
    "from" => sprintf("%d-04-01", $startYear),
    "to" => sprintf("%d-03-31", $endYear),
    "label" => sprintf("FY %d–%02d", $startYear, $endYear % 100),
  ];
}

function pos_round2($n) {
  return round((float) $n, 2);
}

function pos_round8($n) {
  return round((float) $n, 8);
}

function pos_round4($n) {
  return pos_round8($n);
}

function pos_pay_modes() {
  return [
    "cash" => "Cash",
    "upi" => "UPI",
    "bank-transfer" => "Bank Transfer",
    "neft" => "NEFT",
    "rtgs" => "RTGS",
    "imps" => "IMPS",
    "cheque" => "Cheque",
    "card" => "Card",
    "wallet" => "Wallet",
    "other" => "Other",
  ];
}

function pos_pay_normalize($raw) {
  $m = strtolower(trim((string) $raw));
  $m = preg_replace("/[\s_]+/", "-", $m);
  if ($m === "bank" || $m === "banktransfer" || $m === "net-banking" || $m === "netbanking") return "bank-transfer";
  if ($m === "check") return "cheque";
  if ($m === "credit-card" || $m === "debit-card") return "card";
  if ($m === "creditnote") return "credit-note";
  if ($m === "storecredit") return "store-credit";
  return $m !== "" ? $m : "cash";
}

function pos_pay_is_money($raw) {
  $modes = pos_pay_modes();
  return isset($modes[pos_pay_normalize($raw)]);
}

function pos_pay_is_sale($raw) {
  $m = pos_pay_normalize($raw);
  return $m === "credit" || pos_pay_is_money($m);
}

function pos_is_business_admin($user) {
  return ($user["role"] ?? "") === "business_admin";
}

function pos_require_business_admin_delete($user, $label = "payment entries") {
  if (!pos_is_business_admin($user)) {
    pos_send(403, ["error" => "Only the business admin can delete {$label}", "php" => true]);
  }
}

function pos_uuid() {
  $d = random_bytes(16);
  $d[6] = chr((ord($d[6]) & 0x0f) | 0x40);
  $d[8] = chr((ord($d[8]) & 0x3f) | 0x80);
  $h = bin2hex($d);
  return substr($h, 0, 8) . "-" . substr($h, 8, 4) . "-" . substr($h, 12, 4) . "-" . substr($h, 16, 4) . "-" . substr($h, 20, 12);
}

function pos_sha256($v) {
  return hash("sha256", (string) $v);
}

function pos_new_token() {
  return bin2hex(random_bytes(32));
}

function pos_json_body($raw) {
  $j = json_decode((string) $raw, true);
  return is_array($j) ? $j : [];
}

function pos_remember($body) {
  $v = $body["remember"] ?? false;
  return $v === true || $v === "true" || $v === "1" || $v === "on";
}

function pos_ttl($remember) {
  return $remember ? 30 * 24 * 3600 : 12 * 3600;
}

function pos_secure_cookie() {
  $proto = strtolower(explode(",", (string) ($_SERVER["HTTP_X_FORWARDED_PROTO"] ?? ""))[0]);
  return pos_env("COOKIE_SECURE") === "1" || $proto === "https" || (!empty($_SERVER["HTTPS"]) && $_SERVER["HTTPS"] !== "off");
}

function pos_set_cookie($name, $value, $ttl) {
  $ttl = (int) $ttl;
  $secure = pos_secure_cookie() ? "; Secure" : "";
  $exp = gmdate("D, d M Y H:i:s", time() + $ttl) . " GMT";
  header(
    "Set-Cookie: " . $name . "=" . rawurlencode($value) .
    "; Expires=" . $exp . "; Max-Age=" . $ttl . "; Path=/; HttpOnly; SameSite=Lax" . $secure,
    false
  );
}

function pos_clear_cookie($name) {
  $secure = pos_secure_cookie() ? "; Secure" : "";
  header(
    "Set-Cookie: " . $name . "=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; Path=/; HttpOnly; SameSite=Lax" . $secure,
    false
  );
}

function pos_ip_clean($ip) {
  $ip = trim((string) $ip);
  if (str_starts_with(strtolower($ip), "::ffff:")) $ip = substr($ip, 7);
  $zone = strpos($ip, "%");
  if ($zone !== false) $ip = substr($ip, 0, $zone);
  if (str_starts_with($ip, "[") && str_contains($ip, "]")) $ip = substr($ip, 1, strpos($ip, "]") - 1);
  if (substr_count($ip, ".") === 3 && substr_count($ip, ":") === 1) $ip = explode(":", $ip)[0];
  return $ip;
}

function pos_ip() {
  $candidates = array_map("trim", explode(",", (string) ($_SERVER["HTTP_X_FORWARDED_FOR"] ?? "")));
  $candidates[] = (string) ($_SERVER["REMOTE_ADDR"] ?? "");
  $fallback = "";
  foreach ($candidates as $candidate) {
    $ip = pos_ip_clean($candidate);
    if ($ip === "") continue;
    if ($fallback === "") $fallback = $ip;
    $private = function_exists("pos_ip_is_private")
      ? pos_ip_is_private($ip)
      : ($ip === "localhost" || str_starts_with($ip, "10.") || str_starts_with($ip, "192.168.") || str_starts_with($ip, "127."));
    if (!$private) return $ip;
  }
  return $fallback;
}

function pos_ua() {
  return substr((string) ($_SERVER["HTTP_USER_AGENT"] ?? ""), 0, 250);
}

function pos_cookie($name) {
  return isset($_COOKIE[$name]) ? (string) $_COOKIE[$name] : "";
}

function pos_shop_today_ymd() {
  try {
    return (new DateTime("now", new DateTimeZone("Asia/Kolkata")))->format("Y-m-d");
  } catch (Exception $e) {
    return gmdate("Y-m-d");
  }
}

function pos_calendar_ymd($value) {
  if ($value instanceof DateTimeInterface) return $value->format("Y-m-d");
  if (preg_match('/(\d{4}-\d{2}-\d{2})/', (string) $value, $m)) return $m[1];
  return "";
}

function pos_public_status($b) {
  if (!$b) return "inactive";
  $st = (string) ($b["status"] ?? "");
  if ($st === "deleted") return "inactive";
  if ($st === "suspended" || $st === "inactive") return $st;
  $exp = pos_calendar_ymd($b["subscription_expires_at"] ?? "");
  if ($exp !== "" && $exp < pos_shop_today_ymd()) return "expired";
  return $st !== "" ? $st : "active";
}

function pos_subscription_block($status) {
  if ($status === "expired") {
    return [
      "code" => "subscription_expired",
      "title" => "Subscription Expired!",
      "error" => "Your business subscription has expired. Please renew your subscription to continue using ATAV POS.",
    ];
  }
  if ($status === "suspended") {
    return [
      "code" => "subscription_suspended",
      "title" => "Account suspended",
      "error" => "This business account is suspended. Contact support to restore access.",
    ];
  }
  if ($status === "inactive") {
    return [
      "code" => "subscription_inactive",
      "title" => "Account inactive",
      "error" => "This business account is inactive. Contact support to restore access.",
    ];
  }
  return null;
}

function pos_plan_brief($planId) {
  if (!$planId) return null;
  $rows = pos_q("SELECT id, code, name, fee_monthly FROM subscription_plans WHERE id = ? LIMIT 1", "s", [$planId]);
  $p = $rows[0] ?? null;
  if (!$p) return null;
  return [
    "id" => $p["id"],
    "code" => $p["code"] ?? null,
    "name" => $p["name"] ?? null,
    "fee_monthly" => $p["fee_monthly"] ?? null,
  ];
}

function pos_subscription_denial($business, $status) {
  $block = pos_subscription_block($status) ?: pos_subscription_block("inactive");
  $plan = pos_plan_brief($business["plan_id"] ?? null);
  $exp = pos_calendar_ymd($business["subscription_expires_at"] ?? "");
  return [
    "ok" => false,
    "code" => $block["code"],
    "title" => $block["title"],
    "error" => $block["error"],
    "status" => $status,
    "business" => [
      "id" => $business["id"] ?? null,
      "name" => $business["name"] ?? null,
      "subscription_expires_at" => $exp !== "" ? $exp : null,
    ],
    "plan" => $plan,
  ];
}

function pos_reject_inactive_subscription($auth, $path = "") {
  if (!$auth || !empty($auth["impersonatorAdminId"])) return;
  $status = pos_public_status($auth["business"] ?? null);
  if ($status === "active" || !pos_subscription_block($status)) return;
  if ($status === "expired" && $path === "billing/renewal") return;
  pos_send(403, pos_subscription_denial($auth["business"] ?? [], $status));
}

function pos_add_years_ymd($ymd, $years = 1) {
  $dt = DateTime::createFromFormat("!Y-m-d", (string) $ymd, new DateTimeZone("UTC"));
  if (!$dt) return "";
  $dt->modify("+" . (int) $years . " year");
  return $dt->format("Y-m-d");
}

function pos_extend_expiry_ymd($current, $today, $years = 1) {
  $cur = pos_calendar_ymd($current);
  $base = ($cur !== "" && $cur > $today) ? $cur : $today;
  return pos_add_years_ymd($base, $years);
}

function pos_ensure_subscription_history() {
  static $done = false;
  if ($done) return;
  pos_q("CREATE TABLE IF NOT EXISTS business_subscription_events (
    id VARCHAR(255) PRIMARY KEY,
    business_id VARCHAR(255) NOT NULL,
    action VARCHAR(32) NOT NULL,
    status VARCHAR(32) NULL,
    plan_id VARCHAR(255) NULL,
    expires_at DATE NULL,
    note VARCHAR(255) NULL,
    actor_email VARCHAR(255) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX idx_bse_biz (business_id, created_at)
  )");
  $done = true;
}

function pos_record_subscription_event($businessId, $action, $status, $planId, $expiresAt, $note, $actorEmail) {
  if (!$businessId) return;
  try {
    pos_ensure_subscription_history();
    pos_q(
      "INSERT INTO business_subscription_events (id, business_id, action, status, plan_id, expires_at, note, actor_email)
       VALUES (?,?,?,?,?,NULLIF(?, ''),?,?)",
      "ssssssss",
      [
        pos_uuid(),
        $businessId,
        substr((string) $action, 0, 32),
        (string) $status,
        (string) $planId,
        pos_calendar_ymd($expiresAt),
        substr((string) $note, 0, 255),
        (string) $actorEmail,
      ]
    );
  } catch (Exception $e) { /* history is best-effort */ }
}

function pos_subscription_snapshot($bid) {
  $rows = pos_q("SELECT subscription_expires_at, status, plan_id FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]);
  $b = $rows[0] ?? [];
  $exp = pos_normalize_date_only($b["subscription_expires_at"] ?? null);
  $days = null;
  if ($exp) {
    $today = pos_shop_today_ymd();
    $days = (int) round((strtotime($exp . " 00:00:00") - strtotime($today . " 00:00:00")) / 86400);
  }
  return [
    "expires_at" => $exp,
    "days_left" => $days,
    "status" => pos_public_status($b),
  ];
}

function pos_display_name($u) {
  $joined = trim(($u["first_name"] ?? "") . " " . ($u["last_name"] ?? ""));
  return $joined !== "" ? $joined : ($u["email"] ?? "User");
}

function pos_parse_perms($user) {
  $defaults = pos_default_perms($user["role"] ?? "staff");
  $parsed = [];
  if (!empty($user["permissions_json"])) {
    $p = json_decode($user["permissions_json"], true);
    if (is_array($p)) $parsed = $p;
  }
  foreach ($defaults as $key => $value) {
    if (!array_key_exists($key, $parsed)) $parsed[$key] = $value;
  }
  return $parsed;
}

function pos_staff_me_payload($staff) {
  pos_ensure_i18n_columns();
  $status = pos_public_status($staff["business"]);
  $plan = null;
  if (!empty($staff["business"]["plan_id"])) {
    $pr = pos_q("SELECT id, code, name, fee_monthly FROM subscription_plans WHERE id = ? LIMIT 1", "s", [$staff["business"]["plan_id"]]);
    $plan = $pr[0] ?? null;
  }
  return [
    "ok" => true,
    "type" => "staff",
    "user" => [
      "id" => $staff["user"]["id"],
      "email" => $staff["user"]["email"],
      "name" => pos_display_name($staff["user"]),
      "role" => $staff["user"]["role"],
      "permissions" => pos_parse_perms($staff["user"]),
      "branch_id" => $staff["branchId"],
      "locale" => pos_normalize_locale($staff["user"]["locale"] ?? ""),
    ],
    "business" => [
      "id" => $staff["business"]["id"] ?? null,
      "name" => $staff["business"]["name"] ?? null,
      "status" => $status,
      "category" => $staff["business"]["category"] ?? null,
      "business_type" => $staff["business"]["business_type"] ?? null,
      "bar_enabled" => (int) ($staff["business"]["bar_enabled"] ?? 0),
      "resort_enabled" => (int) ($staff["business"]["resort_enabled"] ?? 0),
      "zomato_allowed" => ((int) ($staff["business"]["zomato_allowed"] ?? 0)) === 1 ? 1 : 0,
      "swiggy_allowed" => ((int) ($staff["business"]["swiggy_allowed"] ?? 0)) === 1 ? 1 : 0,
      "qr_module" => ((int) ($staff["business"]["qr_module"] ?? 0)) === 1 ? 1 : 0,
      "online_store" => pos_online_store_flag($staff["business"]["online_store"] ?? 0),
      "store_banner_allowed" => pos_online_store_flag($staff["business"]["store_banner_allowed"] ?? 0),
      "ecommerce_store" => pos_online_store_flag($staff["business"]["ecommerce_store"] ?? 0),
      "plan_id" => $staff["business"]["plan_id"] ?? null,
      "subscription_expires_at" => $staff["business"]["subscription_expires_at"] ?? null,
    ],
    "plan" => $plan,
    "devToolsAllowed" => pos_env("POS_DEV_TOOLS", "1") !== "0",
    "impersonating" => !empty($staff["impersonatorAdminId"]),
    "impersonator" => $staff["impersonator"] ?? null,
  ];
}

function pos_known_roles() {
  return ["business_admin", "branch_manager", "manager", "cashier", "captain", "kitchen", "stock_manager", "accountant", "staff", "bartender", "receptionist", "reservation_executive", "housekeeping", "maintenance", "property_manager", "resort_owner", "restaurant_manager", "restaurant_staff"];
}

function pos_default_perms($role) {
  $all = [
    "dashboard" => true, "counter" => true, "items" => true, "customers" => true, "packs" => true,
    "orders" => true, "purchases" => true, "suppliers" => true, "stock" => true, "staff" => true,
    "branches" => true, "devices" => true, "reports" => true, "growth" => true, "accounts" => true, "settings" => true,
    "support" => true, "discount" => true, "loyalty" => true, "offers" => true, "damage" => true, "kot" => true, "rooms" => true,
  ];
  if ($role === "business_admin" || $role === "resort_owner") return $all;
  if ($role === "branch_manager" || $role === "manager" || $role === "property_manager") {
    return array_merge($all, [
      "staff" => $role === "branch_manager",
      "settings" => $role === "branch_manager",
      "discount" => true,
      "accounts" => true,
    ]);
  }
  if ($role === "cashier") {
    return ["dashboard" => true, "counter" => true, "customers" => true, "orders" => true, "accounts" => true, "support" => true, "discount" => true, "loyalty" => true, "offers" => true, "kot" => true, "rooms" => true];
  }
  if ($role === "receptionist" || $role === "reservation_executive") {
    return ["dashboard" => true, "counter" => true, "customers" => true, "orders" => true, "rooms" => true, "support" => true, "kot" => true];
  }
  if ($role === "housekeeping" || $role === "maintenance") {
    return ["dashboard" => true, "rooms" => true, "support" => true];
  }
  if ($role === "restaurant_manager" || $role === "restaurant_staff") {
    return ["dashboard" => true, "counter" => true, "kot" => true, "customers" => true, "orders" => true, "support" => true];
  }
  if ($role === "bartender") {
    return ["dashboard" => true, "counter" => true, "customers" => true, "orders" => true, "support" => true];
  }
  if ($role === "captain") {
    return ["dashboard" => true, "counter" => true, "kot" => true, "customers" => true, "orders" => true, "support" => true];
  }
  if ($role === "kitchen") {
    return ["dashboard" => true, "kot" => true, "support" => true];
  }
  if ($role === "stock_manager") {
    return ["dashboard" => true, "items" => true, "stock" => true, "purchases" => true, "suppliers" => true, "reports" => true, "growth" => true, "support" => true, "damage" => true];
  }
  if ($role === "accountant") {
    return ["dashboard" => true, "reports" => true, "growth" => true, "accounts" => true, "purchases" => true, "suppliers" => true, "customers" => true, "orders" => true, "support" => true];
  }
  return ["dashboard" => true, "counter" => true, "support" => true];
}

function pos_master_staff_fields($body, $existingId = "") {
  $name = trim((string) ($body["name"] ?? $body["first_name"] ?? ""));
  if ($name === "") pos_send(400, ["error" => "Staff name is required"]);
  if (strlen($name) > 120) $name = substr($name, 0, 120);
  $email = strtolower(trim((string) ($body["email"] ?? "")));
  if ($email === "" || !filter_var($email, FILTER_VALIDATE_EMAIL)) pos_send(400, ["error" => "Enter a valid email"]);
  $bid = trim((string) ($body["business_id"] ?? ""));
  $shops = $bid !== "" ? pos_q("SELECT id, name FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]) : [];
  if (!$shops) pos_send(400, ["error" => "Choose a shop"]);
  $role = (string) ($body["role"] ?? "staff");
  if (!in_array($role, pos_known_roles(), true)) $role = "staff";
  $username = trim((string) ($body["username"] ?? ""));
  if ($username === "") $username = explode("@", $email)[0];
  $username = substr($username, 0, 64);
  $mobile = substr(trim((string) ($body["mobile"] ?? "")), 0, 32);
  $status = strtolower((string) ($body["status"] ?? "active")) === "inactive" ? "inactive" : "active";
  $password = (string) ($body["password"] ?? "");
  if ($existingId === "") {
    if (strlen($password) < 8) pos_send(400, ["error" => "Password must be 8+ characters"]);
  } elseif ($password !== "" && strlen($password) < 8) {
    pos_send(400, ["error" => "Password must be 8+ characters"]);
  }
  $branchId = trim((string) ($body["branch_id"] ?? ""));
  if ($branchId !== "") {
    $own = pos_q("SELECT id FROM branches WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$branchId, $bid]);
    if (!$own) pos_send(400, ["error" => "That branch is not on this shop"]);
  } else {
    $first = pos_q("SELECT id FROM branches WHERE business_id = ? ORDER BY name LIMIT 1", "s", [$bid]);
    $branchId = (string) ($first[0]["id"] ?? "");
  }
  $emailDup = pos_q("SELECT id FROM staff_users WHERE LOWER(email) = ? AND id <> ? LIMIT 1", "ss", [$email, $existingId]);
  if ($emailDup) pos_send(400, ["error" => "That email is already used"]);
  if ($username !== "") {
    $userDup = pos_q(
      "SELECT id FROM staff_users WHERE business_id = ? AND username = ? AND id <> ? LIMIT 1",
      "sss",
      [$bid, $username, $existingId]
    );
    if ($userDup) pos_send(400, ["error" => "That username is already used in this shop"]);
  }
  return [
    "name" => $name,
    "email" => $email,
    "business_id" => $bid,
    "business_name" => $shops[0]["name"] ?? "",
    "role" => $role,
    "username" => $username,
    "mobile" => $mobile,
    "status" => $status,
    "password" => $password,
    "branch_id" => $branchId,
  ];
}

function pos_list_branches($bid) {
  return pos_q(
    "SELECT b.*,
      (SELECT s.username FROM staff_users s
       WHERE s.branch_id = b.id AND s.business_id = b.business_id AND s.role = 'branch_manager'
       ORDER BY s.created_at DESC LIMIT 1) AS login_username
     FROM branches b
     WHERE b.business_id = ?
     ORDER BY b.name",
    "s",
    [$bid]
  );
}

function pos_upsert_branch_login($bid, $branchId, $branchName, $username, $password, $isCreate, $status) {
  $staffStatus = strtolower((string) ($status ?: "active")) === "inactive" ? "inactive" : "active";
  $uname = strtolower(trim((string) $username));
  $existing = pos_q(
    "SELECT id, username, email FROM staff_users
     WHERE business_id = ? AND branch_id = ? AND role = 'branch_manager'
     ORDER BY created_at DESC LIMIT 1",
    "ss",
    [$bid, $branchId]
  );
  $row = $existing[0] ?? null;

  if ($uname === "") {
    if ($isCreate) pos_send(400, ["error" => "Branch login user ID is required"]);
    if ($row) {
      pos_q("UPDATE staff_users SET status = ? WHERE id = ? AND business_id = ?", "sss", [$staffStatus, $row["id"], $bid]);
    }
    return;
  }
  if (!preg_match("/^[a-z0-9._-]{3,32}$/", $uname)) {
    pos_send(400, ["error" => "Login user ID must be 3–32 letters, numbers, dot, dash, or underscore"]);
  }
  $pwd = (string) $password;
  if ($isCreate && strlen($pwd) < 8) pos_send(400, ["error" => "Password must be 8+ characters"]);
  if ($pwd !== "" && strlen($pwd) < 8) pos_send(400, ["error" => "Password must be 8+ characters"]);

  $taken = pos_q("SELECT id FROM staff_users WHERE LOWER(username) = ? LIMIT 1", "s", [$uname]);
  if ($taken && (!$row || $taken[0]["id"] !== $row["id"])) {
    pos_send(400, ["error" => "This login user ID is already taken"]);
  }

  $perms = json_encode(pos_default_perms("branch_manager"));
  $display = trim((string) $branchName);
  if ($display === "") $display = "Branch";

  if ($row) {
    pos_q(
      "UPDATE staff_users SET username=?, first_name=?, status=?, permissions_json=?, branch_id=?
       WHERE id=? AND business_id=?",
      "sssssss",
      [$uname, $display, $staffStatus, $perms, $branchId, $row["id"], $bid]
    );
    if ($pwd !== "") {
      if (function_exists("pos_ensure_staff_lock_columns")) pos_ensure_staff_lock_columns();
      pos_q(
        "UPDATE staff_users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id=? AND business_id=?",
        "sss",
        [pos_hash_password($pwd), $row["id"], $bid]
      );
    }
    return;
  }

  if ($pwd === "") pos_send(400, ["error" => "Password is required for a new branch login"]);
  $id = pos_uuid();
  $email = $uname . "@branch.local";
  $emailTaken = pos_q("SELECT id FROM staff_users WHERE LOWER(email) = ? LIMIT 1", "s", [$email]);
  if ($emailTaken) $email = $uname . "." . substr((string) $branchId, 0, 8) . "@branch.local";
  pos_q(
    "INSERT INTO staff_users (
       id, clerk_user_id, email, first_name, last_name, role, status, password_hash,
       business_id, branch_id, permissions_json, username, mobile
     ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    "sssssssssssss",
    [
      $id, "local:{$id}", $email, $display, "", "branch_manager", $staffStatus, pos_hash_password($pwd),
      $bid, $branchId, $perms, $uname, null,
    ]
  );
}

function pos_can($user, $module) {
  if (($user["role"] ?? "") === "business_admin") return true;
  $perms = pos_parse_perms($user);
  return !empty($perms[$module]);
}

function pos_require_checkout() {
  $file = __DIR__ . "/pos-checkout.php";
  if (!is_file($file)) {
    pos_send(503, [
      "error" => "pos-checkout.php is missing on the server.",
      "php" => true,
      "hint" => "Upload pos-checkout.php from the latest deploy bundle to public_html, then hard-refresh.",
    ]);
  }
  require_once $file;
}

function pos_require_holds() {
  $file = __DIR__ . "/pos-holds.php";
  if (!is_file($file)) {
    pos_send(503, [
      "error" => "pos-holds.php is missing on the server.",
      "php" => true,
      "hint" => "Upload pos-holds.php from the latest deploy bundle to public_html, then hard-refresh.",
    ]);
  }
  require_once $file;
}

function pos_require_kots() {
  $file = __DIR__ . "/pos-kots.php";
  if (!is_file($file)) {
    pos_send(503, [
      "error" => "pos-kots.php is missing on the server.",
      "php" => true,
      "hint" => "Upload pos-kots.php from the latest deploy bundle to public_html, then hard-refresh.",
    ]);
  }
  require_once $file;
}

function pos_require_backup() {
  $file = __DIR__ . "/pos-backup.php";
  if (!is_file($file)) {
    pos_send(503, [
      "error" => "pos-backup.php is missing on the server.",
      "php" => true,
      "hint" => "Upload pos-backup.php from the latest deploy bundle to public_html, then hard-refresh.",
    ]);
  }
  require_once $file;
}

function pos_is_returns_path($path) {
  $p = (string) $path;
  return $p === "returns" || strpos($p, "returns/") === 0;
}

function pos_require_returns() {
  $file = __DIR__ . "/pos-returns.php";
  if (!is_file($file)) {
    pos_send(503, [
      "error" => "pos-returns.php is missing on the server.",
      "php" => true,
      "hint" => "Upload pos-returns.php from the latest deploy bundle to public_html, then hard-refresh.",
    ]);
  }
  require_once $file;
}

function pos_is_advanced_path($path) {
  $p = (string) $path;
  return $p === "barcodes" || strpos($p, "barcodes/") === 0
    || $p === "damage" || strpos($p, "damage/") === 0
    || $p === "loyalty" || strpos($p, "loyalty/") === 0
    || $p === "batches" || strpos($p, "batches/") === 0
    || $p === "stock/ledger" || $p === "stock/movements"
    || (bool) preg_match('#^items/[^/]+/barcodes$#', $p);
}

function pos_require_advanced() {
  $file = __DIR__ . "/pos-advanced.php";
  if (!is_file($file)) {
    pos_send(503, [
      "error" => "pos-advanced.php is missing on the server.",
      "php" => true,
      "hint" => "Upload pos-advanced.php from the latest deploy bundle to public_html, then hard-refresh.",
    ]);
  }
  require_once $file;
}

function pos_require_taxes() {
  $file = __DIR__ . "/pos-taxes.php";
  if (!is_file($file)) {
    pos_send(503, [
      "error" => "pos-taxes.php is missing on the server.",
      "php" => true,
      "hint" => "Upload pos-taxes.php from the latest deploy bundle to public_html, then hard-refresh.",
    ]);
  }
  require_once $file;
}

function pos_require_units() {
  $file = __DIR__ . "/pos-units.php";
  if (!is_file($file)) {
    pos_send(503, [
      "error" => "pos-units.php is missing on the server.",
      "php" => true,
      "hint" => "Upload pos-units.php from the latest deploy bundle to public_html, then hard-refresh.",
    ]);
  }
  require_once $file;
}

function pos_require_brands() {
  $file = __DIR__ . "/pos-brands.php";
  if (!is_file($file)) {
    pos_send(503, [
      "error" => "pos-brands.php is missing on the server.",
      "php" => true,
      "hint" => "Upload pos-brands.php from the latest deploy bundle to public_html, then hard-refresh.",
    ]);
  }
  require_once $file;
}

function pos_ensure_held_bills_schema() {
  static $done = false;
  if ($done) return;
  $done = true;
  $db = pos_db();
  @$db->query(
    "CREATE TABLE IF NOT EXISTS held_bills (
      id VARCHAR(255) PRIMARY KEY,
      business_id VARCHAR(255) NOT NULL,
      branch_id VARCHAR(255) NULL,
      user_id VARCHAR(255) NULL,
      label VARCHAR(128) NULL,
      payload_json MEDIUMTEXT NOT NULL,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX (business_id)
    )"
  );
}

function pos_ensure_sales_schema() {
  static $done = false;
  if ($done) return;
  $done = true;
  $db = pos_db();
  $cols = [
    "discount" => "DECIMAL(12,2) NOT NULL DEFAULT 0",
    "branch_id" => "VARCHAR(255) NULL",
    "cashier_id" => "VARCHAR(255) NULL",
    "payment_status" => "VARCHAR(32) NOT NULL DEFAULT 'paid'",
    "status" => "VARCHAR(32) NOT NULL DEFAULT 'confirmed'",
    "pack_id" => "VARCHAR(255) NULL",
    "pack_name" => "VARCHAR(255) NULL",
    "pack_count" => "INT NULL",
    "qr_order_id" => "VARCHAR(255) NULL",
    "table_no" => "VARCHAR(64) NULL",
    "doctor_rx" => "VARCHAR(180) NULL",
    "customer_address" => "VARCHAR(500) NULL",
    "customer_mobile" => "VARCHAR(20) NULL",
    "previous_due" => "DECIMAL(12,2) NOT NULL DEFAULT 0",
    "amount_paid" => "DECIMAL(12,2) NOT NULL DEFAULT 0",
    "current_due" => "DECIMAL(12,2) NOT NULL DEFAULT 0",
    "payment_reference" => "VARCHAR(80) NULL",
    "payment_date" => "DATE NULL",
  ];
  foreach ($cols as $name => $ddl) {
    $res = $db->query("SHOW COLUMNS FROM sales_orders LIKE '" . $db->real_escape_string($name) . "'");
    if ($res && $res->num_rows === 0) {
      @$db->query("ALTER TABLE sales_orders ADD COLUMN {$name} {$ddl}");
    }
    if ($res) $res->free();
  }
  if (function_exists("pos_ensure_hot_indexes")) pos_ensure_hot_indexes();
  if (function_exists("pos_ensure_columns")) {
    pos_ensure_columns("sales_order_lines", [
      "batch_no" => "VARCHAR(64) NULL",
      "expiry_date" => "DATE NULL",
      "pack_label" => "VARCHAR(64) NULL",
      "notes" => "TEXT NULL",
      "unit" => "VARCHAR(32) NULL",
      "print_width" => "DECIMAL(12,4) NOT NULL DEFAULT 0",
      "print_height" => "DECIMAL(12,4) NOT NULL DEFAULT 0",
      "print_dim_unit" => "VARCHAR(16) NULL",
      "print_copies" => "INT NOT NULL DEFAULT 1",
      "print_file_id" => "VARCHAR(255) NULL",
      "print_file_name" => "VARCHAR(255) NULL",
      "print_area" => "DECIMAL(14,4) NOT NULL DEFAULT 0",
      "print_custom_unit" => "VARCHAR(32) NULL",
      "size" => "VARCHAR(32) NULL",
      "color" => "VARCHAR(64) NULL",
    ]);
    pos_ensure_columns("sales_orders", [
      "extra_charges" => "DECIMAL(12,2) NOT NULL DEFAULT 0",
    ]);
    pos_ensure_columns("customers", [
      "outstanding" => "DECIMAL(12,2) NOT NULL DEFAULT 0",
      "address" => "VARCHAR(500) NULL",
      "doctor_rx" => "VARCHAR(180) NULL",
    ]);
  }
  if (function_exists("pos_ensure_rate_precision")) pos_ensure_rate_precision(true);
}

function pos_clean_supplier_invoice($raw) {
  $text = trim((string) $raw);
  if ($text === "") return null;
  return substr($text, 0, 64);
}

function pos_relax_purchase_invoice_key() {
  static $done = false;
  if ($done) return;
  $done = true;
  $db = pos_db();
  @$db->query("ALTER TABLE purchases MODIFY COLUMN supplier_invoice_number VARCHAR(64) NULL");
  @$db->query("UPDATE purchases SET supplier_invoice_number = NULL WHERE supplier_invoice_number IS NOT NULL AND CHAR_LENGTH(TRIM(supplier_invoice_number)) = 0");
  @$db->query("ALTER TABLE purchases DROP INDEX purchases_business_supplier_invoice_unique");
}

function pos_assert_supplier_invoice_free($bid, $supplierId, $invoiceNo, $exceptId = "") {
  if ($invoiceNo === null || $invoiceNo === "") return;
  $sql = "SELECT purchase_number FROM purchases WHERE business_id = ? AND supplier_id = ? AND supplier_invoice_number = ?";
  $types = "sss";
  $params = [$bid, $supplierId, $invoiceNo];
  if ($exceptId !== "") {
    $sql .= " AND id <> ?";
    $types .= "s";
    $params[] = $exceptId;
  }
  $rows = pos_q($sql . " LIMIT 1", $types, $params);
  if ($rows) {
    $num = (string) ($rows[0]["purchase_number"] ?? "another purchase");
    throw new Exception("Supplier bill {$invoiceNo} is already saved as {$num}");
  }
}

function pos_ensure_purchase_line_columns() {
  static $done = false;
  if ($done) return;
  $done = true;
  if (function_exists("pos_relax_purchase_invoice_key")) pos_relax_purchase_invoice_key();
  if (!function_exists("pos_ensure_columns")) return;
  pos_ensure_columns("purchase_lines", [
    "discount" => "DECIMAL(20,8) NOT NULL DEFAULT 0",
    "free_qty" => "DECIMAL(14,3) NOT NULL DEFAULT 0",
    "purchase_unit" => "VARCHAR(32) NULL",
    "conversion" => "DECIMAL(14,3) NOT NULL DEFAULT 1",
    "purchase_qty" => "DECIMAL(14,3) NOT NULL DEFAULT 0",
  ]);
  pos_ensure_columns("purchases", [
    "status" => "VARCHAR(32) NOT NULL DEFAULT 'posted'",
  ]);
}

function pos_ensure_supplier_profile_columns() {
  static $done = false;
  if ($done) return;
  $done = true;
  if (!function_exists("pos_ensure_columns")) return;
  pos_ensure_columns("suppliers", [
    "city" => "VARCHAR(80) NULL",
    "district" => "VARCHAR(80) NULL",
    "state" => "VARCHAR(64) NULL",
    "supplier_type" => "VARCHAR(32) NULL",
  ]);
}

function pos_ensure_accounts_schema() {
  static $done = false;
  if ($done) return;
  $done = true;
  if (pos_schema_stamp_fresh()) return;
  $db = pos_db();
  if (function_exists("pos_ensure_columns")) {
    pos_ensure_columns("customers", ["outstanding" => "DECIMAL(12,2) NOT NULL DEFAULT 0"]);
  }
  $res = $db->query("SHOW COLUMNS FROM suppliers LIKE 'payable_balance'");
  if ($res && $res->num_rows === 0) {
    @$db->query("ALTER TABLE suppliers ADD COLUMN payable_balance DECIMAL(12,2) NOT NULL DEFAULT 0");
  }
  if ($res) $res->free();
  foreach ([
    "email" => "VARCHAR(255) NULL",
    "address" => "TEXT NULL",
    "city" => "VARCHAR(80) NULL",
    "district" => "VARCHAR(80) NULL",
    "state" => "VARCHAR(64) NULL",
    "supplier_type" => "VARCHAR(32) NULL",
  ] as $name => $ddl) {
    $res = $db->query("SHOW COLUMNS FROM suppliers LIKE '" . $db->real_escape_string($name) . "'");
    if ($res && $res->num_rows === 0) {
      @$db->query("ALTER TABLE suppliers ADD COLUMN {$name} {$ddl}");
    }
    if ($res) $res->free();
  }
  @$db->query(
    "CREATE TABLE IF NOT EXISTS account_ledger (
      id VARCHAR(255) PRIMARY KEY,
      business_id VARCHAR(255) NOT NULL,
      entry_no VARCHAR(32) NOT NULL,
      entry_type VARCHAR(32) NOT NULL,
      party_type VARCHAR(16) NOT NULL,
      party_id VARCHAR(255) NOT NULL,
      party_name VARCHAR(255) NULL,
      amount DECIMAL(12,2) NOT NULL,
      payment_method VARCHAR(32) NULL,
      reference_type VARCHAR(32) NULL,
      reference_id VARCHAR(255) NULL,
      notes TEXT NULL,
      created_by VARCHAR(255) NULL,
      created_at TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
      INDEX idx_account_ledger_biz_date (business_id, created_at),
      INDEX idx_account_ledger_party (business_id, party_type, party_id)
    )"
  );
  foreach ([
    "payment_reference" => "VARCHAR(80) NULL",
    "invoice_no" => "VARCHAR(32) NULL",
    "invoice_amount" => "DECIMAL(12,2) NULL",
    "previous_due" => "DECIMAL(12,2) NULL",
    "remaining_due" => "DECIMAL(12,2) NULL",
    "payment_date" => "DATE NULL",
  ] as $name => $ddl) {
    $res = $db->query("SHOW COLUMNS FROM account_ledger LIKE '" . $db->real_escape_string($name) . "'");
    if ($res && $res->num_rows === 0) {
      @$db->query("ALTER TABLE account_ledger ADD COLUMN {$name} {$ddl}");
    }
    if ($res) $res->free();
  }
  @$db->query(
    "CREATE TABLE IF NOT EXISTS chart_of_accounts (
      id VARCHAR(255) PRIMARY KEY,
      business_id VARCHAR(255) NOT NULL,
      code VARCHAR(16) NOT NULL,
      name VARCHAR(255) NOT NULL,
      account_group VARCHAR(32) NOT NULL,
      parent_id VARCHAR(255) NULL,
      is_system TINYINT NOT NULL DEFAULT 0,
      active TINYINT NOT NULL DEFAULT 1,
      created_at TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE KEY uq_coa_biz_code (business_id, code),
      INDEX idx_coa_biz_group (business_id, account_group)
    )"
  );
  @$db->query(
    "CREATE TABLE IF NOT EXISTS journal_entries (
      id VARCHAR(255) PRIMARY KEY,
      business_id VARCHAR(255) NOT NULL,
      voucher_no VARCHAR(32) NOT NULL,
      voucher_date DATE NOT NULL,
      voucher_type VARCHAR(32) NOT NULL,
      narration TEXT NULL,
      reference_type VARCHAR(32) NULL,
      reference_id VARCHAR(255) NULL,
      created_by VARCHAR(255) NULL,
      created_at TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
      INDEX idx_journal_biz_date (business_id, voucher_date),
      INDEX idx_journal_ref (business_id, reference_type, reference_id)
    )"
  );
  @$db->query(
    "CREATE TABLE IF NOT EXISTS journal_lines (
      id VARCHAR(255) PRIMARY KEY,
      journal_id VARCHAR(255) NOT NULL,
      account_id VARCHAR(255) NOT NULL,
      debit DECIMAL(12,2) NOT NULL DEFAULT 0,
      credit DECIMAL(12,2) NOT NULL DEFAULT 0,
      business_id VARCHAR(255) NOT NULL,
      INDEX idx_jline_journal (journal_id),
      INDEX idx_jline_account (business_id, account_id)
    )"
  );
  @$db->query(
    "CREATE TABLE IF NOT EXISTS expenses (
      id VARCHAR(255) PRIMARY KEY,
      business_id VARCHAR(255) NOT NULL,
      expense_number VARCHAR(32) NOT NULL,
      expense_date DATE NOT NULL,
      category VARCHAR(64) NOT NULL,
      account_code VARCHAR(16) NOT NULL,
      amount DECIMAL(12,2) NOT NULL,
      gst DECIMAL(12,2) NOT NULL DEFAULT 0,
      payment_method VARCHAR(32) NOT NULL DEFAULT 'cash',
      notes TEXT NULL,
      created_by VARCHAR(255) NULL,
      created_at TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
      INDEX idx_exp_biz_date (business_id, expense_date)
    )"
  );
}

function pos_next_seq($name, $businessId, $start = 1001) {
  pos_ensure_accounts_schema();
  $seq = pos_q("SELECT next_value FROM number_sequences WHERE name = ? AND business_id = ? LIMIT 1", "ss", [$name, $businessId]);
  $next = $seq ? (int) $seq[0]["next_value"] : $start;
  if ($seq) {
    pos_q("UPDATE number_sequences SET next_value = ? WHERE name = ? AND business_id = ?", "iss", [$next + 1, $name, $businessId]);
  } else {
    try {
      pos_q("INSERT INTO number_sequences (name, next_value, business_id) VALUES (?,?,?)", "sis", [$name, $next + 1, $businessId]);
    } catch (Exception $e) { /* ignore */ }
  }
  return $next;
}

function pos_insert_ledger($row, $businessId, $createdBy = null) {
  pos_ensure_accounts_schema();
  $id = pos_uuid();
  pos_q(
    "INSERT INTO account_ledger (
       id, business_id, entry_no, entry_type, party_type, party_id, party_name,
       amount, payment_method, reference_type, reference_id, notes, created_by
     ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    "sssssssdsssss",
    [
      $id, $businessId, $row["entry_no"], $row["entry_type"], $row["party_type"], $row["party_id"],
      $row["party_name"] ?? null, (float) $row["amount"], $row["payment_method"] ?? null,
      $row["reference_type"] ?? null, $row["reference_id"] ?? null, $row["notes"] ?? null, $createdBy,
    ]
  );
  return $id;
}

function pos_format_payment_receipt_no($n) {
  return sprintf("PR-%05d", (int) $n);
}

function pos_clip_payment_date($raw) {
  $s = trim((string) ($raw ?? ""));
  if ($s === "") return null;
  if (preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $s, $m)) return $m[1] . "-" . $m[2] . "-" . $m[3];
  if (preg_match('/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/', $s, $m)) {
    $first = (int) $m[1];
    $second = (int) $m[2];
    $year = $m[3];
    $day = $first;
    $month = $second;
    if ($first <= 12 && $second > 12) {
      $month = $first;
      $day = $second;
    }
    if ($month < 1 || $month > 12 || $day < 1 || $day > 31) return null;
    return sprintf("%s-%02d-%02d", $year, $month, $day);
  }
  return null;
}

function pos_stamp_ledger_due($id, $row, $businessId) {
  try {
    pos_q(
      "UPDATE account_ledger SET payment_reference = ?, invoice_no = ?, invoice_amount = ?, previous_due = ?, remaining_due = ?, payment_date = ? WHERE id = ? AND business_id = ?",
      "ssdddsss",
      [
        $row["payment_reference"] ?? null,
        $row["invoice_no"] ?? ($row["order_number"] ?? null),
        $row["invoice_amount"] ?? null,
        $row["previous_due"] ?? null,
        $row["remaining_due"] ?? null,
        $row["payment_date"] ?? null,
        $id,
        $businessId,
      ]
    );
  } catch (Exception $e) { /* optional */ }
}

function pos_persist_invoice_settlement($orderId, $snap, $businessId) {
  try {
    pos_q(
      "UPDATE sales_orders SET previous_due = ?, amount_paid = ?, current_due = ?, payment_reference = ?, payment_date = ?, payment_status = ? WHERE id = ? AND business_id = ?",
      "dddsssss",
      [
        (string) ($snap["previousDue"] ?? 0),
        (string) ($snap["amountPaid"] ?? 0),
        (string) ($snap["currentDue"] ?? 0),
        $snap["paymentReference"] ?? null,
        $snap["paymentDate"] ?? null,
        $snap["paymentStatus"] ?? "paid",
        $orderId,
        $businessId,
      ]
    );
  } catch (Exception $e) { /* optional */ }
}

function pos_apply_invoice_paid_delta($orderId, $delta, $businessId) {
  if (!$orderId || abs((float) $delta) < 0.0001) return;
  try {
    // @pos_paid is the new amount_paid. MySQL reads an updated column in a later
    // assignment, so current_due must not add the payment a second time.
    pos_q(
      "UPDATE sales_orders SET
         amount_paid = (@pos_paid := GREATEST(0, COALESCE(amount_paid, 0) + ?)),
         current_due = GREATEST(0, COALESCE(previous_due, 0) + COALESCE(total, 0) - @pos_paid),
         payment_status = CASE
           WHEN @pos_paid >= COALESCE(total, 0) THEN 'paid'
           WHEN @pos_paid > 0 THEN 'partial'
           ELSE 'unpaid'
         END
       WHERE id = ? AND business_id = ? AND LOWER(COALESCE(status,'confirmed')) <> 'cancelled'",
      "dss",
      [(float) $delta, $orderId, $businessId]
    );
  } catch (Exception $e) { /* optional */ }
}

function pos_apply_invoice_paid_fifo($customerId, $amount, $businessId, $excludeOrderId = "") {
  $left = pos_round2($amount);
  if ($left <= 0 || !$customerId) return;
  try {
    $exclude = trim((string) $excludeOrderId);
    if ($exclude !== "") {
      $rows = pos_q(
        "SELECT id, total, COALESCE(amount_paid,0) AS amount_paid, " . pos_invoice_open_remainder_sql() . " AS open_need FROM sales_orders
         WHERE business_id = ? AND customer_id = ?
           AND LOWER(TRIM(COALESCE(status,'confirmed'))) <> 'cancelled'
           AND " . pos_invoice_open_remainder_sql() . " > 0.004
           AND id <> ?
         ORDER BY created_at ASC",
        "sss",
        [$businessId, $customerId, $exclude]
      );
    } else {
      $rows = pos_q(
        "SELECT id, total, COALESCE(amount_paid,0) AS amount_paid, " . pos_invoice_open_remainder_sql() . " AS open_need FROM sales_orders
         WHERE business_id = ? AND customer_id = ?
           AND LOWER(TRIM(COALESCE(status,'confirmed'))) <> 'cancelled'
           AND " . pos_invoice_open_remainder_sql() . " > 0.004
         ORDER BY created_at ASC",
        "ss",
        [$businessId, $customerId]
      );
    }
  } catch (Exception $e) {
    return;
  }
  foreach ($rows as $o) {
    if ($left <= 0) break;
    $need = pos_round2((float) ($o["open_need"] ?? max(0, (float) ($o["total"] ?? 0) - (float) ($o["amount_paid"] ?? 0))));
    if ($need <= 0) continue;
    $chunk = min($need, $left);
    pos_apply_invoice_paid_delta($o["id"], $chunk, $businessId);
    $left = pos_round2($left - $chunk);
  }
}

function pos_is_walk_in_customer($customer) {
  $code = (string) ($customer["code"] ?? "");
  $name = trim((string) ($customer["name"] ?? ""));
  return $code === "CUS-001" || (bool) preg_match("/^walk-?in$/i", $name);
}

function pos_receipt_matches_order($row, $order) {
  $oid = (string) ($order["id"] ?? "");
  $num = (string) ($order["order_number"] ?? "");
  $rid = (string) ($row["reference_id"] ?? "");
  $inv = (string) ($row["invoice_no"] ?? "");
  $notes = (string) ($row["notes"] ?? "");
  if ($oid !== "" && $rid !== "" && $rid === $oid) return true;
  if ($num !== "" && ($inv === $num || $notes === $num)) return true;
  return false;
}

function pos_invoice_paid_amount($method, $total, $raw) {
  $credit = pos_pay_normalize($method) === "credit";
  if ($raw !== null && $raw !== "") {
    $n = pos_round2($raw);
    if ($n > 0) return $n;
    if ($credit) return 0;
  }
  return $credit ? 0 : pos_round2($total);
}

function pos_split_invoice_collection($paidRaw, $invoiceTotal) {
  $total = pos_round2($invoiceTotal);
  $paid = pos_round2(max(0, (float) $paidRaw));
  $onThis = pos_round2(min($paid, $total));
  $overflow = pos_round2(max(0, $paid - $onThis));
  return ["paid" => $paid, "onThis" => $onThis, "overflow" => $overflow, "total" => $total];
}

function pos_settle_customer_invoice($customer, $total, $method, $orderId, $orderNumber, $businessId, $uid = null, $amountPaid = null, $paymentReference = null, $paymentDate = null) {
  $invoiceTotal = pos_round2($total);
  $walkIn = pos_is_walk_in_customer($customer);
  $previousDue = $walkIn ? 0 : pos_customer_previous_due($businessId, $customer["id"] ?? "", $orderId);
  $paid = pos_invoice_paid_amount($method, $invoiceTotal, $amountPaid);
  if ($walkIn && $paid > $invoiceTotal) $paid = $invoiceTotal;
  $maxPaid = pos_round2($previousDue + $invoiceTotal);
  if ($paid > $maxPaid) $paid = $maxPaid;
  $parts = pos_split_invoice_collection($paid, $invoiceTotal);
  $onThis = $parts["onThis"];
  if ($parts["overflow"] > 0 && !$walkIn) {
    pos_apply_invoice_paid_fifo($customer["id"] ?? "", $parts["overflow"], $businessId, $orderId);
  }
  $currentDue = pos_round2(max(0, $previousDue + $invoiceTotal - $paid));
  $limit = (float) ($customer["credit_limit"] ?? 0);
  if (!$walkIn && $limit > 0 && $currentDue > $limit) {
    throw new Exception("Credit limit exceeded (limit ₹" . number_format($limit, 2) . ", outstanding would be ₹" . number_format($currentDue, 2) . ")");
  }
  if ($walkIn) {
    try {
      pos_q("UPDATE customers SET outstanding = 0 WHERE id = ? AND business_id = ?", "ss", [$customer["id"], $businessId]);
    } catch (Exception $e) { /* optional */ }
    $customer["outstanding"] = 0;
  } else {
    pos_q("UPDATE customers SET outstanding = ? WHERE id = ? AND business_id = ?", "dss", [$currentDue, $customer["id"], $businessId]);
    $customer["outstanding"] = $currentDue;
    $n = pos_next_seq("account", $businessId, 1001);
    $saleId = pos_insert_ledger([
      "entry_no" => "JV-{$n}",
      "entry_type" => "sale_credit",
      "party_type" => "customer",
      "party_id" => $customer["id"],
      "party_name" => $customer["business_name"] ?? $customer["name"],
      "amount" => $invoiceTotal,
      "payment_method" => $method ?: "credit",
      "reference_type" => "sales_order",
      "reference_id" => $orderId,
      "notes" => $orderNumber,
    ], $businessId, $uid);
    pos_stamp_ledger_due($saleId, [
      "invoice_no" => $orderNumber,
      "invoice_amount" => $invoiceTotal,
      "previous_due" => $previousDue,
      "remaining_due" => $currentDue,
      "payment_date" => $paymentDate,
    ], $businessId);
  }
  $receipt = null;
  if ($paid > 0) {
    $receiptMethod = pos_pay_normalize($method) === "credit" ? "cash" : $method;
    if (!pos_pay_is_money($receiptMethod)) $receiptMethod = "cash";
    $rn = pos_next_seq("receipt", $businessId, 1);
    $entryNo = pos_format_payment_receipt_no($rn);
    $ledgerId = pos_insert_ledger([
      "entry_no" => $entryNo,
      "entry_type" => "receipt",
      "party_type" => "customer",
      "party_id" => $customer["id"],
      "party_name" => $customer["business_name"] ?? $customer["name"],
      "amount" => $paid,
      "payment_method" => $receiptMethod,
      "reference_type" => "sales_order",
      "reference_id" => $orderId,
      "notes" => $orderNumber,
    ], $businessId, $uid);
    pos_stamp_ledger_due($ledgerId, [
      "payment_reference" => $paymentReference,
      "invoice_no" => $orderNumber,
      "invoice_amount" => $invoiceTotal,
      "previous_due" => $previousDue,
      "remaining_due" => $currentDue,
      "payment_date" => $paymentDate,
    ], $businessId);
    if (function_exists("pos_post_receipt_journal")) {
      try { pos_post_receipt_journal($businessId, $uid, $paid, $receiptMethod, $entryNo, $ledgerId); } catch (Exception $e) { /* optional */ }
    }
    pos_apply_invoice_paid_delta($orderId, $onThis, $businessId);
    $receipt = ["entryNo" => $entryNo, "ledgerId" => $ledgerId, "amount" => $paid];
  }
  $payStatus = $onThis <= 0 ? "unpaid" : ($onThis + 0.0001 < $invoiceTotal ? "partial" : "paid");
  $snap = [
    "previousDue" => $previousDue,
    "amountPaid" => $onThis,
    "currentDue" => $currentDue,
    "paymentStatus" => $payStatus,
    "paymentReference" => $paymentReference,
    "paymentDate" => $paymentDate,
    "receipt" => $receipt,
  ];
  pos_persist_invoice_settlement($orderId, $snap, $businessId);
  return $snap;
}

function pos_record_credit_sale($customer, $total, $orderId, $orderNumber, $method, $businessId, $uid = null) {
  return pos_settle_customer_invoice($customer, $total, $method, $orderId, $orderNumber, $businessId, $uid, $method === "credit" ? 0 : $total);
}

function pos_reverse_credit_sale($businessId, $order) {
  $orderId = is_array($order) ? ($order["id"] ?? "") : $order;
  $orderNumber = is_array($order) ? (string) ($order["order_number"] ?? "") : "";
  $rows = [];
  try {
    $rows = pos_q(
      "SELECT * FROM account_ledger
       WHERE business_id = ? AND (
         (reference_type = 'sales_order' AND reference_id = ?)
         OR (entry_type = 'sale_credit' AND notes <> '' AND notes = ?)
       )",
      "sss",
      [$businessId, $orderId, $orderNumber]
    );
  } catch (Exception $e) {
    $msg = $e->getMessage();
    if (stripos($msg, "account_ledger") === false && stripos($msg, "Unknown table") === false) throw $e;
    return;
  }
  foreach ($rows as $row) {
    if (function_exists("pos_delete_ledger_journal")) pos_delete_ledger_journal($businessId, $row["id"]);
    pos_q("DELETE FROM account_ledger WHERE id = ? AND business_id = ?", "ss", [$row["id"], $businessId]);
  }
}

function pos_list_customer_receipts($bid, $ids) {
  $ids = array_values(array_unique(array_filter(array_map("strval", $ids ?: []))));
  if (!$ids) return [];
  try {
    $ph = implode(",", array_fill(0, count($ids), "?"));
    return pos_q(
      "SELECT * FROM account_ledger
       WHERE business_id = ? AND party_type = 'customer' AND LOWER(entry_type) = 'receipt'
         AND party_id IN ($ph)
       ORDER BY created_at ASC, entry_no ASC
       LIMIT 1000",
      "s" . str_repeat("s", count($ids)),
      array_merge([$bid], $ids)
    );
  } catch (Throwable $e) {
    return [];
  }
}

function pos_attach_order_payments($bid, $orders) {
  $custIds = [];
  foreach ($orders as $o) {
    if (!empty($o["customer_id"])) $custIds[] = $o["customer_id"];
  }
  $receipts = pos_list_customer_receipts($bid, $custIds);
  foreach ($orders as &$o) {
    $linked = [];
    foreach ($receipts as $row) {
      if (pos_receipt_matches_order($row, $o)) $linked[] = $row;
    }
    $o["payments"] = $linked;
  }
  unset($o);
  return $orders;
}

function pos_invoice_open_remainder_sql() {
  return "GREATEST(0, COALESCE(total,0) - CASE
  WHEN COALESCE(amount_paid,0) > 0.004 THEN COALESCE(amount_paid,0)
  WHEN LOWER(TRIM(COALESCE(payment_status,''))) = 'paid' THEN COALESCE(total,0)
  WHEN LOWER(TRIM(COALESCE(payment_method,''))) = 'credit'
    OR LOWER(TRIM(COALESCE(payment_status,''))) IN ('unpaid','due','partial')
    THEN COALESCE(amount_paid,0)
  WHEN NULLIF(LOWER(TRIM(COALESCE(payment_method,''))), '') IS NOT NULL
    THEN COALESCE(total,0)
  ELSE COALESCE(amount_paid,0)
END)";
}

function pos_customer_previous_due($businessId, $customerId, $excludeOrderId = "") {
  if (!$customerId) return 0;
  $rem = pos_invoice_open_remainder_sql();
  $sql = "SELECT COALESCE(SUM({$rem}), 0) AS open_due
       FROM sales_orders
       WHERE business_id = ? AND customer_id = ?
         AND LOWER(TRIM(COALESCE(status,'confirmed'))) <> 'cancelled'";
  $types = "ss";
  $params = [$businessId, $customerId];
  if ($excludeOrderId) {
    $sql .= " AND id <> ?";
    $types .= "s";
    $params[] = $excludeOrderId;
  }
  try {
    $rows = pos_q($sql, $types, $params);
    return pos_round2((float) ($rows[0]["open_due"] ?? 0));
  } catch (Exception $e) {
    try {
      $fallback = "SELECT COALESCE(SUM(GREATEST(0, COALESCE(total,0) - COALESCE(amount_paid,0))), 0) AS open_due
       FROM sales_orders
       WHERE business_id = ? AND customer_id = ?
         AND LOWER(TRIM(COALESCE(status,'confirmed'))) <> 'cancelled'";
      if ($excludeOrderId) $fallback .= " AND id <> ?";
      $rows = pos_q($fallback, $types, $params);
      return pos_round2((float) ($rows[0]["open_due"] ?? 0));
    } catch (Exception $e2) {
      return 0;
    }
  }
}

function pos_invoice_open_dues($businessId) {
  try {
    $rows = pos_q(
      "SELECT customer_id AS id,
              COALESCE(SUM(" . pos_invoice_open_remainder_sql() . "), 0) AS open_due
       FROM sales_orders
       WHERE business_id = ?
         AND LOWER(TRIM(COALESCE(status,'confirmed'))) <> 'cancelled'
       GROUP BY customer_id",
      "s",
      [$businessId]
    );
    $map = [];
    foreach ($rows as $r) {
      $map[(string) ($r["id"] ?? "")] = pos_round2((float) ($r["open_due"] ?? 0));
    }
    return $map;
  } catch (Exception $e) {
    return [];
  }
}

function pos_hydrate_customer_outstanding_rows($businessId, $customers) {
  if (!is_array($customers) || !$customers) return is_array($customers) ? $customers : [];
  $dues = pos_invoice_open_dues($businessId);
  foreach ($customers as &$c) {
    if (pos_is_walk_in_customer($c)) {
      $c["outstanding"] = 0;
      continue;
    }
    $cid = (string) ($c["id"] ?? "");
    if ($cid === "" || !array_key_exists($cid, $dues)) continue;
    $have = (float) ($c["outstanding"] ?? 0);
    $next = pos_round2(max(0, (float) $dues[$cid]));
    if (abs($next - $have) > 0.009) {
      $c["outstanding"] = $next;
      try {
        pos_q("UPDATE customers SET outstanding = ? WHERE id = ? AND business_id = ?", "dss", [$next, $c["id"], $businessId]);
      } catch (Exception $e) { /* optional */ }
    }
  }
  unset($c);
  return $customers;
}

function pos_recompute_customer_outstanding($businessId, $customerId) {
  if (!$customerId) return 0;
  try {
    $cust = pos_q("SELECT code, name FROM customers WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$customerId, $businessId]);
    if ($cust && pos_is_walk_in_customer($cust[0] ?? [])) {
      pos_q("UPDATE customers SET outstanding = 0 WHERE id = ? AND business_id = ?", "ss", [$customerId, $businessId]);
      return 0;
    }
  } catch (Exception $e) { /* continue */ }
  $billed = 0;
  try {
    $sale = pos_q(
      "SELECT COALESCE(SUM(l.amount),0) AS credit
       FROM account_ledger l
       LEFT JOIN sales_orders o ON o.id = l.reference_id AND o.business_id = l.business_id
       WHERE l.business_id = ? AND l.party_type = 'customer' AND l.party_id = ?
         AND l.entry_type = 'sale_credit'
         AND (o.id IS NULL OR LOWER(TRIM(COALESCE(o.status,'confirmed'))) <> 'cancelled')",
      "ss",
      [$businessId, $customerId]
    );
    $billed = (float) ($sale[0]["credit"] ?? 0);
  } catch (Exception $e) {
    $sale = pos_q(
      "SELECT COALESCE(SUM(total),0) AS credit FROM sales_orders
       WHERE business_id = ? AND customer_id = ?
         AND LOWER(TRIM(payment_method)) = 'credit'
         AND LOWER(TRIM(COALESCE(status,'confirmed'))) <> 'cancelled'",
      "ss",
      [$businessId, $customerId]
    );
    $billed = (float) ($sale[0]["credit"] ?? 0);
  }
  $received = 0;
  try {
    $rcp = pos_q(
      "SELECT COALESCE(SUM(l.amount),0) AS received
       FROM account_ledger l
       LEFT JOIN sales_orders o ON o.id = l.reference_id AND o.business_id = l.business_id
       WHERE l.business_id = ? AND l.party_type = 'customer' AND l.party_id = ? AND l.entry_type = 'receipt'
         AND (
           l.reference_id IS NULL OR l.reference_type <> 'sales_order'
           OR LOWER(TRIM(COALESCE(o.status,'confirmed'))) <> 'cancelled'
         )",
      "ss",
      [$businessId, $customerId]
    );
    $received = (float) ($rcp[0]["received"] ?? 0);
  } catch (Exception $e) {
    $received = 0;
  }
  $next = pos_round2(max(0, $billed - $received));
  try {
    $inv = pos_q(
      "SELECT COUNT(*) AS n, COALESCE(SUM(" . pos_invoice_open_remainder_sql() . "), 0) AS open_due
       FROM sales_orders
       WHERE business_id = ? AND customer_id = ?
         AND LOWER(TRIM(COALESCE(status,'confirmed'))) <> 'cancelled'",
      "ss",
      [$businessId, $customerId]
    );
    if ((int) ($inv[0]["n"] ?? 0) > 0) $next = pos_round2((float) ($inv[0]["open_due"] ?? 0));
  } catch (Exception $e) { /* amount_paid optional */ }
  pos_q("UPDATE customers SET outstanding = ? WHERE id = ? AND business_id = ?", "dss", [$next, $customerId, $businessId]);
  return $next;
}

function pos_recompute_business_outstanding($businessId) {
  try {
    pos_recompute_outstanding_set($businessId);
  } catch (Exception $e) {
    /* stored outstanding is maintained on each sale/receipt */
  }
}

function pos_recompute_all_businesses_outstanding() {
  static $done = false;
  if ($done) return;
  $done = true;
  try {
    pos_recompute_outstanding_set(null);
  } catch (Exception $e) {
    /* stored outstanding is maintained on each sale/receipt */
  }
}

function pos_recompute_business_outstanding_set($businessId) {
  pos_recompute_outstanding_set($businessId);
}

function pos_recompute_outstanding_set($businessId = null) {
  $all = $businessId === null || $businessId === "";
  if ($all) {
    pos_q(
      "UPDATE customers SET outstanding = 0
       WHERE (code = 'CUS-001' OR LOWER(TRIM(name)) IN ('walk-in','walkin'))"
    );
  } else {
    pos_q(
      "UPDATE customers SET outstanding = 0
       WHERE business_id = ?
         AND (code = 'CUS-001' OR LOWER(TRIM(name)) IN ('walk-in','walkin'))",
      "s",
      [$businessId]
    );
  }
  $rem = pos_invoice_open_remainder_sql();
  $billed = $all
    ? "SELECT l.business_id, l.party_id AS id, COALESCE(SUM(l.amount),0) AS billed
       FROM account_ledger l
       LEFT JOIN sales_orders o ON o.id = l.reference_id AND o.business_id = l.business_id
       WHERE l.party_type = 'customer' AND l.entry_type = 'sale_credit'
         AND (o.id IS NULL OR LOWER(TRIM(COALESCE(o.status,'confirmed'))) <> 'cancelled')
       GROUP BY l.business_id, l.party_id"
    : "SELECT l.party_id AS id, COALESCE(SUM(l.amount),0) AS billed
       FROM account_ledger l
       LEFT JOIN sales_orders o ON o.id = l.reference_id AND o.business_id = l.business_id
       WHERE l.business_id = ? AND l.party_type = 'customer' AND l.entry_type = 'sale_credit'
         AND (o.id IS NULL OR LOWER(TRIM(COALESCE(o.status,'confirmed'))) <> 'cancelled')
       GROUP BY l.party_id";
  $received = $all
    ? "SELECT l.business_id, l.party_id AS id, COALESCE(SUM(l.amount),0) AS received
       FROM account_ledger l
       LEFT JOIN sales_orders o ON o.id = l.reference_id AND o.business_id = l.business_id
       WHERE l.party_type = 'customer' AND l.entry_type = 'receipt'
         AND (
           l.reference_id IS NULL OR l.reference_type <> 'sales_order'
           OR LOWER(TRIM(COALESCE(o.status,'confirmed'))) <> 'cancelled'
         )
       GROUP BY l.business_id, l.party_id"
    : "SELECT l.party_id AS id, COALESCE(SUM(l.amount),0) AS received
       FROM account_ledger l
       LEFT JOIN sales_orders o ON o.id = l.reference_id AND o.business_id = l.business_id
       WHERE l.business_id = ? AND l.party_type = 'customer' AND l.entry_type = 'receipt'
         AND (
           l.reference_id IS NULL OR l.reference_type <> 'sales_order'
           OR LOWER(TRIM(COALESCE(o.status,'confirmed'))) <> 'cancelled'
         )
       GROUP BY l.party_id";
  $invoice = $all
    ? "SELECT business_id, customer_id AS id,
            COALESCE(SUM({$rem}), 0) AS open_due
       FROM sales_orders
       WHERE LOWER(TRIM(COALESCE(status,'confirmed'))) <> 'cancelled'
       GROUP BY business_id, customer_id"
    : "SELECT customer_id AS id,
            COALESCE(SUM({$rem}), 0) AS open_due
     FROM sales_orders
     WHERE business_id = ? AND LOWER(TRIM(COALESCE(status,'confirmed'))) <> 'cancelled'
     GROUP BY customer_id";
  $onBilled = $all ? "billed.id = c.id AND billed.business_id = c.business_id" : "billed.id = c.id";
  $onRcp = $all ? "rcp.id = c.id AND rcp.business_id = c.business_id" : "rcp.id = c.id";
  $onInv = $all ? "inv.id = c.id AND inv.business_id = c.business_id" : "inv.id = c.id";
  $custWhere = $all
    ? "WHERE c.code <> 'CUS-001'
         AND LOWER(TRIM(c.name)) NOT IN ('walk-in','walkin')"
    : "WHERE c.business_id = ?
         AND c.code <> 'CUS-001'
         AND LOWER(TRIM(c.name)) NOT IN ('walk-in','walkin')";
  try {
    if ($all) {
      pos_q(
        "UPDATE customers c
         LEFT JOIN ({$billed}) billed ON {$onBilled}
         LEFT JOIN ({$received}) rcp ON {$onRcp}
         LEFT JOIN ({$invoice}) inv ON {$onInv}
         SET c.outstanding = ROUND(GREATEST(0,
           CASE
             WHEN inv.id IS NOT NULL THEN COALESCE(inv.open_due, 0)
             ELSE GREATEST(0, COALESCE(billed.billed, 0) - COALESCE(rcp.received, 0))
           END
         ), 2)
         {$custWhere}"
      );
    } else {
      pos_q(
        "UPDATE customers c
         LEFT JOIN ({$billed}) billed ON {$onBilled}
         LEFT JOIN ({$received}) rcp ON {$onRcp}
         LEFT JOIN ({$invoice}) inv ON {$onInv}
         SET c.outstanding = ROUND(GREATEST(0,
           CASE
             WHEN inv.id IS NOT NULL THEN COALESCE(inv.open_due, 0)
             ELSE GREATEST(0, COALESCE(billed.billed, 0) - COALESCE(rcp.received, 0))
           END
         ), 2)
         {$custWhere}",
        "ssss",
        [$businessId, $businessId, $businessId, $businessId]
      );
    }
  } catch (Exception $e) {
    if ($all) {
      pos_q(
        "UPDATE customers c
         LEFT JOIN ({$invoice}) inv ON {$onInv}
         SET c.outstanding = ROUND(GREATEST(0, COALESCE(inv.open_due, 0)), 2)
         {$custWhere}"
      );
    } else {
      pos_q(
        "UPDATE customers c
         LEFT JOIN ({$invoice}) inv ON {$onInv}
         SET c.outstanding = ROUND(GREATEST(0, COALESCE(inv.open_due, 0)), 2)
         {$custWhere}",
        "ss",
        [$businessId, $businessId]
      );
    }
  }
}

function pos_reverse_credit_purchase($businessId, $purchase) {
  if (!is_array($purchase) || empty($purchase["id"])) return;
  $purchaseId = $purchase["id"];
  $rows = [];
  try {
    $rows = pos_q(
      "SELECT * FROM account_ledger WHERE business_id = ? AND reference_type = 'purchase' AND reference_id = ?",
      "ss",
      [$businessId, $purchaseId]
    );
  } catch (Exception $e) {
    $msg = $e->getMessage();
    if (stripos($msg, "account_ledger") === false && stripos($msg, "Unknown table") === false && stripos($msg, "doesn't exist") === false) throw $e;
  }
  foreach ($rows as $row) {
    if (function_exists("pos_delete_ledger_journal")) pos_delete_ledger_journal($businessId, $row["id"]);
    pos_q("DELETE FROM account_ledger WHERE id = ? AND business_id = ?", "ss", [$row["id"], $businessId]);
  }
  if (strtolower((string) ($purchase["payment_method"] ?? "")) !== "credit") return;
  pos_q(
    "UPDATE suppliers SET payable_balance = COALESCE(payable_balance,0) - ? WHERE id = ? AND business_id = ?",
    "dss",
    [pos_round2($purchase["total"] ?? 0), $purchase["supplier_id"] ?? "", $businessId]
  );
}

function pos_record_credit_purchase($supplier, $total, $purchaseId, $purchaseNumber, $method, $businessId, $uid = null) {
  if ($method !== "credit") return;
  $amt = pos_round2($total);
  pos_q("UPDATE suppliers SET payable_balance = COALESCE(payable_balance,0) + ? WHERE id = ? AND business_id = ?", "dss", [$amt, $supplier["id"], $businessId]);
  $n = pos_next_seq("account", $businessId, 1001);
  pos_insert_ledger([
    "entry_no" => "JV-{$n}",
    "entry_type" => "purchase_credit",
    "party_type" => "supplier",
    "party_id" => $supplier["id"],
    "party_name" => $supplier["name"],
    "amount" => $amt,
    "payment_method" => "credit",
    "reference_type" => "purchase",
    "reference_id" => $purchaseId,
    "notes" => $purchaseNumber,
  ], $businessId, $uid);
}


function pos_send($status, $payload) {
  http_response_code((int) $status);
  header("Content-Type: application/json; charset=utf-8");
  $flags = JSON_UNESCAPED_UNICODE;
  if (defined("JSON_INVALID_UTF8_SUBSTITUTE")) $flags |= JSON_INVALID_UTF8_SUBSTITUTE;
  if (defined("JSON_PARTIAL_OUTPUT_ON_ERROR")) $flags |= JSON_PARTIAL_OUTPUT_ON_ERROR;
  $json = json_encode($payload, $flags);
  if ($json === false) {
    $json = json_encode(["error" => "POS could not encode the reply", "php" => true]);
  }
  echo $json === false ? '{"error":"POS could not encode the reply","php":true}' : $json;
  exit;
}

function pos_send_file($status, $contentType, $filename, $body) {
  http_response_code((int) $status);
  header("Content-Type: " . $contentType);
  header('Content-Disposition: attachment; filename="' . str_replace(['"', "\r", "\n"], "", (string) $filename) . '"');
  echo $body;
  exit;
}

function pos_ensure_platform_admin_columns() {
  static $done = false;
  if ($done) return;
  $done = true;
  pos_ensure_columns("platform_admins", [
    "mobile" => "VARCHAR(32) NULL",
    "designation" => "VARCHAR(80) NULL",
    "company" => "VARCHAR(120) NULL",
    "address" => "VARCHAR(500) NULL",
    "city" => "VARCHAR(80) NULL",
    "district" => "VARCHAR(80) NULL",
    "state" => "VARCHAR(64) NULL",
    "timezone" => "VARCHAR(64) NULL",
    "locale" => "VARCHAR(16) NULL",
  ]);
}

function pos_master_profile_public($row) {
  return [
    "id" => $row["id"] ?? "",
    "name" => $row["name"] ?? "",
    "email" => $row["email"] ?? "",
    "mobile" => $row["mobile"] ?? "",
    "designation" => $row["designation"] ?? "",
    "company" => $row["company"] ?? "",
    "address" => $row["address"] ?? "",
    "city" => $row["city"] ?? "",
    "district" => $row["district"] ?? "",
    "state" => $row["state"] ?? "",
    "timezone" => ($row["timezone"] ?? "") !== "" ? $row["timezone"] : "Asia/Kolkata",
    "locale" => ($row["locale"] ?? "") !== "" ? $row["locale"] : "en",
    "status" => $row["status"] ?? "active",
  ];
}

function pos_master_session() {
  $token = pos_cookie("pos_master");
  if ($token === "") return null;
  pos_ensure_platform_admin_columns();
  $hash = pos_sha256($token);
  $rows = pos_q(
    "SELECT s.*, a.email, a.name, a.status, a.mobile, a.designation, a.company, a.address, a.city, a.district, a.state, a.timezone, a.locale
     FROM platform_sessions s
     JOIN platform_admins a ON a.id = s.admin_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > NOW() LIMIT 1",
    "s",
    [$hash]
  );
  $row = $rows[0] ?? null;
  if (!$row || ($row["status"] ?? "") !== "active") return null;
  $admin = pos_master_profile_public([
    "id" => $row["admin_id"],
    "name" => $row["name"],
    "email" => $row["email"],
    "status" => $row["status"],
    "mobile" => $row["mobile"] ?? "",
    "designation" => $row["designation"] ?? "",
    "company" => $row["company"] ?? "",
    "address" => $row["address"] ?? "",
    "city" => $row["city"] ?? "",
    "district" => $row["district"] ?? "",
    "state" => $row["state"] ?? "",
    "timezone" => $row["timezone"] ?? "",
    "locale" => $row["locale"] ?? "",
  ]);
  return ["type" => "master", "admin" => $admin];
}

function pos_staff_session() {
  $token = pos_cookie("pos_sid");
  if ($token === "") return null;
  pos_ensure_staff_session_columns();
  $hash = pos_sha256($token);
  $rows = pos_q(
    "SELECT s.*, u.email, u.first_name, u.last_name, u.role, u.status AS user_status,
            u.business_id, u.branch_id AS user_branch_id, u.permissions_json, u.clerk_user_id, u.id AS staff_id
     FROM staff_sessions s
     JOIN staff_users u ON u.id = s.staff_user_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > NOW() LIMIT 1",
    "s",
    [$hash]
  );
  $row = $rows[0] ?? null;
  if (!$row || ($row["user_status"] ?? "") !== "active") return null;
  $biz = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$row["business_id"]]);
  if (!$biz || (($biz[0]["status"] ?? "") === "deleted")) return null;
  $impersonator = null;
  if (!empty($row["impersonator_admin_id"])) {
    $adm = pos_q("SELECT id, email, name FROM platform_admins WHERE id = ? LIMIT 1", "s", [$row["impersonator_admin_id"]]);
    $impersonator = $adm[0] ?? ["id" => $row["impersonator_admin_id"]];
  }
  return [
    "type" => "staff",
    "impersonatorAdminId" => $row["impersonator_admin_id"] ?? null,
    "impersonator" => $impersonator,
    "user" => [
      "id" => $row["staff_id"],
      "clerk_user_id" => $row["clerk_user_id"],
      "email" => $row["email"],
      "first_name" => $row["first_name"],
      "last_name" => $row["last_name"],
      "role" => $row["role"],
      "business_id" => $row["business_id"],
      "branch_id" => $row["branch_id"] ?: $row["user_branch_id"],
      "permissions_json" => $row["permissions_json"],
    ],
    "business" => $biz[0] ?? null,
    "branchId" => $row["branch_id"] ?: $row["user_branch_id"],
  ];
}

function pos_master_cut($value, $max) {
  $text = trim((string) $value);
  if ($text === "") return null;
  return strlen($text) > $max ? substr($text, 0, $max) : $text;
}

function pos_master_timezone($value) {
  $allowed = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "UTC", "Europe/London"];
  $zone = trim((string) $value);
  return in_array($zone, $allowed, true) ? $zone : "Asia/Kolkata";
}

function pos_master_locale($value) {
  $allowed = ["en", "hi", "mr", "gu", "bn", "ta", "te", "kn", "ml", "pa", "or", "as", "ur"];
  $locale = strtolower(trim((string) $value));
  return in_array($locale, $allowed, true) ? $locale : "en";
}

function pos_save_master_profile($id, $body) {
  pos_ensure_platform_admin_columns();
  $name = trim((string) ($body["name"] ?? ""));
  if ($name === "") throw new Exception("Name is required");
  if (strlen($name) > 120) $name = substr($name, 0, 120);
  $email = strtolower(trim((string) ($body["email"] ?? "")));
  if ($email === "" || strlen($email) > 160 || !preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $email)) {
    throw new Exception("Enter a valid email address.");
  }
  $taken = pos_q("SELECT id FROM platform_admins WHERE email = ? AND id <> ? LIMIT 1", "ss", [$email, $id]);
  if ($taken) throw new Exception("That email is already used");
  pos_q(
    "UPDATE platform_admins
     SET name = ?, email = ?, mobile = ?, designation = ?, company = ?, address = ?, city = ?, district = ?, state = ?, timezone = ?, locale = ?
     WHERE id = ?",
    "ssssssssssss",
    [
      $name,
      $email,
      pos_master_cut($body["mobile"] ?? "", 32),
      pos_master_cut($body["designation"] ?? "", 80),
      pos_master_cut($body["company"] ?? "", 120),
      pos_master_cut($body["address"] ?? "", 500),
      pos_master_cut($body["city"] ?? "", 80),
      pos_master_cut($body["district"] ?? "", 80),
      pos_master_cut($body["state"] ?? "", 64),
      pos_master_timezone($body["timezone"] ?? ""),
      pos_master_locale($body["locale"] ?? ""),
      $id,
    ]
  );
  $rows = pos_q("SELECT * FROM platform_admins WHERE id = ? LIMIT 1", "s", [$id]);
  if (!$rows) throw new Exception("Profile not found");
  return pos_master_profile_public($rows[0]);
}

function pos_change_master_password($id, $body) {
  $current = (string) ($body["current"] ?? "");
  $next = (string) ($body["next"] ?? "");
  $confirm = (string) ($body["confirm"] ?? "");
  if (strlen($next) < 8) throw new Exception("Password must be 8+ characters");
  if ($next !== $confirm) throw new Exception("New password and confirm password do not match.");
  $rows = pos_q("SELECT id, password_hash, status FROM platform_admins WHERE id = ? LIMIT 1", "s", [$id]);
  $admin = $rows[0] ?? null;
  if (!$admin || ($admin["status"] ?? "") !== "active") throw new Exception("Profile not found");
  $envPass = pos_env("MASTER_ADMIN_PASSWORD");
  $ok = pos_verify_password($current, $admin["password_hash"]);
  if (!$ok && $envPass !== "" && strlen($envPass) === strlen($current) && hash_equals($envPass, $current)) $ok = true;
  if (!$ok) throw new Exception("Current password is wrong");
  pos_q("UPDATE platform_admins SET password_hash = ? WHERE id = ?", "ss", [pos_hash_password($next), $id]);
  return ["ok" => true, "message" => "Password saved. Sign in with the new password next time."];
}

function pos_require_master($path) {
  if (strpos($path, "master/") !== 0) return pos_master_session() ?: pos_staff_session();
  $auth = pos_master_session();
  if (!$auth) pos_send(401, ["error" => "Master admin sign in required"]);
  return $auth;
}

function pos_pick($body, ...$keys) {
  foreach ($keys as $k) {
    if (isset($body[$k]) && trim((string) $body[$k]) !== "") return $body[$k];
  }
  return "";
}

function pos_normalize_date_only($val) {
  if ($val === null || $val === "") return null;
  $s = trim((string) $val);
  if (preg_match('/^\d{4}-\d{2}-\d{2}/', $s)) return substr($s, 0, 10);
  $ts = strtotime($s);
  if ($ts === false) return null;
  return gmdate("Y-m-d", $ts);
}

function pos_normalize_dsa_code($val) {
  $code = strtoupper(preg_replace("/[^A-Z0-9._-]/", "", trim((string) $val)));
  $code = substr($code, 0, 32);
  return $code !== "" ? $code : null;
}

function pos_normalize_aggregator_allowed($val) {
  if ($val === true || $val === 1 || $val === "1" || $val === "on" || $val === "true" || $val === "yes") return 1;
  return 0;
}

function pos_normalize_qr_module($val) {
  if ($val === true || $val === 1 || $val === "1" || $val === "on" || $val === "true" || $val === "yes") return 1;
  return 0;
}

function pos_normalize_bar_enabled($val, $type = "", $category = "") {
  $t = strtolower(trim((string) $type));
  $c = strtolower(trim((string) $category));
  if ($t === "bar" || $t === "pub") return 1;
  if ($t === "bar & lounge" || $c === "bar & lounge" || $c === "bar" || $c === "liquor") return 1;
  if ($val === true || $val === 1 || $val === "1" || $val === "on" || $val === "true" || $val === "yes") return 1;
  return 0;
}

function pos_normalize_resort_enabled($val, $type = "", $category = "") {
  $t = strtolower(trim((string) $type));
  $c = strtolower(trim((string) $category));
  if ($t === "resort" || $t === "resort & restaurant" || $t === "resort and restaurant") return 1;
  if ($c === "resort & restaurant with room booking" || $c === "resort & restaurant" || $c === "resort") return 1;
  if ($val === true || $val === 1 || $val === "1" || $val === "on" || $val === "true" || $val === "yes") return 1;
  return 0;
}

function pos_validate_signup($raw, $requireAdmin = true) {
  $b = [
    "name" => pos_pick($raw, "name", "businessName"),
    "business_type" => pos_pick($raw, "business_type", "businessType"),
    "category" => pos_pick($raw, "category", "businessCategory"),
    "owner_name" => pos_pick($raw, "owner_name", "ownerName"),
    "mobile" => pos_pick($raw, "mobile"),
    "email" => pos_pick($raw, "email", "admin_email"),
    "gstin" => pos_pick($raw, "gstin", "gstNumber"),
    "pan" => pos_pick($raw, "pan", "panNumber"),
    "address" => pos_pick($raw, "address"),
    "city" => pos_pick($raw, "city"),
    "state" => pos_pick($raw, "state"),
    "pin_code" => pos_pick($raw, "pin_code", "pinCode"),
    "logo_url" => pos_pick($raw, "logo_url", "logoDataUrl"),
    "username" => pos_pick($raw, "username", "adminUsername", "admin_username"),
    "password" => pos_pick($raw, "password", "admin_password"),
    "confirm_password" => pos_pick($raw, "confirm_password", "confirmPassword", "admin_password_confirm"),
    "plan_id" => pos_pick($raw, "plan_id"),
    "subscription_expires_at" => pos_pick($raw, "subscription_expires_at"),
    "status" => pos_pick($raw, "status"),
    "account_manager_id" => pos_pick($raw, "account_manager_id"),
    "dsa_code" => pos_pick($raw, "dsa_code", "dsaCode"),
    "bar_enabled" => pos_pick($raw, "bar_enabled", "barEnabled"),
    "resort_enabled" => pos_pick($raw, "resort_enabled", "resortEnabled"),
    "zomato_allowed" => pos_pick($raw, "zomato_allowed", "zomatoAllowed"),
    "swiggy_allowed" => pos_pick($raw, "swiggy_allowed", "swiggyAllowed"),
    "qr_module" => pos_pick($raw, "qr_module", "qrModule"),
  ];
  $required = ["name", "business_type", "category", "owner_name", "mobile", "email", "address", "city", "state", "pin_code"];
  if ($requireAdmin) {
    $required[] = "username";
    $required[] = "password";
  }
  foreach ($required as $key) {
    if (trim((string) ($b[$key] ?? "")) === "") throw new Exception(str_replace("_", " ", $key) . " is required");
  }
  if ($requireAdmin || $b["password"] || $b["confirm_password"]) {
    if (!$requireAdmin && ($b["password"] || $b["confirm_password"])) {
      if (!$b["password"] || !$b["confirm_password"]) {
        throw new Exception("Enter and confirm the new password");
      }
    }
    if ((string) $b["password"] !== (string) $b["confirm_password"]) throw new Exception("Password and confirm password do not match");
    if (strlen((string) $b["password"]) < 8) throw new Exception("Password must be at least 8 characters");
  }
  $mobile = preg_replace("/\D/", "", (string) $b["mobile"]);
  if (strlen($mobile) < 10) throw new Exception("Enter a valid mobile number");
  $email = strtolower(trim((string) $b["email"]));
  if (!preg_match("/^[^\s@]+@[^\s@]+\.[^\s@]+$/", $email)) throw new Exception("Enter a valid email ID");
  $username = strtolower(trim((string) $b["username"]));
  if (($requireAdmin || $username) && !preg_match("/^[a-z0-9._-]{3,32}$/", $username)) {
    throw new Exception("Username must be 3–32 letters, numbers, dot, dash or underscore");
  }
  $pin = preg_replace("/\D/", "", (string) $b["pin_code"]);
  if (strlen($pin) !== 6) throw new Exception("PIN code must be 6 digits");
  $logo = $b["logo_url"] ? (string) $b["logo_url"] : "";
  if ($logo && strpos($logo, "data:image/") !== 0) throw new Exception("Logo must be an uploaded image");
  $status = trim((string) ($b["status"] ?: "active")) ?: "active";
  if (!in_array($status, ["active", "inactive", "suspended"], true)) throw new Exception("Invalid status");
  return [
    "name" => trim((string) $b["name"]),
    "business_type" => trim((string) $b["business_type"]),
    "category" => trim((string) $b["category"]),
    "owner_name" => trim((string) $b["owner_name"]),
    "mobile" => $mobile,
    "email" => $email,
    "gstin" => trim((string) $b["gstin"]) ?: null,
    "pan" => strtoupper(trim((string) $b["pan"])) ?: null,
    "address" => trim((string) $b["address"]),
    "city" => trim((string) $b["city"]),
    "state" => trim((string) $b["state"]),
    "pin_code" => $pin,
    "logo_url" => $logo ?: null,
    "username" => $username,
    "password" => (string) $b["password"],
    "plan_id" => trim((string) ($b["plan_id"] ?: "trial")) ?: "trial",
    "subscription_expires_at" => pos_normalize_date_only(trim((string) $b["subscription_expires_at"]) ?: null),
    "status" => $status,
    "account_manager_id" => trim((string) ($b["account_manager_id"] ?? "")),
    "dsa_code" => pos_normalize_dsa_code($b["dsa_code"] ?? ""),
    "bar_enabled" => pos_normalize_bar_enabled($b["bar_enabled"] ?? 0, $b["business_type"] ?? "", $b["category"] ?? ""),
    "resort_enabled" => pos_normalize_resort_enabled($b["resort_enabled"] ?? 0, $b["business_type"] ?? "", $b["category"] ?? ""),
    "zomato_allowed" => pos_normalize_aggregator_allowed($b["zomato_allowed"] ?? 0),
    "swiggy_allowed" => pos_normalize_aggregator_allowed($b["swiggy_allowed"] ?? 0),
    "qr_module" => pos_normalize_qr_module($b["qr_module"] ?? 0),
  ];
}

function pos_online_store_flag($val) {
  return ($val === true || $val === 1 || $val === "1" || $val === "on" || $val === "true" || $val === "yes") ? 1 : 0;
}

function pos_online_store_for_all() {
  try {
    $rows = pos_q("SELECT setting_value FROM platform_settings WHERE setting_key = 'online_store_for_all' LIMIT 1");
    return pos_online_store_flag($rows[0]["setting_value"] ?? 0);
  } catch (Exception $e) {
    return 0;
  }
}

function pos_online_store_for_signup($raw) {
  if (!is_array($raw) || (!array_key_exists("online_store", $raw) && !array_key_exists("onlineStore", $raw))) {
    return pos_online_store_for_all();
  }
  $val = array_key_exists("online_store", $raw) ? $raw["online_store"] : $raw["onlineStore"];
  return pos_online_store_flag($val);
}

function pos_register_business($raw, $yearly = false) {
  pos_ensure_business_columns();
  $b = pos_validate_signup($raw, true);
  $taken = pos_q("SELECT id FROM staff_users WHERE email = ? LIMIT 1", "s", [$b["email"]]);
  if ($taken) throw new Exception("This email is already registered");
  $ut = pos_q("SELECT id FROM staff_users WHERE username = ? LIMIT 1", "s", [$b["username"]]);
  if ($ut) throw new Exception("This username is already taken");
  $full = $b["address"] . ", " . $b["city"] . ", " . $b["state"] . " " . $b["pin_code"];
  $id = pos_uuid();
  $code = substr("B" . strtoupper(base_convert((string) (int) (microtime(true) * 1000), 10, 36)), 0, 12);
  $shop = $b["name"];
  $nameHit = pos_q("SELECT id FROM businesses WHERE name = ? LIMIT 1", "s", [$shop]);
  if ($nameHit) $shop = $b["name"] . " (" . $b["city"] . ")";
  $planRow = pos_q("SELECT id FROM subscription_plans WHERE id = ? OR code = ? LIMIT 1", "ss", [$b["plan_id"], strtoupper($b["plan_id"])]);
  $planId = $planRow[0]["id"] ?? "trial";
  if ($b["subscription_expires_at"]) {
    $expiry = $b["subscription_expires_at"];
  } elseif ($yearly) {
    $expiry = date("Y-m-d", strtotime("+1 year"));
  } else {
    $expiry = date("Y-m-d", strtotime("+2 days"));
  }
  $hash = pos_hash_password($b["password"]);
  $branchId = pos_uuid();
  $uid = pos_uuid();
  $perms = json_encode(pos_default_perms("business_admin"));
  pos_q(
    "INSERT INTO businesses (
       id, code, name, status, owner_name, mobile, email, address, gstin,
       business_type, plan_id, subscription_expires_at, logo_url, category, pan, city, state, pin_code, dsa_code, bar_enabled, resort_enabled
     ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    "sssssssssssssssssssii",
    [
      $id, $code, $shop, $b["status"] ?: "active", $b["owner_name"], $b["mobile"], $b["email"], $full, $b["gstin"],
      $b["business_type"], $planId, $expiry, $b["logo_url"], $b["category"], $b["pan"],       $b["city"], $b["state"], $b["pin_code"], $b["dsa_code"], $b["bar_enabled"], $b["resort_enabled"],
    ]
  );
  try {
    pos_q("UPDATE businesses SET zomato_allowed = ?, swiggy_allowed = ? WHERE id = ?", "iis", [$b["zomato_allowed"], $b["swiggy_allowed"], $id]);
  } catch (Exception $e) { /* columns added on first aggregator boot */ }
  try {
    pos_q("UPDATE businesses SET qr_module = ? WHERE id = ?", "is", [$b["qr_module"], $id]);
  } catch (Exception $e) { /* column added on schema boot; missing means the shop stays off */ }
  try {
    pos_q("UPDATE businesses SET online_store = ? WHERE id = ?", "is", [pos_online_store_for_signup($raw), $id]);
  } catch (Exception $e) { /* column added on schema boot; missing means the shop stays off */ }
  try {
    $ecom = 0;
    if (is_array($raw) && (array_key_exists("ecommerce_store", $raw) || array_key_exists("ecommerceStore", $raw))) {
      $ecom = pos_online_store_flag(array_key_exists("ecommerce_store", $raw) ? $raw["ecommerce_store"] : $raw["ecommerceStore"]);
    }
    pos_q("UPDATE businesses SET ecommerce_store = ? WHERE id = ?", "is", [$ecom, $id]);
  } catch (Exception $e) { /* column added on schema boot; missing means the shop stays off */ }
  $amId = trim((string) ($b["account_manager_id"] ?? ""));
  if ($amId !== "") {
    pos_ensure_account_managers();
    $am = pos_q("SELECT id FROM account_managers WHERE id = ? AND status = 'active' LIMIT 1", "s", [$amId]);
    if (!$am) throw new Exception("Account manager not found");
    pos_q("UPDATE businesses SET account_manager_id = ? WHERE id = ?", "ss", [$amId, $id]);
  }
  try {
    pos_q(
      "INSERT INTO company_settings (id, name, address, phone, email, gstin, pan, city, state, pincode, logo_url, business_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      "ssssssssssss",
      [pos_uuid(), $shop, $full, $b["mobile"], $b["email"], $b["gstin"], $b["pan"], $b["city"], $b["state"], $b["pin_code"], $b["logo_url"], $id]
    );
  } catch (Exception $e) { /* optional table */ }
  pos_q(
    "INSERT INTO branches (id, business_id, name, address, phone, status) VALUES (?,?,?,?,?, 'active')",
    "sssss",
    [$branchId, $id, "Main Branch", $full, $b["mobile"]]
  );
  try {
    pos_q(
      "INSERT INTO pos_devices (id, business_id, branch_id, name, code, status) VALUES (?,?,?,?,?, 'inactive')",
      "sssss",
      [pos_uuid(), $id, $branchId, "POS 01", "POS-" . $code]
    );
  } catch (Exception $e) { /* optional */ }
  pos_q(
    "INSERT INTO staff_users (
       id, clerk_user_id, email, first_name, last_name, role, status, password_hash,
       business_id, branch_id, permissions_json, username, mobile
     ) VALUES (?,?,?,?,?,?, 'active', ?,?,?,?,?,?)",
    "ssssssssssss",
    [$uid, "local:" . $uid, $b["email"], $b["owner_name"], "", "business_admin", $hash, $id, $branchId, $perms, $b["username"], $b["mobile"]]
  );
  $users = pos_q("SELECT * FROM staff_users WHERE id = ? LIMIT 1", "s", [$uid]);
  try {
    $unitsFile = __DIR__ . "/pos-units.php";
    if (is_file($unitsFile)) {
      require_once $unitsFile;
      pos_ensure_inventory_units_schema($id);
    }
    $taxFile = __DIR__ . "/pos-taxes.php";
    if (is_file($taxFile)) {
      require_once $taxFile;
      pos_ensure_tax_schema($id);
    }
  } catch (Throwable $e) { /* unit master optional */ }
  return ["businessId" => $id, "user" => $users[0]];
}

function pos_update_business($id, $raw) {
  pos_ensure_business_columns();
  $b = pos_validate_signup($raw, false);
  $existing = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$id]);
  if (!$existing) throw new Exception("Business not found");
  if (($existing[0]["status"] ?? "") === "deleted") throw new Exception("This business is deleted.");
  $emailTaken = pos_q("SELECT id FROM staff_users WHERE email = ? AND business_id <> ? LIMIT 1", "ss", [$b["email"], $id]);
  if ($emailTaken) throw new Exception("This email is already registered");
  if ($b["username"]) {
    $userTaken = pos_q("SELECT id FROM staff_users WHERE username = ? AND business_id <> ? LIMIT 1", "ss", [$b["username"], $id]);
    if ($userTaken) throw new Exception("This username is already taken");
  }
  $planRow = pos_q("SELECT id FROM subscription_plans WHERE id = ? OR code = ? LIMIT 1", "ss", [$b["plan_id"], strtoupper($b["plan_id"])]);
  $planId = $planRow[0]["id"] ?? $existing[0]["plan_id"] ?? "trial";
  $full = $b["address"] . ", " . $b["city"] . ", " . $b["state"] . " " . $b["pin_code"];
  $logo = $b["logo_url"] ?: ($existing[0]["logo_url"] ?? null);
  $expiry = pos_normalize_date_only($b["subscription_expires_at"]) ?: pos_normalize_date_only($existing[0]["subscription_expires_at"] ?? null);
  $amId = trim((string) ($b["account_manager_id"] ?? ""));
  if ($amId !== "") {
    pos_ensure_account_managers();
    $am = pos_q("SELECT id FROM account_managers WHERE id = ? AND status = 'active' LIMIT 1", "s", [$amId]);
    if (!$am) throw new Exception("Account manager not found");
  } else {
    $amId = null;
  }
  pos_q(
    "UPDATE businesses SET name=?, owner_name=?, mobile=?, email=?, address=?, gstin=?, business_type=?,
       status=?, plan_id=?, subscription_expires_at=?, logo_url=?, category=?, pan=?, city=?, state=?, pin_code=?, account_manager_id=?, dsa_code=?, bar_enabled=?, resort_enabled=?
     WHERE id=?",
    "ssssssssssssssssssiis",
    [
      $b["name"], $b["owner_name"], $b["mobile"], $b["email"], $full, $b["gstin"], $b["business_type"],
      $b["status"], $planId, $expiry, $logo, $b["category"], $b["pan"], $b["city"], $b["state"], $b["pin_code"], $amId === null ? "" : $amId, $b["dsa_code"], $b["bar_enabled"], $b["resort_enabled"], $id,
    ]
  );
  try {
    pos_q("UPDATE businesses SET zomato_allowed = ?, swiggy_allowed = ? WHERE id = ?", "iis", [$b["zomato_allowed"], $b["swiggy_allowed"], $id]);
  } catch (Exception $e) { /* columns added on first aggregator boot */ }
  try {
    pos_q("UPDATE businesses SET qr_module = ? WHERE id = ?", "is", [$b["qr_module"], $id]);
  } catch (Exception $e) { /* column added on schema boot; missing means the shop stays off */ }
  if (is_array($raw) && (array_key_exists("online_store", $raw) || array_key_exists("onlineStore", $raw))) {
    try {
      pos_q("UPDATE businesses SET online_store = ? WHERE id = ?", "is", [pos_online_store_for_signup($raw), $id]);
    } catch (Exception $e) { /* column added on schema boot */ }
  }
  if (is_array($raw) && (array_key_exists("ecommerce_store", $raw) || array_key_exists("ecommerceStore", $raw))) {
    $ecom = array_key_exists("ecommerce_store", $raw) ? $raw["ecommerce_store"] : $raw["ecommerceStore"];
    try {
      pos_q("UPDATE businesses SET ecommerce_store = ? WHERE id = ?", "is", [pos_online_store_flag($ecom), $id]);
    } catch (Exception $e) { /* column added on schema boot */ }
  }
  if (is_array($raw) && (array_key_exists("store_banner_allowed", $raw) || array_key_exists("storeBannerAllowed", $raw))) {
    $banner = array_key_exists("store_banner_allowed", $raw) ? $raw["store_banner_allowed"] : $raw["storeBannerAllowed"];
    try {
      pos_q("UPDATE businesses SET store_banner_allowed = ? WHERE id = ?", "is", [pos_online_store_flag($banner), $id]);
    } catch (Exception $e) { /* column added on schema boot */ }
  }
  try {
    pos_q(
      "UPDATE company_settings SET name=?, address=?, phone=?, email=?, gstin=?, pan=?, city=?, state=?, pincode=?, logo_url=? WHERE business_id=?",
      "sssssssssss",
      [$b["name"], $full, $b["mobile"], $b["email"], $b["gstin"], $b["pan"], $b["city"], $b["state"], $b["pin_code"], $logo, $id]
    );
  } catch (Exception $e) { /* optional table */ }
  $admins = pos_q("SELECT * FROM staff_users WHERE business_id = ? AND role = 'business_admin' LIMIT 1", "s", [$id]);
  if ($admins) {
    pos_ensure_staff_lock_columns();
    $admin = $admins[0];
    $nextUser = $b["username"] ?: ($admin["username"] ?? "");
    $nextHash = $b["password"] ? pos_hash_password($b["password"]) : $admin["password_hash"];
    pos_q(
      "UPDATE staff_users SET email=?, first_name=?, mobile=?, username=?, password_hash=?, failed_logins=0, locked_until=NULL WHERE id=?",
      "ssssss",
      [$b["email"], $b["owner_name"], $b["mobile"], $nextUser, $nextHash, $admin["id"]]
    );
  }
  $row = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$id]);
  return $row[0];
}

function pos_platform_settings() {
  $rows = pos_q("SELECT setting_key, setting_value FROM platform_settings");
  $map = [];
  foreach ($rows as $r) $map[$r["setting_key"]] = $r["setting_value"] ?: "";
  return ["support_phone" => $map["support_phone"] ?? "", "support_email" => $map["support_email"] ?? ""];
}

function pos_set_setting($key, $value) {
  $raw = $value === null ? "" : (string) $value;
  $stored = in_array($key, ["smtp_pass", "wa_api_key"], true) ? $raw : trim($raw);
  pos_q(
    "INSERT INTO platform_settings (setting_key, setting_value) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = CURRENT_TIMESTAMP(3)",
    "ss",
    [$key, $stored]
  );
}

function pos_audit($admin, $action, $details) {
  try {
    pos_q(
      "INSERT INTO staff_audit_logs (
         id, actor_clerk_user_id, actor_name, module, target_id, target_name, action, details, business_id, ip
       ) VALUES (?,?,?,?,?,?,?,?, 'platform', ?)",
      "sssssssss",
      [
        pos_uuid(),
        $admin["id"] ?? "master",
        $admin["email"] ?? "master",
        $details["module"] ?? "master",
        $details["target_id"] ?? null,
        $details["target_name"] ?? $action,
        $action,
        json_encode($details),
        pos_ip(),
      ]
    );
  } catch (Exception $e) { /* audit is best-effort */ }
}

function pos_staff_audit($user, $action, $details, $businessId, $branchId = null) {
  try {
    $actorName = trim((string) ($user["email"] ?? ""));
    if ($actorName === "") {
      $actorName = trim(((string) ($user["first_name"] ?? "")) . " " . ((string) ($user["last_name"] ?? "")));
    }
    if ($actorName === "") $actorName = "staff";
    pos_q(
      "INSERT INTO staff_audit_logs (
         id, actor_clerk_user_id, actor_name, module, target_id, target_name, action, details, business_id, branch_id, ip
       ) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      "sssssssssss",
      [
        pos_uuid(),
        $user["clerk_user_id"] ?? $user["id"] ?? "staff",
        $actorName,
        $details["module"] ?? "sales",
        $details["target_id"] ?? null,
        $details["target_name"] ?? $action,
        $action,
        json_encode($details),
        $businessId,
        $branchId,
        pos_ip(),
      ]
    );
  } catch (Exception $e) { /* audit is best-effort */ }
}

function pos_n($v, $fallback) {
  if ($v === null || $v === "") return $fallback;
  return (int) $v;
}

function pos_public_company_payload($row) {
  $keys = [
    "name", "address", "phone", "email", "gstin", "state", "logo_url",
    "invoice_footer", "invoice_terms", "invoice_language", "locale",
    "fssai_licence_no", "drug_licence_no", "drug_licence_type", "pharmacy_registration_no",
    "other_licence_no", "licence_expiry", "ndps_licence_no",     "payment_qr_url", "payment_upi",
    "invoice_signature_url", "invoice_stamp_url", "invoice_signature_enabled", "invoice_stamp_enabled",
  ];
  $out = [];
  foreach ($keys as $key) {
    if (isset($row[$key]) && $row[$key] !== "") $out[$key] = $row[$key];
  }
  return $out;
}

function pos_public_invoice_send($id) {
  if (!preg_match("/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i", $id)) {
    pos_send(400, ["error" => "Invalid invoice id", "php" => true]);
  }
  $found = pos_q("SELECT * FROM sales_orders WHERE id = ? LIMIT 1", "s", [$id]);
  $order = $found[0] ?? null;
  if (!$order) pos_send(404, ["error" => "Invoice not found", "php" => true]);
  $bid = $order["business_id"];
  try {
    $lines = pos_q("SELECT * FROM sales_order_lines WHERE order_id = ? AND business_id = ? ORDER BY created_at", "ss", [$id, $bid]);
  } catch (Throwable $e) {
    $lines = pos_q("SELECT * FROM sales_order_lines WHERE order_id = ? AND business_id = ?", "ss", [$id, $bid]);
  }
  $order["lines"] = $lines;
  if (empty($order["lines"]) && is_file(__DIR__ . "/pos-print.php")) {
    require_once __DIR__ . "/pos-print.php";
    if (function_exists("pos_print_attach_sale_lines")) {
      $fixed = pos_print_attach_sale_lines([$order], $bid);
      $order = $fixed[0] ?? $order;
    }
  }
  $co = pos_q("SELECT * FROM company_settings WHERE business_id = ? LIMIT 1", "s", [$bid]);
  $biz = pos_q("SELECT id, name, category, business_type FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]);
  $items = pos_q("SELECT id, name, local_name, hsn, code, gst_rate, mrp, category FROM items WHERE business_id = ?", "s", [$bid]);
  $company = pos_public_company_payload($co[0] ?? []);
  if (!$company && !empty($biz[0]["name"])) $company = ["name" => $biz[0]["name"]];
  if (!empty($order["customer_id"]) && empty($order["customer_email"])) {
    try {
      $custEmail = pos_q("SELECT email FROM customers WHERE id = ? AND business_id = ? LIMIT 1", "ss", [$order["customer_id"], $bid]);
      if (!empty($custEmail[0]["email"])) $order["customer_email"] = $custEmail[0]["email"];
    } catch (Throwable $e) { /* email stays off the bill when the column is unavailable */ }
  }
  if (!empty($order["customer_id"]) && function_exists("pos_attach_order_payments")) {
    $attached = pos_attach_order_payments($bid, [$order]);
    $order = $attached[0] ?? $order;
  }
  header("Cache-Control: no-store");
  pos_send(200, [
    "order" => $order,
    "company" => $company ?: ["name" => "ATAV POS"],
    "business" => $biz[0] ?? [],
    "items" => $items,
    "php" => true,
  ]);
}

function pos_php_dispatch($path, $method, $rawBody) {
  $method = strtoupper((string) $method);
  $path = trim((string) $path, "/");
  $body = pos_json_body($rawBody);
  try {
    if ($path === "webhooks/zomato" || $path === "webhooks/swiggy") {
      require_once __DIR__ . "/pos-aggregator.php";
      if (pos_agg_public_dispatch($path, $method, $body)) return;
    }
    if (strpos($path, "store/") === 0) {
      require_once __DIR__ . "/pos-online-store.php";
      if (pos_online_store_public_dispatch($path, $method)) return;
    }
    if (strpos($path, "shop/") === 0) {
      require_once __DIR__ . "/pos-online-store.php";
      require_once __DIR__ . "/pos-ecommerce.php";
      if (pos_ecommerce_public_dispatch($path, $method, $body)) return;
    }
    if ($path === "qr/menu" || $path === "qr/orders" || $path === "qr/order" || $path === "qr/table") {
      require_once __DIR__ . "/pos-qr-ordering.php";
      if (pos_qr_public_dispatch($path, $method, $body)) return;
    }
    if ($path === "rx/shop" || $path === "rx/prescriptions") {
      require_once __DIR__ . "/pos-qr-ordering.php";
      require_once __DIR__ . "/pos-prescriptions.php";
      if (pos_rx_public_dispatch($path, $method, $body)) return;
    }
    if (strpos($path, "salon/public/") === 0) {
      require_once __DIR__ . "/pos-salon.php";
      if (function_exists("pos_salon_public_dispatch") && pos_salon_public_dispatch($path, $method, $body)) return;
    }
    if (strpos($path, "print/public/") === 0 || strpos($path, "print/public") === 0) {
      require_once __DIR__ . "/pos-print.php";
      if (function_exists("pos_print_public_dispatch") && pos_print_public_dispatch($path, $method, $body)) return;
    }
    if (strpos($path, "gym/public/") === 0 || strpos($path, "gym/public") === 0) {
      require_once __DIR__ . "/pos-gym.php";
      if (function_exists("pos_gym_public_dispatch") && pos_gym_public_dispatch($path, $method, $body)) return;
    }
    if (strpos($path, "resort/public/") === 0 || strpos($path, "resort/public") === 0) {
      require_once __DIR__ . "/pos-resort.php";
      if (function_exists("pos_resort_public_dispatch") && pos_resort_public_dispatch($path, $method, $body)) return;
    }
    if (strpos($path, "analytics/") === 0) {
      require_once __DIR__ . "/pos-analytics.php";
      if (function_exists("pos_analytics_public_dispatch") && pos_analytics_public_dispatch($path, $method, $body)) return;
    }
    if (strpos($path, "seo/") === 0) {
      require_once __DIR__ . "/pos-seo.php";
      if (function_exists("pos_seo_public_dispatch") && pos_seo_public_dispatch($path, $method, $body)) return;
    }
    if ($path === "login-page" || strpos($path, "login-page/") === 0) {
      require_once __DIR__ . "/pos-login-page.php";
      if (function_exists("pos_login_page_public_dispatch") && pos_login_page_public_dispatch($path, $method, $body)) return;
    }
    if (preg_match("#^invoices/([^/]+)$#", $path, $m) && $method === "GET") {
      pos_public_invoice_send($m[1]);
      return;
    }
    if (preg_match("#^quotations/public/([^/]+)(/pdf)?$#", $path, $m) && $method === "GET") {
      require_once __DIR__ . "/pos-quotations.php";
      pos_quote_public_send($m[1], !empty($m[2]));
      return;
    }
    if ($path === "install") {
      if ($method === "GET") {
        $c = pos_db_cfg();
        pos_send(pos_mysql_configured($c) ? 200 : 503, pos_setup_payload(
          pos_mysql_configured($c)
            ? "Database settings are already present."
            : "Open /setup.html and save MySQL settings."
        ) + ["ok" => pos_mysql_configured($c), "configured" => pos_mysql_configured($c)]);
      }
      if ($method !== "POST") pos_send(405, ["error" => "Use POST"]);
      $host = trim((string) ($body["DB_HOST"] ?? $body["host"] ?? "localhost")) ?: "localhost";
      if ($host === "127.0.0.1" || $host === "::1") $host = "localhost";
      $name = trim((string) ($body["DB_NAME"] ?? $body["name"] ?? ""));
      $user = trim((string) ($body["DB_USER"] ?? $body["user"] ?? ""));
      $pass = (string) ($body["DB_PASSWORD"] ?? $body["password"] ?? "");
      $master = (string) ($body["MASTER_ADMIN_PASSWORD"] ?? $body["master_password"] ?? "");
      if ($name === "" || $user === "" || $pass === "") {
        pos_send(400, pos_setup_payload("Database name, user and password are required."));
      }
      if (!preg_match("/^[A-Za-z0-9._-]{2,80}$/", $name) || !preg_match("/^[A-Za-z0-9._-]{2,80}$/", $user)) {
        pos_send(400, pos_setup_payload("Database name and user look invalid."));
      }
      if (!preg_match("/^[A-Za-z0-9._-]{1,80}$/", $host)) {
        pos_send(400, pos_setup_payload("DB host looks invalid. Use localhost on Hostinger."));
      }
      $existing = pos_db_cfg();
      if (pos_mysql_configured($existing) && ($existing["pass"] ?? "") !== "") {
        $probe = @new mysqli($existing["host"] ?: "localhost", $existing["user"], $existing["pass"], $existing["name"], (int) ($existing["port"] ?: 3306));
        if ($probe && !$probe->connect_errno) {
          $probe->close();
          pos_send(409, ["error" => "Database is already configured.", "ok" => true, "php" => true]);
        }
      }
      $dir = pos_write_dir();
      if (!is_writable($dir)) {
        pos_send(500, pos_setup_payload("PHP cannot write files in " . $dir . ". Create pos-db.php in File Manager."));
      }
      $map = [
        "DB_HOST" => $host,
        "DB_PORT" => "3306",
        "DB_NAME" => $name,
        "DB_USER" => $user,
        "DB_PASSWORD" => $pass,
      ];
      if ($master !== "") $map["MASTER_ADMIN_PASSWORD"] = $master;
      $code = "<?php\nreturn " . var_export($map, true) . ";\n";
      if (@file_put_contents($dir . "/pos-db.php", $code, LOCK_EX) === false) {
        pos_send(500, pos_setup_payload("Could not write pos-db.php. Use File Manager."));
      }
      pos_load_dotenv(true);
      $db = @new mysqli($host, $user, $pass, $name, 3306);
      if (!$db || $db->connect_errno) {
        pos_send(503, [
          "ok" => false,
          "php" => true,
          "setup" => "/setup.html",
          "wrote" => $dir . "/pos-db.php",
          "error" => "Saved pos-db.php but MySQL connect failed. Use DB_HOST=localhost (not the public IP) and the password from hPanel → Databases.",
        ]);
      }
      $db->close();
      pos_send(200, ["ok" => true, "php" => true, "wrote" => "pos-db.php", "next" => "/master.html"]);
    }

    if ($path === "health") {
      $c = pos_db_cfg();
      if (!pos_mysql_configured($c)) {
        pos_send(503, pos_setup_payload("Open /setup.html and save MySQL settings (localhost, database name, user, password)."));
      }
      pos_q("SELECT 1");
      if (is_file(__DIR__ . "/pos-backup.php")) {
        require_once __DIR__ . "/pos-backup.php";
        if (function_exists("pos_tick_backup_email")) {
          try { pos_tick_backup_email(); } catch (Throwable $e) { /* backup email tick is best-effort */ }
        }
      }
      pos_send(200, ["ok" => true, "multiTenant" => true, "php" => true, "node" => false]);
    }
    if ($path === "support-contact" && $method === "GET") {
      pos_send(200, pos_platform_settings());
    }

    if ($path === "auth/master-login" && $method === "POST") {
      $email = strtolower(trim((string) ($body["email"] ?? "")));
      $rows = pos_q("SELECT * FROM platform_admins WHERE email = ? LIMIT 1", "s", [$email]);
      $admin = $rows[0] ?? null;
      $pass = (string) ($body["password"] ?? "");
      $envPass = pos_env("MASTER_ADMIN_PASSWORD");
      $ok = false;
      if ($admin && ($admin["status"] ?? "") === "active") {
        if ($envPass !== "" && strlen($envPass) === strlen($pass) && hash_equals($envPass, $pass)) $ok = true;
        else $ok = pos_verify_password($pass, $admin["password_hash"]);
      }
      if (!$ok) {
        pos_send(401, ["error" => "Invalid master login"]);
      }
      $ttl = pos_ttl(pos_remember($body));
      $token = pos_new_token();
      pos_q(
        "INSERT INTO platform_sessions (id, admin_id, token_hash, expires_at, ip, user_agent)
         VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL ? SECOND),?,?)",
        "sssiss",
        [pos_uuid(), $admin["id"], pos_sha256($token), $ttl, pos_ip(), pos_ua()]
      );
      pos_set_cookie("pos_master", $token, $ttl);
      try {
        pos_q(
          "INSERT INTO staff_audit_logs (id, actor_clerk_user_id, actor_name, module, target_name, action, details, business_id, ip)
           VALUES (?,?,?,?,?,?,?, 'platform', ?)",
          "ssssssss",
          [pos_uuid(), $admin["id"], $admin["email"], "master", "login", "User Login", "{}", pos_ip()]
        );
      } catch (Exception $e) { /* ignore */ }
      pos_send(200, ["ok" => true, "admin" => ["id" => $admin["id"], "email" => $admin["email"], "name" => $admin["name"]], "php" => true]);
    }

    if (function_exists("pos_owner_otp_dispatch") && pos_owner_otp_dispatch($path, $method, $body)) {
      return;
    }

    if (function_exists("pos_admin_security_dispatch") && pos_admin_security_dispatch($path, $method, $body)) {
      return;
    }

    if ($path === "auth/login" && $method === "POST") {
      pos_ensure_staff_lock_columns();
      $id = trim((string) ($body["identifier"] ?? $body["email"] ?? ""));
      $low = strtolower($id);
      $rows = pos_q(
        "SELECT * FROM staff_users WHERE LOWER(email) = ? OR LOWER(IFNULL(username,'')) = ? OR mobile = ? OR clerk_user_id = ? LIMIT 1",
        "ssss",
        [$low, $low, $id, $id]
      );
      $user = $rows[0] ?? null;
      if (!$user) pos_send(401, ["error" => "Invalid login"]);
      if (!empty($user["locked_until"]) && strtotime($user["locked_until"]) > time()) {
        pos_send(423, ["error" => "Account locked. Try later."]);
      }
      if (($user["status"] ?? "") !== "active") pos_send(403, ["error" => "User is inactive"]);
      $pass = (string) ($body["password"] ?? "");
      $ok = pos_verify_password($pass, $user["password_hash"]);
      if (!$ok) {
        $envStaff = pos_env("SWAMI_ADMIN_PASSWORD");
        $email = strtolower((string) ($user["email"] ?? ""));
        if ($envStaff !== "" && $email === "swami@atavtelecom.in" && strlen($envStaff) === strlen($pass) && hash_equals($envStaff, $pass)) {
          $ok = true;
          try {
            pos_q("UPDATE staff_users SET password_hash = ? WHERE id = ?", "ss", [pos_hash_password($pass), $user["id"]]);
          } catch (Exception $e) { /* ignore rehash */ }
        }
      }
      if (!$ok) {
        $fails = ((int) ($user["failed_logins"] ?? 0)) + 1;
        if ($fails >= 8) {
          pos_q("UPDATE staff_users SET failed_logins = ?, locked_until = ? WHERE id = ?", "iss", [$fails, date("Y-m-d H:i:s", time() + 15 * 60), $user["id"]]);
        } else {
          pos_q("UPDATE staff_users SET failed_logins = ? WHERE id = ?", "is", [$fails, $user["id"]]);
        }
        pos_send(401, ["error" => "Invalid login"]);
      }
      $bizRows = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$user["business_id"]]);
      $business = $bizRows[0] ?? null;
      if (!$business || (($business["status"] ?? "") === "deleted")) {
        pos_send(403, ["error" => "User is inactive"]);
      }
      $status = pos_public_status($business);
      if (pos_subscription_block($status)) {
        pos_q("UPDATE staff_users SET failed_logins = 0, locked_until = NULL WHERE id = ?", "s", [$user["id"]]);
        pos_send(403, pos_subscription_denial($business ?: [], $status));
      }
      pos_q("UPDATE staff_users SET failed_logins = 0, locked_until = NULL WHERE id = ?", "s", [$user["id"]]);
      if (function_exists("pos_admin_login_challenge")) {
        $step = pos_admin_login_challenge($user, $body);
        if (is_array($step)) pos_send(200, $step);
      }
      if (function_exists("pos_admin_finish_login")) pos_admin_finish_login($user, $business, $body);
      $ttl = pos_ttl(pos_remember($body));
      $token = pos_new_token();
      $branchId = $body["branchId"] ?? $user["branch_id"];
      pos_q(
        "INSERT INTO staff_sessions (id, staff_user_id, token_hash, expires_at, business_id, ip, user_agent, branch_id)
         VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL ? SECOND),?,?,?,?)",
        "sssissss",
        [pos_uuid(), $user["id"], pos_sha256($token), $ttl, $user["business_id"], pos_ip(), pos_ua(), $branchId]
      );
      try { pos_q("UPDATE staff_sessions SET last_seen_at = NOW() WHERE token_hash = ?", "s", [pos_sha256($token)]); } catch (Exception $e) { /* seen-at is optional */ }
      pos_record_admin_login($user, pos_ip(), $body);
      pos_set_cookie("pos_sid", $token, $ttl);
      pos_send(200, [
        "ok" => true,
        "php" => true,
        "user" => [
          "id" => $user["id"],
          "email" => $user["email"],
          "name" => pos_display_name($user),
          "role" => $user["role"],
          "permissions" => pos_parse_perms($user),
        ],
        "business" => [
          "id" => $business["id"] ?? null,
          "name" => $business["name"] ?? null,
          "status" => $status,
          "category" => $business["category"] ?? null,
          "business_type" => $business["business_type"] ?? null,
          "bar_enabled" => (int) ($business["bar_enabled"] ?? 0),
          "resort_enabled" => (int) ($business["resort_enabled"] ?? 0),
          "zomato_allowed" => ((int) ($business["zomato_allowed"] ?? 0)) === 1 ? 1 : 0,
          "swiggy_allowed" => ((int) ($business["swiggy_allowed"] ?? 0)) === 1 ? 1 : 0,
          "qr_module" => ((int) ($business["qr_module"] ?? 0)) === 1 ? 1 : 0,
          "online_store" => pos_online_store_flag($business["online_store"] ?? 0),
          "store_banner_allowed" => pos_online_store_flag($business["store_banner_allowed"] ?? 0),
          "ecommerce_store" => pos_online_store_flag($business["ecommerce_store"] ?? 0),
          "subscription_expires_at" => $business["subscription_expires_at"] ?? null,
        ],
      ]);
    }

    if ($path === "auth/forgot-password" && $method === "POST") {
      pos_send(200, pos_forgot_password_start($body["identifier"] ?? ""));
    }
    if ($path === "auth/forgot-password/confirm" && $method === "POST") {
      pos_send(200, pos_forgot_password_confirm(
        $body["identifier"] ?? "",
        $body["code"] ?? "",
        $body["password"] ?? ""
      ));
    }

    if ($path === "auth/signup" && $method === "POST") {
      $reg = pos_register_business($body);
      $user = $reg["user"];
      $bizRows = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$user["business_id"]]);
      $business = $bizRows[0];
      pos_send_welcome_signup([
        "shopName" => $business["name"] ?? "",
        "ownerName" => $user["first_name"] ?? "",
        "email" => $user["email"] ?? "",
        "businessEmail" => $business["email"] ?? "",
        "username" => $user["username"] ?? "",
      ]);
      if (function_exists("pos_send_shop_welcome_alerts")) {
        pos_send_shop_welcome_alerts([
          "businessId" => $user["business_id"],
          "shopName" => $business["name"] ?? "",
          "ownerName" => $user["first_name"] ?? "",
          "email" => $user["email"] ?? "",
          "username" => $user["username"] ?? "",
          "password" => $body["password"] ?? "",
          "role" => $user["role"] ?? "business_admin",
          "mobile" => $body["mobile"] ?? "",
        ]);
      }
      if (function_exists("pos_notify_signup_whatsapp")) {
        pos_notify_signup_whatsapp([
          "businessId" => $business["id"] ?? $user["business_id"],
          "userId" => $user["id"] ?? "",
          "name" => pos_display_name($user),
          "mobile" => $business["mobile"] ?? ($body["mobile"] ?? ""),
          "email" => $user["email"] ?? ($business["email"] ?? ""),
          "businessName" => $business["name"] ?? "",
          "category" => $business["category"] ?? ($business["business_type"] ?? ""),
          "registrationId" => $business["code"] ?? ($business["id"] ?? ""),
          "registeredAt" => $business["created_at"] ?? "",
        ]);
      }
      $ttl = pos_ttl(pos_remember($body));
      $token = pos_new_token();
      pos_q(
        "INSERT INTO staff_sessions (id, staff_user_id, token_hash, expires_at, business_id, ip, user_agent, branch_id)
         VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL ? SECOND),?,?,?,?)",
        "sssissss",
        [pos_uuid(), $user["id"], pos_sha256($token), $ttl, $user["business_id"], pos_ip(), pos_ua(), $user["branch_id"]]
      );
      try { pos_q("UPDATE staff_sessions SET last_seen_at = NOW() WHERE token_hash = ?", "s", [pos_sha256($token)]); } catch (Exception $e) { /* seen-at is optional */ }
      pos_record_admin_login($user, pos_ip(), $body);
      pos_set_cookie("pos_sid", $token, $ttl);
      pos_send(200, [
        "ok" => true,
        "php" => true,
        "user" => ["id" => $user["id"], "email" => $user["email"], "name" => pos_display_name($user), "role" => $user["role"]],
        "business" => ["id" => $business["id"], "name" => $business["name"], "status" => "active"],
      ]);
    }

    if ($path === "auth/logout" && $method === "POST") {
      $sid = pos_cookie("pos_sid");
      $master = pos_cookie("pos_master");
      if ($sid) {
        $staff = pos_staff_session();
        pos_q("UPDATE staff_sessions SET revoked_at = NOW() WHERE token_hash = ?", "s", [pos_sha256($sid)]);
        if ($staff && empty($staff["impersonatorAdminId"])) pos_record_admin_logout($staff["user"] ?? null, $body);
      }
      if ($master) pos_q("UPDATE platform_sessions SET revoked_at = NOW() WHERE token_hash = ?", "s", [pos_sha256($master)]);
      pos_clear_cookie("pos_sid");
      pos_clear_cookie("pos_master");
      pos_send(200, ["ok" => true]);
    }

    if ($path === "auth/exit-impersonate" && $method === "POST") {
      $sid = pos_cookie("pos_sid");
      if ($sid !== "") {
        $staff = pos_staff_session();
        if ($staff && !empty($staff["impersonatorAdminId"])) {
          pos_q("UPDATE staff_sessions SET revoked_at = NOW() WHERE token_hash = ?", "s", [pos_sha256($sid)]);
          pos_clear_cookie("pos_sid");
        }
      }
      pos_send(200, ["ok" => true]);
    }

    if ($path === "me/locale" && $method === "POST") {
      $auth = pos_staff_session();
      if (!$auth || ($auth["type"] ?? "") !== "staff") pos_send(401, ["error" => "Sign in required"]);
        pos_reject_inactive_subscription($auth, $path);
      pos_ensure_i18n_columns();
      $locale = pos_normalize_locale($body["locale"] ?? "");
      pos_q("UPDATE staff_users SET locale = ? WHERE id = ?", "ss", [$locale !== "" ? $locale : null, $auth["user"]["id"]]);
      pos_send(200, ["ok" => true, "locale" => $locale]);
    }

    if ($path === "billing/renewal" && $method === "GET") {
      $staff = pos_staff_session();
      if (!$staff) pos_send(401, ["error" => "Sign in required"]);
      $status = pos_public_status($staff["business"] ?? null);
      $plan = pos_plan_brief($staff["business"]["plan_id"] ?? null);
      if (empty($staff["impersonatorAdminId"]) && $status !== "active" && $status !== "expired") {
        pos_send(403, pos_subscription_denial($staff["business"] ?? [], $status));
      }
      $exp = pos_calendar_ymd($staff["business"]["subscription_expires_at"] ?? "");
      pos_send(200, [
        "ok" => true,
        "status" => $status,
        "title" => "Subscription Expired!",
        "error" => $status === "expired" ? "Your business subscription has expired. Please renew your subscription to continue using ATAV POS." : "",
        "business" => [
          "id" => $staff["business"]["id"] ?? null,
          "name" => $staff["business"]["name"] ?? null,
          "subscription_expires_at" => $exp !== "" ? $exp : null,
        ],
        "plan" => $plan,
      ]);
    }

    if ($path === "auth/me" && $method === "GET") {
      $staff = pos_staff_session();
      if ($staff) {
        $status = pos_public_status($staff["business"] ?? null);
        if (empty($staff["impersonatorAdminId"]) && pos_subscription_block($status)) {
          pos_send(403, pos_subscription_denial($staff["business"] ?? [], $status));
        }
        pos_send(200, pos_staff_me_payload($staff));
      }
      $master = pos_master_session();
      if ($master) pos_send(200, ["ok" => true, "type" => "master", "admin" => $master["admin"]]);
      pos_send(401, ["error" => "Not signed in"]);
    }

    if ($path === "auth/reset-password" && $method === "POST") {
      $staff = pos_staff_session();
      if (!$staff) pos_send(401, ["error" => "Sign in required"]);
      $current = (string) ($body["current"] ?? "");
      $next = (string) ($body["next"] ?? "");
      if (strlen($next) < 8) pos_send(400, ["error" => "New password must be at least 8 characters"]);
      $uid = $staff["user"]["id"] ?? "";
      $rows = pos_q("SELECT id, password_hash FROM staff_users WHERE id = ? LIMIT 1", "s", [$uid]);
      $user = $rows[0] ?? null;
      if (!$user || !pos_verify_password($current, $user["password_hash"])) {
        pos_send(400, ["error" => "Current password is wrong"]);
      }
      pos_ensure_staff_lock_columns();
      pos_q(
        "UPDATE staff_users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?",
        "ss",
        [pos_hash_password($next), $uid]
      );
      if (function_exists("pos_admin_revoke_other_sessions")) {
        try { pos_admin_revoke_other_sessions($uid); } catch (Exception $e) { /* password is already saved */ }
      }
      pos_send(200, ["ok" => true, "php" => true]);
    }

    if ($path === "session/pulse" && $method === "POST") {
      $staff = pos_staff_session();
      if (!$staff) pos_send(401, ["error" => "Sign in required"]);
      pos_ensure_staff_session_columns();
      pos_q(
        "UPDATE staff_sessions SET last_seen_at = NOW()
         WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > NOW()
           AND (last_seen_at IS NULL OR last_seen_at < DATE_SUB(NOW(), INTERVAL 45 SECOND))",
        "s",
        [pos_sha256(pos_cookie("pos_sid"))]
      );
      pos_send(200, ["ok" => true, "onlineWindowSeconds" => 300]);
    }

    if ($path === "session/heartbeat" && $method === "POST") {
      $staff = pos_staff_session();
      if (!$staff) pos_send(401, ["error" => "Sign in required"]);
      if (!empty($staff["impersonatorAdminId"])) pos_send(200, ["ok" => true, "tracked" => false]);
      pos_send(200, pos_record_admin_heartbeat($staff["user"] ?? null, pos_ip(), $body));
    }

    if ($path === "sync/status" && $method === "POST") {
      $staff = pos_staff_session();
      if (!$staff) pos_send(401, ["error" => "Sign in required"]);
      if (is_file(__DIR__ . "/pos-master-live.php")) require_once __DIR__ . "/pos-master-live.php";
      $reported = pos_report_sync_status($staff, is_array($body) ? $body : []);
      pos_send(!empty($reported["ok"]) ? 200 : 400, $reported);
    }

    if ($path === "sync/batch" && $method === "POST") {
      $staff = pos_staff_session();
      if (!$staff) pos_send(401, ["error" => "Sign in required"]);
      require_once __DIR__ . "/pos-sync.php";
      pos_send(200, pos_sync_batch($staff, is_array($body) ? $body : []));
    }

    if ($path === "v1" || strpos($path, "v1/") === 0) {
      require_once __DIR__ . "/pos-api-v1.php";
      pos_api_v1_dispatch($path, $method);
      return;
    }

    $auth = pos_require_master($path);

    if ((strpos($path, "master/support-tickets") === 0 || strpos($path, "master/support-chat") === 0) && is_file(__DIR__ . "/pos-support-tickets.php")) {
      require_once __DIR__ . "/pos-support-tickets.php";
      if (function_exists("pos_support_ticket_dispatch") && pos_support_ticket_dispatch($path, $method, $body, "", $auth)) return;
    }

    if (strpos($path, "master/online-store") === 0) {
      require_once __DIR__ . "/pos-online-store.php";
      if (pos_online_store_master_dispatch($path, $method, $body)) return;
    }
    if (strpos($path, "master/ecommerce") === 0) {
      require_once __DIR__ . "/pos-online-store.php";
      require_once __DIR__ . "/pos-ecommerce.php";
      if (pos_ecommerce_master_dispatch($path, $method, $body)) return;
    }

    if (is_file(__DIR__ . "/pos-master-live.php")) {
      require_once __DIR__ . "/pos-master-live.php";
      if (function_exists("pos_master_live_dispatch") && pos_master_live_dispatch($path, $method, $auth)) return;
    }

    if ($path === "master/profile" && $method === "GET") {
      pos_ensure_platform_admin_columns();
      $rows = pos_q("SELECT * FROM platform_admins WHERE id = ? LIMIT 1", "s", [$auth["admin"]["id"]]);
      if (!$rows) pos_send(404, ["error" => "Profile not found"]);
      pos_send(200, ["ok" => true, "profile" => pos_master_profile_public($rows[0]), "php" => true]);
    }
    if ($path === "master/profile" && ($method === "PUT" || $method === "POST")) {
      $profile = pos_save_master_profile($auth["admin"]["id"], $body);
      pos_send(200, ["ok" => true, "profile" => $profile, "message" => "Profile saved.", "php" => true]);
    }
    if ($path === "master/profile/password" && $method === "POST") {
      pos_send(200, array_merge(pos_change_master_password($auth["admin"]["id"], $body), ["php" => true]));
    }

    if (strpos($path, "master/analytics") === 0) {
      require_once __DIR__ . "/pos-analytics.php";
      if (function_exists("pos_analytics_master_dispatch") && pos_analytics_master_dispatch($path, $method, $body)) return;
    }
    if (strpos($path, "master/seo") === 0) {
      require_once __DIR__ . "/pos-seo.php";
      if (function_exists("pos_seo_master_dispatch") && pos_seo_master_dispatch($path, $method, $body)) return;
    }
    if (strpos($path, "master/login-page") === 0) {
      require_once __DIR__ . "/pos-login-page.php";
      if (function_exists("pos_login_page_master_dispatch") && pos_login_page_master_dispatch($path, $method, $body, $auth)) return;
    }

    if ($path === "master/dashboard" && $method === "GET") {
      $today = pos_created_today();
      $notVoid = pos_sale_not_void();
      $byBiz = pos_q(
        "SELECT b.id, b.name, b.status, b.subscription_expires_at, b.plan_id, b.dsa_code,
                p.name AS plan_name, p.fee_monthly,
                COALESCE(u.users, 0) AS users,
                COALESCE(br.branches, 0) AS branches,
                COALESCE(s.today_sales, 0) AS today_sales,
                COALESCE(s.today_bills, 0) AS today_bills
         FROM businesses b
         LEFT JOIN subscription_plans p ON p.id = b.plan_id
         LEFT JOIN (
           SELECT business_id, COUNT(*) AS users FROM staff_users GROUP BY business_id
         ) u ON u.business_id = b.id
         LEFT JOIN (
           SELECT business_id, COUNT(*) AS branches FROM branches GROUP BY business_id
         ) br ON br.business_id = b.id
         LEFT JOIN (
           SELECT business_id, COALESCE(SUM(total),0) AS today_sales, COUNT(*) AS today_bills
           FROM sales_orders
           WHERE {$today} AND {$notVoid}
           GROUP BY business_id
         ) s ON s.business_id = b.id
         WHERE COALESCE(b.status, '') <> 'deleted'
         ORDER BY b.name"
      );
      $devices = pos_q("SELECT COUNT(*) AS n FROM pos_devices");
      $statuses = [];
      $monthly = 0;
      $users = 0;
      $branches = 0;
      $todaySales = 0;
      $todayBills = 0;
      $trial = 0;
      foreach ($byBiz as &$row) {
        $row["computed_status"] = pos_public_status($row);
        $statuses[] = $row["computed_status"];
        if ($row["computed_status"] === "active") $monthly += (float) ($row["fee_monthly"] ?? 0);
        $users += (int) ($row["users"] ?? 0);
        $branches += (int) ($row["branches"] ?? 0);
        $todaySales += (float) ($row["today_sales"] ?? 0);
        $todayBills += (int) ($row["today_bills"] ?? 0);
        if (($row["plan_id"] ?? "") === "trial") $trial += 1;
      }
      unset($row);
      pos_send(200, [
        "totals" => [
          "businesses" => count($byBiz),
          "active" => count(array_filter($statuses, function ($s) { return $s === "active"; })),
          "inactive" => count(array_filter($statuses, function ($s) { return $s === "inactive"; })),
          "expired" => count(array_filter($statuses, function ($s) { return $s === "expired"; })),
          "suspended" => count(array_filter($statuses, function ($s) { return $s === "suspended"; })),
          "trial" => $trial,
          "users" => $users,
          "branches" => $branches,
          "devices" => (int) ($devices[0]["n"] ?? 0),
          "transactions" => $todayBills,
          "todaySales" => $todaySales,
          "subscriptionRevenue" => $monthly,
        ],
        "businesses" => $byBiz,
      ]);
    }

    if ($method === "GET" && ($path === "master/offer-profit" || $path === "master/offer-profit/excel" || $path === "master/offer-profit/pdf")) {
      require_once __DIR__ . "/pos-offer-profit.php";
      pos_offer_profit_master($path);
    }

    if (($path === "master/dsa-sales" || $path === "master/dsa-sales/excel") && $method === "GET") {
      require_once __DIR__ . "/pos-reports.php";
      $from = $_GET["from"] ?? date("Y-m-d");
      $to = $_GET["to"] ?? $from;
      $code = $_GET["code"] ?? "0001";
      if ($path === "master/dsa-sales/excel") {
        pos_dsa_sales_excel_response($code, $from, $to);
      }
      pos_send(200, pos_build_dsa_sales($code, $from, $to));
    }

    if ($path === "master/plans" && $method === "GET") {
      pos_send(200, pos_q("SELECT * FROM subscription_plans ORDER BY max_users"));
    }

    if ($path === "master/plans" && $method === "POST") {
      $id = strtolower((string) ($body["code"] ?? $body["name"] ?? "plan"));
      $id = substr(preg_replace("/[^a-z0-9]+/", "-", $id), 0, 32);
      pos_q(
        "INSERT INTO subscription_plans
           (id, code, name, max_branches, max_users, max_devices, max_products, max_invoices, fee_monthly, active)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE name=VALUES(name), max_branches=VALUES(max_branches),
           max_users=VALUES(max_users), max_devices=VALUES(max_devices),
           max_products=VALUES(max_products), max_invoices=VALUES(max_invoices),
           fee_monthly=VALUES(fee_monthly), active=VALUES(active)",
        "sssiiiiidi",
        [
          $id,
          strtoupper((string) ($body["code"] ?? $id)),
          $body["name"] ?? $id,
          (int) ($body["max_branches"] ?? 1),
          (int) ($body["max_users"] ?? 3),
          (int) ($body["max_devices"] ?? 2),
          (int) ($body["max_products"] ?? 500),
          (int) ($body["max_invoices"] ?? 1000),
          (float) ($body["fee_monthly"] ?? 0),
          ($body["active"] === false || $body["active"] === 0 || $body["active"] === "0") ? 0 : 1,
        ]
      );
      $plan = pos_q("SELECT * FROM subscription_plans WHERE id = ? LIMIT 1", "s", [$id]);
      pos_audit($auth["admin"], "Plan Saved", ["module" => "plans", "target_name" => $id]);
      pos_send(200, ["ok" => true, "plan" => $plan[0] ?? null]);
    }

    if (preg_match("#^master/plans/([^/]+)$#", $path, $m) && $method === "PUT") {
      $id = $m[1];
      $existing = pos_q("SELECT * FROM subscription_plans WHERE id = ? LIMIT 1", "s", [$id]);
      if (!$existing) throw new Exception("Plan not found");
      $ex = $existing[0];
      $code = strtoupper((string) ($body["code"] ?? $ex["code"]));
      $code = substr(preg_replace("/[^A-Z0-9]+/", "", $code), 0, 32) ?: $ex["code"];
      pos_q(
        "UPDATE subscription_plans SET code=?, name=?, max_branches=?, max_users=?, max_devices=?, max_products=?,
           max_invoices=?, fee_monthly=?, active=? WHERE id=?",
        "ssiiiiidis",
        [
          $code,
          $body["name"] ?? $ex["name"],
          pos_n($body["max_branches"] ?? null, $ex["max_branches"]),
          pos_n($body["max_users"] ?? null, $ex["max_users"]),
          pos_n($body["max_devices"] ?? null, $ex["max_devices"]),
          pos_n($body["max_products"] ?? null, $ex["max_products"]),
          pos_n($body["max_invoices"] ?? null, $ex["max_invoices"]),
          pos_n($body["fee_monthly"] ?? null, $ex["fee_monthly"]),
          ($body["active"] === false || $body["active"] === 0 || $body["active"] === "0") ? 0 : 1,
          $id,
        ]
      );
      $plan = pos_q("SELECT * FROM subscription_plans WHERE id = ? LIMIT 1", "s", [$id]);
      pos_audit($auth["admin"], "Plan Edited", ["module" => "plans", "target_id" => $id, "target_name" => $code]);
      pos_send(200, ["ok" => true, "plan" => $plan[0]]);
    }

    if ($path === "master/businesses" && $method === "GET") {
      pos_ensure_account_managers();
      $rows = pos_q(
        "SELECT b.*, p.name AS plan_name, p.fee_monthly,
                am.name AS account_manager_name, am.mobile AS account_manager_mobile,
                (SELECT u.username FROM staff_users u
                 WHERE u.business_id = b.id AND u.role = 'business_admin' LIMIT 1) AS admin_username,
                COALESCE(
                  b.created_at,
                  (SELECT MIN(u.created_at) FROM staff_users u WHERE u.business_id = b.id)
                ) AS activated_at
         FROM businesses b
         LEFT JOIN subscription_plans p ON p.id = b.plan_id
         LEFT JOIN account_managers am ON am.id = b.account_manager_id
         WHERE COALESCE(b.status, '') <> 'deleted'
         ORDER BY COALESCE(b.subscription_expires_at, '9999-12-31'), b.name"
      );
      foreach ($rows as &$row) $row["computed_status"] = pos_public_status($row);
      pos_send(200, $rows);
    }

    if ($path === "master/businesses" && $method === "POST") {
      $reg = pos_register_business($body, true);
      pos_audit($auth["admin"], "Business Created", ["module" => "businesses", "target_id" => $reg["businessId"], "target_name" => $body["name"] ?? ""]);
      $row = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$reg["businessId"]]);
      $user = $reg["user"] ?? [];
      pos_send_welcome_signup([
        "shopName" => $row[0]["name"] ?? "",
        "ownerName" => $user["first_name"] ?? "",
        "email" => $user["email"] ?? "",
        "businessEmail" => $row[0]["email"] ?? "",
        "username" => $user["username"] ?? "",
      ]);
      if (function_exists("pos_send_shop_welcome_alerts")) {
        pos_send_shop_welcome_alerts([
          "businessId" => $reg["businessId"],
          "shopName" => $row[0]["name"] ?? "",
          "ownerName" => $user["first_name"] ?? "",
          "email" => $user["email"] ?? "",
          "username" => $user["username"] ?? "",
          "password" => $body["password"] ?? "",
          "role" => $user["role"] ?? "business_admin",
          "mobile" => $body["mobile"] ?? "",
        ]);
      }
      pos_send(200, ["ok" => true, "business" => $row[0]]);
    }

    if (preg_match("#^master/businesses/([^/]+)/status$#", $path, $m) && $method === "POST") {
      $status = (string) ($body["status"] ?? "active");
      if (!in_array($status, ["active", "inactive", "suspended"], true)) throw new Exception("Invalid status");
      $before = pos_q("SELECT id, status, plan_id, subscription_expires_at FROM businesses WHERE id = ? LIMIT 1", "s", [$m[1]]);
      if (!$before) throw new Exception("Business not found");
      if (($before[0]["status"] ?? "") === "deleted") throw new Exception("This business is deleted.");
      pos_q("UPDATE businesses SET status = ? WHERE id = ?", "ss", [$status, $m[1]]);
      $action = $status === "active" ? "activate" : ($status === "suspended" ? "suspend" : "inactive");
      pos_record_subscription_event(
        $m[1],
        $action,
        $status,
        $before[0]["plan_id"] ?? "",
        $before[0]["subscription_expires_at"] ?? "",
        "Status set to " . $status,
        $auth["admin"]["email"] ?? ""
      );
      pos_audit($auth["admin"], "Business Status", ["module" => "businesses", "target_id" => $m[1], "status" => $status]);
      pos_send(200, ["ok" => true, "status" => $status]);
    }

    if (preg_match("#^master/businesses/([^/]+)/renew$#", $path, $m) && $method === "POST") {
      $rows = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$m[1]]);
      if (!$rows) throw new Exception("Business not found");
      $biz = $rows[0];
      if (($biz["status"] ?? "") === "deleted") throw new Exception("This business is deleted.");
      $years = (int) ($body["years"] ?? 1);
      if ($years < 1) $years = 1;
      if ($years > 5) $years = 5;
      $next = pos_extend_expiry_ymd($biz["subscription_expires_at"] ?? "", pos_shop_today_ymd(), $years);
      pos_q("UPDATE businesses SET subscription_expires_at = ?, status = 'active' WHERE id = ?", "ss", [$next, $biz["id"]]);
      pos_record_subscription_event(
        $biz["id"],
        "renew",
        "active",
        $biz["plan_id"] ?? "",
        $next,
        "Renewed " . $years . " year",
        $auth["admin"]["email"] ?? ""
      );
      pos_audit($auth["admin"], "Subscription Renewed", [
        "module" => "businesses",
        "target_id" => $biz["id"],
        "target_name" => $biz["name"] ?? "",
        "expires_at" => $next,
      ]);
      $fresh = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$biz["id"]]);
      $out = $fresh[0];
      $out["computed_status"] = pos_public_status($out);
      pos_send(200, ["ok" => true, "expires_at" => $next, "business" => $out]);
    }

    if (preg_match("#^master/businesses/([^/]+)/subscription$#", $path, $m) && $method === "GET") {
      pos_ensure_subscription_history();
      $rows = pos_q(
        "SELECT b.*, p.name AS plan_name, p.code AS plan_code, p.fee_monthly
         FROM businesses b
         LEFT JOIN subscription_plans p ON p.id = b.plan_id
         WHERE b.id = ? LIMIT 1",
        "s",
        [$m[1]]
      );
      if (!$rows) throw new Exception("Business not found");
      $biz = $rows[0];
      $events = pos_q(
        "SELECT id, action, status, plan_id, expires_at, note, actor_email, created_at
         FROM business_subscription_events WHERE business_id = ? ORDER BY created_at DESC LIMIT 50",
        "s",
        [$m[1]]
      );
      pos_send(200, [
        "ok" => true,
        "computed_status" => pos_public_status($biz),
        "business" => [
          "id" => $biz["id"],
          "name" => $biz["name"] ?? null,
          "status" => $biz["status"] ?? null,
          "plan_id" => $biz["plan_id"] ?? null,
          "subscription_expires_at" => $biz["subscription_expires_at"] ?? null,
        ],
        "plan" => !empty($biz["plan_id"]) ? [
          "id" => $biz["plan_id"],
          "code" => $biz["plan_code"] ?? null,
          "name" => $biz["plan_name"] ?? null,
          "fee_monthly" => $biz["fee_monthly"] ?? null,
        ] : null,
        "events" => $events,
      ]);
    }

    if (preg_match("#^master/businesses/([^/]+)$#", $path, $m) && $method === "PUT") {
      $beforeRows = pos_q("SELECT status, plan_id, subscription_expires_at FROM businesses WHERE id = ? LIMIT 1", "s", [$m[1]]);
      $before = $beforeRows[0] ?? null;
      $row = pos_update_business($m[1], $body);
      if ($before) {
        $beforeExp = pos_calendar_ymd($before["subscription_expires_at"] ?? "");
        $afterExp = pos_calendar_ymd($row["subscription_expires_at"] ?? "");
        if (($before["status"] ?? "") !== ($row["status"] ?? "") || (string) ($before["plan_id"] ?? "") !== (string) ($row["plan_id"] ?? "") || $beforeExp !== $afterExp) {
          pos_record_subscription_event(
            $m[1],
            "edit",
            $row["status"] ?? "",
            $row["plan_id"] ?? "",
            $afterExp,
            "Subscription updated",
            $auth["admin"]["email"] ?? ""
          );
        }
      }
      pos_audit($auth["admin"], "Business Edited", ["module" => "businesses", "target_id" => $m[1], "target_name" => $row["name"] ?? ""]);
      pos_send(200, ["ok" => true, "business" => $row]);
    }

    if (preg_match("#^master/businesses/([^/]+)/clean$#", $path, $m) && $method === "POST") {
      $password = (string) ($body["password"] ?? "");
      if ($password === "") pos_send(400, ["error" => "Master Admin password is required", "php" => true]);
      $admins = pos_q("SELECT * FROM platform_admins WHERE id = ? LIMIT 1", "s", [$auth["admin"]["id"]]);
      $adminRow = $admins[0] ?? null;
      $envPass = pos_env("MASTER_ADMIN_PASSWORD");
      $ok = false;
      if ($adminRow && ($adminRow["status"] ?? "") === "active") {
        if ($envPass !== "" && hash_equals($envPass, $password)) $ok = true;
        else $ok = pos_verify_password($password, $adminRow["password_hash"] ?? "");
      }
      if (!$ok) pos_send(401, ["error" => "Master Admin password is incorrect", "php" => true]);
      $biz = pos_q("SELECT id, name, status FROM businesses WHERE id = ? LIMIT 1", "s", [$m[1]]);
      if (!$biz) throw new Exception("Business not found");
      if (($biz[0]["status"] ?? "") === "deleted") throw new Exception("This business is deleted.");
      pos_require_backup();
      $out = pos_clean_shop_data($m[1]);
      pos_audit($auth["admin"], "Business data cleaned", [
        "module" => "businesses",
        "target_id" => $m[1],
        "target_name" => $biz[0]["name"] ?? "",
        "tables" => $out["tables"] ?? 0,
      ]);
      pos_send(200, [
        "ok" => true,
        "business" => $biz[0]["name"] ?? "",
        "tables" => $out["tables"] ?? 0,
        "note" => "Sales, stock, items, and customers were removed. Login, branches, devices, and shop settings were kept.",
        "php" => true,
      ]);
    }

    if (preg_match("#^master/businesses/([^/]+)/delete$#", $path, $m) && $method === "POST") {
      $password = (string) ($body["password"] ?? "");
      if ($password === "") pos_send(400, ["error" => "Master Admin password is required", "php" => true]);
      $admins = pos_q("SELECT * FROM platform_admins WHERE id = ? LIMIT 1", "s", [$auth["admin"]["id"]]);
      $adminRow = $admins[0] ?? null;
      $envPass = pos_env("MASTER_ADMIN_PASSWORD");
      $ok = false;
      if ($adminRow && ($adminRow["status"] ?? "") === "active") {
        if ($envPass !== "" && hash_equals($envPass, $password)) $ok = true;
        else $ok = pos_verify_password($password, $adminRow["password_hash"] ?? "");
      }
      if (!$ok) pos_send(401, ["error" => "Master Admin password is incorrect", "php" => true]);
      $biz = pos_q("SELECT id, name FROM businesses WHERE id = ? LIMIT 1", "s", [$m[1]]);
      if (!$biz) throw new Exception("Business not found");
      pos_require_backup();
      $out = pos_delete_business_account($m[1]);
      pos_audit($auth["admin"], "Business deleted", [
        "module" => "businesses",
        "target_id" => $m[1],
        "target_name" => $biz[0]["name"] ?? "",
        "tables" => $out["tables"] ?? 0,
        "users" => $out["users"] ?? 0,
      ]);
      pos_send(200, [
        "ok" => true,
        "business" => $biz[0]["name"] ?? "",
        "tables" => $out["tables"] ?? 0,
        "users" => $out["users"] ?? 0,
        "note" => "The shop was deleted. Its staff were signed out and removed from active staff. Invoices, sales, payments, and audit records were kept.",
        "php" => true,
      ]);
    }

    if (preg_match("#^master/businesses/([^/]+)$#", $path, $m) && $method === "DELETE") {
      $id = $m[1];
      $swami = pos_env("BUSINESS_ID", "00000000-0000-4000-8000-000000000001");
      if ($id === $swami) throw new Exception("The primary live business cannot be deleted");
      pos_q("UPDATE businesses SET status = 'inactive' WHERE id = ?", "s", [$id]);
      pos_send(200, ["ok" => true, "note" => "Business set inactive. Data is retained."]);
    }

    if (preg_match("#^master/businesses/([^/]+)/enter$#", $path, $m) && $method === "POST") {
      $bizId = $m[1];
      $biz = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$bizId]);
      if (!$biz) throw new Exception("Business not found");
      if (($biz[0]["status"] ?? "") === "deleted") throw new Exception("This business is deleted.");
      $users = pos_q(
        "SELECT * FROM staff_users WHERE business_id = ? AND status = 'active'
         ORDER BY CASE role WHEN 'business_admin' THEN 0 ELSE 1 END, email ASC LIMIT 1",
        "s",
        [$bizId]
      );
      if (!$users) throw new Exception("No active staff user for this business. Create a business admin first.");
      $user = $users[0];
      $branch = pos_q("SELECT id FROM branches WHERE business_id = ? LIMIT 1", "s", [$bizId]);
      $branchId = $branch[0]["id"] ?? ($user["branch_id"] ?? null);
      pos_issue_staff_session($user, $branchId, $auth["admin"]["id"]);
      pos_audit($auth["admin"], "Entered Business POS", [
        "module" => "businesses",
        "target_id" => $biz[0]["id"],
        "target_name" => $biz[0]["name"],
        "staff_user_id" => $user["id"],
      ]);
      pos_send(200, [
        "ok" => true,
        "redirect" => "/index.html",
        "business" => ["id" => $biz[0]["id"], "name" => $biz[0]["name"]],
        "user" => [
          "id" => $user["id"],
          "email" => $user["email"],
          "name" => pos_display_name($user),
          "role" => $user["role"],
        ],
      ]);
    }

    if (preg_match("#^master/businesses/([^/]+)/reset-password$#", $path, $m) && $method === "POST") {
      $password = $body["password"] ?? "";
      $admins = pos_q(
        "SELECT id FROM staff_users WHERE business_id = ? AND role = 'business_admin' ORDER BY email ASC LIMIT 1",
        "s",
        [$m[1]]
      );
      if (!$admins) throw new Exception("No business admin login found for this shop");
      $user = pos_set_staff_password($admins[0]["id"], $password);
      pos_audit($auth["admin"], "Password Reset", [
        "module" => "businesses",
        "target_id" => $m[1],
        "target_name" => $user["email"] ?? "",
        "staff_user_id" => $user["id"] ?? "",
      ]);
      if (function_exists("pos_send_credential_alerts")) {
        $biz = pos_q("SELECT name FROM businesses WHERE id = ? LIMIT 1", "s", [$m[1]]);
        pos_send_credential_alerts([
          "businessId" => $user["business_id"] ?? $m[1],
          "shopName" => $biz[0]["name"] ?? "",
          "ownerName" => $user["first_name"] ?? "",
          "email" => $user["email"] ?? "",
          "username" => $user["username"] ?? "",
          "password" => $password,
          "role" => $user["role"] ?? "",
          "mobile" => $user["mobile"] ?? "",
        ]);
      }
      pos_send(200, ["ok" => true, "email" => $user["email"] ?? ""]);
    }

    if (preg_match("#^master/users/([^/]+)/enter$#", $path, $m) && $method === "POST") {
      $users = pos_q("SELECT * FROM staff_users WHERE id = ? LIMIT 1", "s", [$m[1]]);
      $user = $users[0] ?? null;
      if (!$user || ($user["status"] ?? "") !== "active") throw new Exception("User not found or inactive");
      $biz = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$user["business_id"]]);
      if (!$biz || (($biz[0]["status"] ?? "") === "deleted")) throw new Exception("This business is deleted.");
      $branch = pos_q("SELECT id FROM branches WHERE business_id = ? LIMIT 1", "s", [$user["business_id"]]);
      $branchId = $branch[0]["id"] ?? ($user["branch_id"] ?? null);
      pos_issue_staff_session($user, $branchId, $auth["admin"]["id"]);
      pos_audit($auth["admin"], "Entered User POS", [
        "module" => "users",
        "target_id" => $user["id"],
        "target_name" => $user["email"],
        "business_id" => $user["business_id"],
      ]);
      pos_send(200, [
        "ok" => true,
        "redirect" => "/index.html",
        "business" => ["id" => $biz[0]["id"], "name" => $biz[0]["name"]],
        "user" => [
          "id" => $user["id"],
          "email" => $user["email"],
          "name" => pos_display_name($user),
          "role" => $user["role"],
        ],
      ]);
    }

    if ($path === "master/users" && $method === "GET") {
      pos_ensure_staff_lock_columns();
      pos_send(200, pos_q(
        "SELECT u.id, u.email, u.first_name, u.last_name, u.role, u.status, u.business_id, u.mobile, u.username,
                u.failed_logins, u.locked_until, b.name AS business_name
         FROM staff_users u LEFT JOIN businesses b ON b.id = u.business_id
         WHERE u.status <> 'deleted' AND COALESCE(b.status, '') <> 'deleted'
         ORDER BY u.email"
      ));
    }

    if (preg_match("#^master/users/([^/]+)/reset-password$#", $path, $m) && $method === "POST") {
      $password = $body["password"] ?? "";
      $user = pos_set_staff_password($m[1], $password);
      pos_audit($auth["admin"], "Password Reset", ["module" => "users", "target_id" => $m[1], "target_name" => $user["email"] ?? ""]);
      if (function_exists("pos_send_credential_alerts")) {
        $shop = pos_q("SELECT name FROM businesses WHERE id = ? LIMIT 1", "s", [$user["business_id"] ?? ""]);
        pos_send_credential_alerts([
          "businessId" => $user["business_id"] ?? "",
          "shopName" => $shop[0]["name"] ?? "",
          "ownerName" => $user["first_name"] ?? "",
          "email" => $user["email"] ?? "",
          "username" => $user["username"] ?? "",
          "password" => $password,
          "role" => $user["role"] ?? "",
          "mobile" => $user["mobile"] ?? "",
        ]);
      }
      pos_send(200, ["ok" => true, "email" => $user["email"] ?? ""]);
    }

    if (preg_match("#^master/users/([^/]+)/unlock$#", $path, $m) && $method === "POST") {
      $user = pos_unlock_staff_user($m[1]);
      pos_audit($auth["admin"], "Account Unlocked", ["module" => "users", "target_id" => $m[1], "target_name" => $user["email"] ?? ""]);
      pos_send(200, ["ok" => true, "email" => $user["email"] ?? ""]);
    }

    if (preg_match("#^master/users/([^/]+)/status$#", $path, $m) && $method === "POST") {
      $status = strtolower((string) ($body["status"] ?? "")) === "inactive" ? "inactive" : "active";
      $rows = pos_q("SELECT id, email, business_id, status FROM staff_users WHERE id = ? LIMIT 1", "s", [$m[1]]);
      if (!$rows) throw new Exception("User not found");
      if (($rows[0]["status"] ?? "") === "deleted") {
        throw new Exception("This user belongs to a deleted business and cannot be activated.");
      }
      $shop = pos_q("SELECT status FROM businesses WHERE id = ? LIMIT 1", "s", [$rows[0]["business_id"] ?? ""]);
      if ($shop && (($shop[0]["status"] ?? "") === "deleted")) {
        throw new Exception("This user belongs to a deleted business and cannot be activated.");
      }
      pos_q("UPDATE staff_users SET status = ? WHERE id = ?", "ss", [$status, $m[1]]);
      if ($status === "inactive") {
        try {
          pos_q("DELETE FROM staff_sessions WHERE staff_user_id = ?", "s", [$m[1]]);
        } catch (Exception $e) {
          /* optional */
        }
      }
      pos_audit($auth["admin"], $status === "inactive" ? "User inactivated" : "User activated", [
        "module" => "users",
        "target_id" => $m[1],
        "target_name" => $rows[0]["email"] ?? "",
        "business_id" => $rows[0]["business_id"] ?? "",
      ]);
      pos_send(200, ["ok" => true, "email" => $rows[0]["email"] ?? "", "status" => $status]);
    }

    if ($path === "master/staff" && $method === "POST") {
      $fields = pos_master_staff_fields($body);
      $id = pos_uuid();
      pos_q(
        "INSERT INTO staff_users (
           id, clerk_user_id, email, first_name, last_name, role, status, password_hash,
           business_id, branch_id, permissions_json, username, mobile
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        "sssssssssssss",
        [
          $id,
          "local:{$id}",
          $fields["email"],
          $fields["name"],
          "",
          $fields["role"],
          $fields["status"],
          pos_hash_password($fields["password"]),
          $fields["business_id"],
          $fields["branch_id"],
          json_encode(pos_default_perms($fields["role"])),
          $fields["username"],
          $fields["mobile"],
        ]
      );
      pos_audit($auth["admin"], "Staff Created", [
        "module" => "staff",
        "target_id" => $id,
        "target_name" => $fields["email"],
        "business_id" => $fields["business_id"],
      ]);
      if (function_exists("pos_send_welcome_staff")) {
        try {
          pos_send_welcome_staff([
            "shopName" => $fields["business_name"],
            "name" => $fields["name"],
            "email" => $fields["email"],
            "username" => $fields["username"],
            "role" => $fields["role"],
          ]);
        } catch (Exception $e) { /* mail is optional */ }
      }
      if (function_exists("pos_send_credential_alerts")) {
        try {
          pos_send_credential_alerts([
            "businessId" => $fields["business_id"],
            "shopName" => $fields["business_name"],
            "ownerName" => $fields["name"],
            "email" => $fields["email"],
            "username" => $fields["username"],
            "password" => $fields["password"],
            "role" => $fields["role"],
            "mobile" => $fields["mobile"],
          ]);
        } catch (Exception $e) { /* mail is optional */ }
      }
      pos_send(200, ["ok" => true, "id" => $id, "message" => "Staff saved.", "php" => true]);
    }

    if (preg_match("#^master/staff/([^/]+)$#", $path, $m) && ($method === "PUT" || $method === "POST")) {
      $have = pos_q("SELECT id FROM staff_users WHERE id = ? LIMIT 1", "s", [$m[1]]);
      if (!$have) pos_send(404, ["error" => "Staff not found"]);
      $fields = pos_master_staff_fields($body, $m[1]);
      pos_q(
        "UPDATE staff_users SET email=?, first_name=?, last_name=?, role=?, status=?, business_id=?, branch_id=?, permissions_json=?, username=?, mobile=? WHERE id=?",
        "sssssssssss",
        [
          $fields["email"],
          $fields["name"],
          "",
          $fields["role"],
          $fields["status"],
          $fields["business_id"],
          $fields["branch_id"],
          json_encode(pos_default_perms($fields["role"])),
          $fields["username"],
          $fields["mobile"],
          $m[1],
        ]
      );
      if ($fields["password"] !== "") pos_set_staff_password($m[1], $fields["password"]);
      pos_audit($auth["admin"], "Staff Updated", [
        "module" => "staff",
        "target_id" => $m[1],
        "target_name" => $fields["email"],
        "business_id" => $fields["business_id"],
      ]);
      pos_send(200, ["ok" => true, "id" => $m[1], "message" => "Staff saved.", "php" => true]);
    }

    if ($path === "master/branches" && $method === "GET") {
      pos_send(200, pos_q(
        "SELECT br.*, b.name AS business_name FROM branches br
         JOIN businesses b ON b.id = br.business_id ORDER BY b.name, br.name"
      ));
    }

    if ($path === "master/devices" && $method === "GET") {
      pos_send(200, pos_q(
        "SELECT d.*, b.name AS business_name, br.name AS branch_name
         FROM pos_devices d
         JOIN businesses b ON b.id = d.business_id
         LEFT JOIN branches br ON br.id = d.branch_id
         ORDER BY b.name, d.code"
      ));
    }

    if ($path === "master/audit" && $method === "GET") {
      pos_send(200, pos_q(
        "SELECT l.*, b.name AS business_name
         FROM staff_audit_logs l
         LEFT JOIN businesses b ON b.id = l.business_id AND l.business_id <> 'platform'
         ORDER BY l.created_at DESC
         LIMIT 200"
      ));
    }

    if ($path === "master/customer-duplicates" || $path === "master/customer-share" || $path === "master/customer-duplicates/merge") {
      if (is_file(__DIR__ . "/pos-customers-dedupe.php")) require_once __DIR__ . "/pos-customers-dedupe.php";
      if ($path === "master/customer-share" && $method === "GET") {
        $row = [];
        try {
          $row = pos_q("SELECT setting_value FROM platform_settings WHERE setting_key='customer_share' LIMIT 1");
        } catch (Exception $e) {
          $row = [];
        }
        pos_send(200, ["enabled" => (($row[0]["setting_value"] ?? "") === "1")]);
      }
      if ($path === "master/customer-share" && $method === "POST") {
        $on = !empty($body["enabled"]) && $body["enabled"] !== "0";
        if (function_exists("pos_set_setting")) pos_set_setting("customer_share", $on ? "1" : "0");
        pos_send(200, ["ok" => true, "enabled" => $on]);
      }
      if ($path === "master/customer-duplicates" && $method === "GET") {
        $shopId = trim((string) ($_GET["business_id"] ?? ""));
        $shops = $shopId !== ""
          ? pos_q("SELECT id, name, category, business_type FROM businesses WHERE id=? LIMIT 1", "s", [$shopId])
          : pos_q("SELECT id, name, category, business_type FROM businesses ORDER BY name");
        $out = [];
        $groupsTotal = 0;
        $extraTotal = 0;
        foreach ($shops as $shop) {
          $groups = function_exists("pos_customer_duplicate_groups") ? pos_customer_duplicate_groups($shop["id"]) : [];
          $extra = 0;
          foreach ($groups as $g) $extra += max(0, ((int) $g["count"]) - 1);
          $groupsTotal += count($groups);
          $extraTotal += $extra;
          $out[] = [
            "business_id" => $shop["id"],
            "business_name" => $shop["name"],
            "business_type" => $shop["business_type"] ?? $shop["category"] ?? "",
            "groups" => $groups,
            "summary" => ["groups" => count($groups), "extra" => $extra],
          ];
        }
        pos_send(200, ["shops" => $out, "summary" => ["shops" => count($out), "groups" => $groupsTotal, "extra" => $extraTotal], "share_enabled" => false, "cross_shop" => []]);
      }
      if ($path === "master/customer-duplicates/merge" && $method === "POST") {
        $shopId = trim((string) ($body["business_id"] ?? ""));
        if ($shopId === "") pos_send(400, ["error" => "Shop is required"]);
        if (!function_exists("pos_merge_customers")) pos_send(503, ["error" => "Customer merge is not available"]);
        try {
          $result = pos_merge_customers($shopId, trim((string) ($body["primary_id"] ?? "")), $body["loser_ids"] ?? [], ["email" => "master"]);
          pos_send(200, $result);
        } catch (Exception $e) {
          pos_send(400, ["error" => $e->getMessage()]);
        }
      }
    }

    if ($path === "master/alert-log" && $method === "GET") {
      pos_send(200, pos_list_alert_delivery_logs(500));
    }

    if ($path === "master/settings" && $method === "GET") {
      pos_send(200, [
        "platform" => "ATAV Multi-Tenant POS",
        "lockoutAttempts" => 8,
        "sessionHours" => 12,
        "notifications" => pos_q("SELECT * FROM notifications ORDER BY created_at DESC LIMIT 20"),
      ]);
    }

    if ($path === "master/support" && $method === "GET") {
      pos_send(200, pos_platform_settings());
    }

    if ($path === "master/account-managers" && $method === "GET") {
      pos_send(200, pos_list_account_managers());
    }

    if ($path === "master/account-managers" && $method === "POST") {
      $b = pos_normalize_manager($body);
      $id = pos_uuid();
      pos_q(
        "INSERT INTO account_managers (id, name, mobile, email, status, notes) VALUES (?,?,?,?,?,?)",
        "ssssss",
        [$id, $b["name"], $b["mobile"], $b["email"], $b["status"], $b["notes"]]
      );
      pos_audit($auth["admin"], "Account Manager Created", ["module" => "account_managers", "target_id" => $id, "target_name" => $b["name"]]);
      pos_send(200, ["ok" => true, "id" => $id, "managers" => pos_list_account_managers(), "php" => true]);
    }

    if (preg_match("#^master/account-managers/([^/]+)$#", $path, $m) && $method === "PUT") {
      $b = pos_normalize_manager($body);
      $row = pos_q("SELECT id FROM account_managers WHERE id = ? LIMIT 1", "s", [$m[1]]);
      if (!$row) throw new Exception("Account manager not found");
      pos_q(
        "UPDATE account_managers SET name=?, mobile=?, email=?, status=?, notes=? WHERE id=?",
        "ssssss",
        [$b["name"], $b["mobile"], $b["email"], $b["status"], $b["notes"], $m[1]]
      );
      pos_audit($auth["admin"], "Account Manager Edited", ["module" => "account_managers", "target_id" => $m[1], "target_name" => $b["name"]]);
      pos_send(200, ["ok" => true, "managers" => pos_list_account_managers(), "php" => true]);
    }

    if (preg_match("#^master/account-managers/([^/]+)$#", $path, $m) && $method === "DELETE") {
      $row = pos_q("SELECT id, name FROM account_managers WHERE id = ? LIMIT 1", "s", [$m[1]]);
      if (!$row) throw new Exception("Account manager not found");
      pos_q("UPDATE businesses SET account_manager_id = NULL WHERE account_manager_id = ?", "s", [$m[1]]);
      pos_q("DELETE FROM account_managers WHERE id = ?", "s", [$m[1]]);
      pos_audit($auth["admin"], "Account Manager Removed", ["module" => "account_managers", "target_id" => $m[1], "target_name" => $row[0]["name"] ?? ""]);
      pos_send(200, ["ok" => true, "managers" => pos_list_account_managers(), "php" => true]);
    }

    if (preg_match("#^master/businesses/([^/]+)/account-manager$#", $path, $m) && $method === "POST") {
      pos_ensure_account_managers();
      $biz = pos_q("SELECT id, name FROM businesses WHERE id = ? LIMIT 1", "s", [$m[1]]);
      if (!$biz) throw new Exception("Business not found");
      $amId = trim((string) ($body["account_manager_id"] ?? ""));
      if ($amId !== "") {
        $am = pos_q("SELECT id FROM account_managers WHERE id = ? AND status = 'active' LIMIT 1", "s", [$amId]);
        if (!$am) throw new Exception("Account manager not found");
      } else {
        $amId = "";
      }
      pos_q("UPDATE businesses SET account_manager_id = ? WHERE id = ?", "ss", [$amId, $m[1]]);
      pos_audit($auth["admin"], "Account Manager Assigned", [
        "module" => "businesses",
        "target_id" => $m[1],
        "target_name" => $biz[0]["name"] ?? "",
        "account_manager_id" => $amId,
      ]);
      pos_send(200, ["ok" => true, "account_manager_id" => $amId, "php" => true]);
    }

    if ($path === "master/support" && $method === "POST") {
      $phone = trim((string) ($body["support_phone"] ?? ""));
      $email = trim((string) ($body["support_email"] ?? ""));
      if ($phone === "") throw new Exception("Support number is required");
      pos_set_setting("support_phone", $phone);
      pos_set_setting("support_email", $email);
      pos_send(200, array_merge(["ok" => true], pos_platform_settings()));
    }

    if ($path === "master/alerts" && $method === "GET") {
      if (!function_exists("pos_alert_settings_public")) throw new Exception("pos-alerts.php is missing on this host");
      pos_ensure_alert_schema();
      pos_send(200, pos_alert_settings_public());
    }

    if ($path === "master/alerts" && $method === "POST") {
      if (!function_exists("pos_save_alert_settings")) throw new Exception("pos-alerts.php is missing on this host");
      pos_send(200, array_merge(["ok" => true], pos_alert_settings_public(pos_save_alert_settings($body))));
    }

    if ($path === "master/alerts/smtp" && $method === "POST") {
      if (!function_exists("pos_save_smtp_connection")) throw new Exception("pos-alerts.php is missing on this host");
      $stored = pos_save_smtp_connection($body);
      pos_send(200, array_merge(
        ["ok" => true, "stored" => true, "from" => $stored["mail_from"] ?? ""],
        pos_alert_settings_public()
      ));
    }

    if ($path === "master/alerts/send" && $method === "POST") {
      if (!function_exists("pos_send_manual_alerts")) throw new Exception("pos-alerts.php is missing on this host");
      $kinds = $body["kinds"] ?? [];
      if (!is_array($kinds)) $kinds = [];
      pos_send(200, pos_send_manual_alerts($kinds, $body["business_id"] ?? ($body["businessId"] ?? null), $body["title"] ?? "", $body["body"] ?? ""));
    }

    if ($path === "master/alerts/test" && $method === "POST") {
      if (!function_exists("pos_send_test_alert")) throw new Exception("pos-alerts.php is missing on this host");
      pos_send(200, pos_send_test_alert($body["number"] ?? ($body["mobile"] ?? ""), $body["business_id"] ?? ($body["businessId"] ?? null)));
    }

    if ($path === "master/alerts/send-expiry" && $method === "POST") {
      if (!function_exists("pos_send_renewal_alerts")) throw new Exception("pos-alerts.php is missing on this host");
      $scope = (string) ($body["scope"] ?? "all");
      $opts = [];
      if ($scope === "expired") $opts["expiredOnly"] = true;
      if ($scope === "due") $opts["dueOnly"] = true;
      pos_send(200, pos_send_renewal_alerts(null, true, $opts));
    }

    if ($path === "master/alerts/send-expired" && $method === "POST") {
      if (!function_exists("pos_send_renewal_alerts")) throw new Exception("pos-alerts.php is missing on this host");
      pos_send(200, pos_send_renewal_alerts(null, true, ["expiredOnly" => true]));
    }

    if (preg_match("#^master/businesses/([^/]+)/send-expiry-alert$#", $path, $m) && $method === "POST") {
      if (!function_exists("pos_send_renewal_alerts")) throw new Exception("pos-alerts.php is missing on this host");
      pos_send(200, pos_send_renewal_alerts($m[1], true));
    }

    if ($path === "master/languages" && $method === "GET") {
      $rows = pos_q("SELECT setting_value FROM platform_settings WHERE setting_key = 'i18n_overrides' LIMIT 1");
      $overrides = [];
      if ($rows) {
        $decoded = json_decode($rows[0]["setting_value"] ?? "{}", true);
        if (is_array($decoded)) $overrides = $decoded;
      }
      pos_send(200, ["ok" => true, "overrides" => $overrides]);
    }

    if ($path === "master/languages" && $method === "POST") {
      $overrides = is_array($body["overrides"] ?? null) ? $body["overrides"] : [];
      pos_set_setting("i18n_overrides", json_encode($overrides));
      pos_send(200, ["ok" => true, "overrides" => $overrides]);
    }

    if ($path === "master/notifications" && $method === "POST") {
      $title = $body["title"] ?? "";
      if (!$title) throw new Exception("Title is required");
      if (function_exists("pos_ensure_notification_schema")) pos_ensure_notification_schema();
      $image = function_exists("pos_notice_image") ? pos_notice_image($body["image_url"] ?? "") : "";
      $bid = $body["business_id"] ?? null;
      if ($bid === "") $bid = null;
      pos_ensure_i18n_columns();
      $locale = pos_normalize_locale($body["locale"] ?? "");
      $nid = "";
      try {
        if (!function_exists("pos_save_dashboard_notification")) throw new Exception("pos-alerts.php is missing on this host");
        $nid = pos_save_dashboard_notification($bid, $title, $body["body"] ?? "", $image, $locale);
      } catch (Throwable $e) {
        error_log("dashboard notification save failed: " . $e->getMessage());
      }
      $delivery = ["skipped" => true];
      if (function_exists("pos_send_update_alerts")) {
        $delivery = pos_send_update_alerts($title, $body["body"] ?? "", $bid, $image);
      }
      if ($nid === "" && empty($delivery["ok"])) throw new Exception($delivery["error"] ?? "Could not save or send notification");
      pos_send(200, ["ok" => true, "id" => $nid, "delivery" => $delivery]);
    }

    if (strpos($path, "master/notify-campaigns") === 0 || preg_match("#^master/businesses/[^/]+/whatsapp-contact$#", $path)) {
      require_once __DIR__ . "/pos-notify.php";
      if (function_exists("pos_notify_dispatch") && pos_notify_dispatch($path, $method, $body)) return;
    }

    if (strpos($path, "master/automation") === 0) {
      require_once __DIR__ . "/pos-automation.php";
      if (function_exists("pos_automation_master_dispatch") && pos_automation_master_dispatch($path, $method, $body)) return;
    }

    if (
      $path === "master/backup" ||
      $path === "master/backup/restore" ||
      $path === "master/backup/platform" ||
      $path === "master/backup/platform/restore" ||
      $path === "master/backup/email" ||
      $path === "master/backup/email/settings"
    ) {
      pos_require_backup();
      if (!function_exists("pos_dispatch_master_backup")) {
        pos_send(503, [
          "error" => "pos-backup.php on the server is broken or outdated.",
          "php" => true,
          "hint" => "Re-upload pos-backup.php from the latest deploy bundle.",
        ]);
      }
      pos_dispatch_master_backup($path, $method, $body, $auth);
    }

    if (strpos($path, "master/") !== 0) {
      if ($path === "checkout") {
        $auth = pos_staff_session();
        if (!$auth || ($auth["type"] ?? "") !== "staff") pos_send(401, ["error" => "Sign in required"]);
        pos_reject_inactive_subscription($auth, $path);
        if ($method !== "POST") {
          pos_send(405, [
            "error" => "Use POST to save a bill. GET /api/checkout usually means Apache redirected into the api/checkout folder.",
            "php" => true,
            "path" => $path,
            "method" => $method,
            "hint" => "Upload api/.htaccess from deploy38 (DirectorySlash Off) and js/pos-api.js, then hard-refresh.",
          ]);
        }
        $bid = $auth["user"]["business_id"];
        $branchId = $auth["branchId"] ?? $auth["user"]["branch_id"] ?? null;
        $uid = $auth["user"]["id"];
        pos_apply_business_timezone($bid);
        pos_require_checkout();
        if (!function_exists("pos_dispatch_checkout")) {
          pos_send(503, [
            "error" => "pos-checkout.php on the server is broken or outdated.",
            "php" => true,
            "hint" => "Re-upload pos-checkout.php from the latest deploy bundle.",
          ]);
        }
        pos_dispatch_checkout($path, $method, $body, $bid, $branchId, $uid, $auth);
        return;
      }
      if (preg_match('#^orders/[^/]+(/payments)?$#', $path)) {
        $auth = pos_staff_session();
        if (!$auth || ($auth["type"] ?? "") !== "staff") pos_send(401, ["error" => "Sign in required"]);
        pos_reject_inactive_subscription($auth, $path);
        $bid = $auth["user"]["business_id"];
        pos_apply_business_timezone($bid);
        require_once __DIR__ . "/pos-orders.php";
        pos_dispatch_order_route($path, $method, $body, $bid, $auth);
        return;
      }
      if ($path === "holds" || preg_match('#^holds/#', $path)) {
        $auth = pos_staff_session();
        if (!$auth || ($auth["type"] ?? "") !== "staff") pos_send(401, ["error" => "Sign in required"]);
        pos_reject_inactive_subscription($auth, $path);
        $bid = $auth["user"]["business_id"];
        $branchId = $auth["branchId"] ?? $auth["user"]["branch_id"] ?? null;
        $uid = $auth["user"]["id"];
        pos_apply_business_timezone($bid);
        pos_require_holds();
        if (!function_exists("pos_dispatch_holds")) {
          pos_send(503, [
            "error" => "pos-holds.php on the server is broken or outdated.",
            "php" => true,
            "hint" => "Re-upload pos-holds.php from the latest deploy bundle.",
          ]);
        }
        pos_dispatch_holds($path, $method, $body, $bid, $branchId, $uid, $auth);
        return;
      }
      if ($path === "backup" || $path === "backup/restore" || $path === "backup/clean") {
        $auth = pos_staff_session();
        if (!$auth || ($auth["type"] ?? "") !== "staff") pos_send(401, ["error" => "Sign in required"]);
        pos_reject_inactive_subscription($auth, $path);
        $bid = $auth["user"]["business_id"];
        $branchId = $auth["branchId"] ?? $auth["user"]["branch_id"] ?? null;
        $uid = $auth["user"]["id"];
        pos_apply_business_timezone($bid);
        pos_require_backup();
        if (!function_exists("pos_dispatch_backup")) {
          pos_send(503, [
            "error" => "pos-backup.php on the server is broken or outdated.",
            "php" => true,
            "hint" => "Re-upload pos-backup.php from the latest deploy bundle.",
          ]);
        }
        pos_dispatch_backup($path, $method, $body, $bid, $branchId, $uid, $auth);
        return;
      }
      if (pos_is_returns_path($path)) {
        $auth = pos_staff_session();
        if (!$auth || ($auth["type"] ?? "") !== "staff") pos_send(401, ["error" => "Sign in required"]);
        pos_reject_inactive_subscription($auth, $path);
        $bid = $auth["user"]["business_id"];
        $branchId = $auth["branchId"] ?? $auth["user"]["branch_id"] ?? null;
        $uid = $auth["user"]["id"];
        pos_apply_business_timezone($bid);
        pos_require_advanced();
        pos_require_returns();
        if (!function_exists("pos_dispatch_returns")) {
          pos_send(503, [
            "error" => "pos-returns.php on the server is broken or outdated.",
            "php" => true,
            "hint" => "Re-upload pos-returns.php from the latest deploy bundle.",
          ]);
        }
        if (pos_dispatch_returns($path, $method, $body, $bid, $branchId, $uid, $auth)) {
          return;
        }
        pos_send(404, ["error" => "Unknown returns path", "path" => $path, "php" => true]);
      }
      if (pos_is_advanced_path($path)) {
        $auth = pos_staff_session();
        if (!$auth || ($auth["type"] ?? "") !== "staff") pos_send(401, ["error" => "Sign in required"]);
        pos_reject_inactive_subscription($auth, $path);
        $bid = $auth["user"]["business_id"];
        $branchId = $auth["branchId"] ?? $auth["user"]["branch_id"] ?? null;
        $uid = $auth["user"]["id"];
        pos_apply_business_timezone($bid);
        pos_require_advanced();
        if (!function_exists("pos_dispatch_advanced")) {
          pos_send(503, [
            "error" => "pos-advanced.php on the server is broken or outdated.",
            "php" => true,
            "hint" => "Re-upload pos-advanced.php from the latest deploy bundle.",
          ]);
        }
        if (pos_dispatch_advanced($path, $method, $body, $bid, $branchId, $uid, $auth)) {
          return;
        }
        pos_send(404, ["error" => "Unknown advanced path", "path" => $path, "php" => true]);
      }
      if ($path === "taxes" || preg_match('#^taxes/#', $path)) {
        $auth = pos_staff_session();
        if (!$auth || ($auth["type"] ?? "") !== "staff") pos_send(401, ["error" => "Sign in required"]);
        pos_reject_inactive_subscription($auth, $path);
        $bid = $auth["user"]["business_id"];
        pos_apply_business_timezone($bid);
        pos_require_taxes();
        if (!function_exists("pos_dispatch_taxes")) {
          pos_send(503, [
            "error" => "pos-taxes.php on the server is broken or outdated.",
            "php" => true,
            "hint" => "Re-upload pos-taxes.php from the latest deploy bundle.",
          ]);
        }
        pos_dispatch_taxes($path, $method, $body, $bid, $auth);
        return;
      }
      if ($path === "units" || preg_match('#^units/#', $path)) {
        $auth = pos_staff_session();
        if (!$auth || ($auth["type"] ?? "") !== "staff") pos_send(401, ["error" => "Sign in required"]);
        pos_reject_inactive_subscription($auth, $path);
        $bid = $auth["user"]["business_id"];
        $branchId = $auth["branchId"] ?? $auth["user"]["branch_id"] ?? null;
        $uid = $auth["user"]["id"];
        pos_apply_business_timezone($bid);
        pos_require_units();
        if (!function_exists("pos_dispatch_units")) {
          pos_send(503, [
            "error" => "pos-units.php on the server is broken or outdated.",
            "php" => true,
            "hint" => "Re-upload pos-units.php from the latest deploy bundle.",
          ]);
        }
        pos_dispatch_units($path, $method, $body, $bid, $branchId, $uid, $auth);
        return;
      }
      if ($path === "brands" || preg_match('#^brands/#', $path)) {
        $auth = pos_staff_session();
        if (!$auth || ($auth["type"] ?? "") !== "staff") pos_send(401, ["error" => "Sign in required"]);
        pos_reject_inactive_subscription($auth, $path);
        $bid = $auth["user"]["business_id"];
        pos_apply_business_timezone($bid);
        pos_require_brands();
        if (!function_exists("pos_brands_dispatch")) {
          pos_send(503, [
            "error" => "pos-brands.php on the server is broken or outdated.",
            "php" => true,
            "hint" => "Re-upload pos-brands.php from the latest deploy bundle.",
          ]);
        }
        if (pos_brands_dispatch($path, $method, $body, $bid)) return;
        pos_send(404, ["error" => "Unknown brands path", "path" => $path, "php" => true]);
      }
      $handled = false;
      $tillFile = __DIR__ . "/pos-php-till.php";
      if (is_file($tillFile)) {
        require_once $tillFile;
        if (function_exists("pos_php_till_dispatch")) {
          $handled = pos_php_till_dispatch($path, $method, $body);
        }
      }
      if (!$handled) {
        $auth = pos_staff_session();
        if ($auth && ($auth["type"] ?? "") === "staff") {
          pos_reject_inactive_subscription($auth, $path);
          $bid = $auth["user"]["business_id"];
          $branchId = $auth["branchId"] ?? $auth["user"]["branch_id"] ?? null;
          $uid = $auth["user"]["id"];
          pos_apply_business_timezone($bid);
          if (is_file(__DIR__ . "/pos-due-reminders.php")) {
            require_once __DIR__ . "/pos-due-reminders.php";
            if (function_exists("pos_due_reminders_dispatch") && pos_due_reminders_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-accounting.php")) {
            require_once __DIR__ . "/pos-accounting.php";
            if (function_exists("pos_accounts_dispatch") && pos_accounts_dispatch($path, $method, $body, $bid, $auth, $branchId, $uid)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-crud.php")) {
            require_once __DIR__ . "/pos-crud.php";
            if (function_exists("pos_crud_dispatch") && pos_crud_dispatch($path, $method, $body, $bid, $auth, $branchId, $uid)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-customers-dedupe.php")) {
            require_once __DIR__ . "/pos-customers-dedupe.php";
            if (function_exists("pos_customers_dedupe_dispatch") && pos_customers_dedupe_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-salon.php")) {
            require_once __DIR__ . "/pos-salon.php";
            if (function_exists("pos_salon_staff_dispatch") && pos_salon_staff_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-print.php")) {
            require_once __DIR__ . "/pos-print.php";
            if (function_exists("pos_print_staff_dispatch") && pos_print_staff_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-gym.php")) {
            require_once __DIR__ . "/pos-gym.php";
            if (function_exists("pos_gym_staff_dispatch") && pos_gym_staff_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-bar.php")) {
            require_once __DIR__ . "/pos-bar.php";
            if (function_exists("pos_bar_staff_dispatch") && pos_bar_staff_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-resort.php")) {
            require_once __DIR__ . "/pos-resort.php";
            if (function_exists("pos_resort_staff_dispatch") && pos_resort_staff_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-recurring.php")) {
            require_once __DIR__ . "/pos-recurring.php";
            if (function_exists("pos_recurring_dispatch") && pos_recurring_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-crm.php")) {
            require_once __DIR__ . "/pos-crm.php";
            if (function_exists("pos_crm_dispatch") && pos_crm_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-support-tickets.php")) {
            require_once __DIR__ . "/pos-support-tickets.php";
            if (function_exists("pos_support_ticket_dispatch") && pos_support_ticket_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-quotations.php")) {
            require_once __DIR__ . "/pos-quotations.php";
            if (function_exists("pos_quotations_dispatch") && pos_quotations_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
          if (is_file(__DIR__ . "/pos-business-email.php")) {
            require_once __DIR__ . "/pos-business-email.php";
            if (function_exists("pos_business_email_dispatch") && pos_business_email_dispatch($path, $method, $body, $bid, $auth)) {
              return;
            }
          }
        }
      }
    }

    pos_send(501, [
      "error" => "This POS action is not available in PHP fallback yet ({$method} {$path}).",
      "path" => $path,
      "method" => $method,
      "php" => true,
      "hint" => "Upload pos-php-core.php, pos-checkout.php, pos-holds.php, pos-orders.php, pos-php-till.php, pos-crud.php, api/.htaccess, and js/pos-api.js from deploy38, then hard-refresh.",
    ]);
  } catch (Exception $e) {
    $msg = $e->getMessage();
    $dup = preg_match("/duplicate|already (registered|taken)/i", $msg);
    $code = $dup ? 409 : 400;
    if (stripos($msg, "MySQL") !== false || stripos($msg, "setup.html") !== false || stripos($msg, "mysqli") !== false) {
      pos_send(503, pos_setup_payload($msg));
    }
    pos_send($code, ["error" => $msg, "php" => true]);
  }
}
