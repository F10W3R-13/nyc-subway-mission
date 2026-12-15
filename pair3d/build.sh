set -e
cd /home/claude/sf
npx esbuild src/main.js --bundle --minify --format=iife --outfile=dist/main.js --log-level=warning
python3 - <<'PY'
t=open('src/template.html').read()
t=t.replace('/*FONTS*/',open('fonts/fonts.css').read()).replace('/*JS*/',open('dist/main.js').read().replace('</script','<\\/script'))
open('dist/index.html','w').write(t)
PY
