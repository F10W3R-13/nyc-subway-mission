// Pair game: one device listens to two students and moves them across the map as they agree on a route.
// URL options: ?demo=1 (scripted talk, no microphone) &auto=1 (skip the join screen)
//              ?mode=ptt (push-to-talk by default) ?max=2 (speaker cap) ?ws=ws://… (test server)
(() => {
  const Q = new URLSearchParams(location.search);
  const M = window.MISSIONS[Q.get("m") || "empire"];
  const DEMO = Q.has("demo"), WS = Q.get("ws"), MAX = +(Q.get("max") || 2);
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const now = () => performance.now();
  const store = {
    get: k => { try { return localStorage.getItem(k) || ""; } catch { return ""; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }
  };

  const names = { A: "A", B: "B" };
  const G = {
    phase: "join",           // join | register | play | arrive | result
    mode: Q.get("mode") === "ptt" ? "ptt" : "voice",
    map: {},                 // AssemblyAI speaker label -> "A" | "B"
    turns: new Map(),        // turn order -> {order, text, final, label, who, fixed}
    handled: new Set(),
    held: null, lastHeld: null,
    outsiders: 0, regStep: "A", regLabelA: null, regFails: 0,
    score: 0, left: M.seconds, lastTalk: 0, nudgeUntil: 0, nudgedAt: 0,
    session: null, director: window.RuleDirector(M),
    pin: { ...M.stations[M.start] }, fakeLevel: 0, last: null
  };

  // ---------- layout ----------
  function fit() {
    const s = Math.min(innerWidth / 1440, innerHeight / 920);
    $("stage").style.transform = `translate(-50%,-50%) scale(${s})`;
  }
  addEventListener("resize", fit); fit();

  // ---------- map ----------
  const PIN_A = `<path d="M0 22 L-9 8 A16 16 0 1 1 9 8Z" fill="#ff6b4a"/><circle cx="0" cy="-3" r="11" fill="#ffe0cc"/><path d="M-11 -5 Q0 -20 11 -5 Q6 -10 0 -10 Q-6 -10 -11 -5Z" fill="#3b2a20"/><circle cx="-4" cy="-3" r="1.6" fill="#1d2433"/><circle cx="4" cy="-3" r="1.6" fill="#1d2433"/><path d="M-3 3 Q0 5 3 3" stroke="#1d2433" stroke-width="1.4" fill="none"/>`;
  const PIN_B = `<path d="M0 22 L-9 8 A16 16 0 1 1 9 8Z" fill="#3d8bfd"/><circle cx="0" cy="-3" r="11" fill="#f6d2b8"/><path d="M-11 -6 L11 -6 L11 -10 Q0 -18 -11 -10Z" fill="#1d2433"/><circle cx="-4" cy="-2" r="1.6" fill="#1d2433"/><circle cx="4" cy="-2" r="1.6" fill="#1d2433"/><path d="M-3 4 Q0 6 3 4" stroke="#1d2433" stroke-width="1.4" fill="none"/>`;
  const bubble = (x, flip, color) => `<g class="bub" id="bub${color === "#ff6b4a" ? "A" : "B"}" transform="translate(${x} -154)"><rect width="72" height="40" rx="20" fill="#fff"/><path d="${flip ? "M16 34 L-10 52 L26 38Z" : "M56 34 L82 52 L46 38Z"}" fill="#fff"/><g fill="${color}"><circle cx="21" cy="20" r="5"/><circle cx="36" cy="20" r="5"/><circle cx="51" cy="20" r="5"/></g></g>`;

  function drawMap() {
    const S = M.stations, T = M.target;
    let h = `<defs><pattern id="blocks" width="72" height="50" patternUnits="userSpaceOnUse"><rect x="5" y="5" width="62" height="40" rx="9" fill="#efe9dc"/></pattern>
      <filter id="sh" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-opacity=".22"/></filter></defs>
      <rect width="1440" height="920" fill="#f7f3ea"/><rect width="1440" height="920" fill="url(#blocks)"/>
      <path d="M-10 860 C300 800 600 900 900 850 S1300 800 1450 840 L1450 930 L-10 930Z" fill="#b9dcf0"/><g fill="none" stroke-linecap="round">`;
    for (const k of M.walks) {
      const a = S[k], d = Math.hypot(T.x - a.x, T.y - a.y), r = 60 / d;
      h += `<path d="M${a.x} ${a.y} L${T.x - (T.x - a.x) * r} ${T.y - (T.y - a.y) * r}" stroke="#b7bccb" stroke-width="7" stroke-dasharray="2 14"/>`;
    }
    for (const l of M.lines) h += `<path class="line" id="ln-${l.id}" d="${l.path.map((k, i) => (i ? "L" : "M") + S[k].x + " " + S[k].y).join(" ")}" stroke="${l.color}" stroke-width="22"/>`;
    h += `<path id="route" d=""/></g><g font-weight="900" font-size="20" text-anchor="middle" filter="url(#sh)">`;
    for (const l of M.lines) h += `<circle cx="${l.badge[0]}" cy="${l.badge[1]}" r="21" fill="${l.color}" stroke="#fff" stroke-width="4"/><text x="${l.badge[0]}" y="${l.badge[1] + 7}" fill="${l.ink}">${l.id}</text>`;
    h += `</g>`;
    for (const [k, s] of Object.entries(S)) {
      const start = k === M.start;
      h += `<g class="st" id="st-${k}">${start ? `<circle cx="${s.x}" cy="${s.y}" r="54" fill="none" stroke="#141a2e" stroke-width="2.5" opacity=".2"/>` : ""}
        <circle class="c" cx="${s.x}" cy="${s.y}" r="${start ? 34 : 28}" fill="#fff" stroke="#141a2e" stroke-width="7" filter="url(#sh)"/>
        <path class="x" d="M${s.x - 11} ${s.y - 11} L${s.x + 11} ${s.y + 11} M${s.x + 11} ${s.y - 11} L${s.x - 11} ${s.y + 11}" stroke="#fff" stroke-width="6.5" stroke-linecap="round"/>
        <g class="x" transform="translate(${s.x + 42} ${s.y + 26})"><rect width="52" height="15" fill="#ffb300" stroke="#1d2433" stroke-width="2"/><path d="M6 0 L17 15 M22 0 L33 15 M38 0 L49 15" stroke="#1d2433" stroke-width="4.5"/><rect x="5" y="15" width="4" height="13" fill="#1d2433"/><rect x="43" y="15" width="4" height="13" fill="#1d2433"/></g></g>`;
    }
    h += `<g font-size="21" font-weight="800" fill="#1d2433" style="paint-order:stroke;stroke:#f7f3ea;stroke-width:7px;stroke-linejoin:round">`;
    for (const [k, s] of Object.entries(S)) h += `<text class="lbl" id="lb-${k}" x="${s.label[0]}" y="${s.label[1]}" text-anchor="${s.label[2]}">${esc(s.name)}</text>`;
    h += `</g><circle cx="${T.x}" cy="${T.y}" r="66" fill="#fccc0a" opacity=".25"/>
      <g transform="translate(${T.x} ${T.y})" filter="url(#sh)"><circle r="48" fill="#fff" stroke="#fccc0a" stroke-width="7"/>
      <path d="M-1.7 -34 L1.7 -34 L1.7 -22 L6 -22 L6 -10 L10 -10 L10 4 L15 4 L15 30 L-15 30 L-15 4 L-10 4 L-10 -10 L-6 -10 L-6 -22 L-1.7 -22Z" fill="#141a2e"/></g>
      <g transform="translate(${T.x + 42} ${T.y - 38})"><path d="M0 0 V-40" stroke="#141a2e" stroke-width="3.5"/><path d="M0 -40 L26 -32 L0 -24Z" fill="#ff5a3c"/></g>
      <g id="pins" filter="url(#sh)"><g transform="translate(-24 -90) scale(1.6)">${PIN_A}</g><g transform="translate(28 -95) scale(1.6)">${PIN_B}</g></g>
      <g id="bubs">${bubble(-130, false, "#ff6b4a")}${bubble(62, true, "#3d8bfd")}</g>`;
    $("map").innerHTML = h;
    placePins();
  }
  function placePins() {
    const t = `translate(${G.pin.x} ${G.pin.y})`;
    $("pins").setAttribute("transform", t); $("bubs").setAttribute("transform", t);
  }
  function travel(points, speed = 0.32) { // px per ms
    return new Promise(done => {
      const pts = [{ ...G.pin }, ...points];
      const segs = []; let total = 0;
      for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); segs.push(d); total += d; }
      const t0 = now();
      (function frame() {
        let left = Math.min(total, (now() - t0) * speed), i = 0;
        while (i < segs.length - 1 && left > segs[i]) left -= segs[i++];
        const a = pts[i], b = pts[i + 1] || a, f = segs[i] ? Math.min(1, left / segs[i]) : 1;
        G.pin = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }; placePins();
        if ((now() - t0) * speed < total) requestAnimationFrame(frame); else done();
      })();
    });
  }
  const stop = k => M.stations[k];
  function showRoute(r) {
    const el = $("route");
    if (!r) return el.classList.remove("on");
    el.setAttribute("d", M.routes[r].stops.map((k, i) => (i ? "L" : "M") + stop(k).x + " " + stop(k).y).join(" "));
    el.classList.add("on");
  }

  // ---------- HUD ----------
  function renderSteps() {
    const n = G.director.state.step, ev = G.director.state.event;
    $("steps").innerHTML = M.steps.map((s, i) => {
      const cls = i < n ? "d" : i === n ? "n" : "t";
      const inner = i < n ? `<svg width="14" height="14" viewBox="0 0 24 24"><path d="M4 12l5 5L20 6" stroke="#fff" stroke-width="4" fill="none"/></svg>` : i === n && ev && i === 2 ? "!" : i + 1;
      return (i ? `<div class="seg ${i <= n ? "d" : ""}"></div>` : "") + `<div class="dot ${cls}" title="${esc(s.hint)}">${inner}</div>`;
    }).join("");
  }
  function renderClock() {
    const l = Math.max(0, G.left);
    $("timer").textContent = `${Math.floor(l / 60)}:${String(l % 60).padStart(2, "0")}`;
    $("ring").setAttribute("stroke-dashoffset", 88 * (1 - l / M.seconds));
    $("ring").setAttribute("stroke", l <= 30 ? "#ff5a3c" : "#3dd68c");
    $("timerPill").classList.toggle("low", l <= 30);
  }
  function addScore(n) {
    G.score += n; const el = $("score"); el.textContent = G.score;
    el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump");
  }
  function renderHint() {
    const h = $("hint"), s = G.director.state;
    if (now() < G.nudgeUntil) return;
    h.classList.remove("nudge");
    $("hintLabel").textContent = "💡 TRY SAYING";
    $("hintText").textContent = `"${s.done ? "Let's go!" : M.steps[Math.min(s.step, M.steps.length - 1)].hint}"`;
  }
  function nudge(who) {
    G.nudgeUntil = now() + 9000; G.nudgedAt = now();
    const h = $("hint"); h.classList.add("nudge");
    $("hintLabel").textContent = "🙋 YOUR TURN";
    $("hintText").textContent = M.nudge(names[who]);
    setTimeout(renderHint, 9100);
  }
  let toastTimer;
  function toast(text, action, onAction, ms = 3500) {
    $("toast").innerHTML = `<span>${esc(text)}</span>` + (action ? `<button id="toastAct">${esc(action)}</button>` : "");
    if (action) $("toastAct").onclick = () => { $("toast").classList.remove("on"); onAction(); };
    $("toast").classList.add("on"); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("on"), ms);
  }
  function popup({ title, quote, ask, icon = "!", good = false, ok = "OK" }) {
    $("pop").classList.toggle("good", good);
    $("popIcon").textContent = icon; $("popTitle").innerHTML = esc(title).replace(/! /, "!<br>").replace(/ is /, "<br>is ");
    $("popQuote").innerHTML = quote ? `You said: <b>"${esc(quote)}"</b>` : "";
    $("popAsk").textContent = ask || ""; $("popOk").textContent = ok;
    $("pop").classList.add("on");
  }
  const hidePopup = () => $("pop").classList.remove("on");
  $("popOk").onclick = hidePopup;

  // ---------- speakers ----------
  function labelOf(t) {
    if (t.speaker && t.speaker !== "PENDING") return t.speaker;
    const c = {}; for (const w of t.words || []) if (w.speaker && w.speaker !== "PENDING") c[w.speaker] = (c[w.speaker] || 0) + 1;
    const best = Object.keys(c).sort((a, b) => c[b] - c[a])[0];
    return best || null;
  }
  function whoOf(label, final) {
    if (G.mode === "ptt") return G.held || G.lastHeld;
    if (!label) return null;
    if (G.map[label]) return G.map[label];
    const used = Object.values(G.map);
    if (final && used.length < 2) { const w = used.includes("A") ? "B" : "A"; G.map[label] = w; return w; }
    return final ? "X" : null; // X = someone else in the room
  }
  const tagHtml = who => who === "A" || who === "B" ? who : who === "X" ? "–" : "?";
  const tagCls = who => who === "A" || who === "B" ? who : "Q";

  // ---------- turns ----------
  function onTurn(t) {
    if (t.text) G.lastTalk = now();
    const label = labelOf(t);
    if (G.phase === "register") return regTurn(t, label);
    if (G.phase !== "play") return;
    const rec = G.turns.get(t.order) || { order: t.order, fixed: false };
    rec.text = t.text; rec.final = t.final; rec.label = label;
    if (!rec.fixed) rec.who = whoOf(label, t.final);
    G.turns.set(t.order, rec); G.last = rec;
    showSub(rec);
    if (!t.final || G.handled.has(t.order) || !t.text.trim()) return;
    G.handled.add(t.order);
    renderChat();
    if (rec.who === "X") {
      if (++G.outsiders >= 3 && G.mode !== "ptt") { G.outsiders = 0; toast("주변 목소리가 많이 들려요", "누르고 말하기로", () => setMode("ptt"), 8000); }
      return;
    }
    G.outsiders = 0;
    for (const a of G.director.onTurn({ text: rec.text, who: rec.who === "A" || rec.who === "B" ? rec.who : null })) act(a);
    renderHint(); checkBalance();
  }
  function showSub(rec) {
    const tag = $("subTag"); tag.className = "tag " + tagCls(rec.who); tag.textContent = tagHtml(rec.who);
    $("subText").innerHTML = `<span class="${rec.final ? "" : "partial"}">${rec.final ? `"${esc(rec.text)}"` : esc(rec.text) + "…"}</span>`;
    for (const w of ["A", "B"]) $("bub" + w).classList.toggle("on", !rec.final && rec.who === w);
    if (rec.final) setTimeout(() => { if (G.last === rec) for (const w of ["A", "B"]) $("bub" + w).classList.remove("on"); }, 50);
  }
  function flip(rec) {
    rec.who = rec.who === "A" ? "B" : "A"; rec.fixed = true;
    if (G.last === rec) showSub(rec);
    renderChat();
  }
  $("subTag").onclick = () => G.last && flip(G.last);
  function finals() { return [...G.turns.values()].filter(r => r.final && r.text.trim()).sort((a, b) => a.order - b.order); }
  function renderChat() {
    $("chatList").innerHTML = finals().map(r => `<div class="row ${r.who === "X" ? "out" : ""}"><button class="tag ${tagCls(r.who)}" data-o="${r.order}">${tagHtml(r.who)}</button><div><small style="color:#9aa3b5;font-weight:800">${esc(r.who === "A" || r.who === "B" ? names[r.who] : r.who === "X" ? "다른 사람" : "누군지 모름")}</small><br>${esc(r.text)}</div></div>`).join("") || `<p style="color:#9aa3b5">아직 대화가 없어요.</p>`;
    const l = $("chatList"); l.scrollTop = l.scrollHeight;
  }
  $("chatList").onclick = e => { const b = e.target.closest("[data-o]"); if (b) flip(G.turns.get(+b.dataset.o)); };
  $("chatBtn").onclick = () => { renderChat(); $("chat").classList.add("on"); };
  $("chatClose").onclick = () => $("chat").classList.remove("on");
  $("swapBtn").onclick = () => {
    for (const k in G.map) G.map[k] = G.map[k] === "A" ? "B" : G.map[k] === "B" ? "A" : G.map[k];
    for (const r of G.turns.values()) if (r.who === "A" || r.who === "B") r.who = r.who === "A" ? "B" : "A";
    if (G.last) showSub(G.last); renderChat(); toast("A와 B를 서로 바꿨어요");
  };
  $("modeBtn").onclick = () => setMode(G.mode === "ptt" ? "voice" : "ptt");

  function talkShare() {
    const w = { A: 0, B: 0 };
    for (const r of finals()) if (w[r.who] !== undefined) w[r.who] += r.text.split(/\s+/).filter(Boolean).length;
    return w;
  }
  function checkBalance() {
    const w = talkShare(), tot = w.A + w.B, n = finals().filter(r => r.who === "A" || r.who === "B").length;
    if (n < 4 || tot < 12 || now() - G.nudgedAt < 25000 || G.director.state.done) return;
    const low = w.A < w.B ? "A" : "B";
    if (w[low] / tot < 0.3) nudge(low);
  }

  // ---------- director actions ----------
  async function act(a) {
    if (a.type === "step") { addScore(40); renderSteps(); }
    else if (a.type === "event") {
      const b = a.event.blocks, first = M.routes[a.route].stops;
      const s0 = stop(first[0]), s1 = stop(first[1]);
      showRoute(a.route);
      await travel([{ x: s0.x + (s1.x - s0.x) * 0.38, y: s0.y + (s1.y - s0.y) * 0.38 }]);
      showRoute(null);
      if (b.line) $("ln-" + b.line).classList.add("blocked");
      if (b.station) { $("st-" + b.station).classList.add("closed"); $("lb-" + b.station).classList.add("closed"); }
      await travel([{ ...stop(M.start) }], 0.5);
      popup({ title: a.event.title, quote: a.quote, ask: a.event.ask });
      renderSteps();
    } else if (a.type === "route") {
      hidePopup(); showRoute(a.route);
      toast(`New plan: ${M.routes[a.route].name}`);
    } else if (a.type === "blocked") {
      toast("That way is closed! Try another way.");
    } else if (a.type === "arrive") {
      G.phase = "arrive"; hidePopup();
      const route = M.routes[a.route].stops.map(stop);
      popup({ title: "Let's go!", icon: "🚇", good: true, ask: "Good teamwork!", ok: "👍" });
      setTimeout(hidePopup, 1600);
      await travel(route.slice(1));
      const T = M.target, last = route[route.length - 1];
      await travel([{ x: T.x + (last.x - T.x) * 0.15, y: T.y - 6 }], 0.22);
      finish(true);
    }
  }

  // ---------- clock / loops ----------
  let clock;
  function startPlay() {
    G.phase = "play"; G.lastTalk = now();
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("on"));
    renderSteps(); renderClock(); renderHint();
    clock = setInterval(() => {
      if (G.phase !== "play") return;
      G.left--; renderClock();
      if (G.left <= 0) return finish(false);
      const quiet = now() - G.lastTalk > 20000;
      $("hint").classList.toggle("pulse", quiet);
      if (quiet && now() - G.lastTalk < 21000) toast("Try saying the purple card! 👉");
    }, 1000);
    if (DEMO) runDemo();
  }
  const bars = [...document.querySelectorAll("#wave i")], shape = [0.35, 0.7, 1, 0.5, 0.85, 0.4];
  (function meter() {
    const lv = DEMO ? G.fakeLevel : G.session ? G.session.level() : 0;
    bars.forEach((b, i) => (b.style.height = 4 + Math.round(24 * lv * shape[i] * (0.7 + 0.3 * Math.random())) + "px"));
    if (G.phase === "register") $("regMeter").style.width = Math.round(lv * 100) + "%";
    const live = G.last && !G.last.final ? G.last.who : null;
    for (const w of ["A", "B"]) $("vc" + w).classList.toggle("on", G.mode === "ptt" ? G.held === w : live === w);
    requestAnimationFrame(meter);
  })();

  // ---------- push-to-talk ----------
  function setMode(m) {
    G.mode = m;
    $("voices").classList.toggle("ptt", m === "ptt");
    $("modeBtn").textContent = m === "ptt" ? "목소리 모드" : "버튼 모드";
    $("nmA").textContent = m === "ptt" ? "누르고 말하기" : names.A;
    $("nmB").textContent = m === "ptt" ? "누르고 말하기" : names.B;
    if (m === "ptt" && G.phase === "register") startPlay();
  }
  for (const w of ["A", "B"]) {
    const el = $("vc" + w);
    el.addEventListener("pointerdown", e => { if (G.mode !== "ptt") return; e.preventDefault(); el.setPointerCapture(e.pointerId); G.held = w; G.lastHeld = w; });
    const up = () => { if (G.held !== w) return; G.held = null; G.session && G.session.endTurn(); };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("contextmenu", e => e.preventDefault());
  }

  // ---------- voice registration ----------
  function renderReg(msg) {
    $("sayA").textContent = `"Hi, I'm ${names.A}."`; $("sayB").textContent = `"Hi, I'm ${names.B}."`;
    for (const w of ["A", "B"]) {
      const done = w === "A" ? G.regStep === "B" || G.regStep === "done" : G.regStep === "done";
      $("reg" + w).className = "reg " + (done ? "ok" : G.regStep === w ? "now" : "");
      $("st" + w).textContent = done ? "✓ 등록됐어요" : G.regStep === w ? `${names[w]} 차례예요` : "";
    }
    if (msg !== undefined) $("regLive").textContent = msg;
  }
  function regTurn(t, label) {
    if (!t.final) { $("regLive").textContent = t.text ? `"${t.text}…"` : ""; return; }
    if (!t.text.trim()) return;
    if (!label) return renderReg("조금 더 길게 말해 주세요.");
    if (G.regStep === "A") { G.map = { [label]: "A" }; G.regLabelA = label; G.regStep = "B"; return renderReg(`"${t.text}" ✓`); }
    if (G.regStep === "B") {
      if (label === G.regLabelA) {
        G.regFails++;
        return renderReg(G.regFails >= 2 ? "A와 비슷하게 들려요. 아래 '누르고 말하기'를 쓰면 확실해요." : `${names.A}의 목소리처럼 들렸어요. ${names.B}가 조금 더 크게 다시 말해 주세요.`);
      }
      G.map[label] = "B"; G.regStep = "done"; renderReg(`"${t.text}" ✓  준비 완료!`);
      setTimeout(startPlay, 1200);
    }
  }
  $("regSkip").onclick = () => { G.map = {}; startPlay(); };
  $("regPtt").onclick = () => setMode("ptt");

  // ---------- join ----------
  $("code").value = store.get("classCode");
  $("nameA").value = store.get("nameA"); $("nameB").value = store.get("nameB");
  if (DEMO || WS) $("codeField").style.display = "none";
  const markMode = () => document.querySelectorAll(".opt").forEach(o => o.classList.toggle("on", o.dataset.mode === G.mode));
  document.querySelectorAll(".opt").forEach(o => (o.onclick = () => { G.mode = o.dataset.mode; markMode(); }));
  markMode();

  const ERR = {
    code: "반 코드가 맞지 않아요. 선생님께 다시 물어봐 주세요.",
    not_configured: "서버에 음성 인식 키가 아직 없어요. 선생님께 알려 주세요.",
    NotAllowedError: "마이크 사용을 허용해 주세요. (주소창 옆 🔒 → 마이크)",
    NotFoundError: "마이크를 찾지 못했어요.",
    timeout: "음성 인식 서버에 연결하지 못했어요. 인터넷을 확인해 주세요."
  };
  $("startBtn").onclick = async () => {
    const btn = $("startBtn"), err = $("joinErr");
    names.A = $("nameA").value.trim() || "A"; names.B = $("nameB").value.trim() || "B";
    store.set("nameA", $("nameA").value.trim()); store.set("nameB", $("nameB").value.trim());
    const code = $("code").value.trim(); store.set("classCode", code);
    setMode(G.mode); err.textContent = "";
    if (DEMO) { G.mode = "voice"; G.map = { A: "A", B: "B" }; return startPlay(); }
    if (!code && !WS) { err.textContent = "반 코드를 넣어 주세요."; return; }
    btn.disabled = true; btn.textContent = "연결하는 중…";
    try {
      let live; const isLive = new Promise((ok, no) => { live = ok; setTimeout(() => no(new Error("timeout")), 12000); });
      const source = await STT.mic();
      G.session = await STT.start({
        code, token: WS ? "test" : undefined, wsUrl: WS || undefined, source, maxSpeakers: MAX || undefined,
        gate: () => G.mode !== "ptt" || !!G.held,
        onTurn,
        onStatus: (s, d) => {
          if (s === "live") live();
          if ((s === "error" || s === "closed") && (G.phase === "play" || G.phase === "register")) toast("음성 연결이 끊겼어요", "다시 시작", () => location.reload(), 60000);
          if (s === "error") console.warn("stt", d);
        }
      });
      await isLive;
      if (G.mode === "ptt") return startPlay();
      G.phase = "register"; G.regStep = "A";
      $("join").classList.remove("on"); $("register").classList.add("on"); renderReg("");
    } catch (e) {
      console.warn(e);
      err.textContent = ERR[e.name] || ERR[e.message] || `연결하지 못했어요 (${e.message || e})`;
      btn.disabled = false; btn.textContent = "시작하기";
      if (G.session) { G.session.stop(); G.session = null; }
    }
  };

  // ---------- result ----------
  function finish(ok) {
    if (G.phase === "result") return;
    G.phase = "result"; clearInterval(clock); hidePopup(); $("chat").classList.remove("on");
    if (G.session) { G.session.stop(); G.session = null; }
    const w = talkShare(), tot = w.A + w.B, low = Math.min(w.A, w.B) / (tot || 1);
    const time = ok ? Math.round(G.left / 3) : 0, bal = tot < 10 ? 0 : low >= 0.35 ? 50 : low >= 0.25 ? 25 : 0;
    const steps = G.director.state.step;
    G.score = steps * 40 + time + bal;
    $("resTitle").textContent = ok ? "Mission complete! 🎉" : "Time's up! ⏰";
    $("resLead").textContent = ok ? `${names.A}, ${names.B} 둘이 함께 엠파이어 스테이트 빌딩에 도착했어요.` : `${steps}단계까지 왔어요. 다음엔 더 빨리 길을 정해 봐요.`;
    $("resScore").textContent = G.score;
    $("resParts").innerHTML = `<span>대화 단계 ${steps} × 40</span>` + (ok ? `<span>남은 시간 +${time}</span>` : "") + `<span>고르게 말하기 +${bal}</span><span>걸린 시간 ${Math.floor((M.seconds - G.left) / 60)}:${String((M.seconds - G.left) % 60).padStart(2, "0")}</span>`;
    const pa = tot ? Math.round((w.A / tot) * 100) : 50;
    $("resRatio").innerHTML = `<div class="A" style="width:${Math.max(pa, 12)}%">${esc(names.A)} ${tot ? pa + "%" : ""}</div><div class="B" style="width:${Math.max(100 - pa, 12)}%">${tot ? 100 - pa + "% " : ""}${esc(names.B)}</div>`;
    $("resNote").textContent = !tot ? "말한 내용이 기록되지 않았어요." : low >= 0.35 ? "둘이 고르게 말했어요 👍" : `다음엔 ${names[w.A < w.B ? "A" : "B"]}도 더 많이 말해 봐요.`;
    $("resTx").innerHTML = finals().map(r => `<div class="row ${r.who === "X" ? "out" : ""}"><span class="tag ${tagCls(r.who)}">${tagHtml(r.who)}</span><div>${esc(r.text)}</div></div>`).join("") || `<p style="color:#9aa3b5">기록된 대화가 없어요.</p>`;
    $("result").classList.add("on");
  }
  $("againBtn").onclick = () => location.reload();
  $("newBtn").onclick = () => { store.set("nameA", ""); store.set("nameB", ""); location.reload(); };
  addEventListener("pagehide", () => G.session && G.session.stop());

  // ---------- demo ----------
  async function runDemo() {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const script = [
      ["A", "Where do we need to go?"],
      ["B", "We need to go to the Empire State Building."],
      ["A", "How about we take the N train to 34th Street?"],
      ["B", "Oh no! What can we do?"],
      ["A", "Why don't we take the shuttle to Grand Central and then the 6 train instead?"],
      ["B", "Sounds good. Let's go!"]
    ];
    let order = 0;
    for (const [who, text] of script) {
      await wait(order === 3 ? 4200 : 1800);
      if (G.phase !== "play") return;
      const words = text.split(" ");
      for (let i = 1; i <= words.length; i++) {
        G.fakeLevel = 0.5 + Math.random() * 0.4;
        onTurn({ order, text: words.slice(0, i).join(" "), final: false, speaker: who, words: [] });
        await wait(170);
      }
      G.fakeLevel = 0;
      onTurn({ order, text, final: true, speaker: who, words: [] });
      order++;
    }
  }

  drawMap(); renderSteps(); renderClock(); renderHint();
  $("goal").textContent = M.goal;
  setMode(G.mode);
  if (DEMO && Q.has("auto")) { names.A = Q.get("a") || "Minji"; names.B = Q.get("b") || "Joon"; setMode("voice"); G.map = { A: "A", B: "B" }; startPlay(); }
})();
