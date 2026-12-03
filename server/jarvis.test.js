import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { jarvisClientSecret, jarvisInstructions, mintJarvisSession } from "./jarvis.js";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test("Jarvis instructions name the shop and stay in English or Hindi", () => {
  const text = jarvisInstructions("MUSCLE VAULT");
  assert.match(text, /Jarvis/);
  assert.match(text, /MUSCLE VAULT/);
  assert.match(text, /English or Hindi/);
  assert.match(text, /Do not invent/);
});

test("Jarvis session uses a short-lived token and never returns the API key", async () => {
  assert.equal(jarvisClientSecret({ client_secret: { value: "ephemeral", expires_at: 10 } }).token, "ephemeral");
  assert.equal(jarvisClientSecret({ value: "plain" }).token, "plain");
  let seen = null;
  const session = await mintJarvisSession({
    apiKey: "secret-key",
    shopName: "MUSCLE VAULT",
    fetchImpl: async (url, opts) => {
      seen = { url, opts };
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ client_secret: { value: "ephemeral-token", expires_at: 99 } }),
      };
    },
  });
  assert.equal(seen.url, "https://api.x.ai/v1/realtime/client_secrets");
  assert.match(seen.opts.headers.Authorization, /^Bearer secret-key$/);
  assert.equal(session.token, "ephemeral-token");
  assert.equal(session.model, "grok-voice-latest");
  assert.equal(session.voice, "eve");
  assert.equal(JSON.stringify(session).includes("secret-key"), false);
  await assert.rejects(() => mintJarvisSession({ apiKey: "", fetchImpl: async () => { throw new Error("called"); } }), /XAI_API_KEY/);
});

test("Jarvis is a shop module with the voice socket kept off the API key", () => {
  const index = readFileSync(path.join(root, "index.html"), "utf8");
  const app = readFileSync(path.join(root, "js/app.js"), "utf8");
  const client = readFileSync(path.join(root, "js/jarvis.js"), "utf8");
  const node = readFileSync(path.join(root, "server/index.js"), "utf8");
  const php = readFileSync(path.join(root, "pos-jarvis.php"), "utf8");
  const till = readFileSync(path.join(root, "pos-php-till.php"), "utf8");
  assert.match(index, /data-view="jarvis"/);
  assert.match(index, /id="view-jarvis"/);
  assert.match(index, /id="jarvis-voice"/);
  assert.match(index, /js\/jarvis\.js/);
  assert.match(app, /view === "jarvis"/);
  assert.match(client, /wss:\/\/api\.x\.ai\/v1\/realtime\?model=/);
  assert.match(client, /grok-voice-latest/);
  assert.match(client, /xai-client-secret/);
  assert.match(client, /input_audio_buffer\.append/);
  assert.match(client, /speech_started/);
  assert.doesNotMatch(client, /XAI_API_KEY/);
  assert.match(node, /\/api\/jarvis\/session/);
  assert.match(node, /mintJarvisSession/);
  assert.match(php, /client_secrets/);
  assert.match(till, /jarvis\/session/);
  assert.match(till, /"jarvis"/);
  const api = readFileSync(path.join(root, "pos-api.php"), "utf8");
  assert.match(api, /pos_is_jarvis_path/);
});
