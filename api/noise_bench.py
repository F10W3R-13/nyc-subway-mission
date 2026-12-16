# GET /api/noise_bench?code=CLASS&snr=10&conds=raw,ns,nsagc[&pair=mf|mm][&near=-10][&overlap=1]
#
# Classroom-noise test for the game's speech recognition, run on the server so no key leaves it.
# 1. Fish Audio speaks a ten-turn game talk with two voices (the pair at one laptop) and other
#    talk with six more voices (the rest of the class). Same model and voices every run.
# 2. The other talk is mixed in two parts: one near pair (the desk next door, `near` dB under
#    the pair) and a far crowd of three more pairs scaled to `snr` dB under the pair.
# 3. Each condition is processed like the browser could process the microphone:
#    raw = no processing, ns = WebRTC noise suppression (high), nsagc = noise suppression +
#    automatic gain. Echo cancellation is left out: it only removes what the laptop itself plays.
# 4. Each version streams in real time to AssemblyAI with the game's own settings
#    (assemblyai-stt-3-7-realtime, speaker_labels, max_speakers 2), all conditions in parallel.
# 5. Scores: word error rate against the script, key words heard, words that came from other
#    tables, and speaker labels compared with who really spoke at each word's time.
# Nothing is stored; the audio exists only in this call.
import json, os, re, threading, time, io, urllib.request, urllib.parse, concurrent.futures as cf
from http.server import BaseHTTPRequestHandler
import numpy as np

RATE = 16000
FISH = "https://api.fish.audio/v1/tts"
FISH_MODEL = "s2.1-pro-free"
VOICES = {  # Fish Audio curated voices
    "nova": "b545c585f631496c914815291da4e893", "ethan": "536d3a5e000945adb7038665781a4aca",
    "atlas": "c5f56a6cc2ec4fa8920cb4c5889a3fb7", "aria": "933563129e564b19a115bedd57b7406a",
    "paula": "c2623f0c075b4492ac367989aee1576f", "max": "802e3bc2b27e49c2995d23ef70e6ac89",
    "adrian": "bf322df2096a46f18c579d0baa36f41d", "poppy": "bebd3797a58b4b3d9934bf86776b7d2b",
}
TALK = [
    "Okay, where is Emma waiting for us?",
    "Her text says Fifth Avenue and West Thirty-fourth Street.",
    "So we need to go downtown, right?",
    "Yes. Let's use the downtown entrance on the left.",
    "Should we take the express train or the local?",
    "The Q is express, but the clock says it is delayed.",
    "Then let's take the R. It stops at Thirty-fourth Street.",
    "Good idea. We get off at Herald Square.",
    "Which exit is closer to Fifth Avenue?",
    "I think the exit for Thirty-fourth Street and Sixth Avenue.",
]
KEYS = ["emma", "fifth", "avenue", "thirty", "fourth", "downtown", "entrance", "left", "express", "local",
        "q", "delayed", "r", "herald", "square", "exit", "sixth"]
OTHERS = [  # what the rest of the class says: the same game, other choices
    ["We should go uptown first.", "No, look at the map, Times Square is south.", "Okay, let's tap our cards here.",
     "The seven train goes to Grand Central.", "Wait, the shuttle is closed today."],
    ["Do we transfer at Bryant Park?", "I don't know, let's check the sign.", "The B and D trains are over there.",
     "Hurry, the doors are closing!", "We missed it. The next one is in four minutes."],
    ["Which line is the yellow one?", "That's the N and the W, I think.", "Emma said she is near the library.",
     "Let's walk, it's only two blocks.", "No, it's raining, we should take the train."],
    ["Is this the uptown platform?", "The announcement said something about a delay.", "Let's ask someone.",
     "Excuse me, does this train stop at Penn Station?", "Okay, we get off at the next stop."],
]
PAIRS = {"mf": ("nova", "ethan", ["aria", "max", "paula", "adrian", "poppy", "atlas"]),
         "mm": ("ethan", "atlas", ["nova", "max", "aria", "adrian", "paula", "poppy"])}


def fish(text, voice):
    import hashlib
    f = "/tmp/nb_" + hashlib.md5((voice + text).encode()).hexdigest() + ".npy"
    if os.path.exists(f):  # a warm server keeps the clips from the last call
        return np.load(f)
    x = fish_call(text, voice)
    np.save(f, x)
    return x


def fish_call(text, voice):
    body = json.dumps({"text": text, "reference_id": VOICES[voice], "format": "pcm", "sample_rate": RATE,
                       "latency": "normal"}).encode()
    for attempt in range(3):
        req = urllib.request.Request(FISH, data=body, method="POST", headers={
            "authorization": "Bearer " + os.environ["FISH_AUDIO_API_KEY"], "content-type": "application/json",
            "model": FISH_MODEL})
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                raw = r.read()
            return np.frombuffer(raw[: len(raw) // 2 * 2], dtype="<i2").astype(np.float32) / 32768
        except Exception as e:  # rate limit or a slow answer: try again
            err = e
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError("fish %s: %s" % (voice, err))


def rms(x):
    x = x[np.abs(x) > 0.01] if np.any(np.abs(x) > 0.01) else x  # level of the speech, not the pauses
    return float(np.sqrt(np.mean(x ** 2)) + 1e-9)


def build(pair, snr, near_db, overlap):
    a, b, others = PAIRS[pair]
    jobs = [(t, a if i % 2 == 0 else b) for i, t in enumerate(TALK)]
    for k, lines in enumerate(OTHERS):
        jobs += [(t, others[(k * 2 + j) % len(others)]) for j, t in enumerate(lines)]
    with cf.ThreadPoolExecutor(8) as ex:
        clips = list(ex.map(lambda j: fish(*j), jobs))
    talk, rest = clips[: len(TALK)], clips[len(TALK):]
    # the pair: turns with a 0.7 s gap; with overlap=1 the 6th turn starts 0.6 s early
    pos, turns, t = [], [], int(1.0 * RATE)
    for i, c in enumerate(talk):
        if overlap and i == 5:
            t -= int(0.6 * RATE)
        pos.append(t)
        turns.append({"who": "AB"[i % 2], "start": t / RATE, "end": (t + len(c)) / RATE, "text": TALK[i]})
        t += len(c) + int(0.7 * RATE)
    n = t + RATE
    pair_sig = np.zeros(n, np.float32)
    for c, p in zip(talk, pos):
        pair_sig[p: p + len(c)] += c
    level = rms(pair_sig)

    def table(lines, seed):  # one pair at another desk talking the whole time
        rng = np.random.default_rng(seed)
        s, p = np.zeros(n, np.float32), int(rng.uniform(0, 1.5) * RATE)
        while p < n:
            for c in lines:
                if p >= n:
                    break
                e = min(n, p + len(c))
                s[p:e] += c[: e - p]
                p = e + int(rng.uniform(0.3, 1.2) * RATE)
        return s

    chunks = [rest[k * 5:(k + 1) * 5] for k in range(4)]
    near = table(chunks[0], 1)
    near *= level / rms(near) * 10 ** (near_db / 20)
    far = table(chunks[1], 2) + table(chunks[2], 3) + table(chunks[3], 4)
    # a room: the far crowd is smeared by short echoes and a low-pass so it sounds distant
    far = far + 0.5 * np.roll(far, int(0.031 * RATE)) + 0.3 * np.roll(far, int(0.067 * RATE))
    far = np.convolve(far, np.ones(4) / 4, mode="same").astype(np.float32)
    far *= level / rms(far) * 10 ** (-snr / 20)
    mix = pair_sig + (near + far if snr < 90 else 0)
    # a laptop microphone: speech near -26 dBFS
    mix *= 10 ** (-26 / 20) / level
    mix = np.clip(mix, -1, 1)
    return mix, turns


def process(mix, cond):
    pcm = (mix * 32767).astype("<i2")
    if cond == "raw":
        return pcm.tobytes()
    from webrtc_noise_gain import AudioProcessor
    ap = AudioProcessor(3 if cond == "nsagc" else 0, 2)  # (auto gain target dBFS, noise suppression level)
    out, step = bytearray(), 160 * 2
    data = pcm.tobytes()
    for i in range(0, len(data) - step + 1, step):
        out += ap.Process10ms(data[i: i + step]).audio
    return bytes(out)


STT_OPTS = {  # query name -> AssemblyAI connection parameter; the game's own settings are the defaults
    "model": "speech_model", "maxspk": "max_speakers", "vad": "vad_threshold", "maxsil": "max_turn_silence",
    "minsil": "min_turn_silence", "vf": "voice_focus", "vft": "voice_focus_threshold"}


def stream(audio, extra):
    from websockets.sync.client import connect
    p = {"speech_model": "assemblyai-stt-3-7-realtime", "sample_rate": RATE,
         "encoding": "pcm_s16le", "speaker_labels": "true", "max_speakers": 2}
    p.update(extra)
    q = urllib.parse.urlencode(p)
    turns, done = {}, threading.Event()
    with connect("wss://streaming.assemblyai.com/v3/ws?" + q,
                 additional_headers={"Authorization": os.environ["ASSEMBLYAI_API_KEY"]}, open_timeout=15) as ws:
        def recv():
            try:
                for m in ws:
                    j = json.loads(m)
                    if j.get("type") == "Turn":
                        turns[j["turn_order"]] = j
                    elif j.get("type") == "Termination":
                        break
            except Exception:
                pass
            done.set()
        th = threading.Thread(target=recv, daemon=True)
        th.start()
        step, t0 = int(0.05 * RATE) * 2, time.monotonic()
        for k, i in enumerate(range(0, len(audio), step)):
            ws.send(audio[i: i + step])
            wait = t0 + (k + 1) * 0.05 - time.monotonic()
            if wait > 0:
                time.sleep(wait)
        ws.send(json.dumps({"type": "Terminate"}))
        done.wait(12)
    return [turns[k] for k in sorted(turns)]


NUM = {"5th": "fifth", "34th": "thirty fourth", "6th": "sixth", "34": "thirty four", "1st": "first"}


def words(s):
    s = s.lower().replace("-", " ")
    out = []
    for w in re.findall(r"[a-z0-9']+", s):
        out += NUM.get(w, w).split()
    return out


def wer(ref, hyp):
    d = list(range(len(hyp) + 1))
    for i in range(1, len(ref) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(hyp) + 1):
            cur = min(d[j] + 1, d[j - 1] + 1, prev + (ref[i - 1] != hyp[j - 1]))
            prev, d[j] = d[j], cur
    return d[len(hyp)] / max(1, len(ref))


def score(got, turns):
    ref = [w for t in turns for w in words(t["text"])]
    fin = [t for t in got if t.get("end_of_turn")]
    hyp_text = " ".join(t.get("transcript", "") for t in fin)
    hyp = words(hyp_text)
    heard = set(hyp)
    keys = sum(1 for k in KEYS if k in heard) / len(KEYS)
    # who really spoke at each recognised word's time. The game reads the turn's label, so that
    # is the main score; the per-word label AssemblyAI also sends is kept for comparison.
    extra, pw_turn, pw_word, mixed = 0, [], [], 0
    for t in fin:
        spk = t.get("speaker_label") or "?"
        seen = set()
        for w in t.get("words", []):
            mid = (w["start"] + w["end"]) / 2000
            who = next((x["who"] for x in turns if x["start"] - 0.15 <= mid <= x["end"] + 0.15), None)
            if who is None:
                extra += 1
            else:
                seen.add(who)
                pw_turn.append((who, spk))
                pw_word.append((who, w.get("speaker") or spk))
        mixed += len(seen) > 1

    def match(pairs):
        lab = {}
        for who, s_ in pairs:
            lab.setdefault(s_, {"A": 0, "B": 0})[who] += 1
        best, labels = 0, list(lab)
        for la in labels + [None]:
            for lb in labels + [None]:
                if la is not None and la == lb:
                    continue
                best = max(best, (lab[la]["A"] if la else 0) + (lab[lb]["B"] if lb else 0))
        return lab, round(best / max(1, len(pairs)), 2)

    lab, ok_turn = match(pw_turn)
    _, ok_word = match(pw_word)
    return {
        "wer": round(wer(ref, hyp), 3), "keys": round(keys, 2), "turns": len(fin),
        "labels": lab, "speaker_ok": ok_turn, "speaker_ok_by_word": ok_word, "turns_with_both_players": mixed,
        "words_from_other_tables": extra, "text": [(t.get("speaker_label"), t.get("transcript")) for t in fin],
    }


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        q = dict(urllib.parse.parse_qsl(urllib.parse.urlparse(self.path).query))
        if (q.get("code", "").strip().lower() != os.environ.get("CLASS_CODE", "").strip().lower()
                or not os.environ.get("CLASS_CODE")):
            return self.send(401, {"error": "code"})
        if not os.environ.get("FISH_AUDIO_API_KEY") or not os.environ.get("ASSEMBLYAI_API_KEY"):
            return self.send(500, {"error": "not_configured"})
        try:
            snr = float(q.get("snr", "10"))
            conds = [c for c in q.get("conds", "raw,ns,nsagc").split(",") if c in ("raw", "ns", "nsagc")]
            t0 = time.time()
            if q.get("prep") == "1":  # only make the voices, so the next call has time to listen
                build(q.get("pair", "mf"), 10, -10, False)
                return self.send(200, {"prep": True, "tts_s": round(time.time() - t0, 1)})
            extra = {STT_OPTS[k]: v for k, v in q.items() if k in STT_OPTS}
            mix, turns = build(q.get("pair", "mf"), snr, float(q.get("near", "-10")), q.get("overlap") == "1")
            t1 = time.time()
            with cf.ThreadPoolExecutor(len(conds)) as ex:
                res = dict(zip(conds, ex.map(lambda c: score(stream(process(mix, c), extra), turns), conds)))
            print("noise_bench", json.dumps({"snr": snr, "pair": q.get("pair", "mf"), "near": q.get("near", "-10"),
                  "overlap": q.get("overlap") == "1", "stt": extra, "res": {c: {k: v for k, v in r.items() if k != "text"}
                                                              for c, r in res.items()}}))
            if q.get("brief") == "1":
                for r in res.values():
                    r.pop("text", None)
            self.send(200, {"snr": snr, "pair": q.get("pair", "mf"), "near_db": float(q.get("near", "-10")),
                            "overlap": q.get("overlap") == "1", "stt": extra, "audio_s": round(len(mix) / RATE, 1),
                            "tts_s": round(t1 - t0, 1), "total_s": round(time.time() - t0, 1), "results": res})
        except Exception as e:
            self.send(500, {"error": type(e).__name__, "detail": str(e)[:300]})

    def send(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("cache-control", "no-store")
        self.end_headers()
        self.wfile.write(b)
