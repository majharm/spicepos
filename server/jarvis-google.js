export function jarvisGoogleInstructions(shopName) {
  const shop = String(shopName || "").trim() || "this shop";
  return [
    `You are Jarvis, the voice assistant for ${shop} on ATAV POS.`,
    "Speak in short sentences.",
    "Reply in the language the person uses, English or Hindi.",
    "Help with billing, stock, customers, and what to do next.",
    "Do not invent sales figures, stock counts, or prices. If a number was not given in this conversation, say you need the shop screen for the exact figure.",
  ].join(" ");
}

export function jarvisGoogleToken(payload) {
  const token = String(payload?.name || "");
  return { token, expiresAt: payload?.expireTime || null };
}

export async function mintJarvisGoogleSession({ apiKey, shopName, now = Date.now, fetchImpl = fetch } = {}) {
  const key = String(apiKey || "").trim();
  if (!key) {
    const err = new Error("Add GEMINI_API_KEY on the server to start Jarvis Google.");
    err.status = 503;
    throw err;
  }
  const start = Number(now());
  const iso = (ms) => new Date(start + ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  const res = await fetchImpl("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
    method: "POST",
    headers: {
      "x-goog-api-key": key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      uses: 1,
      expireTime: iso(30 * 60 * 1000),
      newSessionExpireTime: iso(2 * 60 * 1000),
    }),
  });
  const raw = await res.text();
  let json = {};
  try {
    json = JSON.parse(raw);
  } catch {
    json = {};
  }
  if (!res.ok) {
    const err = new Error("Jarvis Google voice is unavailable right now.");
    err.status = res.status === 401 || res.status === 403 ? 503 : 502;
    throw err;
  }
  const secret = jarvisGoogleToken(json);
  if (!secret.token.startsWith("auth_tokens/")) {
    const err = new Error("Jarvis Google voice is unavailable right now.");
    err.status = 502;
    throw err;
  }
  return {
    token: secret.token,
    expiresAt: secret.expiresAt,
    model: "models/gemini-4-live",
    voice: "Aoede",
    instructions: jarvisGoogleInstructions(shopName),
  };
}
