import { reactionData, resonanceData } from '@genshin-optimizer/engine/formulas'
import { reactionEnablers } from '@genshin-optimizer/engine/sim'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { pagesRotation } from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  ElementKey,
  GenderKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { getTeamDataCalc } from '@genshin-optimizer/gi/ui'
import type { CalcResult, UIData } from '@genshin-optimizer/gi/uidata'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import { statsUsed } from '../TeamOptimize/statsUsed'

/** Who gives a part of a buff: a member, or the party as a whole */
export type BuffGiver = CharacterKey | 'resonance' | 'reaction'

/** A stat the team raises for a member (or the enemy's RES it lowers), all its sources together */
export interface MemberBuff {
  stat: string
  value: number
  info: CalcResult['info']
  /** The most first */
  givers: { from: BuffGiver; value: number }[]
}

/** Buffs of the same amount from the same givers, told as one */
export function sameBuffs(buffs: readonly MemberBuff[]): MemberBuff[][] {
  const same = new Map<string, MemberBuff[]>()
  for (const buff of buffs) {
    const key = JSON.stringify([
      buff.info.unit ?? '',
      ...buff.givers.map(({ from, value }) => [from, value.toFixed(4)]),
    ])
    same.set(key, [...(same.get(key) ?? []), buff])
  }
  return [...same.values()]
}

export interface MemberBuffs {
  /** What its hits, reactions and heals count */
  used: MemberBuff[]
  /** What none of them does */
  unused: MemberBuff[]
}

/** (its lists of stats, which name every one of them) */
const NOT_HITS: readonly string[] = ['basic', 'custom']

const byAmount = (a: { value: number }, b: { value: number }) =>
  Math.abs(b.value) - Math.abs(a.value)

const ORDER = [
  /^(base)?(atk|hp|def)_?$/,
  /^eleMas$/,
  /^crit/,
  /^enerRech_$/,
  /_enemyRes_$/,
  /^all_dmg_$/,
  /_dmg_$/,
  /_crit/,
]
const orderOf = (stat: string) => {
  const i = ORDER.findIndex((kind) => kind.test(stat))
  return i < 0 ? ORDER.length : i
}

const {
  lunarBloom,
  lunarCharged,
  lunarCrystallize,
  stellarConduct,
  stellarSwirl,
} = reactionEnablers
/** The elements a reaction needs in the party, and who turns it into its Lunar or Stellar version */
const REACTION_NEEDS: Partial<
  Record<string, [elements: ElementKey[], from?: readonly CharacterKey[]]>
> = {
  overloaded: [['pyro', 'electro']],
  electrocharged: [['hydro', 'electro']],
  lunarcharged: [['hydro', 'electro'], lunarCharged],
  superconduct: [['cryo', 'electro']],
  stellarconduct: [['cryo', 'electro'], stellarConduct],
  shattered: [['hydro', 'cryo']],
  burning: [['pyro', 'dendro']],
  bloom: [['hydro', 'dendro']],
  lunarbloom: [['hydro', 'dendro'], lunarBloom],
  burgeon: [['hydro', 'dendro', 'pyro']],
  hyperbloom: [['hydro', 'dendro', 'electro']],
  lunarcrystallize: [['hydro', 'geo'], lunarCrystallize],
  pyroSwirl: [['anemo', 'pyro']],
  hydroSwirl: [['anemo', 'hydro']],
  electroSwirl: [['anemo', 'electro']],
  cryoSwirl: [['anemo', 'cryo']],
  stellarswirl: [['anemo', 'cryo'], stellarSwirl],
  stellarswirl_vortex1: [['anemo', 'cryo'], stellarSwirl],
  stellarswirl_vortex2: [['anemo', 'cryo'], stellarSwirl],
}

/** Whether the party can have a reaction (a member's page has every one its element takes part in) */
function canHave(reaction: string, members: readonly CharacterKey[]) {
  const needs = REACTION_NEEDS[reaction]
  if (!needs) return true
  const [elements, from] = needs
  const party = members.map(getCharEle)
  return (
    elements.every((element) => party.includes(element)) &&
    (!from || members.some((key) => from.includes(key)))
  )
}

/** Whether its formulas read a stat, or its rotation's hits trigger the reaction it is for */
function readsStat(
  data: UIData,
  characterKey: CharacterKey,
  members: readonly CharacterKey[],
  reactions: readonly string[]
) {
  const read = new Set(
    reactions.flatMap((reaction) => ['eleMas', `${reaction}_dmg_`])
  )
  for (const [section, results] of Object.entries(data.getDisplay()))
    if (!NOT_HITS.includes(section))
      for (const [name, result] of Object.entries(results)) {
        if (
          section === 'reaction' &&
          !canHave(name, members) &&
          !reactions.includes(name)
        )
          continue
        // (every weapon's are there, and the Moonsign's for any team)
        if (result.isEmpty || !result.value) continue
        for (const stat of statsUsed(result, characterKey) ?? []) read.add(stat)
      }
  return (stat: string) => {
    // (its page can show hits that don't CRIT: the rotation's do)
    const crit = /^(.*_)?crit(Rate|DMG)_$/.exec(stat)
    return (
      read.has(stat) || (!!crit && (!crit[1] || read.has(`${crit[1]}dmg_`)))
    )
  }
}

const PARTY_WIDE = [
  ['resonance', resonanceData.teamBuff],
  ['reaction', reactionData.teamBuff],
] as const
/**
 * What the party as a whole gives of a stat: each member has a copy of it for itself, which counts
 * as its own where it can raise that stat too (every artifact set is in its formulas)
 */
const partyParts = (data: UIData, stat: string) =>
  PARTY_WIDE.flatMap(([from, given]) => {
    const value = [given?.premod, given?.total]
      .map((nodes) => (nodes as Partial<Record<string, NumNode>>)?.[stat])
      .reduce((sum, node) => sum + (node ? data.get(node).value : 0), 0)
    return value ? [{ from, value }] : []
  })

/** The reactions a member's hits trigger in the rotation its pages go by */
export const reactionsOf = (
  database: ArtCharDatabase,
  teamId: string,
  characterKey: CharacterKey
) => [
  ...new Set(
    (pagesRotation(database, teamId)?.attacks?.[characterKey] ?? []).flatMap(
      ({ path, reaction }) => [
        // (one of its own: with an enemy's element, the party alone may not have it)
        ...(path[0] === 'reaction' ? [path[1]] : []),
        ...(reaction ? [reaction] : []),
      ]
    )
  ),
]

/** What its team gives a member, as its Optimize tab counts it: as most of its hits in the rotation have it, but for what is set by hand */
export function memberBuffs(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  { characterKey, teamCharId }: TeamOptMember,
  members: readonly CharacterKey[]
): MemberBuffs | undefined {
  const data = getTeamDataCalc(
    database,
    teamId,
    gender,
    teamCharId,
    0,
    undefined,
    undefined,
    undefined,
    true
  )?.[characterKey]?.target
  if (!data) return undefined
  // (a Traveler's source carries its gender: "TravelerGeoF")
  const giverOf = (source: string): BuffGiver =>
    members.find(
      (key) =>
        key === source || (key.startsWith('Traveler') && source.startsWith(key))
    ) ?? (source as BuffGiver)
  const parts = (result: CalcResult): { from: BuffGiver; value: number }[] =>
    result.info.source
      ? [{ from: giverOf(result.info.source), value: result.value }]
      : (result.meta.ops as CalcResult[]).flatMap(parts)

  const { total, premod, enemy } = data.getTeamBuff() as Partial<
    Record<string, Record<string, CalcResult>>
  >
  const byStat = new Map<string, MemberBuff>()
  for (const results of [premod, total, enemy])
    for (const result of Object.values(results ?? {})) {
      const stat = result.info.path
      if (!stat || result.isEmpty || !result.value) continue
      const known = byStat.get(stat)
      const givers = new Map(known?.givers.map((g) => [g.from, g.value]))
      for (const { from, value } of parts(result))
        if (value) givers.set(from, (givers.get(from) ?? 0) + value)
      byStat.set(stat, {
        stat,
        value: (known?.value ?? 0) + result.value,
        info: result.info,
        givers: [...givers]
          .map(([from, value]) => ({ from, value }))
          .sort(byAmount),
      })
    }
  for (const buff of byStat.values()) {
    const own = buff.givers.find(({ from }) => from === characterKey)
    const party = own ? partyParts(data, buff.stat) : []
    if (!own || !party.length) continue
    const rest = own.value - party.reduce((sum, { value }) => sum + value, 0)
    buff.givers = [
      ...buff.givers.filter((giver) => giver !== own),
      ...party,
      ...(Math.abs(rest) > 1e-6 ? [{ from: characterKey, value: rest }] : []),
    ].sort(byAmount)
  }
  const buffs = [...byStat.values()].sort(
    (a, b) => orderOf(a.stat) - orderOf(b.stat)
  )
  const reads = readsStat(
    data,
    characterKey,
    members,
    reactionsOf(database, teamId, characterKey)
  )
  return {
    used: buffs.filter(({ stat }) => reads(stat)),
    unused: buffs.filter(({ stat }) => !reads(stat)),
  }
}
