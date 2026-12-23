// Percorre il sito vero con dati inventati e salva i fotogrammi e la sequenza per compose.py.
// Uso: node record.cjs <indirizzo del sito> <cartella di uscita> <file di build-db.ts>
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')

// Sotto i 1440 pixel di larghezza la barra della squadra e alcune icone vengono tagliate
const VIEW = { width: 1778, height: 1000 }
const [url = 'http://localhost:4300/', out = 'out', db] = process.argv.slice(2)
if (!db) throw new Error('Manca il file di build-db.ts')
const { enka, good, store } = JSON.parse(fs.readFileSync(db, 'utf8'))
fs.mkdirSync(out, { recursive: true })
const inventory = path.join(out, 'inventario.json')
fs.writeFileSync(inventory, JSON.stringify(good))
// Personaggi non ancora usciti: nel video non compaiono
const BETA = require('../../apps/frontend/beta-content.json').characters

const lines = [] // { chapter, text, segs: [...] }
let page,
  frame = 0,
  cursor = [889, 500],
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
const seg = (s) => lines.at(-1).segs.push({ cursor, mark, dur: 0, ...s })

/** Nuova riga del copione: la durata segue il testo */
const say = (chapter, text) => lines.push({ chapter, text, segs: [] })
/** Resta sulla schermata: qui finisce il tempo che serve alla voce */
const hold = async (dur = 0.6) => seg({ img: await shot(), dur, stretch: true })
/** Evidenzia un elemento: compose.py scurisce il resto */
const look = async (loc) => {
  mark = await box(loc)
}
const move = async (loc) => {
  mark = null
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
  mark = null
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

const mila = (n) => Math.round(n / 1000)
const openTeams = () =>
  click(
    page
      .getByRole('tab', { name: /^Squadre/ })
      .or(page.getByRole('link', { name: /^Squadre/ }))
      .first(),
    1300
  )
const hideBeta = () =>
  page.evaluate((keys) => {
    for (const b of document.querySelectorAll('.MuiModal-root button'))
      if (keys.some((k) => b.innerText.includes(k)))
        (b.parentElement.querySelectorAll('button').length <= 2
          ? b.parentElement
          : b
        ).style.display = 'none'
  }, BETA)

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
      .locator('..')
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
    modal().getByText('Elimina armi/manufatti non presenti').locator('..')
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
  await openTeams()
  await hold()
  await click(btn('Crea una squadra').first(), 1300)
  await hideBeta()
  say(
    '3 · Crea la squadra',
    'I personaggi che hai già sono in cima. Scegline quattro: qui Flins, Mavuika, Ineffa e Colombina. Così contano anche buff, risonanze e reazioni.'
  )
  for (const n of ['Flins', 'Mavuika', 'Ineffa', 'Colombina'])
    await click(btn(new RegExp(n)).first(), 350)
  await hold()
  await click(btn('Fatto'), 1500)
  await hold(1)

  const one = '4 · Ottimizza un personaggio'
  say(one, 'Apri un personaggio, per esempio Flins, e vai su «Ottimizza».')
  await click(page.getByText('Flins', { exact: true }).first(), 1500)
  await hold()
  await click(page.getByText('Ottimizza', { exact: true }).first(), 1500)
  say(
    one,
    'Per prima cosa scegli l’obiettivo, cioè il numero da rendere più alto. Di solito è il danno del colpo più importante.'
  )
  await hold(0.5)
  await click(btn('Seleziona un obiettivo di ottimizzazione'), 1200)
  await hold()
  say(
    one,
    'Per Flins scegliamo il Tripudio, Sinfonia tonante: i danni aggiuntivi sono il suo colpo più forte.'
  )
  const goal = 'DAN aggiuntivi da Sinfonia tonante'
  const hit = modal().getByText(goal, { exact: true }).last()
  await scrollTo(hit, 450)
  await look(hit)
  await hold()
  await click(hit, 1200)
  say(
    one,
    'Poi aggiungi i requisiti minimi. Un danno altissimo non serve se il Tripudio non è mai pronto: chiediamo almeno 110 di Ricarica di energia.'
  )
  await click(btn(/Aggiungi un requisito/), 1000)
  await click(
    modal().getByText('Ricarica di energia', { exact: true }).first(),
    900
  )
  const min = page.getByPlaceholder('Valore')
  await type(min, '110')
  await min.press('Tab')
  await page.waitForTimeout(400)
  await look(page.getByText('Requisiti minimi della build').locator('../..'))
  await hold()
  say(
    one,
    'Premi «Genera build». Il sito controlla milioni di combinazioni in pochi istanti.'
  )
  await click(btn('Genera build'), 4000)
  const equip = btn('Equipaggia nella build attuale').first()
  await scrollTo(equip, 560)
  await look(page.getByText(/^Verificate/).locator('../..'))
  await hold()
  say(
    one,
    'La build numero uno è la migliore. Sopra ci sono i manufatti, sotto le statistiche e i danni.'
  )
  await scrollTo(equip, 92)
  await hold()
  say(
    one,
    'Se ti convince premi «Equipaggia». Vedi il confronto tra prima e dopo: in verde quello che sale, in rosso quello che scende.'
  )
  await click(equip, 1300)
  await hold()
  const row = modal()
    .getByText(goal, { exact: true })
    .first()
    .locator('xpath=ancestor::li[1]')
  const [after, diff, pct] = (await row.innerText())
    .replace(goal, '')
    .match(/[\d.,]+/g)
    .map((n) => Number(n.replace(',', '')))
  console.log('Flins', after - diff, after, pct)

  say(
    'Il risultato',
    'Stesso personaggio, stessa arma, inventario vero: cambiano solo i manufatti.'
  )
  await hold()
  say(
    'Il risultato',
    `Il Tripudio di Flins passa da ${mila(after - diff)} a ${mila(after)} mila danni: +${Math.round(pct)}%. Vediamo come si fa, partendo da zero.`
  )
  await scrollTo(row, 450)
  await look(row)
  await hold()

  say(
    one,
    'Con «Equipaggia» confermi, e poi rimetti gli stessi manufatti nel gioco: il sito non può farlo per te. Qui annullo: tra poco ottimizziamo tutti e quattro.'
  )
  await scrollTo(
    modal().getByRole('button', { name: 'Annulla', exact: true }),
    210
  )
  await look(modal().getByRole('button', { name: 'Equipaggia', exact: true }))
  await hold()
  await click(
    modal().getByRole('button', { name: 'Annulla', exact: true }),
    1000
  )

  const team = '5 · Ottimizza la squadra'
  say(
    team,
    'Un personaggio alla volta va bene, ma i manufatti migliori li vogliono tutti. «Ottimizza squadra» li divide tra i quattro.'
  )
  await scrollTo(page.getByText('Ottimizza squadra').first(), 145)
  await click(page.getByText('Ottimizza squadra').first(), 1800)
  await hold()
  say(
    team,
    'Serve la rotazione, cioè l’ordine degli attacchi. Per molte squadre c’è un modello pronto; per questa premi «Scrivi la rotazione».'
  )
  await click(btn(/^Scrivi la rotazione/).first(), 1500)
  await hold()
  say(
    team,
    'Scrivi il nome e gli attacchi: E è l’Abilità, Q il Tripudio, N4 quattro attacchi normali, D lo scatto. Q con il punto interrogativo: solo se è pronto.'
  )
  await click(
    modal().locator('[contenteditable=true],textarea:visible').first(),
    300
  )
  for (const part of [
    'Ineffa E Q? ',
    '-> Colombina E Q? N1 ',
    '-> Mavuika E N1 ',
    '-> Flins E E N4 D N3 Q? N4 E Q? N4 D N4 ',
    '-> Ineffa',
  ]) {
    await page.keyboard.insertText(part)
    await page.waitForTimeout(500)
    seg({ img: await shot(), dur: 0.7 })
  }
  await page.waitForTimeout(1500)
  await hold()
  await click(btn('Usa questa rotazione'), 2500)
  say(
    team,
    'Ora vedi il DPS, cioè il danno al secondo della squadra, e quanto fa ogni membro. Premi «Ottimizza l’equipaggiamento».'
  )
  const dps = page.getByText('DPS della squadra').first().locator('../..')
  const before = Number(
    (await dps.innerText()).match(/[\d,]+/)[0].replace(',', '')
  )
  await page
    .getByText('Rotazione aggiunta')
    .waitFor({ state: 'hidden', timeout: 20000 })
  await look(dps)
  await hold()
  await click(btn("Ottimizza l'equipaggiamento"), 1500)
  say(
    team,
    'La Ricarica di energia minima è già calcolata per ognuno. Per iniziare lascia tutto com’è e premi «Avvia».'
  )
  await hold()
  await click(btn('Avvia').last(), 1200)
  const found = page.getByText(/^Trovata in/)
  await found.waitFor({ timeout: 120000 })
  await page.waitForTimeout(5000)
  const total = found.locator('xpath=ancestor::*[contains(., "squadra")][1]')
  await scrollTo(total, 180)
  const best = Number(
    (await total.innerText()).match(/\d{2,3}[.,]\d{3}/)[0].replace(/[.,]/, '')
  )
  console.log('squadra', before, best)
  say(
    team,
    `Fatto: da ${mila(before)} a ${mila(best)} mila DPS, +${Math.round((best / before - 1) * 100)}%, con i pezzi che erano già nell’inventario. «Equipaggia» li assegna a tutti.`
  )
  await look(total)
  await hold()
  await move(btn('Equipaggia', true).first())
  await hold(0.8)

  const tc = '6 · Prova una squadra che non hai'
  say(
    tc,
    'E se un personaggio non ce l’hai? Crea un’altra squadra. Proviamo la Tsaritsa, che nel sito si chiama Anastasya, con Yae Miko, Odette e Danica.'
  )
  await openTeams()
  await click(btn('Crea squadra').first(), 1300)
  await hideBeta()
  for (const n of ['Anastasya', 'Yae Miko', 'Odette', 'Danica'])
    await click(btn(new RegExp(n)).first(), 350)
  await hold()
  await click(btn('Fatto'), 1500)
  say(
    tc,
    'Apri «KQM Theorycrafting»: usa manufatti standard uguali per tutti, quindi il tuo inventario non conta. Per questa squadra il modello c’è già.'
  )
  await click(page.getByText('KQM Theorycrafting').first(), 2200)
  const model = btn(/^Stellar-Conduct/)
    .filter({ hasNotText: 'Non in questa' })
    .first()
  await look(model)
  await hold()
  await click(model, 2500)
  await hold(1)
  await click(btn('Usa questa rotazione'), 2500)
  await page
    .getByText('Rotazione aggiunta')
    .waitFor({ state: 'hidden', timeout: 20000 })
  say(
    tc,
    'Scegli le costellazioni: Yae è a C1, gli altri a C0. Dal lucchetto dai alla Tsaritsa la sua arma, Alba argentea.'
  )
  await look(
    btn(/^Blocchi di Anastasya/).locator(
      'xpath=ancestor::*[contains(., "Danica")][1]'
    )
  )
  await hold()
  await click(btn(/^Blocchi di Anastasya/), 1000)
  await click(page.getByText('Alba argentea').last(), 800)
  await hold(0.8)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  say(
    tc,
    'Per gli altri lasciamo solo armi a 4 stelle e del Pass battaglia, già selezionate. Premi «Genera build».'
  )
  const pool = page
    .getByText('Pass battaglia', { exact: true })
    .first()
    .locator('xpath=ancestor::*[contains(., "5★ desideri evento")][1]')
  await scrollTo(pool, 860)
  await look(pool)
  await hold()
  await click(btn('Genera build').first(), 3000)
  await hold(1.5)
  await btn('Esegui di nuovo').waitFor({ timeout: 180000 })
  await page.waitForTimeout(2500)
  const ok = btn('Ho capito')
  if (await ok.count()) await ok.first().click()
  await page.waitForTimeout(400)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
  const head = page.getByText('Build della squadra', { exact: true }).last()
  await scrollTo(head, 90)
  const sum = (await page.locator('body').innerText()).match(
    /\b\d{3}\.\d{3}\b/
  )[0]
  console.log('tc', sum)
  say(
    tc,
    `La squadra fa circa ${mila(Number(sum.replace('.', '')))} mila DPS. Per ogni membro vedi arma, set e quanto contribuisce.`
  )
  await hold()
  say(
    tc,
    'Più sotto c’è la classifica dei set: quello scelto e quanto perdi con gli altri. Comoda per decidere cosa farmare.'
  )
  const ranking = page.getByText('Set di manufatti', { exact: true }).last()
  await scrollTo(ranking, 330)
  await look(
    ranking.locator('xpath=ancestor::*[contains(., "roll indietro")][1]')
  )
  await hold()

  say(
    'E adesso',
    'Ultimo consiglio: i dati stanno solo in questo browser. Ogni tanto, dalle Impostazioni, premi «Scarica» e conserva il file.'
  )
  await click(btn('Impostazioni', true))
  await click(page.getByRole('menuitem', { name: 'Impostazioni' }), 1200)
  await top()
  await look(btn('Scarica', true).first())
  await hold()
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
    deviceScaleFactor: 1.5,
    locale: 'it-IT',
  })
  page.setDefaultTimeout(10000)
  const cors = { 'access-control-allow-origin': '*' }
  await page.route('**/*workers.dev/**', (r) =>
    r.fulfill({ json: enka, headers: cors })
  )
  await page.route('**/avatars.json', (r) =>
    r.fulfill({ json: store, headers: cors })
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
