<?php

function pos_jarvis_instructions($shopName) {
  $shop = trim((string) $shopName);
  if ($shop === "") $shop = "this shop";
  return "You are Jarvis, the voice assistant for {$shop} on ATAV POS. "
    . "Speak in short sentences. Reply in the language the person uses, English or Hindi. "
    . "Help with billing, stock, customers, and what to do next. "
    . "Do not invent sales figures, stock counts, or prices. If a number was not given in this conversation, say you need the shop screen for the exact figure.";
}

function pos_jarvis_session($bid) {
  $key = trim((string) pos_env("XAI_API_KEY"));
  if ($key === "") pos_send(503, ["error" => "Add XAI_API_KEY on the server to start Jarvis."]);
  $rows = $bid ? pos_q("SELECT name FROM businesses WHERE id = ? LIMIT 1", "s", [$bid]) : [];
  $shop = $rows[0]["name"] ?? "";
  if (!function_exists("curl_init")) pos_send(503, ["error" => "Jarvis voice is unavailable right now."]);
  $ch = curl_init("https://api.x.ai/v1/realtime/client_secrets");
  curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => [
      "Authorization: Bearer " . $key,
      "Content-Type: application/json",
    ],
    CURLOPT_POSTFIELDS => json_encode(["expires_after" => ["seconds" => 600]]),
  ]);
  $raw = curl_exec($ch);
  $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  $json = json_decode((string) $raw, true);
  if (!is_array($json)) $json = [];
  $token = $json["client_secret"]["value"] ?? ($json["value"] ?? (is_string($json["client_secret"] ?? null) ? $json["client_secret"] : ""));
  if ($status < 200 || $status >= 300 || $token === "") {
    pos_send($status === 401 ? 503 : 502, ["error" => "Jarvis voice is unavailable right now."]);
  }
  pos_send(200, [
    "token" => $token,
    "expiresAt" => $json["client_secret"]["expires_at"] ?? ($json["expires_at"] ?? null),
    "model" => "grok-voice-latest",
    "voice" => "eve",
    "instructions" => pos_jarvis_instructions($shop),
  ]);
}
