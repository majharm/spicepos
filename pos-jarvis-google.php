<?php

function pos_jarvis_google_instructions($shopName) {
  $shop = trim((string) $shopName);
  if ($shop === "") $shop = "this shop";
  return "You are Jarvis, the voice assistant for {$shop} on ATAV POS. "
    . "Speak in short sentences. Reply in the language the person uses, English or Hindi. "
    . "Help with billing, stock, customers, and what to do next. "
    . "Do not invent sales figures, stock counts, or prices. If a number was not given in this conversation, say you need the shop screen for the exact figure.";
}

function pos_jarvis_google_session($bid) {
  $key = trim((string) pos_env("GEMINI_API_KEY"));
  if ($key === "") pos_send(503, ["error" => "Add GEMINI_API_KEY on the server to start Jarvis Google."]);
  $rows = $bid ? pos_q("SELECT name FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]) : [];
  $shop = $rows[0]["name"] ?? "";
  if (!function_exists("curl_init")) pos_send(503, ["error" => "Jarvis Google voice is unavailable right now."]);
  $body = json_encode([
    "uses" => 1,
    "expireTime" => gmdate("Y-m-d\\TH:i:s\\Z", time() + 1800),
    "newSessionExpireTime" => gmdate("Y-m-d\\TH:i:s\\Z", time() + 120),
  ]);
  $ch = curl_init("https://generativelanguage.googleapis.com/v1beta/auth_tokens");
  curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => [
      "x-goog-api-key: " . $key,
      "Content-Type: application/json",
    ],
    CURLOPT_POSTFIELDS => $body,
  ]);
  $raw = curl_exec($ch);
  $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  $json = json_decode((string) $raw, true);
  if (!is_array($json)) $json = [];
  $token = (string) ($json["name"] ?? "");
  if ($status < 200 || $status >= 300 || strpos($token, "auth_tokens/") !== 0) {
    pos_send($status === 401 || $status === 403 ? 503 : 502, ["error" => "Jarvis Google voice is unavailable right now."]);
  }
  pos_send(200, [
    "token" => $token,
    "expiresAt" => $json["expireTime"] ?? null,
    "model" => "models/gemini-4-live",
    "voice" => "Aoede",
    "instructions" => pos_jarvis_google_instructions($shop),
  ]);
}
