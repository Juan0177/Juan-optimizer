import type { IConditionalValues } from '@genshin-optimizer/engine/formulas'
import { energyCalcData } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import type { ItemConditionalCtx } from './itemConditionals'
import { isStellarAttackPath, itemConditionals } from './itemConditionals'
import { teamOptMembers } from './members'
import {
  tabEnemyFreezeImmune,
  tabEnemyInnateAura,
  tabStartHp,
} from './teamEnemy'

/** The rule-based conditionals for a member (what it does in the rotation, its team's elements) */
export function memberCtx(
  database: ArtCharDatabase,
  teamId: string,
  characterKey: CharacterKey,
  teamOpt: Pick<TeamOpt, 'attacks' | 'rotationTime'>,
  /** The KQM tab's (its own enemy) or Team optimize's */
  kqm: boolean
): ItemConditionalCtx {
  const members = teamOptMembers(database, teamId)
  const attacks = new Set<ItemConditionalCtx['attacks'][number]>()
  const kinds = ['normal', 'charged', 'plunging', 'skill', 'burst'] as const
  let ownStellar = false
  let ownLunar = false
  for (const attack of teamOpt.attacks[characterKey] ?? []) {
    if (!((attack.hits ?? 1) > 0)) continue
    const text = attack.path.join('.').toLowerCase()
    // (by its talent: a Burst hit named "skillDmg" is a Burst's; a passive's or constellation's
    // hit by its name, "secondAimedCharged")
    const talent = kinds.find((kind) => kind === attack.path[0])
    if (talent) attacks.add(talent)
    else for (const kind of kinds) if (text.includes(kind)) attacks.add(kind)
    if (isStellarAttackPath(attack.path)) ownStellar = true
    if (text.includes('lunar')) ownLunar = true
  }
  const elements = members.map((m) => getCharEle(m.characterKey))
  const auras = new Set<string>(
    elements.filter((e) => e !== 'anemo' && e !== 'geo')
  )
  for (const attacks of Object.values(teamOpt.attacks))
    for (const attack of attacks ?? [])
      if (isStellarAttackPath(attack.path)) auras.add('stellar')
  const innateAura = tabEnemyInnateAura(database, teamId, kqm)
  if (innateAura) auras.add(innateAura)
  const own = getCharEle(characterKey)
  const startHp = tabStartHp(database, teamId, kqm)?.[characterKey]
  return {
    attacks: [...attacks],
    auras: [...auras],
    freezeImmune: tabEnemyFreezeImmune(database, teamId, kqm),
    ...(innateAura ? { innateAura } : {}),
    otherElements: new Set(elements.filter((e) => e !== own)).size,
    element: own,
    ownStellar,
    zeroEnergy: energyCalcData[characterKey]?.burstCost === 0,
    burstCost: energyCalcData[characterKey]?.burstCost,
    elements: [...new Set(elements)],
    ownLunar,
    ...(startHp !== undefined && startHp < 1 ? { startHp } : {}),
    lowHp: characterKey === 'HuTao',
    chainBreaker: members.filter(
      (m) =>
        getCharEle(m.characterKey) !== own ||
        getCharStat(m.characterKey).region === 'natlan'
    ).length,
    teamEnergy: members.reduce(
      (n, m) => n + (energyCalcData[m.characterKey]?.burstCost ?? 0),
      0
    ),
    ...(teamOpt.rotationTime && teamOpt.rotationTime > 0
      ? { rotationTime: teamOpt.rotationTime }
      : {}),
  }
}

/** Whether Team optimize decides the unset gear effects by rule (off: each member's own only) */
export const teamRuleOptions = { enabled: true }

const ruleCache = new WeakMap<object, Map<string, TeamRules>>()
const timedTtds = new WeakMap<object, boolean>()
/**
 * Whether the rotation times Thrilling Tales of Dragon Slayers itself, per attack list: the rules
 * are read for every unset conditional the simulation looks up, and scanning hundreds of attacks
 * each time took seconds of a run's preparation
 */
function hasTimedTtds(attacks: TeamOpt['attacks']) {
  let timed = timedTtds.get(attacks)
  if (timed === undefined) {
    timed = Object.values(attacks).some((list) =>
      list?.some(
        (a) =>
          a.states?.some(
            (s) => s.path[0] === 'ThrillingTalesOfDragonSlayers'
          ) ||
          a.limits?.some((l) => l.path[0] === 'ThrillingTalesOfDragonSlayers')
      )
    )
    timedTtds.set(attacks, timed)
  }
  return timed
}
export function teamRuleInputs(database: ArtCharDatabase, teamId: string) {
  return {
    enabled: teamRuleOptions.enabled,
    freezeImmune: tabEnemyFreezeImmune(database, teamId, false),
    innateAura: tabEnemyInnateAura(database, teamId, false),
    startHp: tabStartHp(database, teamId, false),
    rotationTime: database.teams.get(teamId)?.teamOpt?.rotationTime,
  }
}

const CONTEXTS_KEPT = 256
const byContext = new Map<string, IConditionalValues>()
type TeamRules = Partial<Record<CharacterKey, IConditionalValues>>

/**
 * Team optimize's weapon and set effects where a member's own switch is unset: decided by rule
 * from what it does in the rotation, the team's elements and the enemy, as on the KQM tab. Its own
 * switches win over them (`TeamDataOverrides.extraConditionals`).
 */
export function teamRuleConditionals(
  database: ArtCharDatabase,
  teamId: string,
  attacks: TeamOpt['attacks']
): TeamRules {
  if (!teamRuleOptions.enabled) return {}
  const members = teamOptMembers(database, teamId).map((m) => m.characterKey)
  const inputs = teamRuleInputs(database, teamId)
  if (hasTimedTtds(attacks)) inputs.rotationTime = undefined
  const { rotationTime } = inputs
  const key = JSON.stringify([teamId, members, inputs])
  let byTeam = ruleCache.get(attacks)
  if (!byTeam) ruleCache.set(attacks, (byTeam = new Map()))
  const cached = byTeam.get(key)
  if (cached) return cached
  const rules: TeamRules = Object.fromEntries(
    members.map((ck) => {
      // (the rules read only this summary: rotations that agree on it share them)
      const ctx = memberCtx(
        database,
        teamId,
        ck,
        { attacks, rotationTime },
        false
      )
      const ctxKey = JSON.stringify(ctx)
      let conditional = byContext.get(ctxKey)
      if (!conditional) {
        conditional = itemConditionals(ctx).conditional
        byContext.set(ctxKey, conditional)
        if (byContext.size > CONTEXTS_KEPT)
          byContext.delete(byContext.keys().next().value!)
      }
      return [ck, conditional]
    })
  )
  byTeam.set(key, rules)
  return rules
}
