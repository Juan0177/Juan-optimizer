# Video guida

Registra il sito da solo e monta il video, così dopo un aggiornamento si può rifare. Il copione è dentro `record.cjs`.

```bash
yarn nx run frontend:build:production
python3 -m http.server 4300 -d dist/apps/frontend
node tools/video-guide/record.cjs http://localhost:4300/ /tmp/registrazione
python3 tools/video-guide/compose.py /tmp/registrazione /tmp/video
```

Servono Playwright, ffmpeg, Pillow e il font Inter. Escono il video, i sottotitoli `.srt` e il copione con i tempi.
`demo-data.cjs` contiene dati inventati: gli inventari veri non vanno nel repository.
