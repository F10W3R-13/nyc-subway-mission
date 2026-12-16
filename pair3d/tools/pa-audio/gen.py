import json, sys, subprocess, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro('m/kokoro-v1.0.onnx', 'm/voices-v1.0.bin')
voice = sys.argv[1] if len(sys.argv) > 1 else 'am_michael'
texts = json.load(open('texts.json'))
out = {}
for i, t in enumerate(texts):
    say = t.replace('–', ', ').replace('B, D, F, M', 'B, D, F, and M')
    a, sr = k.create(say, voice=voice, speed=0.98, lang='en-us')
    sf.write(f'w/{voice}_{i}.wav', a, sr)
    print(i, len(a) / sr)
