# Google Drive su Juan-optimizer: guida passo passo

La sincronizzazione con Google Drive ha bisogno di un piccolo server che tenga il "segreto" di Google:
è il Worker in questa cartella. Il codice (`src/`) è di Stellar Optimizer; `juanlab.toml` lo configura
per il nostro sito, sul nostro account Cloudflare. Il Worker non salva nulla: i dati vanno direttamente
dal browser al Google Drive di chi usa il sito.

Finché non si finisce questa guida, nel sito è tutto spento (`DRIVE_SYNC` in
`libs/gi/drive-sync/src/juanlab.ts`).

> **I segreti** (client secret di Google e chiave `SEAL_KEY`) vanno solo in Cloudflare, al passo 3.
> Mai in chat, in un file del repo o in una issue.

Indirizzi che servono più volte:

| Cosa | Indirizzo |
|---|---|
| Sito | `https://juan0177.github.io/Juan-optimizer/` |
| Privacy (esiste solo dopo il passo 5) | `https://juan0177.github.io/Juan-optimizer/privacy/` |
| Worker | `https://juanlab-drive.gianni-nacu-4055.workers.dev` |
| Ritorno da Google | `https://juanlab-drive.gianni-nacu-4055.workers.dev/api/drive/callback` |

## 1. Il progetto Google

Su [console.cloud.google.com](https://console.cloud.google.com/):

1. Crea un progetto, per esempio `Juan-optimizer`. Non serve attivare la fatturazione.
2. **API e servizi → Libreria**: cerca **Google Drive API** e premi **Abilita**.
3. **Google Auth Platform → Inizia**:
   - nome dell'app `Juan-optimizer` e una tua email di assistenza: chi accede può vederla, quindi
     scegline una che va bene mostrare;
   - pubblico **Esterno**.
4. **Accesso ai dati → Aggiungi ambiti**: scegli soltanto
   `https://www.googleapis.com/auth/drive.appdata`. È tra i permessi "non sensibili": non serve la
   revisione di Google sui permessi.
5. **Branding**: metti gli indirizzi del sito e della pagina Privacy della tabella. Non caricare un
   logo: farebbe partire la verifica del marchio.

## 2. Il client

**Google Auth Platform → Client → Crea client**:

- tipo **Applicazione web**;
- in **URI di reindirizzamento autorizzati** l'indirizzo "Ritorno da Google" della tabella, identico;
- **Origini JavaScript** resta vuoto.

Copia l'ID client e il client secret: il secret si vede per intero solo adesso.

## 3. Il Worker su Cloudflare

Serve [Node.js](https://nodejs.org) e una copia del repo sul tuo computer. In un terminale:

```bash
cd tools/drive-worker
```

```bash
npx wrangler@4 login
```

```bash
npx wrangler@4 deploy --config juanlab.toml
```

L'ultimo comando scrive l'indirizzo del Worker: deve essere quello della tabella. Se è diverso, va
cambiato in `juanlab.toml` (`ADDRESS`), in `libs/gi/drive-sync/src/juanlab.ts` (`DRIVE_WORKER`) e nel
client di Google.

Poi i tre segreti. Ogni comando chiede il valore: incollalo lì.

```bash
npx wrangler@4 secret put GOOGLE_CLIENT_ID --config juanlab.toml
```

```bash
npx wrangler@4 secret put GOOGLE_CLIENT_SECRET --config juanlab.toml
```

```bash
npx wrangler@4 secret put SEAL_KEY --config juanlab.toml
```

`SEAL_KEY` è una chiave a caso, che nessuno deve sapere. Questo comando ne scrive una:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Se un giorno `SEAL_KEY` cambia, tutti devono solo accedere di nuovo: non si perde nessun dato.

**Controllo:** apri
[questo indirizzo del Worker](https://juanlab-drive.gianni-nacu-4055.workers.dev/api/drive/start).
Deve rispondere `Bad request`: il Worker c'è, e rifiuta una richiesta incompleta.

## 4. Pubblicare l'app Google

**Google Auth Platform → Pubblico → Pubblica app**, così lo stato diventa **In produzione**.

In stato **Test** funziona solo per gli account che aggiungi a mano (al massimo 100), e l'accesso scade
dopo 7 giorni.

**Il punto incerto.** Google può non accettare `github.io` tra i domini autorizzati, e tenere spento
**Pubblica app** finché il Branding non è completo: diverse persone lo segnalano, e Google non lo
documenta chiaramente. Se succede:

- **Prova in Test:** aggiungi te e i tuoi amici in **Pubblico → Utenti di test**. Funziona, ma va rifatto
  l'accesso ogni 7 giorni, e per tutti gli altri la connessione non riesce.
- **Dominio proprio:** con un dominio tuo per il sito (GitHub Pages lo permette) si completa il Branding.
  Cambiano allora gli indirizzi del sito, anche in `juanlab.toml` (`SITE`).

## 5. Accendere

Quando i passi 1-4 sono fatti, basta dirlo a Claude, oppure cambiare una riga in
`libs/gi/drive-sync/src/juanlab.ts`:

```ts
export const DRIVE_SYNC: boolean = true
```

Accende insieme la scheda in Impostazioni, la sincronizzazione, la pagina Privacy, il suo link in fondo
al sito e le risposte nelle FAQ. Per spegnere di nuovo si rimette `false`: i dati restano nel browser e
nel Drive di ognuno.

**Prova finale:** Impostazioni → Connetti Google Drive, poi lo stesso su un altro dispositivo.

## Cosa non viene sincronizzato

I filtri e le altre impostazioni restano su ogni dispositivo. Vale anche per "Trova i team migliori": un
personaggio aggiunto salvando un team, che non possiedi, sull'altro dispositivo conta come posseduto.

## Per chi lavora sul codice

- Test: `npx vitest run --config vitest.config.mts` in questa cartella. `src/juanlab.test.ts` prova la
  configurazione di `juanlab.toml`.
- Sul proprio computer il sito cerca il Worker su `http://localhost:8789`: `npx wrangler@4 dev --config
  juanlab.toml --port 8789 --var LOCAL:http://localhost:8789`, con i tre segreti in `.dev.vars` (già
  ignorato da git) e `http://localhost:8789/api/drive/callback` tra gli URI del client.
- `wrangler.toml` è quello di Stellar: non usarlo per il deploy.
