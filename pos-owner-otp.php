<?php
/* Business owner sign-in with a WhatsApp login_otp code. No password. */

function pos_owner_mobile_key($raw) {
  $d = preg_replace("/\D+/", "", (string) $raw);
  if (strpos($d, "00") === 0) $d = substr($d, 2);
  if (strpos($d, "91") === 0 && strlen($d) >= 12) $d = substr($d, -10);
  elseif (strpos($d, "0") === 0 && strlen($d) === 11) $d = substr($d, 1);
  elseif (strlen($d) > 10) $d = substr($d, -10);
  return preg_match("/^\d{10}$/", $d) ? $d : "";
}

function pos_owner_otp_message() {
  return "If this WhatsApp number belongs to a business owner, a login code is on the way. It expires in 5 minutes.";
}

function pos_owner_mobile_sql($column) {
  return "RIGHT(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(IFNULL($column,''),'+',''),' ',''),'-',''),'(',''),')',''), 10)";
}

function pos_owner_otp_request($apiKey, $mobile, $code) {
  $key = (string) $apiKey;
  $local = pos_owner_mobile_key($mobile);
  $to = $local === "" ? "" : "91" . $local;
  $fields = http_build_query([
    "key" => $key,
    "to" => $to,
    "tpl_name" => "login_otp",
    "var_values[]" => (string) $code,
  ]);
  return [
    "url" => "https://cpass.atavtelecom.in/app/send-whatsapp-message?" . $fields,
    "fields" => $fields,
    "key" => $key,
  ];
}

function pos_owner_otp_cpass_ok($status, $body) {
  if ((int) $status < 200 || (int) $status >= 300) return false;
  $json = json_decode((string) $body, true);
  if (!is_array($json)) return true;
  if (($json["status"] ?? "") === "error" || ($json["ok"] ?? true) === false || ($json["success"] ?? true) === false) return false;
  return true;
}

function pos_owner_otp_cpass($apiKey, $mobile, $code) {
  $req = pos_owner_otp_request($apiKey, $mobile, $code);
  if ($req["key"] === "" || pos_owner_mobile_key($mobile) === "") return false;
  $body = false;
  $status = 0;
  if (function_exists("curl_init")) {
    $ch = curl_init($req["url"]);
    curl_setopt($ch, CURLOPT_HTTPGET, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, ["Accept: application/json"]);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 20);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
  } else {
    $ctx = stream_context_create([
      "http" => [
        "method" => "GET",
        "header" => "Accept: application/json\r\n",
        "timeout" => 20,
        "ignore_errors" => true,
      ],
      "ssl" => ["verify_peer" => true],
    ]);
    $body = @file_get_contents($req["url"], false, $ctx);
    $headers = $http_response_header ?? [];
    if (!empty($headers[0]) && preg_match("/\s(\d{3})\s/", $headers[0], $m)) $status = (int) $m[1];
  }
  return pos_owner_otp_cpass_ok($status, $body);
}

function pos_owner_otp_send_whatsapp($cfg, $mobile, $code) {
  $cpassKey = function_exists("pos_cpass_api_key") ? pos_cpass_api_key(is_array($cfg) ? $cfg : []) : "";
  return pos_owner_otp_cpass($cpassKey, $mobile, $code);
}

function pos_owner_find($mobile) {
  $key = pos_owner_mobile_key($mobile);
  if ($key === "") return [];
  if (function_exists("pos_admin_ensure_schema")) pos_admin_ensure_schema();
  $u = pos_owner_mobile_sql("u.mobile");
  $b = pos_owner_mobile_sql("b.mobile");
  $s = pos_owner_mobile_sql("s.whatsapp_number");
  $rows = pos_q(
    "SELECT u.id, u.business_id, u.locked_until
     FROM staff_users u
     JOIN businesses b ON b.id = u.business_id
     LEFT JOIN business_admin_security s ON s.staff_user_id = u.id
     WHERE u.role IN ('business_admin', 'resort_owner')
       AND u.status = 'active'
       AND IFNULL(b.status,'') <> 'deleted'
       AND ($u = ? OR $b = ? OR $s = ?)",
    "sss",
    [$key, $key, $key]
  );
  $now = time();
  $out = [];
  foreach ($rows as $row) {
    if (!empty($row["locked_until"]) && strtotime($row["locked_until"]) > $now) continue;
    $out[] = $row;
  }
  return $out;
}

function pos_owner_otp_lock_name($key) {
  return substr("owner-otp-" . $key, 0, 64);
}

function pos_owner_otp_held($key = null) {
  static $held = "";
  if ($key !== null) $held = (string) $key;
  return $held;
}

function pos_owner_otp_lock($key) {
  $rows = pos_q("SELECT GET_LOCK(?, 8) AS locked", "s", [pos_owner_otp_lock_name($key)]);
  $ok = (int) ($rows[0]["locked"] ?? 0) === 1;
  if ($ok) pos_owner_otp_held($key);
  return $ok;
}

function pos_owner_otp_unlock($key) {
  if ($key === "") return;
  try {
    pos_q("SELECT RELEASE_LOCK(?)", "s", [pos_owner_otp_lock_name($key)]);
  } catch (Throwable $e) { /* ending the request still must not send again */ }
  if (pos_owner_otp_held() === $key) pos_owner_otp_held("");
}

function pos_owner_otp_reply($key, $status, $payload) {
  pos_owner_otp_unlock($key);
  pos_send($status, $payload);
}

function pos_owner_otp_dispatch($path, $method, $body) {
  if ($method !== "POST") return false;
  if ($path !== "auth/owner-otp/send" && $path !== "auth/owner-otp/verify") return false;
  try {
    if ($path === "auth/owner-otp/send") pos_owner_otp_send($body);
    else pos_owner_otp_verify($body);
  } catch (Throwable $e) {
    pos_owner_otp_unlock(pos_owner_otp_held());
    error_log("owner otp failed: " . $e->getMessage());
    $sending = $path === "auth/owner-otp/send";
    pos_send($sending ? 503 : 500, [
      "error" => $sending
        ? "Could not send the WhatsApp code. Try again in a moment."
        : "That code does not match. Request a new one.",
    ]);
  }
  return true;
}

function pos_owner_otp_allowed() {
  if (!function_exists("pos_alert_settings") || !function_exists("pos_alert_flag")) return true;
  $cfg = pos_alert_settings();
  return pos_alert_flag($cfg["owner_otp_enabled"] ?? "1");
}

function pos_owner_otp_send($body) {
  if (!pos_owner_otp_allowed()) pos_send(403, ["error" => "WhatsApp OTP login is turned off."]);
  $key = pos_owner_mobile_key($body["mobile"] ?? "");
  if ($key === "") pos_send(400, ["error" => "Enter the 10-digit WhatsApp number on the business."]);
  $owners = pos_owner_find($key);
  if (!$owners) pos_send(200, ["ok" => true, "sent" => true, "message" => pos_owner_otp_message()]);
  $ids = array_map(function ($row) { return $row["id"]; }, $owners);
  $marks = implode(",", array_fill(0, count($ids), "?"));
  $types = str_repeat("s", count($ids));
  if (!pos_owner_otp_lock($key)) {
    pos_send(200, ["ok" => true, "sent" => true, "message" => pos_owner_otp_message()]);
  }
  $account = pos_q(
    "SELECT COUNT(*) AS n FROM business_admin_otp WHERE purpose = 'owner_login' AND staff_user_id IN ($marks) AND code_sent_at > DATE_SUB(NOW(), INTERVAL 15 MINUTE)",
    $types,
    $ids
  );
  $ip = substr(function_exists("pos_ip") ? pos_ip() : "", 0, 64);
  $byIp = pos_q(
    "SELECT COUNT(*) AS n FROM business_admin_otp WHERE purpose = 'owner_login' AND ip = ? AND code_sent_at > DATE_SUB(NOW(), INTERVAL 15 MINUTE)",
    "s",
    [$ip]
  );
  if ((int) ($account[0]["n"] ?? 0) >= 5 || (int) ($byIp[0]["n"] ?? 0) >= 20) {
    pos_owner_otp_reply($key, 429, ["error" => "Too many attempts. Wait and try again."]);
  }
  $latest = pos_q(
    "SELECT TIMESTAMPDIFF(SECOND, MAX(code_sent_at), NOW()) AS age FROM business_admin_otp WHERE purpose = 'owner_login' AND used_at IS NULL AND staff_user_id IN ($marks) AND code_expires_at > NOW()",
    $types,
    $ids
  );
  $age = $latest[0]["age"] ?? null;
  if ($age !== null && $age !== "" && (int) $age < 45) {
    pos_owner_otp_reply($key, 200, ["ok" => true, "sent" => true, "resendAfter" => 45 - (int) $age, "message" => pos_owner_otp_message()]);
  }
  $cfg = function_exists("pos_alert_settings") ? pos_alert_settings() : [];
  $code = str_pad((string) random_int(0, 999999), 6, "0", STR_PAD_LEFT);
  $hash = hash_hmac("sha256", $code, $key);
  $challenge = hash("sha256", "owner-login:" . $key);
  pos_q(
    "UPDATE business_admin_otp SET used_at = NOW() WHERE purpose = 'owner_login' AND used_at IS NULL AND staff_user_id IN ($marks)",
    $types,
    $ids
  );
  foreach ($owners as $owner) {
    pos_q(
      "INSERT INTO business_admin_otp (id, staff_user_id, business_id, purpose, challenge_hash, code_hash, expires_at, code_expires_at, code_sent_at, ip, device_id) VALUES (?,?,?,?,?,?,DATE_ADD(NOW(), INTERVAL 5 MINUTE),DATE_ADD(NOW(), INTERVAL 5 MINUTE),NOW(),?,?)",
      "ssssssss",
      [pos_uuid(), $owner["id"], $owner["business_id"], "owner_login", $challenge, $hash, $ip, "owner-otp"]
    );
  }
  if (!pos_owner_otp_send_whatsapp($cfg, $key, $code)) {
    pos_q(
      "UPDATE business_admin_otp SET used_at = NOW() WHERE purpose = 'owner_login' AND challenge_hash = ? AND code_hash = ? AND used_at IS NULL",
      "ss",
      [$challenge, $hash]
    );
    pos_owner_otp_reply($key, 503, ["error" => "Could not send the WhatsApp code. Try again in a moment."]);
  }
  $device = function_exists("pos_device_id") ? pos_device_id($body) : "";
  foreach ($owners as $owner) {
    if (!function_exists("pos_admin_log")) break;
    try { pos_admin_log($owner["id"], $owner["business_id"], "otp_sent", "whatsapp", $device, "owner_login"); } catch (Throwable $e) { /* history must not block the code */ }
  }
  pos_owner_otp_reply($key, 200, ["ok" => true, "sent" => true, "resendAfter" => 45, "message" => pos_owner_otp_message()]);
}

function pos_owner_otp_verify($body) {
  if (!pos_owner_otp_allowed()) pos_send(403, ["error" => "WhatsApp OTP login is turned off."]);
  $key = pos_owner_mobile_key($body["mobile"] ?? "");
  $code = preg_replace("/\D+/", "", (string) ($body["code"] ?? ""));
  $fail = ["error" => "That code does not match. Request a new one."];
  if ($key === "" || strlen($code) !== 6) pos_send(400, $fail);
  $rows = pos_q(
    "SELECT id, staff_user_id, business_id, code_hash, attempts, code_expires_at > NOW() AS code_open FROM business_admin_otp WHERE purpose = 'owner_login' AND challenge_hash = ? AND used_at IS NULL ORDER BY code_sent_at DESC",
    "s",
    [hash("sha256", "owner-login:" . $key)]
  );
  $open = [];
  foreach ($rows as $row) {
    if ((int) ($row["code_open"] ?? 0) === 1 && (int) ($row["attempts"] ?? 0) < 5) $open[] = $row;
  }
  if (!$open) pos_send(400, $fail);
  $expect = (string) ($open[0]["code_hash"] ?? "");
  $got = hash_hmac("sha256", $code, $key);
  if (!hash_equals($expect, $got)) {
    $next = ((int) ($open[0]["attempts"] ?? 0)) + 1;
    $ids = array_map(function ($row) { return $row["id"]; }, $open);
    $marks = implode(",", array_fill(0, count($ids), "?"));
    pos_q(
      "UPDATE business_admin_otp SET attempts = ?, used_at = IF(? >= 5, NOW(), used_at) WHERE id IN ($marks)",
      "ii" . str_repeat("s", count($ids)),
      array_merge([$next, $next], $ids)
    );
    $device = function_exists("pos_device_id") ? pos_device_id($body) : "";
    foreach ($open as $row) {
      if (!function_exists("pos_admin_log")) break;
      try { pos_admin_log($row["staff_user_id"], $row["business_id"], $next >= 5 ? "otp_lockout" : "otp_fail", "whatsapp", $device, "owner_login"); } catch (Throwable $e) { /* history must not block the reply */ }
    }
    pos_send($next >= 5 ? 429 : 400, $next >= 5 ? ["error" => "Too many attempts. Wait and try again."] : $fail);
  }
  $matches = [];
  foreach ($open as $row) {
    if (hash_equals((string) $row["code_hash"], $got)) $matches[$row["staff_user_id"]] = $row;
  }
  $matches = array_values($matches);
  $wanted = trim((string) ($body["businessId"] ?? ""));
  if ($wanted === "" && count($matches) > 1) {
    $shopIds = array_map(function ($row) { return $row["business_id"]; }, $matches);
    $marks = implode(",", array_fill(0, count($shopIds), "?"));
    $shops = pos_q(
      "SELECT id, name FROM businesses WHERE id IN ($marks) AND IFNULL(status,'') <> 'deleted'",
      str_repeat("s", count($shopIds)),
      $shopIds
    );
    $list = [];
    foreach ($shops as $shop) $list[] = ["id" => $shop["id"], "name" => $shop["name"] ?: "Shop"];
    pos_send(200, ["ok" => true, "choose" => true, "shops" => $list]);
  }
  $picked = $matches[0];
  if ($wanted !== "") {
    $picked = null;
    foreach ($matches as $row) {
      if ($row["business_id"] === $wanted) $picked = $row;
    }
    if (!$picked) pos_send(400, $fail);
  }
  $users = pos_q("SELECT * FROM staff_users WHERE id = ? LIMIT 1", "s", [$picked["staff_user_id"]]);
  $biz = pos_q("SELECT * FROM businesses WHERE id = ? LIMIT 1", "s", [$picked["business_id"]]);
  $user = $users[0] ?? null;
  $business = $biz[0] ?? null;
  if (!$user || ($user["status"] ?? "") !== "active" || !$business || (($business["status"] ?? "") === "deleted")) {
    pos_send(403, ["error" => "User is inactive"]);
  }
  $status = pos_public_status($business);
  if (pos_subscription_block($status)) {
    pos_send(403, pos_subscription_denial($business, $status));
  }
  $ids = array_map(function ($row) { return $row["id"]; }, $open);
  $marks = implode(",", array_fill(0, count($ids), "?"));
  pos_q("UPDATE business_admin_otp SET used_at = NOW() WHERE id IN ($marks) AND used_at IS NULL", str_repeat("s", count($ids)), $ids);
  $device = function_exists("pos_device_id") ? pos_device_id($body) : "";
  if (function_exists("pos_admin_log")) {
    try { pos_admin_log($user["id"], $user["business_id"], "otp_ok", "whatsapp", $device, "owner_login"); } catch (Throwable $e) { /* history must not block sign-in */ }
  }
  if (function_exists("pos_admin_finish_login")) pos_admin_finish_login($user, $business, $body);
  pos_send(500, ["error" => "That code does not match. Request a new one."]);
}
