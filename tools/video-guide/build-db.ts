// Unisce le vetrine Enka di più UID in un solo inventario GOOD.
// Il primo UID è l'account mostrato. Se un personaggio è in più vetrine vale la prima: i pezzi dell'altra restano
// nell'inventario, non equipaggiati.
// Il file contiene dati di giocatori veri (senza UID né nome): va scritto fuori dal repository.
import { writeFileSync } from 'node:fs'
import {
  enkaToGood,
  fetchAvatarStore,
  fetchEnka,
  // biome-ignore lint/style/noRestrictedImports: juanlab, l'index di gi/ui porta con sé tutta l'interfaccia
} from '../../libs/gi/ui/src/juanlab/enkaToGood'

type Piece = { location: string }
type Character = { key: string }
const [out, ...uids] = process.argv.slice(2)
const store = await fetchAvatarStore()
const characters = new Map<string, Character>()
const weapons = new Map<string, Piece>()
const artifacts = new Map<string, Piece>()
let first: unknown

// la stessa vetrina letta due volte non raddoppia i pezzi
const add = (to: Map<string, Piece>, pieces: unknown[], worn: Set<string>) => {
  for (const p of pieces as Piece[]) {
    const { location, ...rest } = p
    const key = JSON.stringify(rest)
    if (!to.has(key))
      to.set(key, { ...p, location: worn.has(location) ? location : '' })
  }
}

for (const [i, uid] of uids.entries()) {
  const data = await fetchEnka(uid)
  const { good, imported, skipped } = enkaToGood(data, store)
  // il nome dell'account non deve comparire nel video
  if (i === 0) first = { ...data, playerInfo: { nickname: 'Viaggiatore' } }
  // chi arriva per la prima volta tiene i suoi pezzi (il Viaggiatore è uno solo, qualunque elemento abbia)
  const worn = new Set<string>()
  for (const c of good.characters as Character[]) {
    const who = c.key.startsWith('Traveler') ? 'Traveler' : c.key
    if (characters.has(who)) continue
    characters.set(who, c)
    worn.add(who)
  }
  add(weapons, good.weapons, worn)
  add(artifacts, good.artifacts, worn)
  console.log(
    `UID ${i + 1}: ${imported.join(', ') || 'vetrina vuota o nascosta'}; ${good.artifacts.length} manufatti, ${skipped.length} saltati`
  )
}

const good = {
  format: 'GOOD',
  source: 'Scanner',
  version: 2,
  characters: [...characters.values()],
  weapons: [...weapons.values()],
  artifacts: [...artifacts.values()],
}
writeFileSync(out, JSON.stringify({ enka: first, good, store }))
console.log(
  `Totale: ${characters.size} personaggi, ${weapons.size} armi, ${artifacts.size} manufatti`
)
