import {
  type RotationCalculation,
  TALENT_LEVEL_KITS,
  type TalentIndices,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { type UIData, uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { read } from '@genshin-optimizer/gi/wr'
import { getTeamDataWith, type TeamDataOverrides } from './data'
import type { TeamOptMember } from './members'
import { attackDamageOutcomes } from './teamRotationHits'

/**
 * Team calculations kept for reuse, the most recently read: each is a whole team's data, and a
 * rotation played with many candidate sets (their states in every context) makes thousands
 */
const TEAMS_KEPT = 16

interface StatReads {
  sheets: Set<string>
  values: Map<string, number | undefined>
}

// Include missing switches, branch tests and buffs evaluated in another member's data.
function collectSheets(data: UIData, sheets: Set<string>) {
  for (const node of data.nodes.keys())
    if (node.operation === 'read' && node.path[0] === 'conditional')
      sheets.add(node.path[1])
  for (const child of data.children.values()) collectSheets(child, sheets)
}

/**
 * Evaluate a heal or stat in the timeline's buff context, without changing the saved build.
 * `kept`: the characters of the keys of the values and damage it keeps.
 */
export function rotationCalculation(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  overrides: TeamDataOverrides = {}
): RotationCalculation & { kept: () => number } {
  const teams = new Map<string, ReturnType<typeof uiDataForTeam> | undefined>()
  const stats = new Map<string, StatReads>()
  let kept = 0
  const calculate: RotationCalculation = (
    characterKey,
    path,
    states,
    onField
  ) => {
    const statKey = JSON.stringify([onField, characterKey, path])
    let stat = stats.get(statKey)
    if (!stat) {
      stat = { sheets: new Set(), values: new Map() }
      stats.set(statKey, stat)
    }
    const { sheets, values } = stat
    // Team switches shadow a member's whole sheet, even when only one switch changed.
    const keyOf = () =>
      sheets.size
        ? JSON.stringify(states.filter((s) => sheets.has(s.path[0])))
        : ''
    let valueKey = keyOf()
    if (values.has(valueKey)) return values.get(valueKey)
    const key = JSON.stringify([states, onField])
    let data = teams.get(key)
    if (teams.has(key)) teams.delete(key)
    else {
      const team = getTeamDataWith(database, teamId, { ...overrides, states })
      data = team?.[onField]
        ? uiDataForTeam(
            { [onField]: team[onField], ...team },
            gender,
            onField,
            {},
            true
          )
        : undefined
      if (teams.size >= TEAMS_KEPT) teams.delete(teams.keys().next().value!)
    }
    teams.set(key, data)
    const target = data?.[characterKey]?.target
    const value = target?.get({ ...read(), path }).value
    const out =
      typeof value === 'number' && Number.isFinite(value) ? value : undefined
    const before = sheets.size
    if (target) collectSheets(target.origin, sheets)
    // A newly taken branch can read more sheets. Old keys omit those inputs.
    if (sheets.size !== before) {
      values.clear()
      valueKey = keyOf()
    }
    values.set(valueKey, out)
    kept += statKey.length + valueKey.length
    return out
  }
  const damageCache = new Map<string, ReturnType<typeof attackDamageOutcomes>>()
  calculate.damage = (characterKey, attack) => {
    const key = JSON.stringify([characterKey, attack])
    if (!damageCache.has(key)) {
      damageCache.set(
        key,
        attackDamageOutcomes(
          database,
          teamId,
          gender,
          characterKey,
          attack,
          overrides
        )
      )
      kept += key.length
    }
    return damageCache.get(key)
  }
  return Object.assign(calculate, { kept: () => kept })
}

/** Talent levels already read, per database: the members' characters and overrides as their key */
const talentsRead = new WeakMap<
  ArtCharDatabase,
  Map<string, Partial<Record<CharacterKey, TalentIndices>>>
>()
const TALENTS_KEPT = 32

/**
 * The members' talent levels as the formulas index them (boosts from constellations and teammates
 * in), for a simulation played without the team's stats whose kits read them (`TALENT_LEVEL_KITS`);
 * none to read: undefined. `calculate`: a calculation to read them from, else one made for it.
 */
export function rotationTalents(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  members: TeamOptMember[],
  overrides: TeamDataOverrides = {},
  calculate?: RotationCalculation
): Partial<Record<CharacterKey, TalentIndices>> | undefined {
  const keys = members.map((m) => m.characterKey)
  if (!keys.some((k) => TALENT_LEVEL_KITS.has(k))) return undefined
  const key = JSON.stringify([
    teamId,
    gender,
    members.map((m) => {
      const own = m.isTc
        ? database.buildTcs.get(m.loadoutDatum.buildTcId)?.character
        : database.chars.get(m.characterKey)
      const char = { ...own, ...overrides.characters?.[m.characterKey] }
      return [m.characterKey, char.talent, char.constellation]
    }),
  ])
  let read = talentsRead.get(database)
  const kept = read?.get(key)
  if (kept) return kept
  const calc =
    calculate ?? rotationCalculation(database, teamId, gender, overrides)
  const talents = Object.fromEntries(
    keys.flatMap((k) => {
      const index = (talent: string) =>
        calc(k, ['total', `${talent}Index`], [], keys[0])
      const [auto, skill, burst] = ['auto', 'skill', 'burst'].map(index)
      return auto === undefined || skill === undefined || burst === undefined
        ? []
        : [[k, { auto, skill, burst }]]
    })
  ) as Partial<Record<CharacterKey, TalentIndices>>
  if (!read) talentsRead.set(database, (read = new Map()))
  if (read.size >= TALENTS_KEPT) read.delete(read.keys().next().value!)
  read.set(key, talents)
  return talents
}
