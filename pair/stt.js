// Live speech-to-text with speaker labels, behind one small interface so the provider can be swapped.
// Provider now: AssemblyAI streaming v3 (speech_model assemblyai-stt-3-7-realtime, speaker_labels).
//
//   const s = await STT.start({ code, source, maxSpeakers: 2, onTurn, onStatus });
//   ... s.stop();
//
// source: a MediaStream (microphone) or an <audio>/<video> element (a test recording, played aloud).
// onTurn({ order, text, final, speaker, words:[{text,start,end,speaker}], at }) is called for every update
//   of a turn; the latest call for an order replaces the earlier ones. speaker is "A", "B", … or "PENDING".
// onStatus(state, detail): "connecting" | "live" | "reconnecting" | "error" ("error" only after reconnects failed).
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
    // Measured with api/noise_bench (classroom talk mixed in, real AssemblyAI): noise suppression on was a
    // little better on words and speaker labels than off; automatic gain added nothing and was a little worse
    // on words, so it stays off. Echo cancellation keeps the laptop's own announcements out of the mic.
    return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
  }

  function turnOf(m) {
    const words = (m.words || []).map(w => ({ text: w.text, start: w.start, end: w.end, speaker: w.speaker || "", fin: !!w.word_is_final }));
    return {
      order: m.turn_order, text: m.transcript || "", final: !!(m.end_of_turn && m.turn_is_formatted),
      speaker: m.speaker_label || "PENDING", words, at: performance.now()
    };
  }

  // In a noisy classroom the service hears speech all the time, so a turn may never end: one "turn" can
  // run for a whole minute and hold both players. So each turn is cut into pieces as its words become
  // final: a new piece starts where the speaker label of the words changes or after a 1.2 s gap, and a
  // piece is handed on as final once something follows it (or 1.5 s pass after its last word).
  // A quiet room gives the same result as before: one piece per turn, final at the end of the turn.
  // Each piece has its own order (turn * 100 + n) and the speaker most of its words have.
  const GAP = 1200, HOLD = 1500;
  function splitter(emit) {
    const open = new Map(); // turn order -> { cursor: end ms of the last word handed on, k: pieces so far }
    const who = ws => {
      const n = {}; for (const w of ws) if (w.speaker && w.speaker !== "PENDING") n[w.speaker] = (n[w.speaker] || 0) + 1;
      return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || "";
    };
    const runs = ws => {
      const out = []; let cur = [], spk = "";
      for (const w of ws) {
        const s = w.speaker && w.speaker !== "PENDING" ? w.speaker : "";
        const prev = cur[cur.length - 1];
        if (cur.length && ((s && spk && s !== spk) || w.start - prev.end > GAP)) { out.push(cur); cur = []; spk = ""; }
        cur.push(w); if (s && !spk) spk = s;
      }
      if (cur.length) out.push(cur);
      return out;
    };
    return (t, nowMs) => {
      const st = open.get(t.order) || { cursor: -1, k: 0 };
      open.set(t.order, st);
      const rest = t.words.length ? t.words.filter(w => w.start > st.cursor) : [];
      const send = (ws, final, text) => {
        const piece = { ...t, order: t.order * 100 + st.k, final, words: ws, speaker: who(ws) || t.speaker,
          text: text != null ? text : ws.map(w => w.text).join(" ") };
        if (final) { st.k++; st.cursor = ws[ws.length - 1].end; }
        emit(piece);
      };
      if (t.final) {
        open.delete(t.order);
        if (!t.words.length) { if (!st.k) emit({ ...t, order: t.order * 100 }); return; }
        const rs = runs(rest);
        // nothing was handed on early: keep the service's formatted text when it is one piece
        if (!st.k && rs.length === 1) return send(rs[0], true, t.text);
        rs.forEach(r => send(r, true));
        return;
      }
      let n = 0; while (n < rest.length && rest[n].fin) n++;
      const done = runs(rest.slice(0, n));
      done.forEach((r, i) => {
        const last = r[r.length - 1], spk = who(r);
        // the last final piece waits: the same voice may still be in the middle of its sentence
        const other = rest.slice(n).some(w => w.speaker && w.speaker !== "PENDING" && spk && w.speaker !== spk);
        if (i < done.length - 1 || other || nowMs - last.end > HOLD) send(r, true);
      });
      const left = t.words.filter(w => w.start > st.cursor);
      if (left.length) send(left, false);
    };
  }

  async function start(o) {
    const split = splitter(o.onTurn || (() => {}));
    const onTurn = (t) => split(t, t.audioMs), onStatus = o.onStatus || (() => {});
    onStatus("connecting");
    const tok = o.token || await token(o.code);
    const q = new URLSearchParams({ speech_model: "assemblyai-stt-3-7-realtime", sample_rate: RATE, encoding: "pcm_s16le", speaker_labels: "true" });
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

    // The socket can drop in the middle of a game (session time limit, network blip, server error).
    // Then a fresh token opens a new socket on the same microphone, up to RETRIES times in a row.
    // Only when that fails does the caller get "error". A new socket restarts turn_order and speaker labels,
    // so each turn carries `session` (0, 1, 2…) and `order` is made unique across sessions.
    let ws = null, gen = -1, t0 = 0, s0 = 0, closed = false, stopping = false, done, lastErr = "";
    const ended = new Promise(r => (done = r));
    const gate = o.gate || null; // push-to-talk: send silence while nobody holds a button
    node.port.onmessage = e => {
      if (!ws || ws.readyState !== 1) return;
      if (!t0) t0 = performance.now();
      if (!s0) s0 = performance.now(); // word times count from the start of each socket's audio
      ws.send(gate && !gate() ? new ArrayBuffer(e.data.byteLength) : e.data);
    };
    function open(tk) {
      q.set("token", tk); gen++; s0 = 0;
      // Open the socket only after the awaits above, so no message (Begin) can arrive before the handlers exist.
      const sock = new WebSocket(`${o.wsUrl || WS_URL}?${q}`), g = gen;
      sock.binaryType = "arraybuffer";
      sock.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.type === "Begin") { tries = 0; onStatus("live", m); }
        else if (m.type === "Turn") { const t = turnOf(m); t.session = g; t.order = g * 1e4 + (t.order || 0); t.audioMs = s0 ? t.at - s0 : 0; onTurn(t); }
        else if (m.type === "Termination") { if (stopping) done(m); }
        else if (m.type === "Error") lastErr = String(m.error || m.error_code || "");
      };
      sock.onerror = () => { lastErr = lastErr || "socket"; };
      sock.onclose = e => {
        if (sock !== ws) return;
        if (stopping || closed) { finish(); done(null); return; }
        const why = `close_${e.code} ${lastErr || e.reason || ""}`.trim(); lastErr = "";
        if (o.token || tries >= RETRIES) { finish(); onStatus("error", why); done(null); return; }
        tries++; onStatus("reconnecting", why);
        setTimeout(async () => {
          if (stopping || closed) return;
          try { ws = open(await token(o.code)); } catch (err) { if (sock === ws) sock.onclose({ code: 4000, reason: String(err && err.message || err) }); }
        }, 800 * tries);
      };
      return sock;
    }
    let tries = 0;
    const RETRIES = o.retries == null ? 3 : o.retries;
    ws = open(tok);
    if (isEl) { ctx.resume(); o.source.play(); }

    function finish() {
      if (closed) return; closed = true;
      try { src.disconnect(); node.disconnect(); } catch {}
      if (!isEl) o.source.getTracks().forEach(t => t.stop()); else o.source.pause();
      ctx.close();
    }
    async function stop() {
      stopping = true;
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
    return { stop, get ws() { return ws; }, ended, level, endTurn, startedAt: () => t0 };
  }

  return { start, token, mic, RATE };
})();
