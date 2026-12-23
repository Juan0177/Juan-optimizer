// Unisce le vetrine Enka di più UID in un solo inventario GOOD.
// Il primo UID è l'account mostrato: i suoi personaggi tengono i pezzi addosso. Dagli altri arrivano solo i pezzi.
// Il file contiene dati di giocatori veri (senza UID né nome): va scritto fuori dal repository.
import { writeFileSync } from 'node:fs'
import {
  enkaToGood,
  fetchAvatarStore,
  fetchEnka,
  // biome-ignore lint/style/noRestrictedImports: juanlab, l'index di gi/ui porta con sé tutta l'interfaccia
} from '../../libs/gi/ui/src/juanlab/enkaToGood'

type Piece = { location: string }
const [out, ...uids] = process.argv.slice(2)
const store = await fetchAvatarStore()
const characters: unknown[] = []
const weapons = new Map<string, Piece>()
const artifacts = new Map<string, Piece>()
let first: unknown

// la stessa vetrina letta due volte non raddoppia i pezzi
const add = (to: Map<string, Piece>, pieces: unknown[], own: boolean) => {
  for (const p of pieces as Piece[]) {
    const { location, ...rest } = p
    const key = JSON.stringify(rest)
    if (!to.has(key)) to.set(key, { ...p, location: own ? location : '' })
  }
}

for (const [i, uid] of uids.entries()) {
  const data = await fetchEnka(uid)
  const { good, imported, skipped } = enkaToGood(data, store)
  if (i === 0) {
    first = data
    characters.push(...good.characters)
  }
  add(weapons, good.weapons, i === 0)
  add(artifacts, good.artifacts, i === 0)
  console.log(
    `UID ${i + 1}: ${imported.join(', ') || 'vetrina vuota o nascosta'}; ${good.artifacts.length} manufatti, ${skipped.length} saltati`
  )
}

const good = {
  format: 'GOOD',
  source: 'Scanner',
  version: 2,
  characters,
  weapons: [...weapons.values()],
  artifacts: [...artifacts.values()],
}
writeFileSync(out, JSON.stringify({ enka: first, good }))
console.log(
  `Totale: ${characters.length} personaggi, ${weapons.size} armi, ${artifacts.size} manufatti`
)
