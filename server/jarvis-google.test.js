import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { jarvisGoogleInstructions, jarvisGoogleToken, mintJarvisGoogleSession } from "./jarvis-google.js";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test("Jarvis Google instructions name the shop", () => {
  const text = jarvisGoogleInstructions("MUSCLE VAULT");
  assert.match(text, /Jarvis/);
  assert.match(text, /MUSCLE VAULT/);
  assert.match(text, /English or Hindi/);
});

test("Jarvis Google mints a short-lived token and never returns the API key", async () => {
  assert.equal(jarvisGoogleToken({ name: "auth_tokens/abc" }).token, "auth_tokens/abc");
  let seen = null;
  const session = await mintJarvisGoogleSession({
    apiKey: "google-secret",
    shopName: "MUSCLE VAULT",
    now: () => Date.parse("2026-12-03T16:00:00Z"),
    fetchImpl: async (url, opts) => {
      seen = { url, opts };
      return { ok: true, status: 200, text: async () => JSON.stringify({ name: "auth_tokens/ephemeral" }) };
    },
  });
  assert.equal(seen.url, "https://generativelanguage.googleapis.com/v1beta/auth_tokens");
  assert.equal(seen.opts.headers["x-goog-api-key"], "google-secret");
  assert.equal(session.token, "auth_tokens/ephemeral");
  assert.equal(session.model, "models/gemini-4-live");
  assert.equal(session.voice, "Aoede");
  assert.equal(JSON.stringify(session).includes("google-secret"), false);
  await assert.rejects(() => mintJarvisGoogleSession({ apiKey: "", fetchImpl: async () => { throw new Error("called"); } }), /GEMINI_API_KEY/);
});

test("Jarvis Google is a second shop voice module and the Google key stays off the page", () => {
  const index = readFileSync(path.join(root, "index.html"), "utf8");
  const app = readFileSync(path.join(root, "js/app.js"), "utf8");
  const client = readFileSync(path.join(root, "js/jarvis-google.js"), "utf8");
  const node = readFileSync(path.join(root, "server/index.js"), "utf8");
  const php = readFileSync(path.join(root, "pos-jarvis-google.php"), "utf8");
  const till = readFileSync(path.join(root, "pos-php-till.php"), "utf8");
  const api = readFileSync(path.join(root, "pos-api.php"), "utf8");
  assert.doesNotMatch(index, /data-view="jarvis"/);
  assert.doesNotMatch(index, /js\/jarvis\.js/);
  assert.match(index, /data-view="jarvis-google"/);
  assert.match(index, /id="view-jarvis-google"/);
  assert.match(index, /js\/jarvis-google\.js/);
  assert.match(app, /jarvis-google/);
  assert.match(client, /BidiGenerateContentConstrained/);
  assert.match(client, /access_token/);
  assert.match(client, /audio\/pcm;rate=16000/);
  assert.match(client, /setupComplete/);
  assert.doesNotMatch(client, /GEMINI_API_KEY/);
  assert.doesNotMatch(client, /AQ\./);
  assert.doesNotMatch(php, /AQ\./);
  assert.match(node, /\/api\/jarvis-google\/session/);
  assert.match(php, /auth_tokens/);
  assert.match(till, /jarvis-google\/session/);
  assert.match(till, /"jarvis-google"/);
  assert.match(api, /pos_is_jarvis_google_path/);
});
