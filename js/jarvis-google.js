let jarvisGoogleBound = false;
let jarvisGoogleLive = false;
let jarvisGoogleReady = false;
let jarvisGoogleWs = null;
let jarvisGoogleAudio = null;
let jarvisGoogleStream = null;
let jarvisGoogleCapture = null;
let jarvisGoogleSources = [];
let jarvisGooglePlayAt = 0;
let jarvisGooglePendingText = "";

function jarvisGoogleStyle() {
  if (document.getElementById("jarvis-google-style")) return;
  const style = document.createElement("style");
  style.id = "jarvis-google-style";
  style.textContent = `
    #jarvis-google-form { align-items: end; }
    #jarvis-google-voice { width: 44px; height: 44px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
    #jarvis-google-voice svg { width: 22px; height: 22px; }
    .jarvis-google-bars { display: none; gap: 2px; align-items: end; height: 16px; }
    #jarvis-google-voice.is-live svg { display: none; }
    #jarvis-google-voice.is-live .jarvis-google-bars { display: inline-flex; }
    .jarvis-google-bars i { width: 3px; height: 16px; background: currentColor; border-radius: 2px; transform: scaleY(0.4); transform-origin: center; }
    #jarvis-google-voice.is-live .jarvis-google-bars i { animation: jarvis-google-bar 0.9s ease-in-out infinite; }
    #jarvis-google-voice.is-speaking .jarvis-google-bars i { animation-duration: 0.45s; }
    .jarvis-google-bars i:nth-child(2) { animation-delay: 0.1s; }
    .jarvis-google-bars i:nth-child(3) { animation-delay: 0.2s; }
    .jarvis-google-bars i:nth-child(4) { animation-delay: 0.3s; }
    @keyframes jarvis-google-bar { 50% { transform: scaleY(1); } }
    @media (prefers-reduced-motion: reduce) {
      #jarvis-google-voice.is-live .jarvis-google-bars i { animation: none; transform: scaleY(0.8); }
    }
    #jarvis-google-log { display: grid; gap: 6px; margin: 8px 0 12px; }
    #jarvis-google-log p { margin: 0; }
  `;
  document.head.appendChild(style);
}

function jarvisGoogleStatus(text, phase) {
  const input = $("jarvis-google-input");
  const live = $("jarvis-google-live");
  const button = $("jarvis-google-voice");
  if (input) input.placeholder = text;
  if (live) live.textContent = text;
  if (button) {
    button.classList.toggle("is-live", jarvisGoogleLive);
    button.classList.toggle("is-speaking", phase === "speaking");
    button.setAttribute("aria-label", jarvisGoogleLive ? "Stop Jarvis Google" : "Start Jarvis Google voice");
  }
}

function jarvisGooglePartial(who, text) {
  const host = $("jarvis-google-log");
  if (!host || !text) return;
  let row = host.querySelector(`[data-turn="${who}"]`);
  if (!row) {
    row = document.createElement("p");
    row.dataset.turn = who;
    row.dataset.body = "";
    host.appendChild(row);
  }
  const prev = row.dataset.body || "";
  const next = !prev || text.startsWith(prev) ? text : (prev.startsWith(text) ? prev : prev + text);
  row.dataset.body = next;
  row.textContent = `${who}: ${next}`;
  while (host.children.length > 8) host.firstChild.remove();
}

function jarvisGoogleFinishTurns() {
  document.querySelectorAll("#jarvis-google-log [data-turn]").forEach((row) => {
    delete row.dataset.turn;
  });
}

function jarvisGoogleHint(text, kind) {
  const el = $("jarvis-google-hint");
  if (!el) return;
  el.textContent = text;
  el.className = kind ? `hint ${kind}` : "hint";
}

function jarvisGooglePcm16(samples) {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function jarvisGoogleFromPcm16(b64) {
  const binary = atob(String(b64 || ""));
  const view = new DataView(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) view.setUint8(i, binary.charCodeAt(i));
  const out = new Int16Array(Math.floor(binary.length / 2));
  for (let i = 0; i < out.length; i += 1) out[i] = view.getInt16(i * 2, true);
  return out;
}

function jarvisGoogleResample(input, fromRate, toRate) {
  if (!input.length || fromRate === toRate) return input;
  const length = Math.max(1, Math.floor(input.length * toRate / fromRate));
  const out = new Float32Array(length);
  const ratio = fromRate / toRate;
  for (let i = 0; i < length; i += 1) {
    const pos = i * ratio;
    const left = Math.floor(pos);
    const right = Math.min(left + 1, input.length - 1);
    const mix = pos - left;
    out[i] = input[left] * (1 - mix) + input[right] * mix;
  }
  return out;
}

function jarvisGoogleStopPlayback() {
  jarvisGoogleSources.forEach((source) => {
    try { source.stop(); } catch { /* already ended */ }
  });
  jarvisGoogleSources = [];
  jarvisGooglePlayAt = 0;
}

function jarvisGooglePlay(b64, rate) {
  if (!jarvisGoogleAudio) return;
  const pcm = jarvisGoogleFromPcm16(b64);
  if (!pcm.length) return;
  const floats = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i += 1) floats[i] = pcm[i] / 32768;
  const buffer = jarvisGoogleAudio.createBuffer(1, floats.length, rate || 24000);
  buffer.copyToChannel(floats, 0);
  const source = jarvisGoogleAudio.createBufferSource();
  source.buffer = buffer;
  source.connect(jarvisGoogleAudio.destination);
  const now = jarvisGoogleAudio.currentTime;
  if (jarvisGooglePlayAt < now + 0.15) jarvisGooglePlayAt = now + 0.15;
  source.start(jarvisGooglePlayAt);
  jarvisGooglePlayAt += buffer.duration;
  jarvisGoogleSources.push(source);
  source.onended = () => {
    jarvisGoogleSources = jarvisGoogleSources.filter((item) => item !== source);
  };
}

function jarvisGoogleStop() {
  jarvisGoogleLive = false;
  jarvisGoogleReady = false;
  jarvisGooglePendingText = "";
  jarvisGoogleStopPlayback();
  if (jarvisGoogleStream) {
    jarvisGoogleStream.getTracks().forEach((track) => track.stop());
    jarvisGoogleStream = null;
  }
  if (jarvisGoogleCapture) {
    try { jarvisGoogleCapture.disconnect(); } catch { /* already stopped */ }
    jarvisGoogleCapture = null;
  }
  if (jarvisGoogleWs) {
    try { jarvisGoogleWs.close(); } catch { /* already closed */ }
    jarvisGoogleWs = null;
  }
  if (jarvisGoogleAudio) {
    jarvisGoogleAudio.close().catch(() => {});
    jarvisGoogleAudio = null;
  }
  jarvisGoogleStatus("Ask Jarvis", "");
}

function jarvisGoogleSendText(text) {
  const line = String(text || "").trim();
  if (!line || !jarvisGoogleWs || jarvisGoogleWs.readyState !== WebSocket.OPEN || !jarvisGoogleReady) return;
  jarvisGoogleWs.send(JSON.stringify({
    clientContent: {
      turns: [{ role: "user", parts: [{ text: line }] }],
      turnComplete: true,
    },
  }));
  jarvisGooglePartial("You", line);
  jarvisGoogleFinishTurns();
}

async function jarvisGoogleMessageText(data) {
  if (typeof data === "string") return data;
  if (data && typeof data.text === "function") return data.text();
  return "";
}

function jarvisGoogleOnSetup() {
  jarvisGoogleReady = true;
  jarvisGoogleStatus("Listening…", "listening");
  if (jarvisGooglePendingText) {
    const text = jarvisGooglePendingText;
    jarvisGooglePendingText = "";
    jarvisGoogleSendText(text);
  }
}

async function jarvisGoogleOnMessage(raw) {
  const text = await jarvisGoogleMessageText(raw);
  let msg = {};
  try { msg = JSON.parse(text); } catch { return; }
  if (msg.setupComplete) {
    jarvisGoogleOnSetup();
    return;
  }
  const content = msg.serverContent;
  if (!content) {
    if (msg.error) jarvisGoogleHint(msg.error.message || "Jarvis Google voice hit a problem.", "error");
    return;
  }
  if (content.interrupted) {
    jarvisGoogleStopPlayback();
    jarvisGoogleStatus("Listening…", "listening");
  }
  const parts = content.modelTurn?.parts || [];
  for (const part of parts) {
    const inline = part.inlineData || part.inline_data;
    if (!inline?.data) continue;
    const rate = Number(/rate=(\d+)/.exec(String(inline.mimeType || ""))?.[1] || 24000);
    jarvisGoogleStatus("Speaking…", "speaking");
    jarvisGooglePlay(inline.data, rate);
  }
  const heard = content.inputTranscription?.text || content.interimInputTranscription?.text;
  if (heard) jarvisGooglePartial("You", heard);
  if (content.outputTranscription?.text) jarvisGooglePartial("Jarvis", content.outputTranscription.text);
  if (content.turnComplete) {
    jarvisGoogleFinishTurns();
    jarvisGoogleStatus("Listening…", "listening");
  }
}

async function jarvisGoogleStart() {
  if (jarvisGoogleLive) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof WebSocket !== "function") {
    jarvisGoogleHint("This browser cannot use the microphone.", "error");
    return;
  }
  jarvisGoogleStyle();
  jarvisGoogleStatus("Connecting…", "connecting");
  let session;
  try {
    session = await api("/api/jarvis-google/session", { method: "POST", body: "{}", timeoutMs: 20000 });
  } catch (err) {
    jarvisGoogleStatus("Ask Jarvis", "");
    jarvisGoogleHint(err.message || "Jarvis Google could not start.", "error");
    return;
  }
  if (!session?.token) {
    jarvisGoogleHint("Jarvis Google voice is unavailable right now.", "error");
    return;
  }
  const audio = new AudioContext();
  jarvisGoogleAudio = audio;
  if (audio.state === "suspended") await audio.resume();
  const ws = new WebSocket(
    `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(session.token)}`,
  );
  jarvisGoogleWs = ws;
  jarvisGoogleLive = true;
  ws.addEventListener("open", () => {
    ws.send(JSON.stringify({
      setup: {
        model: session.model || "models/gemini-4-live",
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: session.voice || "Aoede" } } },
        },
        systemInstruction: { parts: [{ text: session.instructions }] },
        inputAudioTranscription: { languageCodes: ["en-IN", "hi-IN"] },
        outputAudioTranscription: {},
      },
    }));
  });
  ws.addEventListener("message", (ev) => { void jarvisGoogleOnMessage(ev.data); });
  ws.addEventListener("close", () => {
    if (jarvisGoogleWs === ws) jarvisGoogleStop();
  });
  ws.addEventListener("error", () => {
    jarvisGoogleHint("Jarvis Google could not keep the voice connection.", "error");
    jarvisGoogleStop();
  });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    jarvisGoogleStream = stream;
    const source = audio.createMediaStreamSource(stream);
    const worklet = `
      class JarvisGoogleCapture extends AudioWorkletProcessor {
        constructor() { super(); this.buf = []; }
        process(inputs) {
          const channel = inputs[0] && inputs[0][0];
          if (!channel) return true;
          for (let i = 0; i < channel.length; i += 1) this.buf.push(channel[i]);
          const chunk = Math.round(sampleRate * 0.1);
          if (this.buf.length >= chunk) {
            this.port.postMessage(this.buf.slice(0, chunk));
            this.buf = this.buf.slice(chunk);
          }
          return true;
        }
      }
      registerProcessor("jarvis-google-capture", JarvisGoogleCapture);
    `;
    const blob = new Blob([worklet], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    await audio.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const node = new AudioWorkletNode(audio, "jarvis-google-capture");
    node.port.onmessage = (event) => {
      if (!jarvisGoogleReady || !jarvisGoogleWs || jarvisGoogleWs.readyState !== WebSocket.OPEN) return;
      const samples = jarvisGoogleResample(event.data, audio.sampleRate, 16000);
      jarvisGoogleWs.send(JSON.stringify({
        realtimeInput: {
          audio: { mimeType: "audio/pcm;rate=16000", data: jarvisGooglePcm16(samples) },
        },
      }));
    };
    const mute = audio.createGain();
    mute.gain.value = 0;
    source.connect(node);
    node.connect(mute);
    mute.connect(audio.destination);
    jarvisGoogleCapture = node;
  } catch (err) {
    jarvisGoogleHint(err?.name === "NotAllowedError" ? "Allow the microphone to talk to Jarvis Google." : "The microphone could not start.", "error");
    jarvisGoogleStop();
  }
}

function bindJarvisGoogleUi() {
  jarvisGoogleStyle();
  if (jarvisGoogleBound) return;
  jarvisGoogleBound = true;
  $("jarvis-google-voice")?.addEventListener("click", () => {
    if (jarvisGoogleLive) jarvisGoogleStop();
    else void jarvisGoogleStart();
  });
  $("jarvis-google-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("jarvis-google-input");
    const text = input?.value || "";
    if (input) input.value = "";
    if (!text.trim()) {
      if (!jarvisGoogleLive) void jarvisGoogleStart();
      return;
    }
    if (jarvisGoogleLive && jarvisGoogleReady) jarvisGoogleSendText(text);
    else {
      jarvisGooglePendingText = text.trim();
      void jarvisGoogleStart();
    }
  });
}
