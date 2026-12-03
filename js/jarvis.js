let jarvisBound = false;
let jarvisLive = false;
let jarvisWs = null;
let jarvisAudio = null;
let jarvisStream = null;
let jarvisCapture = null;
let jarvisSources = [];
let jarvisPlayAt = 0;
let jarvisPendingText = "";

function jarvisStyle() {
  if (document.getElementById("jarvis-style")) return;
  const style = document.createElement("style");
  style.id = "jarvis-style";
  style.textContent = `
    #jarvis-form { align-items: end; }
    #jarvis-voice { width: 44px; height: 44px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
    #jarvis-voice svg { width: 22px; height: 22px; }
    .jarvis-bars { display: none; gap: 2px; align-items: end; height: 16px; }
    #jarvis-voice.is-live svg { display: none; }
    #jarvis-voice.is-live .jarvis-bars { display: inline-flex; }
    .jarvis-bars i { width: 3px; height: 16px; background: currentColor; border-radius: 2px; transform: scaleY(0.4); transform-origin: center; }
    #jarvis-voice.is-live .jarvis-bars i { animation: jarvis-bar 0.9s ease-in-out infinite; }
    #jarvis-voice.is-speaking .jarvis-bars i { animation-duration: 0.45s; }
    .jarvis-bars i:nth-child(2) { animation-delay: 0.1s; }
    .jarvis-bars i:nth-child(3) { animation-delay: 0.2s; }
    .jarvis-bars i:nth-child(4) { animation-delay: 0.3s; }
    @keyframes jarvis-bar { 50% { transform: scaleY(1); } }
    @media (prefers-reduced-motion: reduce) {
      #jarvis-voice.is-live .jarvis-bars i { animation: none; transform: scaleY(0.8); }
    }
    #jarvis-log { display: grid; gap: 6px; margin: 8px 0 12px; }
    #jarvis-log p { margin: 0; }
  `;
  document.head.appendChild(style);
}

function jarvisStatus(text, phase) {
  const input = $("jarvis-input");
  const live = $("jarvis-live");
  const button = $("jarvis-voice");
  if (input) input.placeholder = text;
  if (live) live.textContent = text;
  if (button) {
    button.classList.toggle("is-live", jarvisLive);
    button.classList.toggle("is-speaking", phase === "speaking");
    button.setAttribute("aria-label", jarvisLive ? "Stop Jarvis" : "Start Jarvis voice");
  }
}

function jarvisLine(who, text) {
  const host = $("jarvis-log");
  if (!host || !text) return;
  const row = document.createElement("p");
  row.textContent = `${who}: ${text}`;
  host.appendChild(row);
  while (host.children.length > 8) host.firstChild.remove();
}

function jarvisHint(text, kind) {
  const el = $("jarvis-hint");
  if (!el) return;
  el.textContent = text;
  el.className = kind ? `hint ${kind}` : "hint";
}

function jarvisPcm16(samples) {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function jarvisFromPcm16(b64) {
  const binary = atob(String(b64 || ""));
  const view = new DataView(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) view.setUint8(i, binary.charCodeAt(i));
  const out = new Int16Array(Math.floor(binary.length / 2));
  for (let i = 0; i < out.length; i += 1) out[i] = view.getInt16(i * 2, true);
  return out;
}

function jarvisResample(input, fromRate, toRate) {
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

function jarvisStopPlayback() {
  jarvisSources.forEach((source) => {
    try { source.stop(); } catch { /* already ended */ }
  });
  jarvisSources = [];
  jarvisPlayAt = 0;
}

function jarvisPlay(b64) {
  if (!jarvisAudio) return;
  const pcm = jarvisFromPcm16(b64);
  if (!pcm.length) return;
  const floats = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i += 1) floats[i] = pcm[i] / 32768;
  const buffer = jarvisAudio.createBuffer(1, floats.length, 24000);
  buffer.copyToChannel(floats, 0);
  const source = jarvisAudio.createBufferSource();
  source.buffer = buffer;
  source.connect(jarvisAudio.destination);
  const now = jarvisAudio.currentTime;
  if (jarvisPlayAt < now + 0.15) jarvisPlayAt = now + 0.15;
  source.start(jarvisPlayAt);
  jarvisPlayAt += buffer.duration;
  jarvisSources.push(source);
  source.onended = () => {
    jarvisSources = jarvisSources.filter((item) => item !== source);
  };
}

function jarvisStop() {
  jarvisLive = false;
  jarvisPendingText = "";
  jarvisStopPlayback();
  if (jarvisStream) {
    jarvisStream.getTracks().forEach((track) => track.stop());
    jarvisStream = null;
  }
  if (jarvisCapture) {
    try { jarvisCapture.disconnect(); } catch { /* already stopped */ }
    jarvisCapture = null;
  }
  if (jarvisWs) {
    try { jarvisWs.close(); } catch { /* already closed */ }
    jarvisWs = null;
  }
  if (jarvisAudio) {
    jarvisAudio.close().catch(() => {});
    jarvisAudio = null;
  }
  jarvisStatus("Ask Jarvis", "");
}

function jarvisSendText(text) {
  const line = String(text || "").trim();
  if (!line || !jarvisWs || jarvisWs.readyState !== WebSocket.OPEN) return;
  jarvisWs.send(JSON.stringify({
    type: "conversation.item.create",
    item: { type: "message", role: "user", content: [{ type: "input_text", text: line }] },
  }));
  jarvisWs.send(JSON.stringify({ type: "response.create" }));
  jarvisLine("You", line);
}

async function jarvisStart() {
  if (jarvisLive) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof WebSocket !== "function") {
    jarvisHint("This browser cannot use the microphone.", "error");
    return;
  }
  jarvisStyle();
  jarvisStatus("Connecting…", "connecting");
  let session;
  try {
    session = await api("/api/jarvis/session", { method: "POST", body: "{}", timeoutMs: 20000 });
  } catch (err) {
    jarvisStatus("Ask Jarvis", "");
    jarvisHint(err.message || "Jarvis could not start.", "error");
    return;
  }
  if (!session?.token) {
    jarvisHint("Jarvis voice is unavailable right now.", "error");
    return;
  }
  const audio = new AudioContext();
  jarvisAudio = audio;
  if (audio.state === "suspended") await audio.resume();
  const ws = new WebSocket(
    `wss://api.x.ai/v1/realtime?model=${encodeURIComponent(session.model || "grok-voice-latest")}`,
    [`xai-client-secret.${session.token}`],
  );
  jarvisWs = ws;
  jarvisLive = true;
  const locale = window.POSI18n?.locale?.() === "hi" ? "hi" : "en";
  ws.addEventListener("open", () => {
    ws.send(JSON.stringify({
      type: "session.update",
      session: {
        voice: session.voice || "eve",
        instructions: session.instructions,
        turn_detection: { type: "server_vad" },
        audio: {
          input: {
            format: { type: "audio/pcm", rate: 24000 },
            transcription: { model: "grok-transcribe", language_hint: locale },
          },
          output: { format: { type: "audio/pcm", rate: 24000 } },
        },
      },
    }));
    jarvisStatus("Listening…", "listening");
    if (jarvisPendingText) {
      const text = jarvisPendingText;
      jarvisPendingText = "";
      jarvisSendText(text);
    }
  });
  ws.addEventListener("message", (ev) => {
    let event = {};
    try { event = JSON.parse(String(ev.data)); } catch { return; }
    if (event.type === "input_audio_buffer.speech_started") {
      jarvisStopPlayback();
      jarvisStatus("Listening…", "listening");
    } else if (event.type === "response.output_audio.delta" && event.delta) {
      jarvisStatus("Speaking…", "speaking");
      jarvisPlay(event.delta);
    } else if (event.type === "response.output_audio_transcript.done" && event.transcript) {
      jarvisLine("Jarvis", event.transcript);
    } else if (event.type === "conversation.item.input_audio_transcription.updated" && event.transcript) {
      const host = $("jarvis-log");
      const last = host?.lastElementChild;
      if (last && last.dataset.userTurn === "1") last.textContent = `You: ${event.transcript}`;
      else {
        jarvisLine("You", event.transcript);
        if (host?.lastElementChild) host.lastElementChild.dataset.userTurn = "1";
      }
    } else if (event.type === "response.done") {
      jarvisStatus("Listening…", "listening");
    } else if (event.type === "error") {
      jarvisHint(event.error?.message || "Jarvis voice hit a problem.", "error");
    }
  });
  ws.addEventListener("close", () => {
    if (jarvisWs === ws) jarvisStop();
  });
  ws.addEventListener("error", () => {
    jarvisHint("Jarvis could not keep the voice connection.", "error");
    jarvisStop();
  });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    jarvisStream = stream;
    const source = audio.createMediaStreamSource(stream);
    const worklet = `
      class JarvisCapture extends AudioWorkletProcessor {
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
      registerProcessor("jarvis-capture", JarvisCapture);
    `;
    const blob = new Blob([worklet], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    await audio.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
        const node = new AudioWorkletNode(audio, "jarvis-capture");
        node.port.onmessage = (event) => {
          if (!jarvisWs || jarvisWs.readyState !== WebSocket.OPEN) return;
          const samples = jarvisResample(event.data, audio.sampleRate, 24000);
          jarvisWs.send(JSON.stringify({ type: "input_audio_buffer.append", audio: jarvisPcm16(samples) }));
        };
        const mute = audio.createGain();
        mute.gain.value = 0;
        source.connect(node);
        node.connect(mute);
        mute.connect(audio.destination);
        jarvisCapture = node;
  } catch (err) {
    jarvisHint(err?.name === "NotAllowedError" ? "Allow the microphone to talk to Jarvis." : "The microphone could not start.", "error");
    jarvisStop();
  }
}

function bindJarvisUi() {
  jarvisStyle();
  if (jarvisBound) return;
  jarvisBound = true;
  $("jarvis-voice")?.addEventListener("click", () => {
    if (jarvisLive) jarvisStop();
    else void jarvisStart();
  });
  $("jarvis-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("jarvis-input");
    const text = input?.value || "";
    if (input) input.value = "";
    if (!text.trim()) {
      if (!jarvisLive) void jarvisStart();
      return;
    }
    if (jarvisLive && jarvisWs?.readyState === WebSocket.OPEN) jarvisSendText(text);
    else {
      jarvisPendingText = text.trim();
      void jarvisStart();
    }
  });
}
