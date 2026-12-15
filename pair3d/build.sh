#!/usr/bin/env bash
# Bundle the diorama game into one self-contained page: dist/index.html (also served at /play3d/ by Vercel).
# Needs node with three@0.170 and esbuild installed somewhere on NODE_PATH (e.g. NODE_PATH=/path/to/node_modules).
set -e
cd "$(dirname "$0")"
mkdir -p dist
${ESBUILD:-esbuild} main.js --bundle --minify --format=iife --outfile=dist/main.js --log-level=warning
python3 - <<'PY'
t=open('template.html').read()
t=t.replace('/*FONTS*/',open('fonts.css').read()).replace('/*JS*/',open('dist/main.js').read().replace('</script','<\\/script'))
open('dist/index.html','w').write(t)
PY
rm dist/main.js
# the on-the-ground simulation mockup: dist/sim.html
${ESBUILD:-esbuild} sim/sim.js --bundle --minify --format=iife --outfile=dist/sim.js --log-level=warning
python3 - <<'PY'
t=open('sim/template.html').read()
t=t.replace('/*FONTS*/',open('fonts.css').read()).replace('/*JS*/',open('dist/sim.js').read().replace('</script','<\\/script'))
open('dist/sim.html','w').write(t)
PY
rm dist/sim.js
