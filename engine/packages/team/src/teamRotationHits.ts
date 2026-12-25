import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  ICachedWeapon,
  TeamOpt,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import { yieldTask } from '@genshin-optimizer/gi/solver'
import type { CalcResult, UIData } from '@genshin-optimizer/gi/uidata'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import type { AttackSegment } from './attackSegments'
import { attackSegments, groupKey } from './attackSegments'
import type { TeamDataOverrides } from './data'
import { getTeamDataWith } from './data'
import type { BonusStats, BuffRef } from './members'
import { teamOptMembers } from './members'
import {
  attackFormula,
  attackLayer,
  contextSource,
  rankedReactionNode,
  reactionAttackNode,
  reactionContributions,
  snapshotReader,
  viewOf,
} from './teamSources'

/** A run of an attack's hits (`AttackSegment`) and one of them, as the app computes it */
export interface TeamOptHit extends AttackSegment {
  /** One hit's damage, its formula included (undefined: the attack has no such node) */
  hit: CalcResult<number> | undefined
}

/**
 * Every attack's hits, run by run, each with one hit's damage as the character's page computes
 * it (so with its formula and the values it uses), in the team the rotation counts: the given
 * builds, each attack's own buffs, states, hit mode, reaction and member on the field, the extra
 * buffs. The rotation's damage per attack is the sum of `hits × hit` over its runs.
 */
export function teamRotationHits(
  ...args: Parameters<typeof teamRotationHitSteps>
): Partial<Record<CharacterKey, TeamOptHit[][]>> | undefined {
  const steps = teamRotationHitSteps(...args)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

/**
 * `teamRotationHits`, in slices of a few milliseconds with the page's other tasks between them (a
 * team's hits take up to a second); undefined once `isCancelled`
 */
export async function teamRotationHitsAsync(
  args: Parameters<typeof teamRotationHitSteps>,
  isCancelled: () => boolean = () => false
): Promise<Partial<Record<CharacterKey, TeamOptHit[][]>> | undefined> {
  const steps = teamRotationHitSteps(...args)
  let slice = performance.now()
  let step = steps.next()
  while (!step.done) {
    if (performance.now() - slice > 8) {
      await yieldTask()
      if (isCancelled()) return undefined
      slice = performance.now()
    }
    step = steps.next()
  }
  return step.value
}

function* teamRotationHitSteps(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  {
    arts = {},
    attacks,
    mainStatAssumptionLevel = 0,
    weapons,
    onField,
    bonusStats,
    ownBonusStats,
  }: {
    /** Artifacts per member (data or real ones); members without an entry use their loadout's */
    arts?: Partial<Record<CharacterKey, ICachedArtifact[]>>
    attacks: TeamOpt['attacks']
    mainStatAssumptionLevel?: number
    weapons?: Partial<Record<CharacterKey, ICachedWeapon>>
    /** Who is on the field, unless an attack says otherwise (default: the first member) */
    onField?: CharacterKey
    /** Extra bonus stats per member (`teamOptBonusStats`) */
    bonusStats?: Partial<Record<CharacterKey, BonusStats>>
    /** Whether the members' own bonus stats count (`teamOptExtraBuffs`) */
    ownBonusStats?: boolean
  }
): Generator<void, Partial<Record<CharacterKey, TeamOptHit[][]>> | undefined> {
  const members = teamOptMembers(database, teamId)
  const memberKeys = members.map((m) => m.characterKey)
  const defaultActive =
    onField && memberKeys.includes(onField) ? onField : memberKeys[0]
  if (!defaultActive) return undefined
  const source = contextSource(database, teamId, gender, {
    arts,
    mainStatAssumptionLevel,
    weapons,
    bonusStats,
    ownBonusStats,
  })
  const snapshotFor = snapshotReader(source)
  // one team calculation per group of hits (as `teamRotationNodes`), one group at a time: a team's
  // calculation can take tens of megabytes, and a rotation has dozens of groups
  const groups = new Map<
    string,
    {
      excluded: readonly BuffRef[]
      states: readonly (BuffRef & { value: string })[]
      active: CharacterKey
      hits: {
        characterKey: CharacterKey
        def: TeamOptAttack
        hitMode: string
        run: TeamOptHit
      }[]
    }
  >()
  const result: Partial<Record<CharacterKey, TeamOptHit[][]>> = {}
  for (const { characterKey, teamChar } of members) {
    const list: TeamOptHit[][] = []
    result[characterKey] = list
    for (const def of attacks[characterKey] ?? []) {
      const active =
        def.onField && memberKeys.includes(def.onField)
          ? def.onField
          : defaultActive
      const runs: TeamOptHit[] = []
      list.push(runs)
      for (const { hits, excluded } of attackSegments(def)) {
        const states = def.states ?? []
        const key = `${groupKey(excluded, states)}@${active}`
        let group = groups.get(key)
        if (!group) {
          group = { excluded, states, active, hits: [] }
          groups.set(key, group)
        }
        const run: TeamOptHit = { hits, excluded, hit: undefined }
        runs.push(run)
        group.hits.push({ characterKey, def, hitMode: teamChar.hitMode, run })
      }
    }
  }
  for (const { excluded, states, active, hits } of groups.values()) {
    const teamData = getTeamDataWith(database, teamId, {
      arts,
      excluded,
      states,
      mainStatAssumptionLevel,
      weapons,
      bonusStats,
      ownBonusStats,
    })
    const team = teamData?.[active]
      ? uiDataForTeam(
          { [active]: teamData[active], ...teamData },
          gender,
          active
        )
      : undefined
    for (const { characterKey, def, hitMode, run } of hits) {
      const target = team?.[characterKey]?.target
      const workerData = target?.data[0]
      const node =
        workerData &&
        team &&
        reactionAttackNode(
          viewOf(team),
          characterKey,
          def,
          hitMode,
          snapshotFor,
          source
        )
      run.hit = node && target ? target.get(node) : undefined
      yield
    }
  }
  return result
}

/**
 * One hit of `attack` (one of its first hits, with the buffs those get) as the rotation computes
 * it: `characterKey`'s data during it, and the hit's damage (with its formula). Where the attack
 * editor reads the stats the hit uses, and what each buff gives the attacker (this with the buff
 * up, against this without it).
 */
export function attackHitData(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  {
    attack,
    characterKey,
    mainStatAssumptionLevel = 0,
    onField,
    bonusStats,
    ownBonusStats,
    overrides,
    rolls = false,
  }: {
    attack: TeamOptAttack
    characterKey: CharacterKey
    mainStatAssumptionLevel?: number
    /** Who is on the field, unless the attack says otherwise (default: the first member) */
    onField?: CharacterKey
    /** Extra bonus stats per member (`teamOptBonusStats`) */
    bonusStats?: Partial<Record<CharacterKey, BonusStats>>
    /** Whether the members' own bonus stats count (`teamOptExtraBuffs`) */
    ownBonusStats?: boolean
    /** Other builds than the members' own (KQM theorycrafting's: `kqmTeamOverrides`) */
    overrides?: TeamDataOverrides
    /** Also the hit's damage without and with a CRIT (`AttackHitData.rolls`) */
    rolls?: boolean
  }
): AttackHitData | undefined {
  const members = teamOptMembers(database, teamId)
  const keys = members.map((m) => m.characterKey)
  const member = members.find((m) => m.characterKey === characterKey)
  if (!member) return undefined
  const active =
    attack.onField && keys.includes(attack.onField)
      ? attack.onField
      : onField && keys.includes(onField)
        ? onField
        : keys[0]
  // (an attack of no hits: one, as it would be)
  const [first] = attackSegments({ ...attack, hits: Math.max(attack.hits, 1) })
  const teamData = getTeamDataWith(database, teamId, {
    ...overrides,
    excluded: first?.excluded ?? [],
    states: attack.states ?? [],
    mainStatAssumptionLevel,
    bonusStats: overrides?.bonusStats ?? bonusStats,
    ownBonusStats: overrides?.ownBonusStats ?? ownBonusStats,
  })
  if (!teamData?.[active]) return undefined
  const ui = uiDataForTeam(
    { [active]: teamData[active], ...teamData },
    gender,
    active
  )
  const team = ui?.[characterKey]?.target
  if (!team) return undefined
  // (its snapshots' and reaction contributors' teams with the same builds as its own)
  const source = contextSource(database, teamId, gender, {
    ...overrides,
    mainStatAssumptionLevel,
    bonusStats: overrides?.bonusStats ?? bonusStats,
    ownBonusStats: overrides?.ownBonusStats ?? ownBonusStats,
  })
  const view = viewOf(ui)
  const snapshotFor = snapshotReader(source)
  // (the attacker's data with the attack's own layer: the stats shown are the ones its damage
  // takes, never the member's beside them)
  const own = team.data[0]
  const snapshot = snapshotFor(characterKey, attack, own, view)
  const layered = (hitMode: TeamOptAttack['hitMode']) =>
    team.child(
      attackLayer({ ...attack, hitMode }, member.teamChar.hitMode, snapshot)
    )
  const target = team.child(
    attackLayer(attack, member.teamChar.hitMode, snapshot)
  )
  const formula = attackFormula(own.display, attack)
  if (!attack.reactionContributors?.length)
    return {
      target,
      hit: formula ? target.get(formula) : undefined,
      ...(rolls &&
        formula && {
          rolls: {
            normal: layered('hit').get(formula).value,
            crit: layered('critHit').get(formula).value,
          },
        }),
    }
  // (a shared reaction's damage is ranked from each contributor's own data)
  const contributions = reactionContributions(
    view,
    attack,
    member.teamChar.hitMode,
    snapshotFor,
    source
  )
  const hit = team.get(
    rankedReactionNode(contributions, attack, member.teamChar.hitMode)
  )
  const mode =
    attack.hitMode === 'global' ? member.teamChar.hitMode : attack.hitMode
  const contributors = contributions.map(
    ({ characterKey: key, base, crit, chance }) => {
      const normal = team.get(base).value
      const critical = team.get(crit).value
      return {
        characterKey: key,
        damage:
          mode === 'hit'
            ? normal
            : mode === 'critHit'
              ? critical
              : normal + team.get(chance).value * (critical - normal),
      }
    }
  )
  // (shared: no contributor's hit a CRIT, or every one's)
  const ranked = (hitMode: TeamOptAttack['hitMode']) =>
    team.get(
      rankedReactionNode(
        contributions,
        { ...attack, hitMode },
        member.teamChar.hitMode
      )
    ).value
  return {
    target,
    hit,
    shared: { contributors, own: formula ? target.get(formula) : undefined },
    ...(rolls && {
      rolls: { normal: ranked('hit'), crit: ranked('critHit') },
    }),
  }
}

/** One hit of an attack, as `attackHitData` computes it */
export interface AttackHitData {
  /** The attacker's data during the hit */
  target: UIData
  /** The hit's damage, with its formula */
  hit: CalcResult | undefined
  /**
   * A shared reaction (Lunar-Crystallize, Lunar-Charged, Stellar Swirl): each contributor's own
   * damage of it (at the attack's hit mode), and the attacker's own with its formula
   */
  shared?: {
    contributors: { characterKey: CharacterKey; damage: number }[]
    own: CalcResult | undefined
  }
  /** With `rolls`: the hit's damage without a CRIT and with one (equal for one that cannot CRIT) */
  rolls?: { normal: number; crit: number }
}

/**
 * Each member's data at a moment of a rotation (`team`: a calculation with its buffs), with the
 * owners' snapshots it takes then (`momentSnapshots`) in its own layer, as an attack's: the stats
 * a timeline shows at the moment are the ones a hit then takes
 */
export function momentTargets(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  team: ReturnType<typeof uiDataForTeam>,
  moment: {
    onField: CharacterKey
    states: NonNullable<TeamOptAttack['states']>
    excluded: readonly BuffRef[]
  },
  snapshots: Partial<
    Record<CharacterKey, NonNullable<TeamOptAttack['statSnapshots']>>
  >,
  overrides: TeamDataOverrides = {}
): Partial<Record<CharacterKey, UIData>> {
  const snapshotFor = snapshotReader(
    contextSource(database, teamId, gender, overrides)
  )
  const view = viewOf(team)
  const out: Partial<Record<CharacterKey, UIData>> = {}
  for (const [key, entry] of Object.entries(team)) {
    const characterKey = key as CharacterKey
    const own = entry?.target
    if (!own) continue
    const statSnapshots = snapshots[characterKey]
    if (!statSnapshots?.length) {
      out[characterKey] = own
      continue
    }
    const attack: TeamOptAttack = {
      path: ['_moment'],
      hits: 1,
      hitMode: 'avgHit',
      onField: moment.onField,
      states: moment.states,
      limits: moment.excluded.map((b) => ({
        owner: b.owner,
        path: [...b.path],
        hits: 0,
      })),
      statSnapshots,
    }
    out[characterKey] = own.child(
      attackLayer(
        attack,
        'avgHit',
        snapshotFor(characterKey, attack, own.data[0], view)
      )
    )
  }
  return out
}

export type DamageRoll = { damage: number; probability: number }

/** A hit's damage without a CRIT and with one, each as likely as its average damage says */
export function critRolls(
  base: number | undefined,
  crit: number | undefined,
  average: number | undefined
): DamageRoll[] | undefined {
  if (
    typeof base !== 'number' ||
    typeof crit !== 'number' ||
    typeof average !== 'number'
  )
    return undefined
  const chance =
    crit === base
      ? 0
      : Math.max(0, Math.min(1, (average - base) / (crit - base)))
  const rolls: DamageRoll[] = []
  if (chance < 1) rolls.push({ damage: base, probability: 1 - chance })
  if (chance > 0) rolls.push({ damage: crit, probability: chance })
  return finiteRolls(rolls)
}

const finiteRolls = (rolls: DamageRoll[]) =>
  rolls.length &&
  rolls.every(
    (r) => Number.isFinite(r.damage) && Number.isFinite(r.probability)
  )
    ? rolls
    : undefined

/** Damage rolls for mechanics with damage thresholds. Shared reactions roll each
 * contributor independently, exactly as the rotation objective does. */
export function attackDamageOutcomes(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  characterKey: CharacterKey,
  attack: TeamOptAttack,
  overrides: TeamDataOverrides = {}
): DamageRoll[] | undefined {
  const member = teamOptMembers(database, teamId).find(
    (m) => m.characterKey === characterKey
  )
  const active = attack.onField ?? characterKey
  const teamData = getTeamDataWith(database, teamId, {
    ...overrides,
    excluded: [
      ...(overrides.excluded ?? []),
      ...attackSegments({ ...attack, hits: 1 })[0].excluded,
    ],
    states: [...(overrides.states ?? []), ...(attack.states ?? [])],
  })
  if (!member || !teamData?.[active]) return undefined
  const ui = uiDataForTeam(
    { [active]: teamData[active], ...teamData },
    gender,
    active
  )
  const target = ui[characterKey]?.target
  if (!target) return undefined
  const source = contextSource(database, teamId, gender, overrides)
  const snapshotFor = snapshotReader(source)
  const view = viewOf(ui)
  const value = (node: NumNode | undefined) => node && target.get(node)?.value
  const nodeFor = (hitMode: TeamOptAttack['hitMode']) =>
    reactionAttackNode(
      view,
      characterKey,
      { ...attack, hitMode },
      member.teamChar.hitMode,
      snapshotFor,
      source
    )
  if (!attack.reactionContributors?.length)
    return critRolls(
      value(nodeFor('hit')),
      value(nodeFor('critHit')),
      value(nodeFor('avgHit'))
    )
  const rolls: DamageRoll[] = []
  reactionAttackNode(
    view,
    characterKey,
    { ...attack, hitMode: 'avgHit' },
    member.teamChar.hitMode,
    snapshotFor,
    source,
    (damage, probability) => {
      const d = value(damage),
        p = value(probability)
      if (typeof d === 'number' && typeof p === 'number' && p > 0)
        rolls.push({ damage: d, probability: p })
    }
  )
  return finiteRolls(rolls)
}
