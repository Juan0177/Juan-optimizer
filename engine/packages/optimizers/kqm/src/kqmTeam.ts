import type { SimGear } from '@genshin-optimizer/engine/sim'
import {
  ENLIGHTENED_CHARACTERS,
  HEXEREI_CHARACTERS,
} from '@genshin-optimizer/engine/sim'
import type { TeamDataOverrides } from '@genshin-optimizer/engine/team'
import {
  itemConditionals,
  memberCtx,
  teamOptBonusStats,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys, allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptAttack,
  TeamOptBuffState,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import { kqmArtData, kqmSetsId } from './kqmArtifacts'
import { kqmMemberConstellation, kqmTalentLevel } from './kqmSettings'
import type { MemberSpace } from './kqmSpace'
import type { KqmBuild, KqmResult, KqmTeamOption } from './kqmTypes'
import { KQM_ONE_COPY } from './kqmWeaponSources'
import { kqmWeaponData, kqmWeapons } from './kqmWeapons'

/**
 * Per member, how much less Energy Recharge it needs with the team's weapons: what KQM mode's
 * weapon window sets for each weapon (`TeamOptKqm.weaponEnergy`), added up over the team's
 * weapons, a weapon two members wield counted for each (each makes its own particles, as Team
 * optimize counts each weapon). (Team optimize's settings for the user's own weapons play no part.)
 */
export function kqmEnergyRelief(
  weaponKeys: readonly WeaponKey[],
  teamOpt: Pick<TeamOpt, 'kqm'>
): Partial<Record<CharacterKey, number>> {
  const relief: Partial<Record<CharacterKey, number>> = {}
  for (const key of weaponKeys)
    for (const [ck, v] of Object.entries(
      teamOpt.kqm?.weaponEnergy?.[key] ?? {}
    ) as [CharacterKey, number][])
      relief[ck] = (relief[ck] ?? 0) + v
  return relief
}

/**
 * What a KQM calculation takes instead of the team's own: none of the members' gear switches or
 * bonus stats (their builds' settings), and once KQM has its own (set up from the team's), its own
 * kit and team switches and enemy instead of the members' and the team's
 */
export const kqmOwnSettings = (kqm: TeamOptKqm | undefined) => ({
  ownBuild: false,
  ...(kqm?.teamConditional
    ? { ownKit: false, teamConditional: kqm.teamConditional }
    : {}),
  ...(kqm?.enemy ? { enemy: kqm.enemy.enemyOverride } : {}),
})

/**
 * Per optimized member, the weapon and set effects counted by rule where nobody set them (see
 * `itemConditionals`): from what it does in the rotation and the team's elements
 */
export function kqmRuleConditionals(
  database: ArtCharDatabase,
  teamId: string,
  teamOpt: Pick<TeamOpt, 'attacks' | 'rotationTime'>
): Partial<Record<CharacterKey, ReturnType<typeof itemConditionals>>> {
  return Object.fromEntries(
    teamOptMembers(database, teamId).map((m) => {
      const rules = itemConditionals(
        memberCtx(database, teamId, m.characterKey, teamOpt, true),
        {
          weapons: kqmWeapons(m.characterKey, undefined, { all: true }).map(
            (w) => w.key
          ),
        }
      )
      // a Hexerei member has done its Witch's Homework (kqmsim's default): its bonuses apply even
      // alone, the Secret Rite effects with two or more (the sheets' tally)
      if (HEXEREI_CHARACTERS.includes(m.characterKey))
        rules.conditional[m.characterKey] = {
          ...rules.conditional[m.characterKey],
          lockHomework: 'on',
        }
      // an Enlightened member has done its Enlightenment quest (7.4 beta kits)
      if (ENLIGHTENED_CHARACTERS.includes(m.characterKey))
        rules.conditional[m.characterKey] = {
          ...rules.conditional[m.characterKey],
          lockEnlightened: 'on',
        }
      return [m.characterKey, rules]
    })
  )
}

/**
 * The calculation overrides of a KQM result's builds, as its run counts them: their weapons and
 * artifacts, level 90 at the result's constellations and the KQM talents, the gear effects on by
 * rule for the rotation it played, KQM mode's own passive switches and the extra buffs. What a
 * page reads one of its builds' attacks or stats with (never the members' own builds).
 */
export function kqmTeamOverrides(
  database: ArtCharDatabase,
  teamId: string,
  teamOpt: TeamOpt,
  result: Pick<KqmResult, 'builds' | 'constellations' | 'played'>
): TeamDataOverrides {
  const kqm = teamOpt.kqm ?? defaultTeamOptKqm
  const keys = teamOptMembers(database, teamId).map((m) => m.characterKey)
  const talent = kqmTalentLevel(kqm)
  const arts: NonNullable<TeamDataOverrides['arts']> = {}
  const weapons: NonNullable<TeamDataOverrides['weapons']> = {}
  const characters: NonNullable<TeamDataOverrides['characters']> = {}
  for (const [ck, build] of Object.entries(result.builds) as [
    CharacterKey,
    KqmBuild,
  ][]) {
    arts[ck] = kqmArtData(build)
    weapons[ck] = kqmWeaponData(build.weapon, ck)
    characters[ck] = {
      level: 90,
      ascension: 6,
      constellation:
        result.constellations[ck] ?? kqmMemberConstellation(ck, kqm),
      talent: { auto: talent, skill: talent, burst: talent },
    }
  }
  const rules = kqmRuleConditionals(database, teamId, {
    attacks: result.played?.attacks ?? teamOpt.attacks,
    rotationTime: result.played ? undefined : teamOpt.rotationTime,
  })
  return {
    arts,
    weapons,
    characters,
    extraConditionals: Object.fromEntries(
      Object.entries(rules).map(([ck, rule]) => [ck, rule!.conditional])
    ) as NonNullable<TeamDataOverrides['extraConditionals']>,
    conditionalOverrides: kqm.passives,
    bonusStats: teamOptBonusStats(teamOpt, keys),
    ...kqmOwnSettings(kqm),
  }
}

/**
 * Where a member's search starts: the first allowed weapon, set and main stats, no placed rolls.
 * Only the KQM settings decide it (never the member's own gear), so a run's builds are the same
 * whatever the user has equipped.
 */
export function startBuild(
  space: MemberSpace,
  standard: KqmStandard,
  /** One-copy weapons (`KQM_ONE_COPY`) the members before it start with */
  claimed: ReadonlySet<string> = new Set()
): KqmBuild {
  return {
    weapon: space.weapons.find((w) => !claimed.has(w.key)) ?? space.weapons[0],
    sets: space.four[0] ? { [space.four[0]]: 4 } : {},
    mains: { ...space.mains[0] },
    rolls: {},
    ...(standard !== 'kqms' && { standard }),
  }
}

const SET_KEYS: ReadonlySet<string> = new Set(allArtifactSetKeys)

const WEAPON_KEYS: ReadonlySet<string> = new Set(allWeaponKeys)

function attackBuffKeep(
  state: Partial<Record<CharacterKey, KqmBuild>>,
  dyn?: CharacterKey,
  dynSets?: ReadonlySet<string>
) {
  return (s: Pick<TeamOptBuffState, 'owner' | 'path'>) => {
    if (s.owner === 'team') return true
    const build = state[s.owner as CharacterKey]
    const key = s.path[0]
    if (!build || !key) return true
    if (WEAPON_KEYS.has(key)) return build.weapon.key === key
    if (SET_KEYS.has(key))
      return dyn !== undefined && s.owner === dyn
        ? !dynSets || dynSets.has(key)
        : !!build.sets[key as ArtifactSetKey]
    return true
  }
}

function pruneAttack(
  a: TeamOptAttack,
  keep: (s: Pick<TeamOptBuffState, 'owner' | 'path'>) => boolean
): TeamOptAttack {
  const prune = <T extends Pick<TeamOptBuffState, 'owner' | 'path'>>(
    list: T[]
  ) => list.filter(keep)
  const { states, limits, ...rest } = a
  const next: TeamOptAttack = { ...rest }
  if (states) {
    const p = prune(states)
    if (p.length) next.states = p
  }
  if (limits) {
    const p = prune(limits)
    if (p.length) next.limits = p
  }
  if (a.reactionContributorStates)
    next.reactionContributorStates = Object.fromEntries(
      Object.entries(a.reactionContributorStates).map(([k, v]) => [
        k,
        v && prune(v),
      ])
    )
  if (a.statSnapshots)
    next.statSnapshots = a.statSnapshots.map((snap) => ({
      ...snap,
      states: prune(snap.states),
    }))
  return next
}

/**
 * A problem's attacks, where only `dyn`'s artifacts vary: a buff state or limit of a set or weapon
 * that no build in it can have (another member's set or weapon not on it, a weapon `dyn` does not
 * hold) counts nothing there (its sheet needs the pieces or the weapon), so it is dropped, and the
 * attacks it split are merged again. (A replay's candidate windows split them for every option.)
 * `dynSets`: the sets `dyn` may have in it (absent: any). An attack with a limit on some of its
 * hits is not merged: the limit would cover fewer of them.
 */
export function kqmProblemAttacks(
  attacks: TeamOpt['attacks'],
  dyn: CharacterKey,
  state: Partial<Record<CharacterKey, KqmBuild>>,
  dynSets?: ReadonlySet<string>
): TeamOpt['attacks'] {
  return mergeAttacks(attacks, attackBuffKeep(state, dyn, dynSets)).out
}

function mergeAttacks(
  attacks: TeamOpt['attacks'],
  keep: ReturnType<typeof attackBuffKeep>
) {
  const out: TeamOpt['attacks'] = {}
  let chars = 0
  for (const [ck, list] of Object.entries(attacks) as [
    CharacterKey,
    TeamOptAttack[] | undefined,
  ][]) {
    if (!list) continue
    const merged = new Map<string, TeamOptAttack>()
    for (const a of list) {
      const next = pruneAttack(a, keep)
      const partial = next.limits?.some((l) => l.hits > 0 && l.hits < a.hits)
      const id = partial
        ? `#${merged.size}`
        : JSON.stringify({ ...next, hits: 0 })
      const same = merged.get(id)
      if (same) same.hits += a.hits
      else {
        merged.set(id, next)
        chars += partial ? JSON.stringify(next).length : id.length
      }
    }
    out[ck] = [...merged.values()]
  }
  return { out, chars }
}

// The only inputs to the gear predicate are the owner and the first path key.
export function createAttackCache(): typeof kqmProblemAttacks {
  type Ref = Parameters<ReturnType<typeof attackBuffKeep>>[0]
  const lists = new WeakMap<TeamOpt['attacks'], { id: number; refs: Ref[] }>()
  const recent = new Map<string, ReturnType<typeof mergeAttacks>>()
  // Bound large rotations too, using the serialized lengths already computed for merging.
  const maxChars = 2 * 1024 * 1024
  let retained = 0
  let next = 0
  return (attacks, dyn, state, dynSets) => {
    const keep = attackBuffKeep(state, dyn, dynSets)
    const list = lists.get(attacks)
    const keyOf = (id: number, refs: Ref[]) =>
      `${id}|${refs.map((s) => (keep(s) ? '1' : '0')).join('')}`
    let key: string
    let result: ReturnType<typeof mergeAttacks>
    if (list) {
      key = keyOf(list.id, list.refs)
      const hit = recent.get(key)
      if (hit) {
        recent.delete(key)
        recent.set(key, hit)
        return hit.out
      }
      result = mergeAttacks(attacks, keep)
    } else {
      const checks = new Map<string, Ref>()
      result = mergeAttacks(attacks, (s) => {
        const k = s.path[0]
        if (SET_KEYS.has(k) || WEAPON_KEYS.has(k))
          checks.set(`${s.owner}|${k}`, s)
        return keep(s)
      })
      const refs = [...checks.values()]
      lists.set(attacks, { id: ++next, refs })
      key = keyOf(next, refs)
    }
    if (result.chars > maxChars) return result.out
    retained += result.chars
    while (recent.size >= 32 || retained > maxChars) {
      const oldest = recent.keys().next().value!
      retained -= recent.get(oldest)!.chars
      recent.delete(oldest)
    }
    recent.set(key, result)
    return result.out
  }
}

/**
 * The run's team, then the best teams that change one member's weapon or sets (the others at
 * their best), by team damage: from the members' rankings, each a whole team's score. Options
 * that miss a requirement, or would give a one-copy weapon to a second member, are left out.
 */
export function kqmTopTeams(result: KqmResult, count = 10): KqmTeamOption[] {
  const own = Object.fromEntries(
    result.optimized.flatMap((ck) => {
      const b = result.builds[ck]
      return b ? [[ck, { weapon: b.weapon, sets: b.sets }]] : []
    })
  ) as KqmTeamOption['builds']
  const id = (b: Pick<KqmBuild, 'weapon' | 'sets'>) =>
    `${b.weapon.key}@${b.weapon.refinement}|${kqmSetsId(b.sets)}`
  const best = new Map<string, KqmTeamOption>()
  for (const ck of result.optimized) {
    const ranking = result.rankings[ck]
    const current = own[ck]
    if (!ranking || !current) continue
    const taken = new Set(
      Object.entries(own)
        .filter(([k]) => k !== ck)
        .map(([, b]) => b!.weapon.key)
        .filter((key) => KQM_ONE_COPY.includes(key))
    )
    for (const option of [...ranking.sets, ...ranking.weapons]) {
      if (option.unmet || option.compare) continue
      // (a one-copy weapon a teammate holds: only as its hand-over, the teammate's new build with it)
      if (taken.has(option.weapon.key) && !option.takenFrom) continue
      if (id(option) === id(current)) continue
      const key = `${ck}|${id(option)}`
      const seen = best.get(key)
      if (seen && seen.total >= option.total) continue
      const swapped = Object.fromEntries(
        Object.entries(option.team ?? {}).map(([k, b]) => [
          k,
          { weapon: b!.weapon, sets: b!.sets },
        ])
      )
      best.set(key, {
        changed: ck,
        builds: {
          ...own,
          ...(option.takenFrom ? swapped : {}),
          [ck]: { weapon: option.weapon, sets: option.sets },
        },
        total: option.total,
      })
    }
  }
  return [
    { builds: own, total: result.after.total },
    ...[...best.values()]
      .sort((a, b) => b.total - a.total)
      .slice(0, Math.max(0, count - 1)),
  ]
}

/** A build's weapon and sets as the rotation simulation plays them (set and weapon effects) */
export const kqmSimGear = (build: KqmBuild): SimGear => ({
  sets: { ...build.sets },
  weapon: build.weapon.key,
  refinement: build.weapon.refinement,
})
