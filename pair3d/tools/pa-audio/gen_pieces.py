# Recorded pieces for announcements that have no whole recorded line (see sim/pa-join.js). Run from this folder:
#   node test_join.mjs && FISH_AUDIO_API_KEY=... python3 gen_pieces.py [voice_id] && python3 build_pieces.py
# Writes w/piece_<i>.mp3 (+ piece_<i>.txt, the text it says) for each entry of pieces.json. ONLY_NEW=1 skips pieces
# already made with the same text. STUB=1 makes test tones instead of calling Fish Audio (no key needed); LIMIT=n stops early.
# Same voice and mp3 settings as gen_fish.py, but silence is cut closer and only a short pad is kept: the game adds the gaps.
import json, os, re, sys, subprocess, urllib.request
STUB = os.environ.get('STUB')
KEY = None if STUB else os.environ['FISH_AUDIO_API_KEY']
VOICE = sys.argv[1] if len(sys.argv) > 1 else 'bf322df2096a46f18c579d0baa36f41d'  # "Adrian", steady narrator
MODEL = os.environ.get('FISH_MODEL', 's2.1-pro-free')
LIMIT = int(os.environ.get('LIMIT', '0'))
pieces = json.load(open('pieces.json'))
ONES = 'zero first second third fourth fifth sixth seventh eighth ninth'.split()
UNITS = ',one,two,three,four,five,six,seven,eight,nine'.split(',')
TENS = ',,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',')
TEENS = 'tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth'.split()
def ordinal(n):  # 1..999 -> "Fifty-Ninth", "Two Forty-First", "Two-Oh-Seventh" (how New Yorkers say street numbers)
    if n >= 100:
        h, r = divmod(n, 100)
        return UNITS[h].capitalize() + ('-Oh-' + ordinal(r) if r < 10 else ' ' + ordinal(r))
    if n < 10: w = ONES[n]
    elif n < 20: w = TEENS[n - 10]
    elif n % 10 == 0: w = TENS[n // 10][:-1] + 'ieth'
    else: w = TENS[n // 10] + '-' + ONES[n % 10]
    return '-'.join(p.capitalize() for p in w.split('-'))
def spoken(t):  # how the voice should say it; the key in pa-pieces.js stays the original text
    t = re.sub(r'\b(\d{1,3})(st|nd|rd|th)\b', lambda m: ordinal(int(m.group(1))), t)
    t = re.sub(r'\b(\d{1,3}) (St|Av)\b', lambda m: ordinal(int(m.group(1))) + ' ' + m.group(2), t)  # "96 St" on a route sign
    t = re.sub(r'\bSt\b', 'Street', t); t = re.sub(r'\bAv\b', 'Avenue', t); t = re.sub(r'\bHts\b', 'Heights', t)
    t = t.replace('–bound', '-bound')
    return t.replace('–', ', ')
TRIM = ('silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.01,areverse,'
        'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.02,areverse,'
        'loudnorm=I=-16:TP=-1.5,afade=t=in:d=0.005,areverse,afade=t=in:d=0.01,areverse,apad=pad_dur=0.03')
os.makedirs('w', exist_ok=True)
for i, t in enumerate(pieces):
    if LIMIT and i >= LIMIT: break
    txt = f'w/piece_{i}.txt'
    if os.environ.get('ONLY_NEW') and os.path.exists(f'w/piece_{i}.mp3') and os.path.exists(txt) and open(txt).read() == t: continue
    if STUB:  # a tone with silence around it, so the trim is tested too
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', f'sine=f=440:d={0.3 + 0.02 * len(t)}',
                        '-af', 'adelay=300,apad=pad_dur=0.4', '-ar', '44100', f'w/piece_{i}.wav'], check=True)
    else:
        body = json.dumps({'text': spoken(t), 'reference_id': VOICE, 'format': 'wav', 'normalize': True}).encode()
        req = urllib.request.Request('https://api.fish.audio/v1/tts', body, {'Authorization': 'Bearer ' + KEY, 'Content-Type': 'application/json', 'model': MODEL})
        open(f'w/piece_{i}.wav', 'wb').write(urllib.request.urlopen(req, timeout=120).read())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'w/piece_{i}.wav', '-af', TRIM,
                    '-ac', '1', '-ar', '24000', '-b:a', '40k', f'w/piece_{i}.mp3'], check=True)
    open(txt, 'w').write(t)
    print(i, spoken(t))
