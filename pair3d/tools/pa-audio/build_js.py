# Packs w/fish_<i>.mp3 into ../../sim/pa-audio.js, keyed by the exact texts in texts.json.
import base64, json
texts = json.load(open('texts.json'))
d = {t: 'data:audio/mpeg;base64,' + base64.b64encode(open(f'w/fish_{i}.mp3', 'rb').read()).decode() for i, t in enumerate(texts)}
head = ('// Recorded train announcements (Fish Audio TTS, voice "Adrian", made offline by pair3d/tools/pa-audio/gen_fish.py from texts.json, then ffmpeg to 24 kHz 40 kbps mp3).\n'
        '// Keys are the exact announcement texts; anything not here falls back to the browser voice.\n')
open('../../sim/pa-audio.js', 'w').write(head + 'export const PA_AUDIO = ' + json.dumps(d) + ';\n')
