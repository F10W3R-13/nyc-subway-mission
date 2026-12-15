# pair3d: diorama NYC stage (style frame v1)

Three.js scene for the pair-speaking subway game: Midtown as a floating island, line ribbons, station pucks, toy trains with MTA bullets, the two students as toy figures, tilt-shift post. `main.js` is the scene, `template.html` the HUD/turn dock overlay. `?still` renders one frame (for screenshots).

Build (needs `three@0.170` and `esbuild`): bundle `main.js` as an IIFE and inline it into `template.html` (see `build.sh`; fonts are inlined from Google Fonts woff2).
