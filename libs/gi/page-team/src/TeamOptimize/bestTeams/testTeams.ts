// juanlab: find the best teams, a small library and database for the tests
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { i18n } from 'i18next'
import { kqmRotationId } from '../rotationStore'
import type { LibraryRotation, RotationLibrary } from './rotationLibrary'

/** The names as the page gives them: the keys, but for the ones here */
export const testNames = (names: Partial<Record<string, string>> = {}) => ({
  i18n: {
    t: (key: string) => {
      const name = key.split(':').pop() ?? key
      return names[name] ?? name
    },
  } as unknown as i18n,
  gender: 'F' as const,
})

export const libraryTeam: CharacterKey[] = [
  'HuTao',
  'Yelan',
  'Xingqiu',
  'Zhongli',
]

export const entry = (
  members: CharacterKey[],
  text: string,
  over: Partial<LibraryRotation> = {}
): LibraryRotation => ({
  members,
  main: members[0]!,
  text,
  seconds: 20,
  constellations: {},
  dps: 70000,
  source: {
    name: 'KQM database',
    url: 'https://db.kqm.gg/db/abcdef',
    author: 'someone',
  },
  ...over,
})

export const libraryOf = (...entries: LibraryRotation[]): RotationLibrary => {
  const library: RotationLibrary = {}
  for (const e of entries) {
    const teams = (library[e.main] ??= {})
    ;(teams[[...e.members].sort().join('|')] ??= []).push(e)
  }
  return library
}

/** Plays clean at C0 */
export const TEXT =
  'Zhongli hE -> Xingqiu E Q N1 -> Yelan E Q N2 -> HuTao E 8[N2 CA J] 3[N5] -> Zhongli'

export function testDatabase() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const team = (members: CharacterKey[], text = '') => {
    const id = database.teams.new({
      loadoutData: members.map((key) => ({
        teamCharId: database.teamChars.new(key),
      })) as LoadoutDatum[],
    })
    if (text) database.teams.setRotationField(kqmRotationId(id), 'Text', text)
    return id
  }
  return { database, team }
}

/** All that a database holds, to compare */
export const stored = (database: ArtCharDatabase) =>
  JSON.stringify(database.storage.entries)
