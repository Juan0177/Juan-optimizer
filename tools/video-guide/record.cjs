// Percorre il sito vero con dati inventati e salva i fotogrammi e la sequenza per compose.py.
// Uso: node record.cjs <indirizzo del sito> <cartella di uscita> [file di build-db.ts]
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const demo = require('./demo-data.cjs')

// Sotto i 1440 pixel di larghezza la barra della squadra e alcune icone vengono tagliate
const VIEW = { width: 1778, height: 1000 }
const [url = 'http://localhost:4300/', out = 'out', db] = process.argv.slice(2)
const { enka, good } = db ? JSON.parse(fs.readFileSync(db, 'utf8')) : demo
fs.mkdirSync(out, { recursive: true })
const inventory = path.join(out, 'inventario.json')
fs.writeFileSync(inventory, JSON.stringify(good))
// Personaggi non ancora usciti: nel video non compaiono
const BETA = require('../../apps/frontend/beta-content.json').characters

const lines = [] // { chapter, text, segs: [...] }
let page,
  frame = 0,
  cursor = [889, 500],
  zoom = null,
  mark = null

const shot = async () => {
  const file = `f${String(++frame).padStart(4, '0')}.jpg`
  await page.screenshot({
    path: path.join(out, file),
    type: 'jpeg',
    quality: 93,
  })
  return file
}
const box = async (loc) => {
  const b = await loc.boundingBox()
  if (!b) throw new Error(`Non visibile: ${loc}`)
  return [b.x, b.y, b.width, b.height]
}
const seg = (s) => lines.at(-1).segs.push({ cursor, zoom, mark, dur: 0, ...s })

/** Nuova riga del copione: la durata segue il testo */
const say = (chapter, text) => lines.push({ chapter, text, segs: [] })
/** Resta sulla schermata: qui finisce il tempo che serve alla voce */
const hold = async (dur = 0.6) => seg({ img: await shot(), dur, stretch: true })
/** Evidenzia un elemento e lo ingrandisce di `k` volte, fino al movimento successivo */
const look = async (loc, k = 1) => {
  mark = await box(loc)
  const [x, y, w, h] = mark
  const W = VIEW.width / k
  const H = VIEW.height / k
  const clamp = (v, max) => Math.max(0, Math.min(v, max))
  zoom =
    k > 1
      ? [
          clamp(x + w / 2 - W / 2, VIEW.width - W),
          clamp(y + h / 2 - H / 2, VIEW.height - H),
          W,
          H,
        ]
      : null
}
const move = async (loc) => {
  mark = zoom = null
  const [x, y, w, h] = await box(loc)
  const to = [x + w / 2, y + h / 2]
  seg({ img: await shot(), dur: 0.8, to })
  cursor = to
  await page.mouse.move(...to)
}
const click = async (loc, wait = 900) => {
  await loc.waitFor()
  await move(loc)
  seg({ img: await shot(), dur: 0.35, click: true })
  await loc.click()
  mark = null
  await page.waitForTimeout(wait)
}
const type = async (loc, text) => {
  await click(loc, 150)
  await loc.press('Control+a')
  for (const c of text) {
    await loc.pressSequentially(c)
    seg({ img: await shot(), dur: 0.09 })
  }
}
/** Scorre fino a mettere l'elemento a `top` pixel dal bordo della pagina o della finestra aperta */
const scrollTo = async (loc, top = 120) => {
  mark = zoom = null
  const h = await loc.evaluateHandle((el, top) => {
    let p = el.parentElement
    while (
      p &&
      !(
        p.scrollHeight > p.clientHeight + 4 &&
        /auto|scroll/.test(getComputedStyle(p).overflowY)
      )
    )
      p = p.parentElement
    p = p && p !== document.body ? p : document.scrollingElement
    return { p, from: p.scrollTop, by: el.getBoundingClientRect().top - top }
  }, top)
  const N = 18
  for (let i = 1; i <= N; i++) {
    const t = i / N
    await h.evaluate(
      (o, k) => o.p.scrollTo({ top: o.from + o.by * k, behavior: 'instant' }),
      t * t * (3 - 2 * t)
    )
    await page.waitForTimeout(20)
    seg({ img: await shot(), dur: 1 / 15 })
  }
}
const top = () => page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
const btn = (name, exact = false) => page.getByRole('button', { name, exact })
const modal = () => page.locator('.MuiModal-root').last()

async function tour() {
  const uid = page.getByLabel('UID del giocatore').first()
  await uid.waitFor({ timeout: 60000 })
  await page.waitForTimeout(800)

  say(
    'Cos’è',
    'Juan-optimizer è un sito gratuito: legge i personaggi, le armi e i manufatti che hai e cerca la build migliore.'
  )
  await hold()
  say(
    'Cos’è',
    'Si parte da qui: quattro passi, dall’inventario vuoto alla squadra pronta. Non serve un account: i dati restano salvati nel tuo browser.'
  )
  await scrollTo(page.getByText('Prepara la tua prima build'), 170)
  await hold()

  say(
    '1 · Importa i personaggi',
    'Prima, nel gioco, metti i personaggi nella vetrina del profilo e rendi visibili i loro dettagli.'
  )
  await scrollTo(page.getByText('Importa dalla vetrina').first(), 160)
  await hold()
  say(
    '1 · Importa i personaggi',
    'Poi scrivi qui il tuo UID e premi «Carica la vetrina». Enka legge la vetrina attuale, Akasha tutte le build che hai salvato lì.'
  )
  await type(uid, '000000000')
  await look(
    page
      .getByRole('button', { name: /^Enka · / })
      .first()
      .locator('..'),
    1.3
  )
  await hold()
  await click(btn('Carica la vetrina'), 2000)
  say(
    '1 · Importa i personaggi',
    'Prima di salvare vedi l’anteprima: ogni personaggio arriva con la sua arma e i suoi manufatti. Conferma con «Importa».'
  )
  await hold()
  await click(btn(/^Importa \d+ personaggi/), 1500)
  await hold(1.5)
  await click(btn('Chiudi', true), 900)

  say(
    '2 · Aggiungi l’inventario',
    'La vetrina però contiene solo i pezzi indossati. Per avere tutto l’inventario usa uno scanner: un programma di terze parti che legge armi e manufatti dal gioco.'
  )
  await click(btn('Impostazioni', true))
  await look(page.getByRole('menuitem', { name: 'Scanner' }))
  await hold()
  mark = null
  await click(page.getByRole('menuitem', { name: 'Scanner' }), 1500)
  await top()
  say(
    '2 · Aggiungi l’inventario',
    'In questa pagina ne trovi alcuni, con cosa sanno leggere. Alla fine lo scanner ti dà un file in formato GOOD.'
  )
  await hold()
  say(
    '2 · Aggiungi l’inventario',
    'Per caricarlo apri le Impostazioni e, nel database attuale, premi «Carica».'
  )
  await click(btn('Impostazioni', true))
  await click(page.getByRole('menuitem', { name: 'Impostazioni' }), 1200)
  await top()
  await hold()
  await click(btn('Carica', true).first(), 900)
  say(
    '2 · Aggiungi l’inventario',
    'Scegli il file con «Apri». Attenzione alla casella rossa: elimina i pezzi che non sono nel file. Se la scansione non è completa, toglila.'
  )
  const open = modal().getByText('Apri', { exact: true })
  await move(open)
  seg({ img: await shot(), dur: 0.35, click: true })
  await modal().locator('input[type=file]').first().setInputFiles(inventory)
  await page.waitForTimeout(1200)
  await look(
    modal().getByText('Elimina armi/manufatti non presenti').locator('..'),
    1.3
  )
  await hold()
  mark = null
  say(
    '2 · Aggiungi l’inventario',
    'Anche qui c’è l’anteprima: quanti pezzi sono nuovi e quanti avevi già. Se torna, premi «Aggiorna database».'
  )
  await scrollTo(modal().getByText('Origine dati:'), 40)
  await hold()
  await scrollTo(btn('Aggiorna database').last(), 640)
  await click(btn('Aggiorna database').last(), 1500)

  say(
    '3 · Crea la squadra',
    'Ora la squadra. Apri «Squadre» e premi «Crea una squadra».'
  )
  await click(
    page
      .getByRole('tab', { name: /^Squadre/ })
      .or(page.getByRole('link', { name: /^Squadre/ }))
      .first(),
    1200
  )
  await hold()
  await click(btn('Crea una squadra').first(), 1300)
  await page.evaluate((keys) => {
    for (const b of document.querySelectorAll('.MuiModal-root button'))
      if (
        keys.some(
          (k) =>
            b.innerText.includes(k) || b.getAttribute('aria-label')?.includes(k)
        )
      )
        (b.parentElement.querySelectorAll('button').length <= 2
          ? b.parentElement
          : b
        ).style.display = 'none'
  }, BETA)
  say(
    '3 · Crea la squadra',
    'I personaggi che hai già sono in cima. Scegline quattro: qui Raiden, Xingqiu, Xiangling e Bennett. Così contano anche buff, risonanze e reazioni.'
  )
  for (const n of ['Shogun Raiden', 'Xingqiu', 'Xiangling', 'Bennett'])
    await click(btn(new RegExp(n)).first(), 350)
  await hold()
  await click(btn('Fatto'), 1500)
  await hold(1)

  say(
    '4 · Ottimizza un personaggio',
    'Apri un personaggio e vai su «Ottimizza».'
  )
  await click(page.getByText('Shogun Raiden', { exact: true }).first(), 1500)
  await hold()
  await click(page.getByText('Ottimizza', { exact: true }).first(), 1500)
  say(
    '4 · Ottimizza un personaggio',
    'Per prima cosa scegli l’obiettivo, cioè il numero da rendere più alto. Di solito è il danno del colpo più importante.'
  )
  await hold(0.5)
  await click(btn('Seleziona un obiettivo di ottimizzazione'), 1200)
  await hold()
  say(
    '4 · Ottimizza un personaggio',
    'Per Raiden scegliamo il primo colpo del Tripudio, Musou no Hitotachi.'
  )
  const hit = modal().getByText('DAN da Musou no Hitotachi')
  await scrollTo(hit, 330)
  await look(hit, 1.3)
  await hold()
  await click(hit, 1200)
  say(
    '4 · Ottimizza un personaggio',
    'Poi aggiungi i requisiti minimi. Il danno massimo non serve se il Tripudio non è mai pronto: chiediamo almeno 200 di Ricarica di energia.'
  )
  await click(btn(/Aggiungi un requisito/), 1000)
  await click(modal().getByText('Ricarica di energia', { exact: true }), 900)
  const min = page.getByPlaceholder('Valore')
  await type(min, '200')
  await min.press('Tab')
  await page.waitForTimeout(400)
  const req = page.getByText('Requisiti minimi della build')
  await scrollTo(req, 230)
  await look(req.locator('../..'), 1.3)
  await hold()
  mark = null
  say(
    '4 · Ottimizza un personaggio',
    'Premi «Genera build». Il sito controlla milioni di combinazioni in pochi istanti.'
  )
  await click(btn('Genera build'), 4000)
  const equip = btn('Equipaggia nella build attuale').first()
  await scrollTo(equip, 440)
  await look(page.getByText(/^Verificate/).locator('../..'))
  await hold()
  mark = null
  say(
    '4 · Ottimizza un personaggio',
    'La build numero uno è la migliore. Sopra ci sono i manufatti, sotto le statistiche e i danni.'
  )
  await scrollTo(equip, 92)
  await hold()
  say(
    '4 · Ottimizza un personaggio',
    'Se ti convince premi «Equipaggia». Vedi il confronto tra prima e dopo: in verde quello che sale, in rosso quello che scende.'
  )
  await click(equip, 1300)
  await hold()
  const gain = modal().getByText('DAN da Musou no Hitotachi').first()

  say(
    'Il risultato',
    'Stesso personaggio, stessa arma: solo manufatti scelti meglio.'
  )
  await hold()
  say(
    'Il risultato',
    'Il colpo più forte passa da 15 a 27 mila danni: +78%. In questo video vediamo come si fa, partendo da zero.'
  )
  await scrollTo(gain, 330)
  await look(gain.locator('xpath=ancestor::li[1]').or(gain).first(), 1.3)
  await hold()

  say(
    '4 · Ottimizza un personaggio',
    'Per Raiden il danno sale del 78%. Conferma, e ricordati di mettere gli stessi manufatti anche nel gioco: il sito non può farlo per te.'
  )
  await look(gain.locator('xpath=ancestor::li[1]').or(gain).first())
  await hold()
  mark = null
  await scrollTo(
    modal().getByRole('button', { name: 'Equipaggia', exact: true }),
    210
  )
  await click(
    modal().getByRole('button', { name: 'Equipaggia', exact: true }),
    1300
  )

  say(
    '5 · Ottimizza la squadra',
    'Un personaggio alla volta va bene, ma i manufatti migliori li vogliono tutti. «Ottimizza squadra» li divide tra i quattro.'
  )
  await scrollTo(page.getByText('Ottimizza squadra').first(), 145)
  await click(page.getByText('Ottimizza squadra').first(), 1800)
  await hold()
  say(
    '5 · Ottimizza la squadra',
    'Serve una rotazione, cioè l’ordine degli attacchi. Se per la tua squadra c’è un modello, usalo: qui c’è «National».'
  )
  await look(btn(/^National/), 1.3)
  await hold()
  await click(btn(/^National/), 2300)
  say(
    '5 · Ottimizza la squadra',
    'La rotazione è già scritta: E è l’Abilità, Q il Tripudio, N gli attacchi normali. Premi «Usa questa rotazione».'
  )
  await hold()
  await click(btn('Usa questa rotazione'), 2300)
  say(
    '5 · Ottimizza la squadra',
    'Ora vedi il DPS, cioè il danno al secondo della squadra, e quanto fa ogni membro. Premi «Ottimizza l’equipaggiamento».'
  )
  const dps = page.getByText('DPS della squadra').first().locator('../..')
  await look(dps, 1.3)
  await hold()
  await click(btn("Ottimizza l'equipaggiamento"), 1500)
  // il messaggio copre l'elenco dei membri: si chiude da solo
  await page
    .getByText('Rotazione aggiunta')
    .waitFor({ state: 'hidden', timeout: 20000 })
  say(
    '5 · Ottimizza la squadra',
    'La Ricarica di energia minima è già calcolata per ognuno. Per iniziare lascia tutto com’è e premi «Avvia».'
  )
  await hold()
  await click(btn('Avvia').last(), 1200)
  await page.getByText('Migliori build trovate').waitFor({ timeout: 90000 })
  await page.waitForTimeout(1500)
  say(
    '5 · Ottimizza la squadra',
    'Fatto: +31% di DPS, usando solo pezzi che erano già nell’inventario. Con «Equipaggia» li assegni a tutta la squadra.'
  )
  await look(page.getByText('Migliori build trovate').locator('../..'), 1.3)
  await hold()
  mark = null
  await move(btn('Equipaggia', true).first())
  await hold(0.8)

  say(
    'E adesso',
    'Ultimo consiglio: i dati stanno solo in questo browser. Ogni tanto, dalle Impostazioni, premi «Scarica» e conserva il file.'
  )
  await click(btn('Impostazioni', true))
  await click(page.getByRole('menuitem', { name: 'Impostazioni' }), 1200)
  await top()
  await look(btn('Scarica', true).first(), 1.3)
  await hold()
  mark = null
  say(
    'E adesso',
    'Se ti blocchi c’è la Documentazione nello stesso menu, e il server Discord, linkato nella home.'
  )
  await click(btn('Impostazioni', true))
  await look(page.getByRole('menuitem', { name: 'Documentazione' }))
  await hold()
}

;(async () => {
  const browser = await chromium.launch()
  page = await browser.newPage({
    viewport: VIEW,
    deviceScaleFactor: 2,
    locale: 'it-IT',
  })
  page.setDefaultTimeout(10000)
  const cors = { 'access-control-allow-origin': '*' }
  await page.route('**/*workers.dev/**', (r) =>
    r.fulfill({ json: enka, headers: cors })
  )
  await page.route('**/avatars.json', (r) =>
    r.fulfill({ json: {}, headers: cors })
  )
  // Il pulsante Feedback e «Torna in cima» coprono i comandi in basso a destra
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const s = document.createElement('style')
      s.textContent =
        'button:has(svg[data-testid="FeedbackOutlinedIcon"]),.MuiFab-root,[role="tooltip"]{visibility:hidden!important}'
      document.head.append(s)
    })
  })
  let ok = true
  try {
    await page.goto(url)
    await tour()
  } catch (e) {
    ok = false
    console.error(e.message)
    await page.screenshot({ path: path.join(out, 'errore.png') })
  }
  fs.writeFileSync(path.join(out, 'timeline.json'), JSON.stringify(lines))
  await browser.close()
  console.log(`${lines.length} righe, ${frame} fotogrammi`)
  process.exit(ok ? 0 : 1)
})()
