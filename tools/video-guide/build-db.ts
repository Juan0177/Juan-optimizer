// Unisce le vetrine Enka e le build salvate su Akasha di più UID in un solo inventario GOOD.
// Il primo UID è l'account mostrato. Se un personaggio compare più volte vale la prima (Enka prima di Akasha): gli
// altri suoi pezzi restano nell'inventario, non equipaggiati.
// Il file contiene dati di giocatori veri (senza UID né nome): va scritto fuori dal repository.
import { writeFileSync } from 'node:fs'
import {
  akashaToGood,
  fetchAkasha,
  // biome-ignore lint/style/noRestrictedImports: juanlab, l'index di gi/ui porta con sé tutta l'interfaccia
} from '../../libs/gi/ui/src/juanlab/akashaToGood'
import {
  enkaToGood,
  fetchAvatarStore,
  fetchEnka,
  // biome-ignore lint/style/noRestrictedImports: juanlab, l'index di gi/ui porta con sé tutta l'interfaccia
} from '../../libs/gi/ui/src/juanlab/enkaToGood'

type Piece = { id?: string; key?: string; location: string }
type Artifact = Piece & {
  setKey: string
  slotKey: string
  mainStatKey: string
  level: number
  rarity: number
  substats: { key: string; value: number }[]
}
type Character = { key: string; level: number }
type Good = { characters: unknown[]; weapons: unknown[]; artifacts: unknown[] }

const [out, ...uids] = process.argv.slice(2)
const store = await fetchAvatarStore()
// Akasha a volte risponde 502: un account alla volta, con qualche tentativo
const patient = async <T>(get: () => Promise<T>, left = 3): Promise<T> => {
  try {
    return await get()
  } catch (e) {
    if (!left) throw e
    await new Promise((done) => setTimeout(done, 5000))
    return patient(get, left - 1)
  }
}
const read = []
for (const uid of uids) {
  const enka = await patient(() => fetchEnka(uid))
  const akasha = await patient(() => fetchAkasha(uid))
  read.push({
    enka,
    showcase: enkaToGood(enka, store),
    saved: akashaToGood(akasha, store),
  })
}

const characters = new Map<string, Character>()
const weapons: Piece[] = []
const artifacts = new Map<string, Artifact>()

// lo stesso manufatto arriva da Enka e da più build di Akasha
const same = (a: Artifact) =>
  [
    a.setKey,
    a.slotKey,
    a.mainStatKey,
    ...a.substats
      .filter((s) => s.key)
      .map((s) => `${s.key}=${s.value}`)
      .sort(),
  ].join()

const add = (good: Good, old = false) => {
  const worn = new Set<string>()
  for (const c of good.characters as Character[]) {
    // il Viaggiatore è uno solo, qualunque elemento abbia
    const who = c.key.startsWith('Traveler') ? 'Traveler' : c.key
    if (characters.has(who)) continue
    characters.set(who, c)
    worn.add(who)
  }
  for (const { id: _, ...w } of good.weapons as Piece[])
    if (worn.has(w.location)) weapons.push(w)
  for (const { id: _, ...a } of good.artifacts as Artifact[]) {
    // Akasha tiene anche le versioni vecchie di un manufatto poi potenziato
    if (old && (a.rarity !== 5 || a.level !== 20)) continue
    const location = worn.has(a.location) ? a.location : ''
    const known = artifacts.get(same(a))
    if (!known) artifacts.set(same(a), { ...a, location })
    else if (!known.location) known.location = location
  }
}
for (const r of read) add(r.showcase.good as Good)
for (const r of read) add(r.saved.good as Good, true)

const good = {
  format: 'GOOD',
  source: 'Scanner',
  version: 2,
  characters: [...characters.values()],
  weapons,
  artifacts: [...artifacts.values()],
}
// il nome dell'account non deve comparire nel video
const enka = { ...read[0].enka, playerInfo: { nickname: 'Viaggiatore' } }
writeFileSync(out, JSON.stringify({ enka, good, store }))
read.forEach((r, i) => {
  console.log(
    `UID ${i + 1}: ${r.showcase.imported.length} personaggi in vetrina, ${r.saved.builds} build su Akasha, ${r.showcase.skipped.length + r.saved.skipped.length} pezzi saltati`
  )
})
console.log(
  `Totale: ${characters.size} personaggi, ${weapons.length} armi, ${artifacts.size} manufatti`
)
