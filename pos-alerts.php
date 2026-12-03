<?php

function pos_cpass_url() {
  return "https://cpass.atavtelecom.in/app/send-whatsapp-message";
}

function pos_cpass_default_key() {
  return "F177DE9EF310449C1315D907A3D93E32B625F0EA";
}

function pos_wa_revoked_api_keys() {
  return ["b99fcac4528c679916dcd461f5d834a098c9f9fa2fd349c67395fb028579cc1b"];
}

function pos_wa_retired_keys() {
  return array_values(array_unique(array_merge(
    pos_wa_revoked_api_keys(),
    ["56e4be3511d76e32c1ec4b9c26afc48e9cb8d2833984095a62f9357894c6f814"]
  )));
}

function pos_cpass_api_key($cfg = []) {
  $env = function_exists("pos_env") ? trim((string) pos_env("CPASS_API_KEY", "")) : "";
  if ($env !== "") return $env;
  $cpass = trim((string) ($cfg["cpass_api_key"] ?? ""));
  if ($cpass !== "" && !in_array($cpass, pos_wa_retired_keys(), true)) return $cpass;
  $wa = trim((string) ($cfg["wa_api_key"] ?? ""));
  if ($wa !== "" && !in_array($wa, pos_wa_retired_keys(), true)) return $wa;
  return pos_cpass_default_key();
}

function pos_alert_defaults() {
  return [
    "wa_enabled" => "1",
    "wa_api_url" => pos_cpass_url(),
    "wa_api_key" => pos_cpass_default_key(),
    "wa_profile_id" => "",
    "wa_country_code" => "91",
    "cpass_api_key" => pos_cpass_default_key(),
    "owner_otp_enabled" => "1",
    "alert_welcome" => "1",
    "alert_credentials" => "1",
    "alert_updates" => "1",
    "alert_closing" => "1",
    "alert_low_stock" => "1",
    "alert_renewal_before" => "1",
    "alert_renewal_expired" => "1",
    "alert_backup_email" => "1",
    "alert_closing_hour" => "22",
    "smtp_enabled" => "1",
    "smtp_host" => "smtp.hostinger.com",
    "smtp_port" => "465",
    "smtp_secure" => "1",
    "smtp_user" => "pos@atavtelecom.in",
    "smtp_pass" => "J:0TL0h>",
    "mail_from" => "pos@atavtelecom.in",
    "mail_from_name" => "ATAV POS",
    "tpl_welcome" => "",
    "tpl_credentials" => "",
    "tpl_updates" => "",
    "tpl_closing" => "",
    "tpl_low_stock" => "",
    "tpl_renewal_before" => "",
    "tpl_renewal_expired" => "",
    "wa_tpl_welcome" => "pos_welcome",
    "wa_tpl_credentials" => "pos_credentials",
    "wa_tpl_updates" => "pos_update",
    "wa_tpl_closing" => "pos_closing",
    "wa_tpl_low_stock" => "atav_pos_low_stock_alert",
    "wa_tpl_renewal_before" => "pos_renewal",
    "wa_tpl_renewal_expired" => "pos_expired",
    "backup_email_to" => "",
    "signup_wa_to" => "9112090347",
  ];
}

function pos_smtp_keys() {
  return ["smtp_enabled", "smtp_host", "smtp_port", "smtp_secure", "smtp_user", "smtp_pass", "mail_from", "mail_from_name"];
}

function pos_persist_smtp_connection($cfg = []) {
  $d = pos_alert_defaults();
  $port = (string) (((int) ($cfg["smtp_port"] ?? $d["smtp_port"])) ?: 465);
  $pass = $cfg["smtp_pass"] ?? "";
  $conn = [
    "smtp_enabled" => pos_alert_flag($cfg["smtp_enabled"] ?? "1") ? "1" : "0",
    "smtp_host" => trim((string) ($cfg["smtp_host"] ?? "")) ?: $d["smtp_host"],
    "smtp_port" => $port,
    "smtp_secure" => pos_alert_flag($cfg["smtp_secure"] ?? ($port === "465" ? "1" : "0")) ? "1" : "0",
    "smtp_user" => trim((string) ($cfg["smtp_user"] ?? "")) ?: $d["smtp_user"],
    "smtp_pass" => $pass === "" ? $d["smtp_pass"] : (string) $pass,
    "mail_from" => trim((string) ($cfg["mail_from"] ?? "")) ?: ($d["mail_from"] ?? $d["smtp_user"]),
    "mail_from_name" => trim((string) ($cfg["mail_from_name"] ?? "")) ?: $d["mail_from_name"],
  ];
  foreach ($conn as $key => $value) pos_set_setting($key, $value);
  return $conn;
}

function pos_save_smtp_connection($body) {
  $cur = pos_alert_settings();
  foreach (pos_smtp_keys() as $key) {
    if (!array_key_exists($key, $body)) continue;
    if ($key === "smtp_pass" && pos_looks_masked_secret($body[$key])) continue;
    $value = (string) $body[$key];
    $cur[$key] = $key === "smtp_pass" ? $value : trim($value);
  }
  return pos_persist_smtp_connection($cur);
}

function pos_alert_kinds() {
  return ["welcome", "credentials", "updates", "closing", "low_stock", "renewal_before", "renewal_expired"];
}

function pos_alert_default_templates() {
  return [
    "welcome" => "Welcome to ATAV POS.\n\nHello {{name}}, shop \"{{shop}}\" is ready.\n\nSign in: {{signInUrl}}\nKeep your login private.\n\n— ATAV Telecom POS",
    "credentials" => "ATAV POS login for \"{{shop}}\"\nRole: {{role}}\nUser ID: {{username}}\nEmail: {{email}}\nPassword: {{password}}\nSign in: {{signInUrl}}\n\nDo not share this message.\n— ATAV Telecom POS",
    "updates" => "ATAV POS update · {{shop}}\n\n{{title}}\n\n{{body}}\n\n— ATAV Telecom POS",
    "closing" => "{{shop}} — closing {{day}}\nBills: {{bills}}\nTotal: {{takings}}\nCash {{cash}} · UPI {{upi}} · Card {{card}} · Credit {{credit}}\nGST: {{gst}}\n{{lowStock}}\n\n— ATAV Telecom POS",
    "low_stock" => "Low Stock Alert – ATAV POS\n\nDear {{name}},\n\nThis is an inventory notification for your store. The following item(s) have reached the minimum stock level:\n\n{{lowStock}}\n\nPlease review the inventory details and arrange stock replenishment if required.\n\nThank you for using ATAV TELECOM POS.",
    "renewal_before" => "ATAV POS renewal reminder · {{shop}}\n\nHello {{name}}, your {{plan}} plan expires on {{expiry}} ({{days}} day(s) left).\n\nRenew now so billing and login stay on.\nSign in: {{signInUrl}}\nHelp: {{supportPhone}}\n\n— ATAV Telecom POS",
    "renewal_expired" => "ATAV POS subscription expired · {{shop}}\n\nHello {{name}}, the {{plan}} plan expired on {{expiry}}.\n\nRenew to restore billing and staff login.\nSign in: {{signInUrl}}\nHelp: {{supportPhone}}\n\n— ATAV Telecom POS",
  ];
}

function pos_fill_template($tpl, $vars) {
  return preg_replace_callback('/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/', function ($m) use ($vars) {
    return (string) ($vars[$m[1]] ?? "");
  }, (string) $tpl);
}

function pos_effective_tpl($kind, $stored) {
  $text = trim((string) $stored);
  $retired = "{{shop}} — low stock alert\n\n{{lowStock}}\n\n— ATAV Telecom POS";
  if ($kind === "low_stock" && preg_replace('/\s+/', ' ', $text) === preg_replace('/\s+/', ' ', $retired)) $text = "";
  if ($text !== "") return $text;
  $defaults = pos_alert_default_templates();
  return $defaults[$kind] ?? "";
}

function pos_clean_wa_template_name($value) {
  return substr(preg_replace("/[^A-Za-z0-9_]/", "", (string) $value), 0, 64);
}

function pos_wa_template_text($value) {
  $lines = preg_split("/\\r\\n|\\n|\\r/", (string) $value);
  $clean = [];
  foreach ($lines as $line) {
    $line = trim(preg_replace("/[ \\t]+/", " ", preg_replace("/^[\\s•*·-]+/", "", (string) $line)));
    $line = rtrim($line, ".");
    if ($line !== "") $clean[] = $line;
  }
  $limit = 900;
  $text = trim(preg_replace("/\\s+/", " ", implode(". ", $clean)));
  if (function_exists("mb_substr")) return mb_substr($text, 0, $limit, "UTF-8");
  return substr($text, 0, $limit);
}

function pos_low_stock_wa_parts($lines, $max = 900) {
  $len = function ($text) {
    return function_exists("mb_strlen") ? mb_strlen($text, "UTF-8") : strlen($text);
  };
  $phrases = [];
  foreach ((array) $lines as $line) {
    $name = trim((string) (is_array($line) ? ($line["name"] ?? "") : $line));
    $qty = is_array($line) ? trim((string) ($line["qtyLabel"] ?? "")) : "";
    $phrase = pos_wa_template_text($qty !== "" ? ($name . " (" . $qty . ")") : $name);
    if ($len($phrase) > 240) $phrase = function_exists("mb_substr") ? mb_substr($phrase, 0, 240, "UTF-8") : substr($phrase, 0, 240);
    if ($phrase !== "") $phrases[] = $phrase;
  }
  if (!$phrases) return [""];
  $budget = max(40, (int) $max - 12);
  $groups = [];
  $current = [];
  $used = 0;
  foreach ($phrases as $phrase) {
    $add = ($current ? 2 : 0) + $len($phrase);
    if ($current && $used + $add > $budget) {
      $groups[] = $current;
      $current = [$phrase];
      $used = $len($phrase);
    } else {
      $current[] = $phrase;
      $used += $add;
    }
  }
  if ($current) $groups[] = $current;
  if (count($groups) === 1) return [implode(". ", $groups[0])];
  $out = [];
  $n = count($groups);
  foreach ($groups as $i => $group) $out[] = implode(". ", $group) . " (" . ($i + 1) . "/" . $n . ")";
  return $out;
}

function pos_template_var_order($tpl) {
  preg_match_all("/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/", (string) $tpl, $matches);
  $seen = [];
  foreach ($matches[1] ?? [] as $name) {
    if (!in_array($name, $seen, true)) $seen[] = $name;
  }
  return $seen;
}

function pos_resolved_wa_template_name($kind, $stored) {
  $name = pos_clean_wa_template_name($stored);
  if ($kind === "low_stock" && ($name === "" || $name === "pos_low_stock")) return "atav_pos_low_stock_alert";
  return $name;
}

function pos_alert_wa_template($kind, $payload, $settings = null) {
  $settings = $settings ?: [];
  $name = pos_resolved_wa_template_name($kind, $settings["wa_tpl_{$kind}"] ?? "");
  if ($name === "") return null;
  $vars = pos_alert_vars(is_array($payload) ? $payload : []);
  $values = [];
  foreach (pos_template_var_order(pos_effective_tpl($kind, $settings["tpl_{$kind}"] ?? "")) as $key) {
    $values[] = pos_wa_template_text($vars[$key] ?? "");
  }
  return ["name" => $name, "values" => $values];
}

function pos_alert_vars($payload) {
  $items = $payload["items"] ?? ($payload["lowStock"] ?? []);
  $bullets = [];
  foreach ($items as $item) {
    if (is_string($item)) {
      $name = $item;
      $qty = "";
    } else {
      $name = $item["name"] ?? "";
      $qty = !empty($item["qtyLabel"]) ? (" (" . $item["qtyLabel"] . ")") : "";
    }
    if ($name !== "") $bullets[] = "• {$name}{$qty}";
  }
  $money = function ($key) use ($payload) {
    $value = $payload[$key] ?? "";
    if ($value === "" || $value === null) return "";
    if (is_string($value) && strpos($value, "₹") !== false) return $value;
    return pos_alert_inr($value);
  };
  $bills = $payload["bills"] ?? "";
  return [
    "shop" => $payload["shopName"] ?? ($payload["shop"] ?? ""),
    "name" => $payload["ownerName"] ?? ($payload["name"] ?? ""),
    "username" => $payload["username"] ?? "",
    "email" => $payload["email"] ?? "",
    "password" => $payload["password"] ?? "",
    "role" => str_replace("_", " ", (string) ($payload["role"] ?? "")),
    "signInUrl" => $payload["signInUrl"] ?? "",
    "title" => $payload["title"] ?? "",
    "body" => $payload["body"] ?? "",
    "day" => $payload["day"] ?? "",
    "bills" => ($bills === "" || $bills === null) ? "" : (string) ((int) $bills),
    "takings" => $money("takings"),
    "cash" => $money("cash"),
    "upi" => $money("upi"),
    "card" => $money("card"),
    "credit" => $money("credit"),
    "gst" => $money("gst"),
    "lowStock" => $payload["lowStockText"] ?? implode("\n", $bullets),
    "expiry" => $payload["expiry"] ?? "",
    "days" => (($payload["days"] ?? "") === "" || ($payload["days"] ?? null) === null) ? "" : (string) $payload["days"],
    "plan" => $payload["plan"] ?? ($payload["planName"] ?? ""),
    "supportPhone" => $payload["supportPhone"] ?? ($payload["support_phone"] ?? ""),
  ];
}

function pos_alert_sample_payload() {
  return [
    "shopName" => "SWAMI MASALE SASWAD",
    "ownerName" => "Shop owner",
    "username" => "swami.admin",
    "email" => "admin@shop.local",
    "password" => "********",
    "role" => "business_admin",
    "signInUrl" => "https://pos.atavtelecom.in/login.html",
    "title" => "Holiday hours",
    "body" => "Closed this Sunday.",
    "day" => "2026-09-01",
    "bills" => 12,
    "takings" => 4500,
    "cash" => 2000,
    "upi" => 1500,
    "card" => 800,
    "credit" => 200,
    "gst" => 225,
    "items" => [["name" => "Turmeric powder", "qtyLabel" => "2 kg"]],
    "expiry" => "2026-09-12",
    "days" => "7",
    "plan" => "Yearly",
    "supportPhone" => "9876543210",
  ];
}

function pos_render_alert($kind, $payload, $settings = null) {
  $settings = $settings ?: [];
  $tpl = pos_effective_tpl($kind, $settings["tpl_{$kind}"] ?? "");
  return trim(pos_fill_template($tpl, pos_alert_vars($payload)));
}

function pos_alert_flag($value, $fallback = true) {
  if ($value === null || $value === "") return $fallback;
  return !in_array(strtolower(trim((string) $value)), ["0", "false", "no", "off"], true);
}

function pos_normalize_in_mobile($raw) {
  $d = preg_replace("/\D+/", "", (string) $raw);
  if (strpos($d, "00") === 0) $d = substr($d, 2);
  if (strpos($d, "91") === 0 && strlen($d) >= 12) $d = substr($d, -10);
  elseif (strpos($d, "0") === 0 && strlen($d) === 11) $d = substr($d, 1);
  elseif (strlen($d) > 10) $d = substr($d, -10);
  return preg_match("/^\d{10}$/", $d) ? $d : "";
}

function pos_wa_intl_number($raw, $country = "91") {
  $local = pos_normalize_in_mobile($raw);
  $cc = preg_replace("/\D+/", "", (string) $country) ?: "91";
  return $local !== "" ? $cc . $local : "";
}

function pos_wa_api_number($raw, $country = "91") {
  $intl = pos_wa_intl_number($raw, $country);
  if ($intl !== "") return $intl;
  return preg_replace("/\D+/", "", (string) $raw);
}

function pos_wa_rate_limit_error() {
  return "WhatsApp rate limited (HTTP 429). Wait a minute and send again.";
}

function pos_wa_retry_wait_us($status, $headers, $attempt = 0) {
  if ((int) $status !== 429) return 0;
  foreach ((array) $headers as $line) {
    if (stripos($line, "Retry-After:") === 0) {
      $sec = (int) trim(substr($line, 12));
      if ($sec > 0) return min(60000000, $sec * 1000000);
    }
  }
  return min(60000000, 20000000 * ((int) $attempt + 1));
}

function pos_wa_pace() {
  static $last = 0;
  $now = (int) floor(microtime(true) * 1000000);
  $wait = $last + 220000 - $now;
  if ($wait > 0) usleep($wait);
  $last = (int) floor(microtime(true) * 1000000);
}

function pos_wa_response_ok($status, $body) {
  $code = (int) $status;
  if ($code === 429) return ["ok" => false, "error" => pos_wa_rate_limit_error(), "status" => 429];
  if ($code >= 400) {
    $detail = "";
    $parsed = json_decode((string) $body, true);
    if (is_array($parsed)) $detail = trim(preg_replace("/\\s+/", " ", (string) ($parsed["message"] ?? ($parsed["error"] ?? ""))));
    $error = $detail !== "" ? "WhatsApp HTTP {$code}: {$detail}" : "WhatsApp HTTP {$code}";
    return ["ok" => false, "error" => substr($error, 0, 240), "status" => $code];
  }
  $text = trim((string) $body);
  if ($text === "") return ["ok" => false, "error" => "WhatsApp empty response"];
  if (isset($text[0]) && $text[0] === "<") return ["ok" => false, "error" => "WhatsApp API returned a web page, not JSON"];
  $json = json_decode($text, true);
  if (!is_array($json)) {
    if (preg_match("/sent|success|ok/i", $text) && !preg_match("/error|fail/i", $text)) return ["ok" => true];
    return ["ok" => false, "error" => substr($text, 0, 160) ?: "WhatsApp response was not JSON"];
  }
  if (($json["ok"] ?? null) === false) return ["ok" => false, "error" => $json["error"] ?? ($json["message"] ?? "WhatsApp rejected the send")];
  if (($json["ok"] ?? null) === true || (int) ($json["sent"] ?? 0) > 0) {
    return ["ok" => true, "to" => $json["results"][0]["number"] ?? ($json["number"] ?? ""), "json" => $json];
  }
  if (($json["success"] ?? null) === true || ($json["status"] ?? "") === "success") return ["ok" => true, "json" => $json];
  return ["ok" => false, "error" => $json["error"] ?? ($json["message"] ?? "WhatsApp did not confirm the send")];
}

function pos_wa_delivery_state($parsed, $httpStatus) {
  $code = (int) $httpStatus ?: 200;
  $json = is_array($parsed["json"] ?? null) ? $parsed["json"] : [];
  $sent = (int) ($json["sent"] ?? 0);
  $resultOk = false;
  foreach ($json["results"] ?? [] as $row) {
    if (is_array($row) && ($row["ok"] ?? null) === true) $resultOk = true;
  }
  if (empty($parsed["ok"])) {
    return ["status" => "failed", "detail" => substr((string) ($parsed["error"] ?? "HTTP {$code}"), 0, 255)];
  }
  if (($json["status"] ?? "") === "queued" || !empty($json["queued"])) {
    return ["status" => "queued", "detail" => "HTTP {$code} · queued on WhatsApp"];
  }
  if ($sent > 0) return ["status" => "sent", "detail" => "HTTP {$code} · sent {$sent}"];
  if ($resultOk) return ["status" => "sent", "detail" => "HTTP {$code} · sent"];
  return ["status" => "sent", "detail" => "HTTP {$code}"];
}

function pos_mask_secret($value) {
  $s = (string) $value;
  if ($s === "") return "";
  if (strlen($s) <= 4) return "••••";
  return "••••" . substr($s, -4);
}

function pos_looks_masked_secret($value) {
  $s = (string) $value;
  return $s === "" || strpos($s, "••••") === 0;
}

function pos_alert_inr($n) {
  return "₹" . number_format((float) $n, 2, ".", ",");
}

function pos_ensure_notification_schema() {
  static $done = false;
  if ($done) return;
  $done = true;
  $db = pos_db();
  @$db->query(
    "CREATE TABLE IF NOT EXISTS notifications (
      id VARCHAR(255) PRIMARY KEY,
      business_id VARCHAR(255) NULL,
      title VARCHAR(255) NOT NULL,
      body TEXT NULL,
      image_url MEDIUMTEXT NULL,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    )"
  );
  @$db->query("ALTER TABLE notifications ADD COLUMN image_url MEDIUMTEXT NULL");
  @$db->query("ALTER TABLE notifications MODIFY image_url MEDIUMTEXT NULL");
  @$db->query("ALTER TABLE notifications ADD COLUMN locale VARCHAR(16) NULL");
}

function pos_save_dashboard_notification($businessId, $title, $body = "", $image = "", $locale = "") {
  pos_ensure_notification_schema();
  $heading = trim((string) $title);
  if ($heading === "") $heading = "ATAV POS update";
  $nid = pos_uuid();
  $bid = trim((string) ($businessId ?? ""));
  if ($bid === "") $bid = null;
  $img = "";
  if (function_exists("pos_notice_image")) {
    try { $img = pos_notice_image($image); } catch (Throwable $e) { $img = ""; }
  }
  if ($img === "") {
    $raw = trim((string) $image);
    if (strpos($raw, "data:image/") === 0 && strlen($raw) <= 6000000) $img = $raw;
    elseif (stripos($raw, "https://") === 0 && strlen($raw) < 2048) $img = $raw;
  }
  $loc = function_exists("pos_normalize_locale") ? pos_normalize_locale($locale) : trim((string) $locale);
  try {
    pos_q(
      "INSERT INTO notifications (id, business_id, title, body, image_url, locale) VALUES (?,?,?,?,?,?)",
      "ssssss",
      [$nid, $bid, $heading, $body === "" || $body === null ? null : (string) $body, $img === "" ? null : $img, $loc !== "" ? $loc : null]
    );
  } catch (Exception $e) {
    pos_q(
      "INSERT INTO notifications (id, business_id, title, body, image_url) VALUES (?,?,?,?,?)",
      "sssss",
      [$nid, $bid, $heading, $body === "" || $body === null ? null : (string) $body, $img === "" ? null : $img]
    );
  }
  return $nid;
}

function pos_ensure_alert_schema() {
  static $done = false;
  if ($done) return;
  $done = true;
  pos_ensure_notification_schema();
  $db = pos_db();
  @$db->query(
    "CREATE TABLE IF NOT EXISTS alert_sends (
      id VARCHAR(255) PRIMARY KEY,
      business_id VARCHAR(255) NOT NULL,
      kind VARCHAR(32) NOT NULL,
      item_id VARCHAR(255) NOT NULL DEFAULT '',
      send_day DATE NOT NULL,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE KEY uniq_alert_send (business_id, kind, item_id, send_day)
    )"
  );
  @$db->query(
    "CREATE TABLE IF NOT EXISTS alert_delivery_logs (
      id VARCHAR(255) PRIMARY KEY,
      channel VARCHAR(16) NOT NULL,
      kind VARCHAR(32) NOT NULL DEFAULT '',
      business_id VARCHAR(255) NOT NULL DEFAULT '',
      shop_name VARCHAR(255) NOT NULL DEFAULT '',
      recipient VARCHAR(255) NOT NULL DEFAULT '',
      subject VARCHAR(255) NOT NULL DEFAULT '',
      preview TEXT NULL,
      status VARCHAR(16) NOT NULL DEFAULT '',
      ok TINYINT(1) NOT NULL DEFAULT 0,
      error VARCHAR(255) NULL,
      detail VARCHAR(255) NULL,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX idx_adl_created (created_at),
      INDEX idx_adl_channel (channel),
      INDEX idx_adl_biz (business_id)
    )"
  );
  foreach (pos_alert_defaults() as $key => $value) {
    $row = pos_q("SELECT setting_value FROM platform_settings WHERE setting_key = ? LIMIT 1", "s", [$key]);
    $stored = (string) ($row[0]["setting_value"] ?? "");
    if (!$row) pos_set_setting($key, $value);
    elseif ($stored === "" && in_array($key, ["wa_api_key", "wa_api_url", "cpass_api_key", "smtp_host", "smtp_user", "smtp_pass", "mail_from"], true)) {
      pos_set_setting($key, $value);
    } elseif (in_array($key, ["wa_api_key", "cpass_api_key"], true) && in_array($stored, pos_wa_retired_keys(), true)) {
      pos_set_setting($key, $value);
    } elseif ($key === "wa_api_url" && stripos($stored, "wamaster") !== false) {
      pos_set_setting($key, $value);
    }
  }
}

function pos_alert_settings() {
  pos_ensure_alert_schema();
  $rows = pos_q("SELECT setting_key, setting_value FROM platform_settings");
  $map = [];
  foreach ($rows as $r) $map[$r["setting_key"]] = $r["setting_value"] ?? "";
  $d = pos_alert_defaults();
  $hour = (int) ($map["alert_closing_hour"] ?? $d["alert_closing_hour"]);
  if ($hour < 0 || $hour > 23) $hour = 22;
  $cfg = [
    "wa_enabled" => pos_alert_flag($map["wa_enabled"] ?? "1") ? "1" : "0",
    "wa_api_url" => $map["wa_api_url"] ?: $d["wa_api_url"],
    "wa_api_key" => $map["wa_api_key"] ?: "",
    "wa_profile_id" => $map["wa_profile_id"] ?: "",
    "wa_country_code" => $map["wa_country_code"] ?: $d["wa_country_code"],
    "cpass_api_key" => $map["cpass_api_key"] ?? "",
    "owner_otp_enabled" => pos_alert_flag($map["owner_otp_enabled"] ?? "1") ? "1" : "0",
    "alert_welcome" => pos_alert_flag($map["alert_welcome"] ?? "1") ? "1" : "0",
    "alert_credentials" => pos_alert_flag($map["alert_credentials"] ?? "1") ? "1" : "0",
    "alert_updates" => pos_alert_flag($map["alert_updates"] ?? "1") ? "1" : "0",
    "alert_closing" => pos_alert_flag($map["alert_closing"] ?? "1") ? "1" : "0",
    "alert_low_stock" => pos_alert_flag($map["alert_low_stock"] ?? "1") ? "1" : "0",
    "alert_renewal_before" => pos_alert_flag($map["alert_renewal_before"] ?? "1") ? "1" : "0",
    "alert_renewal_expired" => pos_alert_flag($map["alert_renewal_expired"] ?? "1") ? "1" : "0",
    "alert_backup_email" => pos_alert_flag($map["alert_backup_email"] ?? "1") ? "1" : "0",
    "alert_closing_hour" => (string) $hour,
    "smtp_enabled" => pos_alert_flag($map["smtp_enabled"] ?? "1") ? "1" : "0",
    "smtp_host" => $map["smtp_host"] ?: $d["smtp_host"],
    "smtp_port" => (string) (((int) ($map["smtp_port"] ?? $d["smtp_port"])) ?: 465),
    "smtp_secure" => pos_alert_flag($map["smtp_secure"] ?? "1") ? "1" : "0",
    "smtp_user" => $map["smtp_user"] ?: $d["smtp_user"],
    "smtp_pass" => $map["smtp_pass"] ?: $d["smtp_pass"],
    "mail_from" => $map["mail_from"] ?: $d["mail_from"],
    "mail_from_name" => $map["mail_from_name"] ?: $d["mail_from_name"],
    "tpl_welcome" => $map["tpl_welcome"] ?? "",
    "tpl_credentials" => $map["tpl_credentials"] ?? "",
    "tpl_updates" => $map["tpl_updates"] ?? "",
    "tpl_closing" => $map["tpl_closing"] ?? "",
    "tpl_low_stock" => $map["tpl_low_stock"] ?? "",
    "tpl_renewal_before" => $map["tpl_renewal_before"] ?? "",
    "tpl_renewal_expired" => $map["tpl_renewal_expired"] ?? "",
    "wa_tpl_welcome" => $map["wa_tpl_welcome"] ?? $d["wa_tpl_welcome"],
    "wa_tpl_credentials" => $map["wa_tpl_credentials"] ?? $d["wa_tpl_credentials"],
    "wa_tpl_updates" => $map["wa_tpl_updates"] ?? $d["wa_tpl_updates"],
    "wa_tpl_closing" => $map["wa_tpl_closing"] ?? $d["wa_tpl_closing"],
    "wa_tpl_low_stock" => pos_resolved_wa_template_name("low_stock", $map["wa_tpl_low_stock"] ?? $d["wa_tpl_low_stock"]),
    "wa_tpl_renewal_before" => $map["wa_tpl_renewal_before"] ?? $d["wa_tpl_renewal_before"],
    "wa_tpl_renewal_expired" => $map["wa_tpl_renewal_expired"] ?? $d["wa_tpl_renewal_expired"],
    "backup_email_to" => trim((string) ($map["backup_email_to"] ?? "")),
    "signup_wa_to" => pos_signup_wa_recipient($map["signup_wa_to"] ?? "9112090347"),
  ];
  $stored = pos_persist_smtp_connection($cfg);
  return array_merge($cfg, $stored);
}

function pos_alert_settings_public($cfg = null) {
  $raw = $cfg ?: pos_alert_settings();
  $cfg = $raw;
  $cfg["wa_api_key_set"] = ($raw["wa_api_key"] ?? "") !== "";
  $cfg["wa_api_key"] = pos_mask_secret($raw["wa_api_key"] ?? "");
  $cfg["cpass_api_key_set"] = ($raw["cpass_api_key"] ?? "") !== "";
  $cfg["cpass_api_key"] = pos_mask_secret($raw["cpass_api_key"] ?? "");
  $cfg["smtp_pass_set"] = ($raw["smtp_pass"] ?? "") !== "";
  $cfg["smtp_pass"] = pos_mask_secret($raw["smtp_pass"] ?? "");
  $cfg["from"] = $raw["mail_from"] ?? "pos@atavtelecom.in";
  $cfg["smtp_stored"] = ($raw["smtp_host"] ?? "") !== "" && ($raw["smtp_user"] ?? "") !== "" && ($raw["smtp_pass"] ?? "") !== "";
  $cfg["defaults"] = pos_alert_default_templates();
  $cfg["sample_vars"] = pos_alert_vars(pos_alert_sample_payload());
  $cfg["signup_wa_to"] = pos_format_signup_wa_display($raw["signup_wa_to"] ?? "", $raw["wa_country_code"] ?? "91");
  $cfg["samples"] = [];
  foreach (pos_alert_kinds() as $kind) {
    $cfg["tpl_{$kind}"] = pos_effective_tpl($kind, $raw["tpl_{$kind}"] ?? "");
    $cfg["samples"][$kind] = pos_render_alert($kind, pos_alert_sample_payload(), $raw);
  }
  return $cfg;
}

function pos_save_alert_settings($body) {
  $cur = pos_alert_settings();
  $d = pos_alert_defaults();
  $keys = array_keys($d);
  foreach ($keys as $key) {
    if (!array_key_exists($key, $body)) continue;
    if (in_array($key, ["wa_api_key", "cpass_api_key", "smtp_pass"], true) && pos_looks_masked_secret($body[$key])) continue;
    $value = (string) $body[$key];
    if (strpos($key, "tpl_") === 0) $value = substr($value, 0, 8000);
    if (strpos($key, "wa_tpl_") === 0) $value = pos_clean_wa_template_name($value);
    $cur[$key] = trim($value);
  }
  if ($cur["wa_api_url"] !== "" && stripos($cur["wa_api_url"], "https://") !== 0) {
    throw new Exception("WhatsApp API URL must be https");
  }
  $cur["wa_enabled"] = pos_alert_flag($cur["wa_enabled"]) ? "1" : "0";
  $cur["owner_otp_enabled"] = pos_alert_flag($cur["owner_otp_enabled"] ?? "1") ? "1" : "0";
  foreach (["alert_welcome", "alert_credentials", "alert_updates", "alert_closing", "alert_low_stock", "alert_renewal_before", "alert_renewal_expired", "alert_backup_email"] as $k) {
    $cur[$k] = pos_alert_flag($cur[$k]) ? "1" : "0";
  }
  $hour = (int) $cur["alert_closing_hour"];
  if ($hour < 0 || $hour > 23) $hour = 22;
  $cur["alert_closing_hour"] = (string) $hour;
  $cur["wa_country_code"] = substr(preg_replace("/\D+/", "", $cur["wa_country_code"]) ?: "91", 0, 3);
  $cur["smtp_enabled"] = pos_alert_flag($cur["smtp_enabled"] ?? "1") ? "1" : "0";
  $cur["smtp_port"] = (string) (((int) ($cur["smtp_port"] ?? 465)) ?: 465);
  $cur["smtp_secure"] = pos_alert_flag($cur["smtp_secure"] ?? ($cur["smtp_port"] === "465" ? "1" : "0")) ? "1" : "0";
  $cur["smtp_host"] = $cur["smtp_host"] ?: $d["smtp_host"];
  $cur["smtp_user"] = $cur["smtp_user"] ?: $d["smtp_user"];
  $cur["mail_from"] = $cur["mail_from"] ?: ($cur["smtp_user"] ?: $d["mail_from"]);
  $cur["mail_from_name"] = $cur["mail_from_name"] ?: $d["mail_from_name"];
  $cur["signup_wa_to"] = pos_signup_wa_recipient($cur["signup_wa_to"] ?? "9112090347");
  foreach ($keys as $key) pos_set_setting($key, $cur[$key]);
  return pos_alert_settings();
}

function pos_alert_welcome_text($shop, $who, $settings = null, $extra = []) {
  $settings = $settings ?: pos_alert_settings();
  return pos_render_alert("welcome", array_merge($extra, [
    "shopName" => $shop ?: "your shop",
    "ownerName" => $who ?: "there",
  ]), $settings);
}

function pos_alert_credentials_text($payload, $settings = null) {
  $settings = $settings ?: pos_alert_settings();
  $payload["shopName"] = $payload["shopName"] ?? "your shop";
  if (empty($payload["password"])) $payload["password"] = "the one you set. Keep it private.";
  return pos_render_alert("credentials", $payload, $settings);
}

function pos_alert_update_text($shop, $title, $body, $settings = null) {
  $settings = $settings ?: pos_alert_settings();
  return pos_render_alert("updates", [
    "shopName" => $shop,
    "title" => $title ?: "Update",
    "body" => $body,
  ], $settings);
}

function pos_alert_low_stock_text($shop, $items, $settings = null, $who = "") {
  $settings = $settings ?: pos_alert_settings();
  $name = trim((string) $who);
  if ($name === "") $name = $shop ?: "Shop";
  return pos_render_alert("low_stock", [
    "shopName" => $shop ?: "Shop",
    "ownerName" => $name,
    "items" => $items ?: [["name" => "One or more items are at or below reorder level."]],
  ], $settings);
}

function pos_alert_closing_text($payload, $settings = null) {
  $settings = $settings ?: pos_alert_settings();
  $payload["shopName"] = $payload["shopName"] ?? "Shop";
  return pos_render_alert("closing", $payload, $settings);
}

function pos_shop_alert_contacts($bid) {
  $biz = $bid ? pos_q("SELECT id, name, mobile, email FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]) : [];
  $co = $bid ? pos_q("SELECT phone, email, name, timezone FROM company_settings WHERE business_id = ? LIMIT 1", "s", [$bid]) : [];
  $staff = [];
  try {
    $staff = $bid ? pos_q("SELECT mobile, email FROM staff_users WHERE business_id = ?", "s", [$bid]) : [];
  } catch (Throwable $e) {
    $staff = [];
  }
  $b = $biz[0] ?? [];
  $c = $co[0] ?? [];
  $phones = [];
  foreach ([$b["mobile"] ?? "", $c["phone"] ?? ""] as $n) {
    $d = pos_normalize_in_mobile($n);
    if ($d !== "") $phones[$d] = $d;
  }
  foreach ($staff as $row) {
    $d = pos_normalize_in_mobile($row["mobile"] ?? "");
    if ($d !== "") $phones[$d] = $d;
  }
  $emails = [];
  foreach ([$b["email"] ?? "", $c["email"] ?? ""] as $e) {
    $e = strtolower(trim((string) $e));
    if (strpos($e, "@") !== false) $emails[$e] = $e;
  }
  foreach ($staff as $row) {
    $e = strtolower(trim((string) ($row["email"] ?? "")));
    if (strpos($e, "@") !== false) $emails[$e] = $e;
  }
  try {
    $branches = $bid ? pos_q("SELECT phone FROM branches WHERE business_id = ?", "s", [$bid]) : [];
    foreach ($branches as $row) {
      $d = pos_normalize_in_mobile($row["phone"] ?? "");
      if ($d !== "") $phones[$d] = $d;
    }
  } catch (Throwable $e) { /* optional */ }
  return [
    "businessId" => $b["id"] ?? $bid,
    "shopName" => $b["name"] ?? ($c["name"] ?? ""),
    "timezone" => $c["timezone"] ?? "Asia/Kolkata",
    "phones" => array_values($phones),
    "emails" => array_values($emails),
  ];
}

function pos_business_admin_phones($bid) {
  $phones = [];
  $push = function ($raw) use (&$phones) {
    $n = pos_normalize_in_mobile($raw);
    if ($n !== "" && !in_array($n, $phones, true)) $phones[] = $n;
  };
  $admins = [];
  try {
    $admins = $bid ? pos_q(
      "SELECT mobile FROM staff_users WHERE business_id = ? AND role = 'business_admin' AND COALESCE(status,'active') <> 'deleted' ORDER BY created_at",
      "s",
      [$bid]
    ) : [];
  } catch (Throwable $e) {
    try {
      $admins = $bid ? pos_q("SELECT mobile FROM staff_users WHERE business_id = ? AND role = 'business_admin'", "s", [$bid]) : [];
    } catch (Throwable $e2) {
      $admins = [];
    }
  }
  foreach ($admins as $row) $push($row["mobile"] ?? "");
  if (!$phones && $bid) {
    try {
      $biz = pos_q("SELECT mobile FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]);
      $push($biz[0]["mobile"] ?? "");
    } catch (Throwable $e) {
      /* shop mobile is only a fallback */
    }
  }
  return $phones;
}

function pos_notice_image($raw) {
  $img = trim((string) $raw);
  if ($img === "") return "";
  if (strpos($img, "data:image/") === 0) {
    if (strlen($img) > 6000000) throw new Exception("Notification image is too large");
    return $img;
  }
  if (stripos($img, "https://") === 0 && strlen($img) < 2048) return $img;
  throw new Exception("Notification image must be an uploaded image");
}

function pos_notice_html($title, $body, $image = "") {
  $img = "";
  if ($image !== "" && stripos($image, "https://") === 0) {
    $img = "<p><img src=\"" . pos_mail_escape($image) . "\" alt=\"\" style=\"max-width:100%;border-radius:8px\" /></p>";
  } elseif (strpos($image, "data:image/") === 0) {
    $img = "<p><img src=\"cid:notice-image\" alt=\"\" style=\"max-width:100%;border-radius:8px\" /></p>";
  }
  $html = "<p><strong>" . pos_mail_escape($title ?: "Update") . "</strong></p>";
  if ((string) $body !== "") $html .= "<p>" . nl2br(pos_mail_escape($body), false) . "</p>";
  return $html . $img . "<p>— ATAV Telecom POS</p>";
}

function pos_wa_send($cfg, $numbers, $message, $media = "") {
  $list = [];
  foreach ($numbers as $n) {
    $d = pos_normalize_in_mobile($n);
    if ($d !== "") $list[$d] = $d;
  }
  $list = array_values($list);
  if (!$list || $message === "") return ["ok" => false, "skipped" => true, "reason" => "no-number"];
  if (!pos_alert_flag($cfg["wa_enabled"] ?? "1") || pos_cpass_api_key($cfg) === "") {
    return ["ok" => false, "skipped" => true, "reason" => "wa-off"];
  }
  $results = [];
  foreach ($list as $number) {
    $results[] = pos_wa_send_one($cfg, $number, $message, $media);
  }
  $ok = false;
  $to = [];
  foreach ($results as $row) {
    if (!empty($row["ok"])) {
      $ok = true;
      if (!empty($row["number"])) $to[] = $row["number"];
    }
  }
  return ["ok" => $ok, "results" => $results, "to" => $to, "skipped" => !$ok, "reason" => $ok ? "" : ($results[0]["reason"] ?? $results[0]["error"] ?? "wa-failed")];
}

function pos_cpass_exchange($fields) {
  pos_wa_pace();
  $query = is_string($fields) ? $fields : http_build_query($fields);
  $url = pos_cpass_url() . "?" . $query;
  $usePost = strlen($url) > 1800;
  $body = false;
  $status = 0;
  $headers = [];
  if (function_exists("curl_init")) {
    $ch = curl_init($usePost ? pos_cpass_url() : $url);
    if ($usePost) {
      curl_setopt($ch, CURLOPT_POST, true);
      curl_setopt($ch, CURLOPT_POSTFIELDS, $query);
    } else {
      curl_setopt($ch, CURLOPT_HTTPGET, true);
    }
    curl_setopt($ch, CURLOPT_HTTPHEADER, ["Accept: application/json"]);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 20);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
  } else {
    $header = "Accept: application/json\r\n";
    $content = "";
    $target = $url;
    $method = "GET";
    if ($usePost) {
      $method = "POST";
      $target = pos_cpass_url();
      $header .= "Content-Type: application/x-www-form-urlencoded\r\n";
      $content = $query;
    }
    $ctx = stream_context_create([
      "http" => [
        "method" => $method,
        "header" => $header,
        "content" => $content,
        "timeout" => 20,
        "ignore_errors" => true,
      ],
      "ssl" => ["verify_peer" => true],
    ]);
    $body = @file_get_contents($target, false, $ctx);
    $headers = $http_response_header ?? [];
    if (!empty($headers[0]) && preg_match("/\\s(\\d{3})\\s/", $headers[0], $m)) $status = (int) $m[1];
  }
  return ["status" => $status, "body" => $body === false ? "" : $body, "headers" => $headers];
}

function pos_wa_send_one($cfg, $number, $message, $media = "") {
  $country = $cfg["wa_country_code"] ?: "91";
  $local = pos_normalize_in_mobile($number) ?: preg_replace("/\\D+/", "", (string) $number);
  $intl = pos_wa_api_number($number, $country);
  $to = $intl !== "" ? $intl : $local;
  $text = (string) $message;
  if (is_string($media) && stripos($media, "https://") === 0 && strpos($text, $media) === false) {
    $text = trim($text . "\n" . $media);
  }
  $tplName = pos_clean_wa_template_name($cfg["wa_tpl_name"] ?? "");
  $tplValues = $cfg["wa_tpl_values"] ?? null;
  if ($tplName !== "" && is_array($tplValues)) {
    $query = http_build_query([
      "key" => pos_cpass_api_key($cfg),
      "to" => $to,
      "tpl_name" => $tplName,
    ]);
    foreach ($tplValues as $value) {
      $query .= "&" . rawurlencode("var_values[]") . "=" . rawurlencode((string) $value);
    }
    $last = pos_cpass_exchange($query);
    $parsed = pos_wa_response_ok($last["status"], $last["body"]);
    if (!empty($parsed["ok"])) {
      $delivery = pos_wa_delivery_state($parsed, $last["status"]);
      return [
        "ok" => true,
        "queued" => ($delivery["status"] === "queued"),
        "status" => $last["status"],
        "body" => substr((string) $last["body"], 0, 240),
        "number" => $parsed["to"] ?? $to,
        "delivery" => $delivery["status"],
        "detail" => $delivery["detail"],
        "json" => $parsed["json"] ?? null,
      ];
    }
    $tplError = (string) ($parsed["error"] ?? ("WhatsApp HTTP " . (int) ($last["status"] ?? 0)));
    if (!preg_match("/not found/i", $tplError)) {
      return ["ok" => false, "error" => $tplError, "status" => $last["status"], "number" => $to];
    }
  }
  $fields = [
    "key" => pos_cpass_api_key($cfg),
    "to" => $to,
    "msg" => $text,
  ];
  $last = ["status" => 0, "body" => "", "headers" => []];
  $parsed = ["ok" => false, "error" => "WhatsApp request failed"];
  for ($attempt = 0; $attempt < 4; $attempt++) {
    $last = pos_cpass_exchange($fields);
    $parsed = pos_wa_response_ok($last["status"], $last["body"]);
    if (!empty($parsed["ok"])) {
      $delivery = pos_wa_delivery_state($parsed, $last["status"]);
      return [
        "ok" => true,
        "queued" => ($delivery["status"] === "queued"),
        "status" => $last["status"],
        "body" => substr((string) $last["body"], 0, 240),
        "number" => $parsed["to"] ?? $to,
        "delivery" => $delivery["status"],
        "detail" => $delivery["detail"],
        "json" => $parsed["json"] ?? null,
      ];
    }
    if (($last["status"] ?? 0) === 429 && $attempt < 3) {
      $wait = pos_wa_retry_wait_us($last["status"], $last["headers"], $attempt);
      if ($wait > 0) usleep($wait);
      continue;
    }
    break;
  }
  return [
    "ok" => false,
    "error" => $parsed["error"] ?? ("WhatsApp HTTP " . (int) ($last["status"] ?? 0)),
    "status" => $last["status"],
    "number" => $to,
  ];
}

function pos_alert_delivered($out) {
  if (!empty($out["wa"]["ok"])) return true;
  foreach ($out["mail"] ?? [] as $row) {
    if (!empty($row["ok"])) return true;
  }
  return false;
}

function pos_alert_log_meta($kind, $shop = [], $extra = []) {
  $meta = [
    "kind" => (string) ($kind ?: ""),
    "businessId" => (string) ($extra["businessId"] ?? ($shop["businessId"] ?? ($shop["id"] ?? ""))),
    "shopName" => (string) ($extra["shopName"] ?? ($shop["shopName"] ?? ($shop["name"] ?? ""))),
  ];
  if (isset($extra["payload"]) && is_array($extra["payload"])) $meta["payload"] = $extra["payload"];
  return $meta;
}

function pos_build_delivery_log_rows($meta, $subject, $text, $wa, $mail) {
  $preview = substr(trim(preg_replace("/\\s+/", " ", (string) $text)), 0, 160);
  $base = [
    "kind" => (string) ($meta["kind"] ?? ""),
    "businessId" => (string) ($meta["businessId"] ?? ""),
    "shopName" => (string) ($meta["shopName"] ?? ""),
    "subject" => substr((string) $subject, 0, 255),
    "preview" => $preview,
  ];
  $rows = [];
  $waResults = $wa["results"] ?? [];
  if ($waResults) {
    foreach ($waResults as $r) {
      $ok = !empty($r["ok"]);
      $rows[] = array_merge($base, [
        "channel" => "whatsapp",
        "recipient" => (string) ($r["number"] ?? ($r["to"] ?? "")),
        "status" => $ok ? ($r["delivery"] ?? "sent") : (!empty($r["skipped"]) ? "skipped" : "failed"),
        "ok" => $ok ? 1 : 0,
        "error" => substr((string) ($r["error"] ?? ($r["reason"] ?? "")), 0, 255),
        "detail" => substr((string) ($ok ? ($r["detail"] ?? ("HTTP " . ($r["status"] ?? 200))) : ($r["body"] ?? ($r["error"] ?? ""))), 0, 255),
      ]);
    }
  } elseif (is_array($wa) && !( !empty($wa["skipped"]) && in_array($wa["reason"] ?? "", ["no-number", "wa-off"], true) && empty($wa["to"]) )) {
    $ok = !empty($wa["ok"]);
    $to = $wa["to"] ?? "";
    if (is_array($to)) $to = $to[0] ?? "";
    $rows[] = array_merge($base, [
      "channel" => "whatsapp",
      "recipient" => (string) $to,
      "status" => $ok ? ($wa["delivery"] ?? "sent") : (!empty($wa["skipped"]) ? "skipped" : "failed"),
      "ok" => $ok ? 1 : 0,
      "error" => substr((string) ($wa["reason"] ?? ($wa["error"] ?? "")), 0, 255),
      "detail" => substr((string) ($ok ? ($wa["detail"] ?? ("HTTP " . ($wa["status"] ?? 200))) : ""), 0, 255),
    ]);
  }
  foreach ($mail ?? [] as $r) {
    if (!is_array($r)) continue;
    $ok = !empty($r["ok"]);
    $rows[] = array_merge($base, [
      "channel" => "email",
      "recipient" => (string) ($r["to"] ?? ""),
      "status" => $ok ? "sent" : (!empty($r["skipped"]) ? "skipped" : "failed"),
      "ok" => $ok ? 1 : 0,
      "error" => substr((string) ($r["error"] ?? ""), 0, 255),
      "detail" => substr((string) ($r["via"] ?? ($r["error"] ?? "")), 0, 255),
    ]);
  }
  return $rows;
}

function pos_log_alert_deliveries($meta, $subject, $text, $wa, $mail) {
  try {
    pos_ensure_alert_schema();
    foreach (pos_build_delivery_log_rows($meta, $subject, $text, $wa, $mail) as $row) {
      pos_q(
        "INSERT INTO alert_delivery_logs
         (id, channel, kind, business_id, shop_name, recipient, subject, preview, status, ok, error, detail)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        "ssssssssssss",
        [
          pos_uuid(),
          $row["channel"],
          $row["kind"],
          $row["businessId"],
          $row["shopName"],
          $row["recipient"],
          $row["subject"],
          $row["preview"],
          $row["status"],
          !empty($row["ok"]) ? "1" : "0",
          $row["error"] !== "" ? $row["error"] : "",
          $row["detail"] !== "" ? $row["detail"] : "",
        ]
      );
    }
  } catch (Throwable $e) {
    error_log("alert delivery log failed: " . $e->getMessage());
  }
}

function pos_list_alert_delivery_logs($limit = 500) {
  pos_ensure_alert_schema();
  $n = (int) $limit;
  if ($n < 1) $n = 500;
  if ($n > 500) $n = 500;
  $rows = pos_q("SELECT * FROM alert_delivery_logs ORDER BY created_at DESC LIMIT {$n}");
  $recipients = [];
  try {
    $recipients = pos_q(
      "SELECT channel, recipient FROM alert_delivery_logs WHERE channel IN ('whatsapp','email') AND recipient <> '' GROUP BY channel, recipient ORDER BY MAX(created_at) DESC"
    );
  } catch (Throwable $e) {
    $recipients = [];
  }
  return ["rows" => $rows ?: [], "recipients" => $recipients ?: []];
}

function pos_alert_dispatch($phones, $emails, $subject, $text, $html = "", $image = "", $meta = []) {
  $cfg = pos_alert_settings();
  $kind = is_array($meta) ? (string) ($meta["kind"] ?? "") : "";
  $payload = is_array($meta) ? ($meta["payload"] ?? null) : null;
  if ($kind !== "" && is_array($payload)) {
    $tpl = pos_alert_wa_template($kind, $payload, $cfg);
    if (is_array($tpl) && ($tpl["name"] ?? "") !== "") {
      $cfg["wa_tpl_name"] = $tpl["name"];
      $cfg["wa_tpl_values"] = $tpl["values"];
    }
  }
  $wa = pos_wa_send($cfg, $phones, $text, $image);
  $mail = [];
  $html = $html !== "" ? $html : "<pre style=\"font-family:inherit\">" . pos_mail_escape($text) . "</pre>";
  foreach (array_unique($emails) as $to) {
    if (strpos($to, "@") === false) continue;
    $mail[] = array_merge(pos_send_mail($to, $subject, $text, $html, $image), ["to" => $to]);
  }
  pos_log_alert_deliveries(is_array($meta) ? $meta : [], $subject, $text, $wa, $mail);
  return ["wa" => $wa, "mail" => $mail];
}

function pos_alert_mark($bid, $kind, $day, $itemId = "") {
  pos_ensure_alert_schema();
  try {
    pos_q(
      "INSERT INTO alert_sends (id, business_id, kind, item_id, send_day) VALUES (?,?,?,?,?)",
      "sssss",
      [pos_uuid(), $bid, $kind, $itemId, $day]
    );
    return true;
  } catch (Throwable $e) {
    return false;
  }
}

function pos_alert_unmark($bid, $kind, $day, $itemId = "") {
  try {
    pos_q(
      "DELETE FROM alert_sends WHERE business_id = ? AND kind = ? AND item_id = ? AND send_day = ?",
      "ssss",
      [$bid, $kind, $itemId, $day]
    );
  } catch (Throwable $e) { /* a missed delete can retry on the next sale */ }
}

function pos_low_stock_reached_admin($bid) {
  try {
    $rows = pos_q(
      "SELECT id FROM alert_delivery_logs WHERE business_id = ? AND kind = 'low_stock' AND ok = 1 AND created_at > DATE_SUB(NOW(), INTERVAL 1 DAY) LIMIT 1",
      "s",
      [$bid]
    );
    return (bool) ($rows[0] ?? null);
  } catch (Throwable $e) {
    return false;
  }
}

function pos_alert_sent($bid, $kind, $day, $itemId = "") {
  pos_ensure_alert_schema();
  $rows = pos_q(
    "SELECT id FROM alert_sends WHERE business_id = ? AND kind = ? AND item_id = ? AND send_day = ? LIMIT 1",
    "ssss",
    [$bid, $kind, $itemId, $day]
  );
  return (bool) ($rows[0] ?? null);
}

function pos_signup_wa_recipient($raw) {
  $local = pos_normalize_in_mobile($raw ?: "9112090347");
  return $local !== "" ? $local : "9112090347";
}

function pos_format_signup_wa_display($raw, $country = "91") {
  $local = pos_signup_wa_recipient($raw);
  $cc = preg_replace("/\D+/", "", (string) $country) ?: "91";
  return "+" . $cc . $local;
}

function pos_signup_dash($value) {
  $text = trim(preg_replace("/\s+/", " ", (string) $value));
  return $text === "" ? "—" : $text;
}

function pos_format_signup_when($value) {
  $raw = trim((string) $value);
  if ($raw === "") $raw = date("c");
  try {
    $dt = new DateTime($raw);
    $dt->setTimezone(new DateTimeZone("Asia/Kolkata"));
    return $dt->format("d M Y, g:i a") . " IST";
  } catch (Exception $e) {
    return "—";
  }
}

function pos_signup_admin_message($payload) {
  $when = (string) ($payload["registeredAt"] ?? "");
  if ($when === "" || !preg_match("/IST$/", $when)) $when = pos_format_signup_when($when);
  $lines = [
    "🎉 *New User Registered – ATAV POS*",
    "",
    "A new user has signed up on ATAV POS.",
    "",
    "👤 *User Details*",
    "- Name: " . pos_signup_dash($payload["name"] ?? ""),
    "- Mobile: " . pos_signup_dash($payload["mobile"] ?? ""),
    "- Email: " . pos_signup_dash($payload["email"] ?? ""),
    "- Business Name: " . pos_signup_dash($payload["businessName"] ?? ""),
    "- Business Category: " . pos_signup_dash($payload["category"] ?? ""),
    "- Registration Date: " . pos_signup_dash($when),
    "- Registration ID: " . pos_signup_dash($payload["registrationId"] ?? ""),
    "",
    "Please review the registration in the ATAV POS Admin Panel.",
    "",
    "*ATAV POS – Business Management Made Easy*",
  ];
  return implode("\n", $lines);
}

function pos_wa_provider_message_id($wa) {
  $json = $wa["json"] ?? ($wa["results"][0]["json"] ?? null);
  if (!is_array($json)) return "";
  $row = isset($json["results"][0]) && is_array($json["results"][0]) ? $json["results"][0] : $json;
  $id = $row["message_id"] ?? ($row["messageId"] ?? ($row["msg_id"] ?? ($json["message_id"] ?? "")));
  return substr((string) $id, 0, 128);
}

function pos_signup_wa_temporary($wa) {
  if (!$wa) return true;
  if (!empty($wa["skipped"]) && in_array($wa["reason"] ?? "", ["wa-off", "no-number"], true)) return false;
  $status = (int) ($wa["status"] ?? ($wa["http_status"] ?? 0));
  $reason = (string) ($wa["reason"] ?? ($wa["error"] ?? ""));
  if ($status === 429 || $status >= 500 || $status === 0) return true;
  return (bool) preg_match("/timeout|network|econn|fetch failed|rate limit|temporar/i", $reason);
}

function pos_ensure_signup_wa_table() {
  static $done = false;
  if ($done) return;
  $done = true;
  $db = pos_db();
  @$db->query(
    "CREATE TABLE IF NOT EXISTS signup_whatsapp_alerts (
      id VARCHAR(255) PRIMARY KEY,
      business_id VARCHAR(255) NOT NULL,
      user_id VARCHAR(255) NOT NULL DEFAULT '',
      recipient VARCHAR(32) NOT NULL DEFAULT '',
      status VARCHAR(16) NOT NULL DEFAULT 'pending',
      provider_message_id VARCHAR(128) NULL,
      error VARCHAR(255) NULL,
      http_status INT NULL,
      attempts INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      sent_at TIMESTAMP(3) NULL,
      UNIQUE KEY uniq_signup_wa_biz (business_id)
    )"
  );
}

function pos_notify_signup_whatsapp($payload) {
  try {
    pos_ensure_signup_wa_table();
    $cfg = pos_alert_settings();
    $recipient = pos_signup_wa_recipient($cfg["signup_wa_to"] ?? "");
    $bid = trim((string) ($payload["businessId"] ?? ""));
    if ($bid === "") return ["ok" => false, "skipped" => true, "reason" => "no-business"];
    $rows = pos_q("SELECT * FROM signup_whatsapp_alerts WHERE business_id = ? LIMIT 1", "s", [$bid]);
    $row = $rows[0] ?? null;
    if ($row && in_array($row["status"] ?? "", ["sent", "queued"], true)) {
      return ["ok" => true, "duplicate" => true, "status" => $row["status"], "providerMessageId" => $row["provider_message_id"] ?? ""];
    }
    if ($row && (int) ($row["attempts"] ?? 0) >= 4) return ["ok" => false, "duplicate" => true, "exhausted" => true];
    if ($row && ($row["status"] ?? "") === "pending") {
      $stamp = strtotime((string) ($row["updated_at"] ?? $row["created_at"] ?? ""));
      if ($stamp && (time() - $stamp) < 60) return ["ok" => true, "duplicate" => true, "inFlight" => true];
    }
    if ($row && ($row["status"] ?? "") === "failed" && !pos_signup_wa_temporary(["status" => (int) ($row["http_status"] ?? 0), "error" => $row["error"] ?? ""])) {
      return ["ok" => false, "duplicate" => true, "status" => "failed"];
    }
    $attempts = ((int) ($row["attempts"] ?? 0)) + 1;
    $id = $row["id"] ?? pos_uuid();
    if (!$row) {
      pos_q(
        "INSERT INTO signup_whatsapp_alerts (id, business_id, user_id, recipient, status, attempts) VALUES (?,?,?,?, 'pending', ?)",
        "ssssi",
        [$id, $bid, (string) ($payload["userId"] ?? ""), $recipient, 1]
      );
      $attempts = 1;
    }
    $message = pos_signup_admin_message($payload);
    $waCfg = [
      "wa_enabled" => $cfg["wa_enabled"] ?? "1",
      "wa_api_url" => pos_cpass_url(),
      "wa_api_key" => $cfg["wa_api_key"] ?? "",
      "cpass_api_key" => $cfg["cpass_api_key"] ?? "",
      "wa_country_code" => $cfg["wa_country_code"] ?? "91",
    ];
    $wa = pos_wa_send($waCfg, [$recipient], $message);
    $one = $wa["results"][0] ?? $wa;
    if (empty($wa["ok"]) && pos_signup_wa_temporary($one) && $attempts < 4) {
      $wa = pos_wa_send($waCfg, [$recipient], $message);
      $one = $wa["results"][0] ?? $wa;
      $attempts++;
    }
    $ok = !empty($wa["ok"]);
    $status = $ok ? (string) ($one["delivery"] ?? "sent") : "failed";
    $providerId = pos_wa_provider_message_id($one);
    $http = (int) ($one["status"] ?? 0);
    $error = $ok ? "" : substr((string) ($wa["reason"] ?? ($one["error"] ?? "WhatsApp did not accept the signup alert")), 0, 255);
    $sentSql = $ok ? ", sent_at=CURRENT_TIMESTAMP(3)" : ", sent_at=NULL";
    pos_q(
      "UPDATE signup_whatsapp_alerts SET status=?, provider_message_id=?, error=?, http_status=?, attempts=?, recipient=?{$sentSql} WHERE business_id=? AND status NOT IN ('sent','queued')",
      "sssiiss",
      [$status, $providerId, $error, $http, $attempts, $recipient, $bid]
    );
    if ($providerId !== "" && isset($wa["results"][0]) && is_array($wa["results"][0])) {
      $wa["results"][0]["detail"] = "id " . $providerId;
    }
    pos_log_alert_deliveries(
      ["kind" => "signup", "businessId" => $bid, "shopName" => (string) ($payload["businessName"] ?? "")],
      "New user registered",
      $message,
      $wa,
      []
    );
    return [
      "ok" => $ok,
      "duplicate" => false,
      "status" => $status,
      "attempts" => $attempts,
      "providerMessageId" => $providerId,
      "recipient" => pos_format_signup_wa_display($recipient, $cfg["wa_country_code"] ?? "91"),
      "temporary" => !$ok && pos_signup_wa_temporary($one),
    ];
  } catch (Throwable $e) {
    error_log("signup whatsapp failed: " . $e->getMessage());
    return ["ok" => false, "error" => $e->getMessage()];
  }
}

function pos_send_shop_welcome_alerts($payload) {
  try {
    $cfg = pos_alert_settings();
    $shop = pos_shop_alert_contacts($payload["businessId"] ?? "");
    $phones = $shop["phones"];
    $extra = pos_normalize_in_mobile($payload["mobile"] ?? "");
    if ($extra !== "") $phones[] = $extra;
    $phones = array_values(array_unique($phones));
    $emails = $shop["emails"];
    if (!empty($payload["email"])) $emails[] = strtolower($payload["email"]);
    $emails = array_values(array_unique($emails));
    $name = $payload["shopName"] ?? $shop["shopName"];
    if (pos_alert_flag($cfg["alert_welcome"])) {
      $welcome = [
        "shopName" => $name,
        "ownerName" => $payload["ownerName"] ?? $payload["name"] ?? "",
        "signInUrl" => $payload["signInUrl"] ?? pos_login_url(),
      ];
      $text = pos_alert_welcome_text($name, $welcome["ownerName"], $cfg, ["signInUrl" => $welcome["signInUrl"]]);
      pos_alert_dispatch($phones, $emails, "Welcome to ATAV POS · {$name}", $text, "", "", pos_alert_log_meta("welcome", $shop, ["businessId" => $payload["businessId"] ?? "", "shopName" => $name, "payload" => $welcome]));
    }
    if (pos_alert_flag($cfg["alert_credentials"]) && (!empty($payload["username"]) || !empty($payload["email"]) || !empty($payload["password"]))) {
      pos_send_credential_alerts(array_merge($payload, ["shopName" => $name, "phones" => $phones, "emails" => $emails, "settings" => $cfg]));
    }
  } catch (Throwable $e) {
    error_log("shop welcome alerts failed: " . $e->getMessage());
  }
}

function pos_send_credential_alerts($payload) {
  try {
    $cfg = $payload["settings"] ?? pos_alert_settings();
    if (!pos_alert_flag($cfg["alert_credentials"])) return ["skipped" => true];
    if (empty($payload["username"]) && empty($payload["email"]) && empty($payload["password"])) return ["skipped" => true];
    $shop = pos_shop_alert_contacts($payload["businessId"] ?? "");
    $phones = $payload["phones"] ?? $shop["phones"];
    $extra = pos_normalize_in_mobile($payload["mobile"] ?? "");
    if ($extra !== "") $phones[] = $extra;
    $phones = array_values(array_unique($phones));
    $emails = $payload["emails"] ?? $shop["emails"];
    if (!empty($payload["email"])) $emails[] = strtolower($payload["email"]);
    $emails = array_values(array_unique($emails));
    $name = $payload["shopName"] ?? $shop["shopName"];
    $cred = array_merge($payload, [
      "shopName" => $name,
      "signInUrl" => $payload["signInUrl"] ?? pos_login_url(),
    ]);
    $text = pos_alert_credentials_text($cred, $cfg);
    return pos_alert_dispatch($phones, $emails, "ATAV POS login · {$name}", $text, "", "", pos_alert_log_meta("credentials", $shop, ["businessId" => $payload["businessId"] ?? "", "shopName" => $name, "payload" => $cred]));
  } catch (Throwable $e) {
    error_log("credential alerts failed: " . $e->getMessage());
    return ["ok" => false, "error" => $e->getMessage()];
  }
}

function pos_send_update_alerts($title, $body, $businessId = null, $image = "", $force = false) {
  try {
    $cfg = pos_alert_settings();
    if (!$force && !pos_alert_flag($cfg["alert_updates"])) return ["skipped" => true];
    $ids = $businessId ? [$businessId] : array_column(pos_q("SELECT id FROM businesses WHERE COALESCE(status,'active') = 'active'"), "id");
    $results = [];
    foreach ($ids as $id) {
      $shop = pos_shop_alert_contacts($id);
      $text = pos_alert_update_text($shop["shopName"], $title, $body, $cfg);
      $html = pos_notice_html($title, $body, $image);
      $results[] = pos_alert_dispatch($shop["phones"], $shop["emails"], "ATAV POS update · {$title}", $text, $html, $image, pos_alert_log_meta("updates", $shop, ["payload" => ["shopName" => $shop["shopName"], "title" => $title, "body" => $body]]));
    }
    return ["ok" => true, "results" => $results];
  } catch (Throwable $e) {
    error_log("update alerts failed: " . $e->getMessage());
    return ["ok" => false, "error" => $e->getMessage()];
  }
}

function pos_low_stock_measured_units() {
  return ["G", "GM", "KG", "MG", "QTL", "TON", "LB", "OZ", "ML", "L", "LTR", "KL", "CC", "CBM", "CFT", "GAL", "HR", "DAY", "WEEK", "MONTH", "YEAR", "VISIT", "JOB", "SERVICE", "SESSION", "PROJECT", "CONSULT", "APPT"];
}

function pos_clamp_low_stock_threshold($raw) {
  if ($raw === null || $raw === "") return 5;
  if (!is_numeric($raw)) return 5;
  return max(1, min(9999, (int) round((float) $raw)));
}

function pos_low_stock_where_sql() {
  $list = "'" . implode("','", pos_low_stock_measured_units()) . "'";
  return "(stock_gm <= 0
    OR (COALESCE(reorder_level_gm,0) > 0 AND stock_gm <= reorder_level_gm)
    OR (
      COALESCE(reorder_level_gm,0) <= 0
      AND stock_gm > 0
      AND stock_gm <= ?
      AND UPPER(REPLACE(COALESCE(NULLIF(base_unit,''), NULLIF(unit,''), 'GM'), ' ', '')) NOT IN ($list)
    ))";
}

function pos_low_stock_threshold($bid) {
  try {
    $rows = pos_q("SELECT low_stock_threshold FROM company_settings WHERE business_id = ? LIMIT 1", "s", [$bid]);
    return pos_clamp_low_stock_threshold($rows[0]["low_stock_threshold"] ?? null);
  } catch (Throwable $e) {
    return 5;
  }
}

function pos_trim_qty($n) {
  $v = (float) $n;
  if (abs($v - round($v)) < 1e-9) return (string) (int) round($v);
  return rtrim(rtrim(number_format($v, 3, ".", ""), "0"), ".");
}

function pos_format_stock_qty($qty, $unit) {
  $code = strtoupper(preg_replace("/[^A-Z0-9]/", "", (string) $unit));
  if ($code === "") $code = "GM";
  $n = (float) $qty;
  if ($code === "KG") return pos_trim_qty($n / 1000) . " kg";
  if ($code === "G" || $code === "GM") {
    if (abs($n) >= 1000) return pos_trim_qty($n / 1000) . " kg";
    return pos_trim_qty($n) . " g";
  }
  if ($code === "L" || $code === "LTR") return pos_trim_qty($n / 1000) . " L";
  if ($code === "ML") return pos_trim_qty($n) . " ml";
  $suffix = [
    "PCS" => "pcs", "NOS" => "nos", "UNT" => "units", "PR" => "pr", "SET" => "set", "DOZ" => "doz",
    "BOX" => "box", "PKT" => "pkt", "PACK" => "pack", "BAG" => "bag", "BTL" => "btl", "TAB" => "tab", "CAP" => "cap", "STRIP" => "strip",
  ];
  $label = $suffix[$code] ?? strtolower($code);
  return pos_trim_qty($n) . " " . $label;
}

function pos_low_stock_item_name($item) {
  $name = trim((string) ($item["name"] ?? "Item"));
  if ($name === "") $name = "Item";
  $extra = [];
  foreach (["color", "size"] as $key) {
    $part = trim((string) ($item[$key] ?? ""));
    if ($part !== "") $extra[] = $part;
  }
  return $extra ? ($name . " (" . implode(" / ", $extra) . ")") : $name;
}

function pos_low_stock_line($item, $threshold) {
  $unit = ($item["base_unit"] ?? "") !== "" ? $item["base_unit"] : ($item["unit"] ?? "PCS");
  $stock = (float) ($item["stock_gm"] ?? 0);
  $reorder = (float) ($item["reorder_level_gm"] ?? 0);
  if ($stock <= 0) {
    $min = $reorder > 0 ? ", reorder " . pos_format_stock_qty($reorder, $unit) : "";
    return ["name" => pos_low_stock_item_name($item), "qtyLabel" => "out of stock" . $min];
  }
  $min = $reorder > 0
    ? "reorder " . pos_format_stock_qty($reorder, $unit)
    : "min " . pos_format_stock_qty(pos_clamp_low_stock_threshold($threshold), $unit);
  return ["name" => pos_low_stock_item_name($item), "qtyLabel" => pos_format_stock_qty($stock, $unit) . " on hand, " . $min];
}

function pos_split_alert_messages($text, $max = 3500) {
  $src = trim((string) $text);
  if ($src === "") return [];
  if (strlen($src) <= $max) return [$src];
  $parts = [];
  $rest = $src;
  while (strlen($rest) > $max) {
    $cut = strrpos(substr($rest, 0, $max + 1), "\n");
    if ($cut === false || $cut < (int) floor($max * 0.5)) $cut = $max;
    $parts[] = rtrim(substr($rest, 0, $cut));
    $rest = ltrim(substr($rest, $cut));
  }
  if ($rest !== "") $parts[] = $rest;
  if (count($parts) < 2) return $parts;
  $n = count($parts);
  foreach ($parts as $i => $part) $parts[$i] = $part . "\n\n(" . ($i + 1) . "/" . $n . ")";
  return $parts;
}

function pos_query_low_stock_items($bid, $itemIds = []) {
  $threshold = pos_low_stock_threshold($bid);
  $ids = array_values(array_unique(array_filter((array) $itemIds)));
  $sql = "SELECT id, name, color, size, stock_gm, reorder_level_gm, base_unit, unit FROM items
          WHERE business_id = ? AND status = 'active' AND " . pos_low_stock_where_sql();
  $types = "si";
  $args = [$bid, $threshold];
  if ($ids) {
    $sql .= " AND id IN (" . implode(",", array_fill(0, count($ids), "?")) . ")";
    $types .= str_repeat("s", count($ids));
    $args = array_merge($args, $ids);
  }
  $sql .= " ORDER BY stock_gm ASC, name ASC";
  try {
    $items = pos_q($sql, $types, $args);
  } catch (Throwable $e) {
    $sql = "SELECT id, name, stock_gm, reorder_level_gm, base_unit, unit FROM items
            WHERE business_id = ? AND status = 'active' AND " . pos_low_stock_where_sql();
    if ($ids) $sql .= " AND id IN (" . implode(",", array_fill(0, count($ids), "?")) . ")";
    $sql .= " ORDER BY stock_gm ASC, name ASC";
    $items = pos_q($sql, $types, $args);
  }
  return ["items" => $items ?: [], "threshold" => $threshold];
}

function pos_business_admin_alert_contacts($bid) {
  $bizRows = $bid ? pos_q("SELECT id, name, mobile, email, owner_name FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]) : [];
  $biz = $bizRows[0] ?? [];
  $co = [];
  try {
    $coRows = $bid ? pos_q("SELECT phone, email, name, timezone, low_stock_threshold FROM company_settings WHERE business_id = ? LIMIT 1", "s", [$bid]) : [];
    $co = $coRows[0] ?? [];
  } catch (Throwable $e) {
    try {
      $coRows = $bid ? pos_q("SELECT phone, email, name, timezone FROM company_settings WHERE business_id = ? LIMIT 1", "s", [$bid]) : [];
      $co = $coRows[0] ?? [];
    } catch (Throwable $e2) {
      $co = [];
    }
  }
  $admins = [];
  try {
    $admins = $bid ? pos_q(
      "SELECT u.mobile, u.email, u.first_name, s.whatsapp_number
       FROM staff_users u
       LEFT JOIN business_admin_security s ON s.staff_user_id = u.id
       WHERE u.business_id = ? AND u.role IN ('business_admin', 'resort_owner')
         AND COALESCE(u.status,'active') <> 'deleted'",
      "s",
      [$bid]
    ) : [];
  } catch (Throwable $e) {
    try {
      $admins = $bid ? pos_q(
        "SELECT mobile, email, first_name FROM staff_users WHERE business_id = ? AND role IN ('business_admin', 'resort_owner') AND COALESCE(status,'active') <> 'deleted'",
        "s",
        [$bid]
      ) : [];
    } catch (Throwable $e2) {
      $admins = [];
    }
  }
  $phones = [];
  $pushPhone = function ($raw) use (&$phones) {
    $n = pos_normalize_in_mobile($raw);
    if ($n !== "" && !in_array($n, $phones, true)) $phones[] = $n;
  };
  foreach ($admins as $row) {
    $pushPhone($row["whatsapp_number"] ?? "");
    $pushPhone($row["mobile"] ?? "");
  }
  if (!$phones) $pushPhone($biz["mobile"] ?? "");
  if (!$phones) $pushPhone($co["phone"] ?? "");
  $emails = [];
  $pushEmail = function ($raw) use (&$emails) {
    $email = strtolower(trim((string) $raw));
    if (strpos($email, "@") !== false && !in_array($email, $emails, true)) $emails[] = $email;
  };
  foreach ($admins as $row) $pushEmail($row["email"] ?? "");
  if (!$emails) {
    $pushEmail($biz["email"] ?? "");
    $pushEmail($co["email"] ?? "");
  }
  return [
    "businessId" => $biz["id"] ?? $bid,
    "shopName" => $biz["name"] ?? ($co["name"] ?? ""),
    "ownerName" => trim((string) ($biz["owner_name"] ?? "")) !== ""
      ? trim((string) $biz["owner_name"])
      : trim((string) (($admins[0]["first_name"] ?? "") ?: "")),
    "phones" => $phones,
    "emails" => $emails,
    "threshold" => pos_clamp_low_stock_threshold($co["low_stock_threshold"] ?? null),
  ];
}

function pos_dispatch_low_stock_list($bid, $items, $threshold, $cfg) {
  $admin = pos_business_admin_alert_contacts($bid);
  if (!$admin["phones"] && !$admin["emails"]) return ["skipped" => true, "reason" => "no-admin-number"];
  $lines = [];
  foreach ($items as $item) $lines[] = pos_low_stock_line($item, $threshold);
  $who = trim((string) ($admin["ownerName"] ?? ""));
  if ($who === "") $who = (string) ($admin["shopName"] ?? "Owner");
  $text = pos_alert_low_stock_text($admin["shopName"], $lines, $cfg, $who);
  if ($lines && strpos($text, $lines[0]["name"]) === false) {
    $extra = [];
    foreach ($lines as $line) $extra[] = "• " . $line["name"] . " (" . $line["qtyLabel"] . ")";
    $text = trim($text . "\n\n" . implode("\n", $extra));
  }
  $parts = pos_low_stock_wa_parts($lines);
  if (!$parts) $parts = [""];
  $waOk = false;
  $mail = [];
  if ($admin["phones"]) {
    $n = count($parts);
    foreach ($parts as $i => $part) {
      $payload = [
        "shopName" => $admin["shopName"],
        "ownerName" => $who,
        "items" => $lines,
        "lowStockText" => $part,
      ];
      $subject = $n > 1
        ? "Low stock · " . $admin["shopName"] . " (" . ($i + 1) . "/" . $n . ")"
        : "Low stock · " . $admin["shopName"];
      $meta = pos_alert_log_meta("low_stock", $admin, ["shopName" => $admin["shopName"], "payload" => $payload]);
      $out = pos_alert_dispatch($admin["phones"], [], $subject, pos_alert_low_stock_text($admin["shopName"], $lines, $cfg, $who), "", "", $meta);
      if (!empty($out["wa"]["ok"])) $waOk = true;
    }
  }
  $meta = pos_alert_log_meta("low_stock", $admin, ["shopName" => $admin["shopName"]]);
  if ($admin["emails"]) {
    $mailOut = pos_alert_dispatch([], $admin["emails"], "Low stock · " . $admin["shopName"], $text, "", "", $meta);
    $mail = $mailOut["mail"] ?? [];
  }
  return ["wa" => ["ok" => $waOk], "mail" => $mail, "items" => count($items)];
}

function pos_alert_low_stock($bid, $itemIds) {
  try {
    $cfg = pos_alert_settings();
    if (!pos_alert_flag($cfg["alert_low_stock"]) || !$bid || !$itemIds) return;
    $ids = array_values(array_unique(array_filter($itemIds)));
    if (!$ids) return;
    $found = pos_query_low_stock_items($bid, $ids);
    $items = $found["items"];
    if (!$items) return;
    $admin = pos_business_admin_alert_contacts($bid);
    if (!$admin["phones"] && !$admin["emails"]) return;
    try {
      $day = (new DateTime("now", new DateTimeZone("Asia/Kolkata")))->format("Y-m-d");
    } catch (Throwable $e) {
      $day = date("Y-m-d");
    }
    if (!pos_low_stock_reached_admin($bid)) {
      try {
        pos_q("DELETE FROM alert_sends WHERE business_id = ? AND kind = 'low_stock' AND send_day = ?", "sss", [$bid, $day]);
      } catch (Throwable $e) { /* the send lock is optional */ }
    }
    $fresh = [];
    foreach ($items as $item) {
      if (pos_alert_sent($bid, "low_stock", $day, $item["id"])) continue;
      if (pos_alert_mark($bid, "low_stock", $day, $item["id"])) $fresh[] = $item;
    }
    if (!$fresh) return;
    $out = pos_dispatch_low_stock_list($bid, $fresh, $found["threshold"], $cfg);
    if (!pos_alert_delivered($out)) {
      foreach ($fresh as $item) pos_alert_unmark($bid, "low_stock", $day, $item["id"]);
    }
  } catch (Throwable $e) {
    error_log("low stock alert failed: " . $e->getMessage());
  }
}

function pos_add_ymd($ymd, $days) {
  $day = pos_expiry_ymd($ymd);
  if ($day === "") return "";
  $ts = strtotime($day . " UTC") + ((int) $days * 86400);
  return gmdate("Y-m-d", $ts);
}

function pos_closing_alert_day($hour, $closeHour, $todayYmd) {
  $today = pos_expiry_ymd($todayYmd);
  if ($today === "") return "";
  if ((int) $hour < (int) $closeHour) return pos_add_ymd($today, -1);
  return $today;
}

function pos_send_closing_alert($bid, $force = false) {
  $cfg = pos_alert_settings();
  if (!$force && !pos_alert_flag($cfg["alert_closing"])) return ["skipped" => true];
  $shop = pos_shop_alert_contacts($bid);
  $shop["phones"] = pos_business_admin_phones($bid);
  if (!$shop["businessId"]) return ["skipped" => true];
  if (!$shop["phones"] && !$shop["emails"]) return ["skipped" => true, "reason" => "no-number"];
  $tzName = "Asia/Kolkata";
  try {
    if (function_exists("pos_apply_business_timezone")) {
      $meta = pos_apply_business_timezone($bid);
      if (!empty($meta["timezone"])) $tzName = (string) $meta["timezone"];
    }
  } catch (Throwable $e) { /* keep Asia/Kolkata */ }
  try {
    $tz = new DateTimeZone($tzName);
  } catch (Throwable $e) {
    $tz = new DateTimeZone("Asia/Kolkata");
  }
  $now = new DateTime("now", $tz);
  $hour = (int) $now->format("G");
  $close = (int) $cfg["alert_closing_hour"];
  $today = $now->format("Y-m-d");
  $day = $force ? $today : pos_closing_alert_day($hour, $close, $today);
  if ($day === "") return ["skipped" => true];
  if (!$force && pos_alert_sent($shop["businessId"], "closing", $day, "")) return ["skipped" => true, "reason" => "already-sent"];
  $sum = pos_q(
    "SELECT COUNT(*) AS bills,
            COALESCE(SUM(total),0) AS takings,
            COALESCE(SUM(gst),0) AS gst,
            COALESCE(SUM(CASE WHEN LOWER(payment_method)='cash' THEN total ELSE 0 END),0) AS cash,
            COALESCE(SUM(CASE WHEN LOWER(payment_method)='upi' THEN total ELSE 0 END),0) AS upi,
            COALESCE(SUM(CASE WHEN LOWER(payment_method)='card' THEN total ELSE 0 END),0) AS card,
            COALESCE(SUM(CASE WHEN LOWER(payment_method)='credit' THEN total ELSE 0 END),0) AS credit
     FROM sales_orders
     WHERE business_id = ? AND " . pos_created_between() . " AND COALESCE(status,'') <> 'cancelled'",
    "sss",
    [$shop["businessId"], $day, $day]
  );
  $low = [];
  if (pos_alert_flag($cfg["alert_low_stock"])) {
    $low = pos_q(
      "SELECT name FROM items WHERE business_id = ? AND status = 'active' AND " . pos_low_stock_where_sql() . " ORDER BY name LIMIT 12",
      "si",
      [$shop["businessId"], pos_low_stock_threshold($shop["businessId"])]
    );
  }
  $row = $sum[0] ?? [];
  $closing = [
    "shopName" => $shop["shopName"],
    "day" => $day,
    "bills" => $row["bills"] ?? 0,
    "takings" => $row["takings"] ?? 0,
    "gst" => $row["gst"] ?? 0,
    "cash" => $row["cash"] ?? 0,
    "upi" => $row["upi"] ?? 0,
    "card" => $row["card"] ?? 0,
    "credit" => $row["credit"] ?? 0,
    "lowStock" => $low,
  ];
  $text = pos_alert_closing_text($closing, $cfg);
  $out = pos_alert_dispatch($shop["phones"], $shop["emails"], "Closing sales · {$shop["shopName"]} · {$day}", $text, "", "", pos_alert_log_meta("closing", $shop, ["payload" => $closing]));
  if (!$force && pos_alert_delivered($out)) pos_alert_mark($shop["businessId"], "closing", $day, "");
  return $out;
}

function pos_expiry_ymd($value) {
  $s = trim((string) $value);
  if (preg_match("/^(\d{4}-\d{2}-\d{2})/", $s, $m)) return $m[1];
  $ts = strtotime($s);
  return $ts ? gmdate("Y-m-d", $ts) : "";
}

function pos_days_until_expiry($expiry, $today) {
  $exp = pos_expiry_ymd($expiry);
  $day = pos_expiry_ymd($today);
  if ($exp === "" || $day === "") return null;
  return (int) round((strtotime($exp . " UTC") - strtotime($day . " UTC")) / 86400);
}

function pos_send_renewal_alerts($bid = null, $force = false, $opts = []) {
  $expiredOnly = !empty($opts["expiredOnly"]);
  $dueOnly = !empty($opts["dueOnly"]);
  if ($expiredOnly && $dueOnly) $dueOnly = false;
  $cfg = pos_alert_settings();
  $beforeOn = pos_alert_flag($cfg["alert_renewal_before"] ?? "1");
  $expiredOn = pos_alert_flag($cfg["alert_renewal_expired"] ?? "1");
  if (!$force && !$beforeOn && !$expiredOn) return ["skipped" => true, "reason" => "alerts-off"];
  $support = function_exists("pos_platform_settings") ? pos_platform_settings() : [];
  $signIn = function_exists("pos_login_url") ? pos_login_url() : "/login.html";
  $sql = "SELECT b.id, b.name, b.owner_name, b.subscription_expires_at, p.name AS plan_name
          FROM businesses b
          LEFT JOIN subscription_plans p ON p.id = b.plan_id
          WHERE b.subscription_expires_at IS NOT NULL";
  $types = "";
  $args = [];
  if ($bid) {
    $sql .= " AND b.id = ?";
    $types = "s";
    $args[] = $bid;
  }
  $shops = $types ? pos_q($sql, $types, $args) : pos_q($sql);
  $results = [];
  foreach ($shops as $row) {
    $expiry = pos_expiry_ymd($row["subscription_expires_at"] ?? "");
    if ($expiry === "") continue;
    try {
      if (function_exists("pos_apply_business_timezone")) pos_apply_business_timezone($row["id"]);
    } catch (Throwable $e) { /* keep IST */ }
    $today = date("Y-m-d");
    $days = pos_days_until_expiry($expiry, $today);
    if ($days === null) continue;
    $shop = pos_shop_alert_contacts($row["id"]);
    if (!$shop["phones"] && !$shop["emails"]) {
      $results[] = ["businessId" => $row["id"], "shopName" => $row["name"], "skipped" => true, "reason" => "no-number"];
      continue;
    }
    $payload = [
      "shopName" => $row["name"] ?? $shop["shopName"],
      "ownerName" => $row["owner_name"] ?? "",
      "plan" => ($row["plan_name"] ?? "") !== "" ? $row["plan_name"] : "subscription",
      "expiry" => $expiry,
      "days" => $days,
      "signInUrl" => $signIn,
      "supportPhone" => $support["support_phone"] ?? "",
    ];
    $expired = $days <= 0;
    $dueSoon = $days >= 0 && $days <= 7;
    if ($expiredOnly && !$expired) {
      $results[] = [
        "businessId" => $row["id"],
        "shopName" => $payload["shopName"],
        "skipped" => true,
        "reason" => "not-expired",
        "days" => $days,
      ];
      continue;
    }
    if ($dueOnly && !$dueSoon) {
      $results[] = [
        "businessId" => $row["id"],
        "shopName" => $payload["shopName"],
        "skipped" => true,
        "reason" => $expired ? "already-expired" : "not-due-yet",
        "days" => $days,
      ];
      continue;
    }
    $kind = $expired ? "renewal_expired" : "renewal_before";
    $kindOn = $expired ? $expiredOn : $beforeOn;
    if (!$force && !$kindOn) continue;
    if (!$force && !$expired && !$dueSoon) continue;
    if (!$force && pos_alert_sent($row["id"], $kind, $expiry, "")) continue;
    $text = pos_render_alert($kind, $payload, $cfg);
    $subject = $expired ? "ATAV POS expired · {$payload["shopName"]}" : "Renew ATAV POS · {$payload["shopName"]}";
    $out = pos_alert_dispatch($shop["phones"], $shop["emails"], $subject, $text, "", "", pos_alert_log_meta($kind, $shop, ["shopName" => $payload["shopName"], "payload" => $payload]));
    if (!$force && pos_alert_delivered($out)) pos_alert_mark($row["id"], $kind, $expiry, "");
    $results[] = array_merge(["businessId" => $row["id"], "shopName" => $payload["shopName"], "kind" => $kind, "days" => $days], $out);
  }
  if ($bid && !$results) throw new Exception("This shop has no subscription expiry date, or is not due for a renewal/expired alert yet");
  return ["ok" => true, "results" => $results, "summary" => pos_summarize_alert_results($results)];
}

function pos_summarize_alert_results($results = []) {
  $wa = 0;
  $mail = 0;
  $sent = 0;
  $skipped = 0;
  foreach ($results as $row) {
    if (!empty($row["skipped"])) {
      $skipped++;
      continue;
    }
    if (!empty($row["wa"]["ok"])) $wa++;
    $mailOk = false;
    foreach ($row["mail"] ?? [] as $m) {
      if (!empty($m["ok"])) $mailOk = true;
    }
    if ($mailOk) $mail++;
    if (!empty($row["wa"]["ok"]) || $mailOk) $sent++;
  }
  return ["sent" => $sent, "skipped" => $skipped, "wa" => $wa, "mail" => $mail, "total" => count($results)];
}

function pos_send_low_stock_now($bid) {
  $cfg = pos_alert_settings();
  $found = pos_query_low_stock_items($bid, []);
  if (!$found["items"]) return ["skipped" => true, "reason" => "no-low-stock"];
  return pos_dispatch_low_stock_list($bid, $found["items"], $found["threshold"], $cfg);
}

function pos_send_manual_alerts($kinds = [], $bid = null, $title = "", $body = "") {
  if (function_exists("set_time_limit")) @set_time_limit(180);
  $all = pos_alert_kinds();
  $wanted = [];
  foreach ((array) $kinds as $k) {
    if (in_array($k, $all, true)) $wanted[] = $k;
  }
  if (!$wanted) $wanted = $all;
  $ids = $bid ? [$bid] : array_column(pos_q("SELECT id FROM businesses ORDER BY name"), "id");
  if (!$ids) throw new Exception("No shops to send to");
  $cfg = pos_alert_settings();
  $support = function_exists("pos_platform_settings") ? pos_platform_settings() : [];
  $signIn = function_exists("pos_login_url") ? pos_login_url() : "/login.html";
  $bothRenewal = in_array("renewal_before", $wanted, true) && in_array("renewal_expired", $wanted, true);
  $results = [];
  foreach ($ids as $id) {
    $biz = pos_q(
      "SELECT b.id, b.name, b.owner_name, b.mobile, b.email, b.subscription_expires_at, p.name AS plan_name
       FROM businesses b LEFT JOIN subscription_plans p ON p.id = b.plan_id WHERE b.id = ? LIMIT 1",
      "s",
      [$id]
    );
    $row = $biz[0] ?? null;
    if (!$row) {
      $results[] = ["businessId" => $id, "shopName" => $id, "skipped" => true, "reason" => "not-found"];
      continue;
    }
    $shop = pos_shop_alert_contacts($id);
    if (!$shop["phones"] && !$shop["emails"] && !in_array("updates", $wanted, true)) {
      $results[] = ["businessId" => $id, "shopName" => $row["name"], "skipped" => true, "reason" => "no-number"];
      continue;
    }
    $admin = [];
    try {
      $admins = pos_q("SELECT username, email, mobile, first_name, role FROM staff_users WHERE business_id = ? AND role = 'business_admin' LIMIT 1", "s", [$id]);
      $admin = $admins[0] ?? [];
    } catch (Throwable $e) {
      $admin = [];
    }
    try {
      if (function_exists("pos_apply_business_timezone")) pos_apply_business_timezone($id);
    } catch (Throwable $e) { /* IST */ }
    $expiry = pos_expiry_ymd($row["subscription_expires_at"] ?? "");
    $today = date("Y-m-d");
    $days = $expiry !== "" ? pos_days_until_expiry($expiry, $today) : null;
    $expired = $days !== null && $days <= 0;
    foreach ($wanted as $kind) {
      if ($bothRenewal && $kind === "renewal_before" && $expired) continue;
      if ($bothRenewal && $kind === "renewal_expired" && !$expired) continue;
      $out = pos_send_one_manual_alert($kind, $row, $shop, $admin, $cfg, $support, $signIn, $expiry, $days, $title, $body);
      $results[] = array_merge(["businessId" => $id, "shopName" => $row["name"], "kind" => $kind, "days" => $days], $out);
    }
  }
  return ["ok" => true, "results" => $results, "summary" => pos_summarize_alert_results($results)];
}

function pos_send_one_manual_alert($kind, $biz, $shop, $admin, $cfg, $support, $signIn, $expiry, $days, $title, $body) {
  $name = $biz["name"] ?? $shop["shopName"];
  $owner = $biz["owner_name"] ?? ($admin["first_name"] ?? "");
  $email = $admin["email"] ?? ($biz["email"] ?? ($shop["emails"][0] ?? ""));
  $username = $admin["username"] ?? $email;
  if ($kind === "welcome") {
    $welcome = ["shopName" => $name, "ownerName" => $owner, "signInUrl" => $signIn];
    $text = pos_alert_welcome_text($name, $owner, $cfg, ["signInUrl" => $signIn]);
    return pos_alert_dispatch($shop["phones"], $shop["emails"], "Welcome to ATAV POS · {$name}", $text, "", "", pos_alert_log_meta("welcome", $shop, ["shopName" => $name, "payload" => $welcome]));
  }
  if ($kind === "credentials") {
    $cred = [
      "shopName" => $name,
      "ownerName" => $owner,
      "username" => $username,
      "email" => $email,
      "password" => "the password already set for this login",
      "role" => $admin["role"] ?? "business_admin",
      "signInUrl" => $signIn,
    ];
    $text = pos_alert_credentials_text($cred, $cfg);
    return pos_alert_dispatch($shop["phones"], $shop["emails"], "ATAV POS login · {$name}", $text, "", "", pos_alert_log_meta("credentials", $shop, ["shopName" => $name, "payload" => $cred]));
  }
  if ($kind === "updates") {
    $heading = trim((string) $title) !== "" ? trim((string) $title) : "ATAV POS update";
    $dashboard = false;
    try {
      if (function_exists("pos_save_dashboard_notification")) {
        pos_save_dashboard_notification($biz["id"] ?? "", $heading, $body);
        $dashboard = true;
      }
    } catch (Throwable $e) {
      error_log("dashboard notification save failed: " . $e->getMessage());
    }
    if (!$shop["phones"] && !$shop["emails"]) {
      return ["ok" => $dashboard, "dashboard" => $dashboard, "skipped" => true, "reason" => "no-number"];
    }
    $text = pos_alert_update_text($name, $heading, $body, $cfg);
    return pos_alert_dispatch($shop["phones"], $shop["emails"], "ATAV POS update · {$heading}", $text, pos_notice_html($heading, $body, ""), "", pos_alert_log_meta("updates", $shop, ["shopName" => $name, "payload" => ["shopName" => $name, "title" => $heading, "body" => $body]]));
  }
  if ($kind === "closing") return pos_send_closing_alert($biz["id"], true);
  if ($kind === "low_stock") return pos_send_low_stock_now($biz["id"]);
  if ($kind === "renewal_before" || $kind === "renewal_expired") {
    if ($expiry === "") return ["skipped" => true, "reason" => "no-expiry"];
    $payload = [
      "shopName" => $name,
      "ownerName" => $owner,
      "plan" => ($biz["plan_name"] ?? "") !== "" ? $biz["plan_name"] : "subscription",
      "expiry" => $expiry,
      "days" => $days,
      "signInUrl" => $signIn,
      "supportPhone" => $support["support_phone"] ?? "",
    ];
    $text = pos_render_alert($kind, $payload, $cfg);
    $subject = $kind === "renewal_expired" ? "ATAV POS expired · {$name}" : "Renew ATAV POS · {$name}";
    return pos_alert_dispatch($shop["phones"], $shop["emails"], $subject, $text, "", "", pos_alert_log_meta($kind, $shop, ["shopName" => $name, "payload" => $payload]));
  }
  return ["skipped" => true, "reason" => "unknown-kind"];
}

function pos_tick_shop_alerts($bid = null) {
  try {
    if ($bid) {
      pos_apply_business_timezone($bid);
      pos_send_renewal_alerts($bid);
      return pos_send_closing_alert($bid);
    }
    pos_send_renewal_alerts();
    foreach (pos_q("SELECT id FROM businesses WHERE COALESCE(status,'active') = 'active'") as $s) {
      try {
        pos_apply_business_timezone($s["id"]);
        pos_send_closing_alert($s["id"]);
      } catch (Throwable $e) { /* keep ticking other shops */ }
    }
  } catch (Throwable $e) {
    error_log("alert tick failed: " . $e->getMessage());
  }
  return ["ok" => true];
}

function pos_wrap_test_alert_result($delivery, $shopName = "Master Admin") {
  $wa = is_array($delivery["wa"] ?? null) ? $delivery["wa"] : [];
  $mail = is_array($delivery["mail"] ?? null) ? $delivery["mail"] : [];
  $mailOk = 0;
  foreach ($mail as $row) {
    if (!empty($row["ok"])) $mailOk += 1;
  }
  $sent = !empty($wa["ok"]) || $mailOk > 0;
  return [
    "ok" => $sent,
    "kind" => "test",
    "results" => [[
      "shopName" => $shopName,
      "kind" => "test",
      "wa" => $wa,
      "mail" => $mail,
    ]],
    "summary" => [
      "wa" => !empty($wa["ok"]) ? 1 : 0,
      "mail" => $mailOk,
      "sent" => $sent ? 1 : 0,
      "skipped" => 0,
    ],
  ];
}

function pos_send_test_alert($number = "", $businessId = null) {
  $shop = $businessId ? pos_shop_alert_contacts($businessId) : ["phones" => [], "emails" => []];
  $phone = pos_normalize_in_mobile($number) ?: ($shop["phones"][0] ?? "");
  if ($phone === "") throw new Exception("Enter a 10-digit mobile number");
  $text = "ATAV POS WhatsApp test from Master Admin. Alerts are working.\n\n— ATAV Telecom POS";
  $support = pos_platform_settings();
  $emails = $shop["emails"];
  if (!empty($support["support_email"]) && strpos($support["support_email"], "@") !== false) $emails[] = $support["support_email"];
  $shopName = $shop["shopName"] ?? "Master Admin";
  $delivery = pos_alert_dispatch([$phone], $emails, "ATAV POS WhatsApp test", $text, "", "", pos_alert_log_meta("test", $shop, ["businessId" => (string) $businessId, "shopName" => $shopName]));
  return pos_wrap_test_alert_result($delivery, $shopName);
}
