import {
  calibrateDirectStats,
  type TeamOptMember,
} from '@genshin-optimizer/engine/team'
import {
  type ArtCharDatabase,
  type BuildTc,
  type DirectStatKey,
  initCharTC,
} from '@genshin-optimizer/gi/db'
import { directStatsSets, type EnkaStatDraft } from './directStatsEnka'

export type StatText = Partial<Record<DirectStatKey, string>>
export interface StatDraft {
  build: BuildTc
  text: StatText
}

export function createStatDraft(
  database: ArtCharDatabase,
  member: TeamOptMember
): StatDraft {
  const { characterKey, loadoutDatum, isTc } = member
  const saved = database.buildTcs.get(loadoutDatum.buildTcId)
  const source = isTc || saved?.directStats ? saved : undefined
  if (source)
    return {
      build: structuredClone(source),
      text: Object.fromEntries(
        Object.entries(source.directStats?.totals ?? {}).map(([key, value]) => [
          key,
          String(value),
        ])
      ),
    }

  const { key, level, ascension, refinement } =
    database.teams.getLoadoutWeapon(loadoutDatum)
  const { setNum } = database.teams.getLoadoutArtifactData(loadoutDatum)
  const build = initCharTC(characterKey, key)
  build.weapon = { key, level, ascension, refinement }
  build.artifact.sets = directStatsSets(setNum ?? {})
  return { build, text: {} }
}

export function importStatDraft(
  { build }: StatDraft,
  { totals, character, weapon, sets }: EnkaStatDraft
): StatDraft {
  return {
    build: {
      ...build,
      character,
      weapon,
      artifact: { ...build.artifact, sets },
    },
    text: Object.fromEntries(
      Object.entries(totals).map(([key, value]) => [
        key,
        String(Number(value.toFixed(2))),
      ])
    ),
  }
}

export const statNumber = (s: string) =>
  Number(
    s
      .trim()
      .replace(/,(?=\d{3}(?:\D|$))/g, '')
      .replace(',', '.')
      .replace(/%$/, '')
  )

export function prepareStatBuild(
  database: ArtCharDatabase,
  teamCharId: string,
  draft: StatDraft,
  name: string
) {
  const { build, text } = draft
  const totals = Object.fromEntries(
    Object.entries(text)
      .filter(([, raw]) => raw.trim())
      .map(([key, raw]) => [key, statNumber(raw)])
  )
  const validated = database.buildTcs.validate({
    ...build,
    name,
    srcTeamCharId: teamCharId,
    character:
      build.character ??
      (build.keptCharacter
        ? undefined
        : database.chars.get(build.characterKey)),
  })
  const directStats =
    validated && calibrateDirectStats(database, validated, totals)
  return directStats && validated ? { ...validated, directStats } : undefined
}
