# Video guida

Registra il sito da solo e monta il video, così dopo un aggiornamento si può rifare. Il copione è dentro `record.cjs`.

```bash
yarn nx run frontend:build:production
python3 -m http.server 4300 -d dist/apps/frontend
node_modules/.bin/esbuild tools/video-guide/build-db.ts --bundle --platform=node --format=esm --outfile=/tmp/build-db.mjs
node /tmp/build-db.mjs /tmp/db.json <UID> <UID>
node tools/video-guide/record.cjs http://localhost:4300/ /tmp/registrazione /tmp/db.json
python3 tools/video-guide/compose.py /tmp/registrazione /tmp/video
```

Servono Playwright, ffmpeg, Pillow e il font Inter. Escono il video a 1440p, i sottotitoli `.srt` e il copione con i tempi.

`build-db.ts` unisce le vetrine Enka e le build salvate su Akasha degli UID in un solo inventario; il primo UID è l'account mostrato. Il file ha dati
di giocatori veri: va tenuto fuori dal repository. Nel video non compaiono né UID né nomi degli account.

Percentuali e DPS detti nel video sono letti dal sito durante la registrazione. Squadre, obiettivo e rotazione sono
scritti in `record.cjs`: con altri UID vanno cambiati.
