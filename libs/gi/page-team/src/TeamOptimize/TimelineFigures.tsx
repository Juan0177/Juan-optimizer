import { valueString } from '@genshin-optimizer/common/util'
import type { TeamOptEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import {
  evaluateTeamNodes,
  evaluateTeamRotation,
} from '@genshin-optimizer/engine/optimizers/team'
import type {
  SimBuffOwner,
  SimHit,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import { rotationAttacks, sampledAttacks } from '@genshin-optimizer/engine/sim'
import type { TeamDataOverrides } from '@genshin-optimizer/engine/team'
import {
  getTeamDataWith,
  momentTargets,
  teamOptExtraBuffs,
  teamOptMembers,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { resolveInfo } from '@genshin-optimizer/gi/ui'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BuffEffect } from './buffs'
import { buffEffects, describeTimed } from './buffs'
import { basicStats } from './ResultDetails'
import type { MomentStat, TimelineMoment } from './RotationTimeline'
import type { MomentEffects } from './timelineModel'
import { momentBuffKey } from './timelineModel'
import { useTeamOpt } from './useTeamOpt'

type HitAttacks = Map<SimHit, { characterKey: CharacterKey; index: number }>
interface Mapped {
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>
  hitAttacks: HitAttacks
}

/**
 * The timeline's figures: each simulated hit's damage, and the attack it belongs to. With the
 * members' own builds (Team optimize's), or with `overrides` (KQM theorycrafting's builds, as its
 * run evaluates them: never the members' own on the KQM tab). The rotation's attacks are made from
 * the simulation shown (its first sample), evaluated once in the background; until then, and
 * when `enabled` is off, there are no figures.
 */
export function useTimelineFigures(
  teamId: string,
  sim: SimulationResult | undefined,
  own:
    | ((owner: SimBuffOwner, path: string[]) => string | undefined)
    | undefined,
  enabled: boolean,
  overrides?: TeamDataOverrides,
  /** Every sample's hits, by the samples' attacks (a figure as the result averages it) */
  { samples = false }: { samples?: boolean } = {}
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [teamOpt] = useTeamOpt(teamId)
  const explicitGear = !overrides
  // (each play shown before keeps its figures while the builds are the same: a timeline going back
  // to one, Energy hidden and shown again, has them at once)
  const known = useRef<{
    basis: unknown[]
    mapped: WeakMap<SimulationResult, Mapped>
    sampled: WeakMap<SimulationResult, Mapped>
    evaluations: WeakMap<Mapped, TeamOptEvaluation>
  }>({
    basis: [],
    mapped: new WeakMap(),
    sampled: new WeakMap(),
    evaluations: new WeakMap(),
  })
  const assumeMaxMain = !!teamOpt.assumeMaxMain
  const { onField, bonusStats, extraBuffsOff } = teamOpt
  const kqmOnField = teamOpt.kqm?.onField
  const basis = [
    own,
    explicitGear,
    database,
    teamId,
    gender,
    assumeMaxMain,
    onField,
    kqmOnField,
    bonusStats,
    extraBuffsOff,
    overrides,
  ]
  if (known.current.basis.some((x, i) => x !== basis[i]))
    known.current = {
      basis,
      mapped: new WeakMap(),
      sampled: new WeakMap(),
      evaluations: new WeakMap(),
    }
  const cache = known.current
  const mapped = useMemo<Mapped | undefined>(() => {
    if (!sim || !enabled) return undefined
    const mappings = samples ? cache.sampled : cache.mapped
    const seen = mappings.get(sim)
    if (seen) return seen
    if (samples) {
      const made = sampledAttacks(sim, own, explicitGear)
      mappings.set(sim, made)
      return made
    }
    const hitAttacks: HitAttacks = new Map()
    // (the hits shown are the first sample's: its own attacks, not the samples' average)
    const attacks = rotationAttacks(
      { ...sim, samples: undefined },
      own,
      [],
      hitAttacks,
      explicitGear
    )
    const made = { attacks, hitAttacks }
    cache.mapped.set(sim, made)
    return made
  }, [sim, own, enabled, explicitGear, cache, samples])
  const [evaluated, setEvaluated] = useState<{
    mapped: Mapped
    evaluation: TeamOptEvaluation
  }>()
  const seenEvaluation = mapped && cache.evaluations.get(mapped)
  useEffect(() => {
    if (!mapped || cache.evaluations.has(mapped)) return undefined
    const timer = setTimeout(() => {
      const keys = teamOptMembers(database, teamId).map((m) => m.characterKey)
      const evaluation = overrides
        ? kqmEvaluation(database, teamId, gender, overrides, {
            attacks: mapped.attacks,
            onField: kqmOnField ?? onField,
          })
        : evaluateTeamRotation(database, teamId, gender, {
            arts: {},
            attacks: mapped.attacks,
            mainStatAssumptionLevel: assumeMaxMain ? 20 : 0,
            onField,
            ...teamOptExtraBuffs({ bonusStats, extraBuffsOff }, keys),
          })
      if (!evaluation) return
      cache.evaluations.set(mapped, evaluation)
      setEvaluated({ mapped, evaluation })
    }, 150)
    return () => clearTimeout(timer)
  }, [
    mapped,
    cache,
    database,
    teamId,
    gender,
    assumeMaxMain,
    onField,
    kqmOnField,
    bonusStats,
    extraBuffsOff,
    overrides,
  ])
  return useMemo(() => {
    const evaluation =
      evaluated?.mapped === mapped ? evaluated?.evaluation : seenEvaluation
    if (!mapped || !evaluation) return {}
    const attackOf = (hit: SimHit) => {
      const at = mapped.hitAttacks.get(hit)
      const attack = at && mapped.attacks[at.characterKey]?.[at.index]
      return at && attack ? { ...at, attack } : undefined
    }
    return {
      attackOf,
      /** One hit's damage: its attack's, per hit */
      damage: (hit: SimHit) => {
        const found = attackOf(hit)
        const total =
          found && evaluation.attacks[found.characterKey]?.[found.index]
        if (!found || total === undefined || !(found.attack.hits > 0))
          return undefined
        return (total / found.attack.hits) * (hit.weight ?? 1)
      },
    }
  }, [mapped, evaluated, seenEvaluation])
}

/**
 * Attacks evaluated with KQM theorycrafting's builds and settings, as its run does (its own
 * switches, enemy and rules included, which `evaluateTeamRotation` leaves out)
 */
function kqmEvaluation(
  database: ReturnType<typeof useDatabase>,
  teamId: string,
  gender: GenderKey,
  overrides: TeamDataOverrides,
  { attacks, onField }: { attacks: Mapped['attacks']; onField?: CharacterKey }
) {
  const nodes = teamRotationNodes(database, teamId, gender, {
    ...overrides,
    arts: overrides.arts ?? {},
    attacks,
    onField,
  })
  return nodes && evaluateTeamNodes(database, teamId, attacks, nodes)
}

/** The stats a member's card lists at a moment, in this order */
const MOMENT_STATS = [
  'hp',
  'atk',
  'def',
  'eleMas',
  'enerRech_',
  'critRate_',
  'critDMG_',
]
/** Their short names (a card has two narrow columns) */
const SHORT_NAMES: Record<string, string> = {
  hp: 'HP',
  atk: 'ATK',
  def: 'DEF',
  eleMas: 'EM',
  enerRech_: 'ER',
  critRate_: 'CRIT Rate',
  critDMG_: 'CRIT DMG',
}
const shortName = (stat: string) =>
  SHORT_NAMES[stat] ??
  (stat.endsWith('_dmg_')
    ? `${stat[0].toUpperCase()}${stat.slice(1, -5)} DMG`
    : undefined)

/**
 * The team at a moment of the timeline: the buffs the simulation times in the state they are in
 * then (or off), the member on the field then, the extra buffs counted. From it, each member's
 * stats then (`stats`: Team optimize's, with the members' own builds) and what each buff up then
 * gives, as its sheet shows it (`overrides`: KQM theorycrafting's builds, never the members' own).
 * Worked out in the background; what a buff gives stays from the moments before (each moment
 * adds to it), so the panel does not flicker while the next one is worked out.
 */
export function useMomentFigures(
  teamId: string,
  moment: TimelineMoment | undefined,
  {
    enabled,
    stats: withStats = true,
    teamData,
    overrides,
    mainStatAssumptionLevel,
  }: {
    enabled: boolean
    /** Each member's stats then (off: only what the buffs give) */
    stats?: boolean
    /** The members' sheets: what each buff is */
    teamData?: TeamData
    overrides?: TeamDataOverrides
    mainStatAssumptionLevel?: number
  }
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [teamOpt] = useTeamOpt(teamId)
  const [stats, setStats] =
    useState<Partial<Record<CharacterKey, MomentStat[]>>>()
  const [effects, setEffects] = useState<MomentEffects>()
  const assumeMaxMain = !!teamOpt.assumeMaxMain
  const { bonusStats, extraBuffsOff } = teamOpt
  const level = mainStatAssumptionLevel ?? (assumeMaxMain ? 20 : 0)
  // (what the buffs gave at earlier moments: kept while the team is the same)
  const known = useRef<{ basis: unknown[]; map: Map<string, BuffEffect[]> }>({
    basis: [],
    map: new Map(),
  })
  const key = moment && enabled ? JSON.stringify(moment) : undefined
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `moment`
  useEffect(() => {
    if (!moment || !key) {
      setStats(undefined)
      return undefined
    }
    const timer = setTimeout(() => {
      const keys = teamOptMembers(database, teamId).map((m) => m.characterKey)
      const extra = teamOptExtraBuffs({ bonusStats, extraBuffsOff }, keys)
      const builds = {
        ...overrides,
        mainStatAssumptionLevel: level,
        bonusStats: overrides?.bonusStats ?? extra.bonusStats,
        ownBonusStats: overrides?.ownBonusStats ?? extra.ownBonusStats,
      }
      // (the ones on all rotation too: what they give is read in this data)
      const states = [...moment.states, ...(moment.always ?? [])]
      const data = getTeamDataWith(database, teamId, {
        ...builds,
        states,
        excluded: moment.excluded,
      })
      if (!data) return
      const active =
        moment.onField && data[moment.onField] ? moment.onField : keys[0]
      if (!active || !data[active]) return
      const ui = uiDataForTeam(
        { [active]: data[active], ...data },
        gender,
        active
      )
      // (each member's stats as a hit of theirs then takes them: the owners' snapshots in)
      const targets = momentTargets(
        database,
        teamId,
        gender,
        ui,
        { onField: active, states, excluded: moment.excluded },
        moment.snapshots ?? {},
        builds
      )
      if (withStats)
        setStats(
          Object.fromEntries(
            keys.flatMap((characterKey) => {
              const target = targets[characterKey]
              if (!target) return []
              const found = new Map(basicStats(target))
              const list = [
                ...MOMENT_STATS,
                // (its damage bonuses: the elements' and Physical, when it has any)
                ...[...found.keys()].filter((k) => k.endsWith('_dmg_')),
              ].flatMap((stat): MomentStat[] => {
                const calc = found.get(stat)
                if (!calc || typeof calc.value !== 'number') return []
                if (stat.endsWith('_dmg_') && !calc.value) return []
                const { name, unit, fixed, variant } = resolveInfo(calc.info)
                return [
                  {
                    key: stat,
                    name: shortName(stat) ?? name,
                    value: valueString(calc.value, unit, fixed),
                    variant:
                      variant && variant !== 'invalid' ? variant : undefined,
                  },
                ]
              })
              return [[characterKey, list]]
            })
          )
        )
      if (!teamData) return
      // what each buff up then gives: its sheet's fields in that state, read from its owner's
      // data then (the team's own, a resonance's, from the member on the field)
      const sheets: TeamData = Object.fromEntries(
        keys.flatMap((ck) => {
          const bundle = teamData[ck]
          const target = ui[ck]?.target
          return bundle && target ? [[ck, { ...bundle, target }]] : []
        })
      )
      const basis = [
        teamData,
        overrides,
        level,
        bonusStats,
        extraBuffsOff,
        gender,
      ]
      if (known.current.basis.some((x, i) => x !== basis[i]))
        known.current = { basis, map: new Map() }
      const map = new Map(known.current.map)
      const snapshots = Object.values(moment.snapshots ?? {}).flat()
      /**
       * A snapshotted buff's owner as it was when the buff was applied, the buff itself on: what
       * it gives, as the damage takes it
       */
      const capturedOwner = (
        buff: (typeof states)[number],
        owner: CharacterKey
      ) => {
        const snapshot = snapshots.find(
          (s) =>
            s?.buff?.owner === buff.owner &&
            s.buff.path.join('.') === buff.path.join('.')
        )
        if (!snapshot) return undefined
        const then = getTeamDataWith(database, teamId, {
          ...builds,
          states: [
            ...snapshot.states.filter(
              (s) =>
                s.owner !== buff.owner ||
                s.path.join('.') !== buff.path.join('.')
            ),
            buff,
          ],
        })
        const field = snapshot.onField
        return then?.[field]
          ? uiDataForTeam({ [field]: then[field], ...then }, gender, field)[
              owner
            ]?.target
          : undefined
      }
      for (const buff of states) {
        const owner = buff.owner === 'team' ? active : buff.owner
        const target = capturedOwner(buff, owner) ?? ui[owner]?.target
        if (!target) continue
        const { fields } = describeTimed(
          { owner: buff.owner, path: buff.path },
          buff.value,
          sheets
        )
        map.set(momentBuffKey(buff), buffEffects(fields?.[buff.value], target))
      }
      known.current.map = map
      setEffects(map)
    }, 40)
    return () => clearTimeout(timer)
  }, [
    database,
    teamId,
    gender,
    key,
    level,
    bonusStats,
    extraBuffsOff,
    overrides,
    teamData,
    withStats,
  ])
  return {
    stats: enabled && withStats ? stats : undefined,
    effects: enabled ? effects : undefined,
  }
}
