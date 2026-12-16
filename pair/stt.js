// Live speech-to-text with speaker labels, behind one small interface so the provider can be swapped.
// Provider now: AssemblyAI streaming v3 (speech_model assemblyai-stt-3-7-realtime, speaker_labels).
//
//   const s = await STT.start({ code, source, maxSpeakers: 2, onTurn, onStatus });
//   ... s.stop();
//
// source: a MediaStream (microphone) or an <audio>/<video> element (a test recording, played aloud).
// onTurn({ order, text, final, speaker, words:[{text,start,end,speaker}], at }) is called for every update
//   of a turn; the latest call for an order replaces the earlier ones. speaker is "A", "B", … or "PENDING".
// onStatus(state, detail): "connecting" | "live" | "closed" | "error".
// Options: gate() -> false sends silence instead of the mic (push-to-talk); the session has level() and endTurn().
window.STT = (() => {
  const WS_URL = "wss://streaming.assemblyai.com/v3/ws";
  const RATE = 16000, CHUNK = 800; // 50 ms of 16 kHz mono

  // Runs on the audio thread: box-filter downsample to 16 kHz, emit 50 ms Int16 chunks.
  const WORKLET = `
class Pcm16 extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / ${RATE}; this.t = 0; this.sum = 0; this.n = 0;
    this.out = new Int16Array(${CHUNK}); this.i = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let k = 0; k < ch.length; k++) {
      this.sum += ch[k]; this.n++; this.t += 1;
      if (this.t >= this.step) {
        this.t -= this.step;
        const v = Math.max(-1, Math.min(1, this.sum / this.n));
        this.sum = 0; this.n = 0;
        this.out[this.i++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        if (this.i === ${CHUNK}) { this.port.postMessage(this.out.buffer, [this.out.buffer]); this.out = new Int16Array(${CHUNK}); this.i = 0; }
      }
    }
    return true;
  }
}
registerProcessor("pcm16", Pcm16);`;

  async function token(code) {
    const r = await fetch(`/api/stt-token?code=${encodeURIComponent(code)}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "token_" + r.status);
    return j.token;
  }

  async function mic(deviceId) {
    return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
  }

  function turnOf(m) {
    const words = (m.words || []).map(w => ({ text: w.text, start: w.start, end: w.end, speaker: w.speaker || "" }));
    return {
      order: m.turn_order, text: m.transcript || "", final: !!(m.end_of_turn && m.turn_is_formatted),
      speaker: m.speaker_label || "PENDING", words, at: performance.now()
    };
  }

  async function start(o) {
    const onTurn = o.onTurn || (() => {}), onStatus = o.onStatus || (() => {});
    onStatus("connecting");
    const tok = o.token || await token(o.code);
    const q = new URLSearchParams({ speech_model: "assemblyai-stt-3-7-realtime", sample_rate: RATE, encoding: "pcm_s16le", speaker_labels: "true", token: tok });
    if (o.maxSpeakers) q.set("max_speakers", o.maxSpeakers);
    const ctx = new AudioContext();
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
    const node = new AudioWorkletNode(ctx, "pcm16");
    const isEl = !(o.source instanceof MediaStream);
    const src = isEl ? ctx.createMediaElementSource(o.source) : ctx.createMediaStreamSource(o.source);
    const mute = ctx.createGain(); mute.gain.value = 0;
    src.connect(node); node.connect(mute); mute.connect(ctx.destination); // keep the worklet pulled
    const an = ctx.createAnalyser(); an.fftSize = 512; src.connect(an);
    const lv = new Float32Array(an.fftSize);
    if (isEl) src.connect(ctx.destination); // hear the recording while it streams

    // Open the socket only after the awaits above, so no message (Begin) can arrive before the handlers exist.
    const ws = new WebSocket(`${o.wsUrl || WS_URL}?${q}`);
    ws.binaryType = "arraybuffer";
    let t0 = 0, closed = false, done;
    const ended = new Promise(r => (done = r));
    const gate = o.gate || null; // push-to-talk: send silence while nobody holds a button
    node.port.onmessage = e => {
      if (ws.readyState !== 1) return;
      if (!t0) t0 = performance.now();
      ws.send(gate && !gate() ? new ArrayBuffer(e.data.byteLength) : e.data);
    };
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === "Begin") onStatus("live", m);
      else if (m.type === "Turn") { const t = turnOf(m); t.audioMs = t0 ? t.at - t0 : 0; onTurn(t); }
      else if (m.type === "Termination") done(m);
      else if (m.type === "Error") onStatus("error", m.error || m.error_code);
    };
    ws.onerror = () => onStatus("error", "socket");
    ws.onclose = e => { finish(); onStatus(e.code === 1000 ? "closed" : "error", e.code === 1000 ? "" : `close_${e.code} ${e.reason || ""}`.trim()); done(null); };
    if (isEl) { ctx.resume(); o.source.play(); }

    function finish() {
      if (closed) return; closed = true;
      try { src.disconnect(); node.disconnect(); } catch {}
      if (!isEl) o.source.getTracks().forEach(t => t.stop()); else o.source.pause();
      ctx.close();
    }
    async function stop() {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: "Terminate" }));
        await Promise.race([ended, new Promise(r => setTimeout(r, 4000))]); // the last turn arrives before Termination
      }
      finish();
      if (ws.readyState <= 1) ws.close();
    }
    // 0..1 loudness of the input right now, for the voice meter.
    function level() { an.getFloatTimeDomainData(lv); let x = 0; for (const v of lv) x += v * v; return Math.min(1, Math.sqrt(x / lv.length) * 6); }
    // End the current turn now (push-to-talk release) instead of waiting for silence.
    function endTurn() { if (ws.readyState === 1) ws.send(JSON.stringify({ type: "ForceEndpoint" })); }
    return { stop, ws, ended, level, endTurn, startedAt: () => t0 };
  }

  return { start, token, mic, RATE };
})();
