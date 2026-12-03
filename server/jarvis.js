export function jarvisInstructions(shopName) {
  const shop = String(shopName || "").trim() || "this shop";
  return [
    `You are Jarvis, the voice assistant for ${shop} on ATAV POS.`,
    "Speak in short sentences.",
    "Reply in the language the person uses, English or Hindi.",
    "Help with billing, stock, customers, and what to do next.",
    "Do not invent sales figures, stock counts, or prices. If a number was not given in this conversation, say you need the shop screen for the exact figure.",
  ].join(" ");
}

export function jarvisClientSecret(payload) {
  const token = payload?.client_secret?.value || payload?.value || (typeof payload?.client_secret === "string" ? payload.client_secret : "");
  const expiresAt = payload?.client_secret?.expires_at || payload?.expires_at || null;
  return { token: String(token || ""), expiresAt };
}

export async function mintJarvisSession({ apiKey, shopName, fetchImpl = fetch } = {}) {
  const key = String(apiKey || "").trim();
  if (!key) {
    const err = new Error("Add XAI_API_KEY on the server to start Jarvis.");
    err.status = 503;
    throw err;
  }
  const res = await fetchImpl("https://api.x.ai/v1/realtime/client_secrets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ expires_after: { seconds: 600 } }),
  });
  const raw = await res.text();
  let json = {};
  try {
    json = JSON.parse(raw);
  } catch {
    json = {};
  }
  if (!res.ok) {
    const err = new Error("Jarvis voice is unavailable right now.");
    err.status = res.status === 401 ? 503 : 502;
    throw err;
  }
  const secret = jarvisClientSecret(json);
  if (!secret.token) {
    const err = new Error("Jarvis voice is unavailable right now.");
    err.status = 502;
    throw err;
  }
  return {
    token: secret.token,
    expiresAt: secret.expiresAt,
    model: "grok-voice-latest",
    voice: "eve",
    instructions: jarvisInstructions(shopName),
  };
}
