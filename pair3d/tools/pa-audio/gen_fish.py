# Train announcements with Fish Audio TTS. Run from this folder:
#   FISH_AUDIO_API_KEY=... python3 gen_fish.py [voice_id] && python3 build_js.py
# Writes w/fish_<i>.mp3 (24 kHz mono 40 kbps). The game adds the station-speaker sound at playback (paChain in sim.js).
import json, os, re, sys, subprocess, urllib.request
KEY = os.environ['FISH_AUDIO_API_KEY']
VOICE = sys.argv[1] if len(sys.argv) > 1 else 'bf322df2096a46f18c579d0baa36f41d'  # "Adrian", steady narrator
MODEL = os.environ.get('FISH_MODEL', 's2.1-pro-free')
texts = json.load(open('texts.json'))
ONES = 'zero first second third fourth fifth sixth seventh eighth ninth'.split()
UNITS = ',one,two,three,four,five,six,seven,eight,nine'.split(',')
TENS = ',,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',')
TEENS = 'tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth'.split()
def ordinal(n):  # 1..99 -> "Fifty-Ninth"
    if n < 10: w = ONES[n]
    elif n < 20: w = TEENS[n - 10]
    elif n % 10 == 0: w = TENS[n // 10][:-1] + 'ieth'
    else: w = TENS[n // 10] + '-' + ONES[n % 10]
    return '-'.join(p.capitalize() for p in w.split('-'))
def spoken(t):  # how the voice should say it; the key in pa-audio.js stays the original text
    t = re.sub(r'\b(\d{1,2})(st|nd|rd|th)\b', lambda m: ordinal(int(m.group(1))), t)
    t = t.replace('B, D, F, M', 'B, D, F, and M').replace('–bound', '-bound')
    return t.replace('–', ', ')
os.makedirs('w', exist_ok=True)
for i, t in enumerate(texts):
    if os.environ.get('ONLY_NEW') and os.path.exists(f'w/fish_{i}.mp3'): continue
    body = json.dumps({'text': spoken(t), 'reference_id': VOICE, 'format': 'wav', 'normalize': True}).encode()
    req = urllib.request.Request('https://api.fish.audio/v1/tts', body, {'Authorization': 'Bearer ' + KEY, 'Content-Type': 'application/json', 'model': MODEL})
    open(f'w/fish_{i}.wav', 'wb').write(urllib.request.urlopen(req, timeout=120).read())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'w/fish_{i}.wav', '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,adelay=120,apad=pad_dur=0.25,loudnorm=I=-16:TP=-1.5',
                    '-ac', '1', '-ar', '24000', '-b:a', '40k', f'w/fish_{i}.mp3'], check=True)
    print(i, spoken(t))
