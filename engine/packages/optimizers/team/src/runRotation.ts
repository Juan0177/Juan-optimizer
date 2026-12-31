import { sameData } from '@genshin-optimizer/common/util'
import type {
  FrameData,
  GearAnswers,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import {
  needsRotationCalculation,
  playsAs,
} from '@genshin-optimizer/engine/sim'
import type { TeamDataOverrides } from '@genshin-optimizer/engine/team'
import {
  type ArtifactAmounts,
  artifactData,
  hasAmounts,
  rotationCalculation,
  StatReadsKept,
  simTeamOf,
  tabStartHp,
  teamOptExtraBuffs,
  teamOptMembers,
  withArtifactStats,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import {
  allArtifactSlotKeys,
  type CharacterKey,
  type GenderKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedWeapon,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { teamOptResultGear } from './display'
import { remember } from './solveMemo'
import type { TeamOptBuilds, TeamOptResult } from './solveTypes'
import { type TeamGearContext, teamOptRunGear } from './teamState'

const ROTATION_CALCULATION_CACHE_CHARS = 4_000_000
/** Plays kept (a few MB each), and for each the last builds that gave it */
const PLAYS_KEPT = 32
const INPUTS_KEPT = 8
/** Builds and weapons whose stats, and what they play, are kept */
const VARIANTS_KEPT = 64

export interface TeamOptRunRotation {
  names: RotationMember[]
  text: string
  opener: string
  timing: RotationTimingSettings
  frameData: FrameData
}

export function teamOptRotationForRun(
  database: ArtCharDatabase,
  {
    teamId,
    gender,
    teamOpt,
    rotation,
    from,
  }: {
    teamId: string
    gender: GenderKey
    teamOpt: TeamOpt
    rotation?: TeamOptRunRotation
    /** The builds the run starts from (a warm start's, a ranked result's): its first play's */
    from?: Pick<TeamOptResult, 'builds' | 'weapons'>
  }
) {
  if (!rotation) return undefined
  try {
    const members = teamOptMembers(database, teamId)
    const keys = members.map((m) => m.characterKey)
    const replay = writtenTeamReplay({
      database,
      teamId,
      members,
      gender,
      teamOpt,
      ...rotation,
      includeEnergy: false,
    })
    if (!replay) return undefined
    const gear = teamOptRunGear(
      database,
      teamId,
      teamOpt,
      simTeamOf(members, database).gear
    )
    const startHp = tabStartHp(database, teamId)
    const extraBuffs = teamOptExtraBuffs(teamOpt, keys)
    const mainStatAssumptionLevel = teamOpt.assumeMaxMain ? 20 : 0
    /**
     * The stats a play reads (HP drains and heals, CRIT for Energy...) as `scoreInventoryGear`'s
     * replay reads them: with these builds and their weapons, and the extra buffs (a candidate
     * weapon's play reads them with the builds' weapon too: a set of stats per weapon would be a
     * play per weapon). `key`: what the pieces and weapons are, so a run can keep its problems.
     */
    const statsOf = (
      builds: Pick<TeamOptResult, 'builds' | 'weapons'>,
      more?: TeamGearContext['more']
    ) => {
      const found = teamOptResultGear(database, teamId, builds)
      const arts: TeamDataOverrides['arts'] = { ...found.arts }
      for (const [key, extra] of Object.entries(more ?? {}) as [
        CharacterKey,
        Record<string, number>,
      ][]) {
        const pieces = found.arts[key]
        if (!pieces) continue
        const data = artifactData({ [key]: pieces }, mainStatAssumptionLevel)
        arts[key] = withArtifactStats(data[key]!, extra)
      }
      const weapons = keys.map((k) => {
        const weapon = found.weapons[k]
        return (
          weapon &&
          `${weapon.key}:${weapon.level}:${weapon.ascension}:${weapon.refinement}`
        )
      })
      return {
        weapons,
        key: JSON.stringify([
          weapons,
          keys.map((k) =>
            found.arts[k]
              ?.map(
                (a) =>
                  `${a.setKey}:${a.slotKey}:${a.rarity}:${a.level}:${a.mainStatKey}:${a.substats.map((x) => `${x.key}=${x.accurateValue}`)}`
              )
              .sort()
          ),
          ...(more ? [more] : []),
        ]),
        overrides: {
          ...found,
          arts,
          ...extraBuffs,
          mainStatAssumptionLevel,
        },
      }
    }
    // (stat reads by what they depend on, kept across the plays of every set of builds)
    let reads = new StatReadsKept()
    const play = (
      equipped: typeof gear,
      stats?: ReturnType<typeof statsOf>,
      samples?: number
    ) => {
      if (reads.kept > ROTATION_CALCULATION_CACHE_CHARS)
        reads = new StatReadsKept()
      const calculate = rotationCalculation(
        database,
        teamId,
        gender,
        stats?.overrides,
        reads
      )
      return {
        calculate,
        played: replay({
          gear: equipped,
          overrides: stats?.overrides ?? {},
          calculate,
          samples,
        }),
      }
    }
    /** The members whose weapon the run may change */
    const wearers = teamOpt.optimizeWeapons
      ? keys.filter((key) => gear[key]?.candidates?.weapons?.length)
      : []
    // (a play that reads the team's stats is one per set of builds: the run plays it again with
    // the builds each round starts from, `TeamGearContext`)
    const readsStats = (equipped: typeof gear) =>
      needsRotationCalculation(keys, equipped, startHp)
    const fromStats = statsOf(
      warmStartGear(database, teamId, from ?? { builds: {}, weapons: {} })
    )
    const statsMemo = new Map<string, ReturnType<typeof statsOf>>()
    const statsIn = ({ builds, more, weaponIds }: TeamGearContext) => {
      const id = JSON.stringify([builds, weaponIds, more])
      const stats =
        statsMemo.get(id) ?? statsOf({ builds, weapons: weaponIds }, more)
      remember(statsMemo, id, stats, VARIANTS_KEPT)
      return stats
    }
    /** The members whose sets are those of the builds a play is asked for with */
    const dressed = members.filter((m) => !m.isTc).map((m) => m.characterKey)
    /** What they wear in `context`: its builds' sets, or the ones it asks for in their place */
    const setsOf = (key: CharacterKey, context: TeamGearContext) => {
      const set = context.wears?.[key]
      if (set !== undefined) return set ? { [set]: 4 } : {}
      const build = context.builds[key]
      if (!build) return gear[key]?.sets
      const sets: Record<string, number> = {}
      for (const id of Object.values(build)) {
        const art = id && database.arts.get(id)
        if (art) sets[art.setKey] = (sets[art.setKey] ?? 0) + 1
      }
      return sets
    }
    const variantOf = (
      weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
      context?: TeamGearContext
    ) => {
      const next = { ...gear }
      if (context)
        for (const key of dressed)
          next[key] = { ...next[key], sets: setsOf(key, context) }
      for (const key of wearers) {
        const weapon = weapons[key]
        if (!weapon) continue
        next[key] = {
          ...next[key],
          weapon: weapon.key,
          refinement: weapon.refinement,
        }
      }
      const stats = !readsStats(next)
        ? undefined
        : context
          ? statsIn(context)
          : fromStats
      const worn = [
        wearers.map((key) => [next[key]?.weapon, next[key]?.refinement]),
        dressed.map((key) =>
          Object.entries(next[key]?.sets ?? {})
            .filter(([, pieces = 0]) => pieces >= 2)
            .map(([set, pieces]) => `${set}${pieces}`)
            .sort()
        ),
      ]
      return {
        next,
        /** The weapons and sets that may differ from another variant's */
        held: JSON.stringify(worn),
        samples: context?.samples,
        stats,
        /** The weapons it reads the stats with */
        weapons: JSON.stringify(stats?.weapons),
        key: JSON.stringify([worn, stats?.key, context?.samples]),
      }
    }
    const variants = new Map<string, ReturnType<typeof variantOf>>()
    /** What is played for these weapons with `context`'s stats (else the starting builds') */
    const variant: typeof variantOf = (weapons, context) => {
      const id = JSON.stringify([
        wearers.map((key) => [weapons[key]?.key, weapons[key]?.refinement]),
        context && [
          context.builds,
          context.weaponIds,
          context.wears,
          context.more,
          context.samples,
        ],
      ])
      const own = variants.get(id) ?? variantOf(weapons, context)
      remember(variants, id, own, VARIANTS_KEPT)
      return own
    }
    interface Play {
      /** The key it was first played for: any other play is another key's */
      id: string
      weapons: string
      samples?: number
      played: ReturnType<typeof replay>
      /** Whether it is the play of these weapons too, by `held` */
      plays: Map<string, boolean>
      /** What it read of the builds it was played with: others with the same play the same */
      inputs: (ArtifactAmounts | undefined)[]
    }
    const first = variant({})
    const { played: base, calculate } = play(gear, first.stats)
    const asksSets = !!setsAsked(base.gearAnswers, gear).length
    if (!wearers.length && !first.stats && !asksSets) return { base }
    // A stat-aware kit can play without ever reading the builds.
    const fixedPlay = !wearers.length && !asksSets && !calculate.kept()
    // The plays kept, the last used at the end, and the ones found for each key
    const plays: Play[] = [
      {
        id: first.key,
        weapons: first.weapons,
        played: base,
        plays: new Map(),
        inputs: [calculate.inputs()],
      },
    ]
    const found = new Map([[first.key, plays[0]]])
    const use = (key: string, play: Play) => {
      found.set(key, play)
      const at = plays.indexOf(play)
      if (at >= 0) plays.splice(at, 1)
      plays.push(play)
      if (plays.length > PLAYS_KEPT) {
        const dropped = plays.shift()
        for (const [k, p] of found) if (p === dropped) found.delete(k)
      }
      return play
    }
    const playsFor = (
      { played: { gearAnswers }, plays }: Play,
      { held, next }: ReturnType<typeof variant>
    ) => {
      let same = plays.get(held)
      if (same === undefined) {
        same = !!gearAnswers && playsAs(gearAnswers, next)
        plays.set(held, same)
      }
      return same
    }
    /** A play already made for it: this one, or one that read nothing these builds change */
    const madeFor = (wanted: ReturnType<typeof variant>) => {
      const { key, samples, stats, weapons } = wanted
      const known = found.get(key)
      if (known) return use(key, known)
      const worn =
        stats && artifactData(stats.overrides.arts, mainStatAssumptionLevel)
      const made = plays.find(
        (p) =>
          p.weapons === weapons &&
          p.samples === samples &&
          playsFor(p, wanted) &&
          (!worn ||
            p.inputs.some((amounts) => amounts && hasAmounts(worn, amounts)))
      )
      return made && use(key, made)
    }
    const forWeapons = (
      weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
      context?: TeamGearContext
    ) => {
      if (fixedPlay) return base
      const wanted = variant(weapons, context)
      const made = madeFor(wanted)
      if (made) return made.played
      try {
        const { samples, weapons } = wanted
        const { played, calculate } = play(wanted.next, wanted.stats, samples)
        // (other builds often play the same all the same: Max HP counts for a drain's amount only)
        const same = plays.find(
          (p) =>
            p.weapons === weapons &&
            p.samples === samples &&
            sameData(p.played, played)
        )
        const inputs = calculate.inputs()
        if (same) same.inputs = [...same.inputs.slice(1 - INPUTS_KEPT), inputs]
        return use(
          wanted.key,
          same ?? {
            id: wanted.key,
            weapons,
            samples,
            played,
            plays: new Map(),
            inputs: [inputs],
          }
        ).played
      } catch {
        return undefined
      }
    }
    return {
      base,
      key: JSON.stringify([rotation, gear, wearers]),
      forWeapons: Object.assign(forWeapons, {
        playKey: (
          weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
          context?: TeamGearContext
        ) => {
          if (fixedPlay) return ''
          const wanted = variant(weapons, context)
          return madeFor(wanted)?.id ?? wanted.key
        },
        /** The sets this play asked about, by who may wear them */
        setsAsked: (
          weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
          context?: TeamGearContext
        ) => setsAsked(forWeapons(weapons, context)?.gearAnswers, gear),
        /**
         * The artifact stats this play read, once played; `base`: what a share of it is a share
         * of (`hp_`), and a flat amount (`hp`) adds to
         */
        statsRead: (
          weapons: Partial<Record<CharacterKey, ICachedWeapon>>,
          context?: TeamGearContext
        ) => {
          if (fixedPlay) return []
          const wanted = variant(weapons, context)
          const calculate = rotationCalculation(
            database,
            teamId,
            gender,
            wanted.stats?.overrides,
            reads
          )
          return (madeFor(wanted)?.inputs.at(-1) ?? []).flatMap(
            ({ stat: { member, path } }) => {
              const [level, stat] = path
              if (level !== 'art' || !stat) return []
              const flat = stat.replace(/_$/, '')
              return {
                member,
                stat,
                base: ['atk', 'def', 'hp'].includes(flat)
                  ? calculate(member, ['base', flat], [], member)
                  : undefined,
              }
            }
          )
        },
      }),
    }
  } catch {
    // Match the rotation writer: if the saved rotation cannot play, use its saved attacks.
    return undefined
  }
}

/**
 * The sets a play asked about because their 4 pieces change it (a cut Skill cooldown, a dash to a
 * shard, a heal), of the members who can put them on or take them off in the run
 */
function setsAsked(
  answers: GearAnswers | undefined,
  gear: ReturnType<typeof teamOptRunGear>
): { member: CharacterKey; set: string }[] {
  return Object.entries(answers ?? {}).flatMap(([key, own]) => {
    const member = key as CharacterKey
    const candidates = gear[member]?.candidates
    if (!candidates) return []
    return Object.entries(own ?? {}).flatMap(([question, isWorn]) => {
      const [set, pieces] = question.split('#')
      return pieces === '4' && (isWorn || candidates.sets?.includes(set))
        ? [{ member, set }]
        : []
    })
  })
}

/**
 * A warm start's gear as the run's "before" counts it (`createTeamSetup`'s `worn`): each member's
 * own build and weapon, the warm start's in their place where it has them, without the artifacts
 * and weapons no longer in the inventory
 */
export function warmStartGear(
  database: ArtCharDatabase,
  teamId: string,
  from: Pick<TeamOptResult, 'builds' | 'weapons'>
): Pick<TeamOptResult, 'builds' | 'weapons'> {
  const builds: TeamOptBuilds = {}
  const weapons: TeamOptResult['weapons'] = {}
  const claimed = new Set<string>()
  const there = (id: string | undefined) =>
    id && database.arts.get(id) ? id : undefined
  for (const member of teamOptMembers(database, teamId)) {
    if (member.isTc) continue
    const ck = member.characterKey
    const own = Object.fromEntries(
      allArtifactSlotKeys.map((slotKey) => {
        const id = there(member.artifactIds[slotKey])
        if (!id || claimed.has(id)) return [slotKey, undefined]
        claimed.add(id)
        return [slotKey, id]
      })
    ) as NonNullable<TeamOptBuilds[CharacterKey]>
    const started = from.builds[ck]
    builds[ck] = started
      ? (Object.fromEntries(
          allArtifactSlotKeys.map((slotKey) => [
            slotKey,
            there(started[slotKey]),
          ])
        ) as NonNullable<TeamOptBuilds[CharacterKey]>)
      : own
    const weapon = [from.weapons[ck], member.weaponId].find(
      (id) => id && database.weapons.get(id)
    )
    if (weapon) weapons[ck] = weapon
  }
  return { builds, weapons }
}
