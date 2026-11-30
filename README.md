# nyc-subway-mission
Subway announcement audio for the class demo page

## Pair game (work in progress)

`/pair/lab.html` is a team-only page for checking AssemblyAI live speaker labels with two people at one device (mic or a saved recording).

Vercel environment variables it needs:
- `ASSEMBLYAI_API_KEY` — from a paid (card on file) AssemblyAI account with "model improvement" data sharing turned off.
- `CLASS_CODE` — a short code students type; `/api/stt-token` refuses tokens without it.
