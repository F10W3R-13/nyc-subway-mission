# Packs w/piece_<i>.mp3 into ../../sim/pa-pieces.js, keyed by the exact piece texts in pieces.json.
# A piece whose recording is missing or was made for another text is left out (the game then uses the browser voice).
import base64, json, os
pieces = json.load(open('pieces.json'))
d, missing = {}, []
for i, t in enumerate(pieces):
    mp3, txt = f'w/piece_{i}.mp3', f'w/piece_{i}.txt'
    if os.path.exists(mp3) and os.path.exists(txt) and open(txt).read() == t:
        d[t] = 'data:audio/mpeg;base64,' + base64.b64encode(open(mp3, 'rb').read()).decode()
    else: missing.append(t)
head = ('// Recorded announcement pieces (Fish Audio TTS, voice "Adrian", made offline by pair3d/tools/pa-audio/gen_pieces.py from pieces.json).\n'
        '// sim/pa-join.js says which pieces make a sentence; a whole line in pa-audio.js wins over pieces.\n')
open('../../sim/pa-pieces.js', 'w').write(head + 'export const PA_PIECES = ' + json.dumps(d) + ';\n')
print(f'{len(d)} pieces packed, {len(missing)} missing')
