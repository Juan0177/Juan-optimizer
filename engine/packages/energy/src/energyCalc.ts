import type { SimHit } from '@genshin-optimizer/engine/sim'
import { energyCalcData, HIT_MARKED } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamEnergyEvent,
  TeamEnergyTrace,
  TeamOptEnergyCalculator,
  TeamOptEnergyMember,
  TeamOptOpeningEnergy,
} from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { enemyDropStart, SCALED_ENERGY } from './energyParticles'
import type { TrackedEnergyRequirement } from './energyTimeline'
import { MAX_BUILD_ER, trackEnergyRecharge } from './energyTimeline'
import {
  energyWeaponFlat,
  energyWeaponPerBurst,
  energyWeaponTeam,
  energyWeaponTriggers,
  favoniusChance,
  favoniusCooldown,
  isCalcEnergyWeapon,
  isFavonius,
} from './energyWeapons'
import { filledWeaponTriggers } from './weaponTriggers'

/** The Energy each trigger of Shimenawa's Reminiscence takes */
const SHIMENAWA_ENERGY = 15

/**
 * Shimenawa's Reminiscence triggers a rotation that `key` played with it open, worn or a candidate
 * (`_marker.setDrain`): its build's 15 Energy each when it wears the 4 pieces
 */
export function setDrains(
  hits: readonly SimHit[],
  key: CharacterKey,
  inWindow: (t: number) => boolean,
  rotations: number,
  trace?: { add: (event: TeamEnergyEvent) => void }
): { shimenawaProcs: number } {
  const triggers = hits.filter(
    (h) =>
      h.characterKey === key &&
      h.path[1] === 'setDrain' &&
      h.path[2] === 'ShimenawasReminiscence' &&
      inWindow(h.t)
  )
  for (const { t } of trace ? triggers : [])
    trace!.add({
      kind: 'setDrain',
      frame: t,
      amount: SHIMENAWA_ENERGY,
      character: key,
      set: 'ShimenawasReminiscence',
    })
  // (0 too: a rotation without them clears the count an earlier one filled in)
  return { shimenawaProcs: triggers.length / rotations }
}

export interface EnergyCalcResult {
  targets: Partial<Record<CharacterKey, number>>
  members: Partial<
    Record<
      CharacterKey,
      {
        particleEnergy: number
        flatEnergy: number
        burstCost: number
        required: number
        /**
         * Where the energy comes from, per rotation: particle energy at 100% ER by source (its own
         * skills, the other members' skills, Favonius, the enemies, Electro resonance), and the flat
         * energy by kind (bonus entered, weapons and sets, skills: negative for a partial Burst)
         */
        sources: {
          own: number
          team: number
          favonius: number
          enemies: number
          resonance: number
          bonus: number
          gear: number
          skills: number
        }
        /** The other members' part of it (`sources.team`), by whose particles they are */
        fromMembers: Partial<Record<CharacterKey, number>>
        /** Energy its Bursts spend per rotation (the Burst cost over its cadence) */
        burstSpend: number
      }
    >
  >
  errors: string[]
  /** Per-cast Energy requirements and the averaged steady-state estimate used for comparison. */
  tracked?: Partial<Record<CharacterKey, TrackedEnergyRequirement>>
  averageTargets?: Partial<Record<CharacterKey, number>>
  /** The tightest opening Burst per member, including casts with no feasible ER. */
  opening?: Partial<
    Record<CharacterKey, { castTime: number; required: number }>
  >
  /**
   * From an empty start, each member's first Burst that no build's ER charges by its cast (too
   * little reaches it before): it waits for its Energy, and the member's target is for the Bursts
   * after it
   */
  waiting?: Partial<Record<CharacterKey, { castTime: number }>>
}

/** Solver constraint for a Burst that cannot be charged by its written cast time. */
export const UNREACHABLE_OPENING_ER = 1_000_000

/** The constellation a skill option needs ("Constellation 2", "C2 proc"); 0 for any other. */
export const energySkillConstellation = (label: string) =>
  Number(/^(?:Constellation |C)(\d)\b/.exec(label)?.[1] ?? 0)

/** Validates all inputs so incomplete settings cannot silently produce an ER target. */
export function calculateEnergyRecharge(
  keys: readonly CharacterKey[],
  settings: TeamOptEnergyCalculator,
  /**
   * The members' actual weapons (KQM's picks): Favonius particles then count only for a
   * Favonius wielder (at most once per its cooldown), weapon flat energy only for an energy
   * weapon. Absent: Favonius triggers count as entered and no weapon gives flat energy.
   */
  weapons?: Partial<Record<CharacterKey, WeaponKey>>,
  refinements?: Partial<Record<CharacterKey, number>>,
  /**
   * The members' artifact sets (KQM's picks): The Exile's 4-piece gives the others energy on the
   * wearer's Burst. Absent: none.
   */
  sets?: Partial<Record<CharacterKey, Partial<Record<string, number>>>>,
  checkpoint?: TeamOptOpeningEnergy
): EnergyCalcResult {
  const result: EnergyCalcResult = { targets: {}, members: {}, errors: [] }
  const finite = (n: number, min: number, max = Number.POSITIVE_INFINITY) =>
    Number.isFinite(n) && n >= min && n <= max
  if (
    !finite(settings.rotationTime, 0.1) ||
    !finite(settings.clearTime, 0.1) ||
    !finite(settings.enemyParticles, 0) ||
    !finite(settings.electroInterval, 0)
  )
    result.errors.push('Check rotation time, clear time and enemy particles.')
  const fieldSum = keys.reduce(
    (n, key) => n + (settings.members[key]?.fieldTime ?? 0),
    0
  )
  if (Math.abs(fieldSum - 100) > 0.1)
    result.errors.push('Field time must add up to 100%.')
  for (const key of keys) {
    const member = settings.members[key]
    const data = energyCalcData[key]
    if (!member || !data) {
      result.errors.push(`Particle data or inputs are missing for ${key}.`)
      continue
    }
    if (
      !finite(member.fieldTime, 0, 100) ||
      !finite(member.burstEvery, 0) ||
      !finite(member.skillUses, 0) ||
      !finite(member.secondaryUses, 0) ||
      !finite(member.funnelShare, 0, 100) ||
      !finite(member.favoniusProcs, 0) ||
      !finite(member.weaponEnergyTriggers ?? 0, 0) ||
      !Number.isFinite(member.flatEnergy) ||
      !Number.isInteger(member.skillMode) ||
      !data.skills[member.skillMode] ||
      !Number.isInteger(member.secondaryMode) ||
      !data.skills[member.secondaryMode] ||
      (member.catchBy && !keys.includes(member.catchBy)) ||
      (member.favoniusCatchBy && !keys.includes(member.favoniusCatchBy))
    )
      result.errors.push(`Check the energy inputs for ${key}.`)
  }
  if (result.errors.length) return result
  const rng = settings.rng === 'worst' ? 1 : settings.rng === 'safe' ? 0.5 : 0
  // Off field, a member gets 60% of a particle's energy in a party of 4 (70% of 3, 80% of 2).
  const offField = 1 - 0.1 * Math.min(4, Math.max(2, keys.length))
  /** A particle's share of its energy for a member on the field `caught` of the time */
  const share = (caught: number) => offField + (1 - offField) * caught
  /**
   * The part of a source's particles each member catches, as the rotation played them (shares of
   * members no longer in the team left out); undefined without any
   */
  const caughtOf = (
    shares: Partial<Record<CharacterKey, number>> | undefined
  ) => {
    const total = keys.reduce((n, k) => n + (shares?.[k] ?? 0), 0)
    return shares && total > 0
      ? (k: CharacterKey) => (shares[k] ?? 0) / total
      : undefined
  }
  // (elemental resonance needs a party of four)
  const hasElectroResonance =
    keys.length === 4 &&
    keys.filter((key) => getCharEle(key) === 'electro').length >= 2 &&
    keys.some((key) =>
      ['pyro', 'hydro', 'cryo', 'dendro'].includes(getCharEle(key))
    )
  // Energy that grows with its giver's ER (Raiden's Musou Isshin, Sara's A4): the giver's own in
  // step with its ER, the others' at the giver's ER the previous pass found (100% at first). A
  // giver's own needs come first, so a few passes settle.
  const scaled = keys.some((k) =>
    Object.keys(settings.members[k]?.scaledEnergy ?? {}).some(
      (g) =>
        SCALED_ENERGY[g as CharacterKey] && keys.includes(g as CharacterKey)
    )
  )
  let giverER: Partial<Record<CharacterKey, number>> = {}
  for (let pass = 0; pass < (scaled ? 3 : 1); pass++) {
    if (pass > 0) {
      giverER = Object.fromEntries(
        keys.map((k) => {
          const target = result.targets[k]
          return [
            k,
            target !== undefined && Number.isFinite(target)
              ? Math.max(1, target / 100)
              : 1,
          ]
        })
      )
      result.members = {}
      result.targets = {}
      result.errors = []
    }
    for (const recipient of keys) {
      const own = settings.members[recipient]!
      const ownData = energyCalcData[recipient]!
      const field = own.fieldTime / 100
      // A skill's particles are of its element: 3 energy to a matching member, 1 to another.
      const elementValue = (source: CharacterKey) =>
        getCharEle(source) === getCharEle(recipient) ? 3 : 1
      let particles = 0
      const sources = {
        own: 0,
        team: 0,
        favonius: 0,
        enemies: 0,
        resonance: 0,
        bonus: 0,
        gear: 0,
        skills: 0,
      }
      const fromMembers: Partial<Record<CharacterKey, number>> = {}
      const fromMember = (source: CharacterKey, energy: number) => {
        if (source === recipient) sources.own += energy
        else {
          sources.team += energy
          fromMembers[source] = (fromMembers[source] ?? 0) + energy
        }
      }
      for (const source of keys) {
        const member = settings.members[source]!
        const data = energyCalcData[source]!
        const modes = [
          { mode: member.skillMode, uses: member.skillUses },
          { mode: member.secondaryMode, uses: member.secondaryUses },
        ]
        let turretTime = 0
        // (who caught its particles as the rotation played: in place of the catcher and the share
        // fed, unless one of those is set by hand)
        const typed = member.edited ?? []
        const skillCaught =
          typed.includes('catchBy') || typed.includes('funnelShare')
            ? undefined
            : caughtOf(member.catchShares)
        // (the particles its turret or hits made as the rotation played: all its Skill's, in place
        // of the options' rate for their uses; caught by whoever was on the field as each arrived)
        const made = turretParticlesOf(source, member, data)
        if (made !== undefined) {
          const turretCaught = caughtOf(member.turretCatchShares)
          const energy =
            made *
            (1 - (data.skills[member.skillMode]?.variance ?? 0) * rng) *
            elementValue(source) *
            share(turretCaught ? turretCaught(recipient) : field)
          particles += energy
          fromMember(source, energy)
        }
        for (const [i, { mode, uses }] of (made === undefined
          ? modes
          : []
        ).entries()) {
          const skill = data.skills[mode]
          // Fischl's burst also summons Oz. Kokomi's refresh extends her existing turret.
          // (once per burst: with the primary skill only, even when the second one is the same)
          const burstSummons =
            i === 0 &&
            (source === 'Fischl' ||
              (source === 'SangonomiyaKokomi' && skill.label === 'Refresh')) &&
            member.burstEvery > 0
              ? 1 / member.burstEvery
              : 0
          const uptime = Math.min(
            skill.duration * (uses + burstSummons),
            Math.max(0, settings.rotationTime - turretTime)
          )
          const isTurret = skill.perSecond > 0
          if (isTurret) turretTime += uptime
          const count =
            (isTurret ? skill.perSecond * uptime : skill.particles * uses) *
            (1 - skill.variance * rng)
          const catchBy = member.catchBy ?? source
          const fed = member.funnelShare / 100
          const caught = isTurret
            ? field
            : skillCaught
              ? skillCaught(recipient)
              : (recipient === catchBy ? fed : 0) +
                (recipient === source ? 1 - fed : 0)
          const energy = count * elementValue(source) * share(caught)
          particles += energy
          fromMember(source, energy)
        }
        // A Favonius trigger makes 3 clear particles (2 energy each on the field) for whoever
        // is on the field then.
        const weapon = weapons?.[source]
        const favoniusProcs = !weapons
          ? member.favoniusProcs
          : isFavonius(weapon)
            ? Math.min(
                // (counted from the rotation at R5: a smaller refinement's chance; a typed count has it)
                member.favoniusProcs *
                  (member.edited?.includes('favoniusProcs')
                    ? 1
                    : favoniusChance(refinements?.[source])),
                checkpoint
                  ? Number.POSITIVE_INFINITY
                  : settings.rotationTime /
                      favoniusCooldown(refinements?.[source])
              )
            : 0
        const favoniusCaught = typed.includes('favoniusCatchBy')
          ? undefined
          : caughtOf(member.favoniusCatchShares)
        const favonius =
          3 *
          favoniusProcs *
          2 *
          share(
            favoniusCaught
              ? favoniusCaught(recipient)
              : recipient === (member.favoniusCatchBy ?? source)
                ? 1
                : 0
          )
        particles += favonius
        sources.favonius += favonius
      }
      const enemies =
        (settings.enemyParticles * 2 * share(field) * settings.rotationTime) /
        settings.clearTime
      particles += enemies
      sources.enemies = enemies
      if (hasElectroResonance && settings.electroInterval > 0) {
        const resonance =
          (settings.rotationTime /
            (checkpoint
              ? settings.electroInterval
              : Math.max(5, settings.electroInterval))) *
          (getCharEle(recipient) === 'electro' ? 3 : 1) *
          share(field)
        particles += resonance
        sources.resonance = resonance
      }
      // Dori's A4 converts each skill use into energy that scales with her ER: 5 per 100%, 15 at
      // most (from 300% ER)
      const doriA4 =
        recipient === 'Dori' ? 5 * (own.skillUses + own.secondaryUses) : 0
      if (doriA4) {
        particles += doriA4
        sources.own += doriA4
      }
      // a weapon's energy per trigger: the wielder's own, and the energy given to the party by
      // the others' (Frostbreath)
      const weaponTriggers = (member: CharacterKey) => {
        // (Exaiphanes Blade gives its Energy to the Traveler only: kqmsim exaiphanesblade.go)
        if (
          weapons?.[member] === 'ExaiphanesBlade' &&
          !member.startsWith('Traveler')
        )
          return 0
        // (Prototype Amber: once per Burst of its wielder, whatever was entered)
        if (energyWeaponPerBurst(weapons?.[member])) {
          if (checkpoint)
            return (checkpoint.burstRefundTicks?.[member] ?? 0) / 3
          const every = settings.members[member]?.burstEvery ?? 0
          return every > 0 ? 1 / every : 0
        }
        // (triggers set by hand, else the rotation's for the weapon it holds: one filled in from
        // the rotation is another weapon's count, as `withRotationEnergy` tells them apart)
        const inputs = settings.members[member]
        const weapon = weapons?.[member]
        const entered =
          !checkpoint &&
          (inputs?.weaponEnergyTriggers ?? 0) > 0 &&
          inputs!.weaponEnergyTriggers !==
            filledWeaponTriggers(member, inputs!.weaponTriggers)
            ? inputs!.weaponEnergyTriggers
            : ((weapon && inputs?.weaponTriggers?.[weapon]) ?? 0)
        return checkpoint
          ? entered
          : energyWeaponTriggers(weapon, entered, settings.rotationTime)
      }
      const teamWeaponEnergy = keys
        .filter((k) => k !== recipient)
        .reduce(
          (n, k) =>
            n +
            energyWeaponTeam(weapons?.[k], refinements?.[k]) *
              weaponTriggers(k),
          0
        )
      // The Exile (gcsim exile.go): the wearer's Burst gives every other member 2 Energy every 2 s
      // for 6 s; it does not stack (the most from one wearer)
      const exileEnergy = Math.max(
        0,
        ...keys
          .filter((k) => k !== recipient && (sets?.[k]?.['TheExile'] ?? 0) >= 4)
          .map((k) => {
            if (checkpoint) return 2 * (checkpoint.burstRefundTicks?.[k] ?? 0)
            const every = settings.members[k]?.burstEvery ?? 0
            return every > 0 ? 6 / every : 0
          })
      )
      // Scroll of the Hero of Cinder City (2 pieces): 6 Energy on each Nightsoul Burst in the party
      const scrollEnergy =
        (sets?.[recipient]?.['ScrollOfTheHeroOfCinderCity'] ?? 0) >= 2
          ? 6 * (settings.nightsoulBursts ?? 0)
          : 0
      sources.bonus = own.flatEnergy
      // Shimenawa's Reminiscence (4 pieces): 15 Energy for each trigger the rotation played
      const shimenawaEnergy =
        (sets?.[recipient]?.['ShimenawasReminiscence'] ?? 0) >= 4
          ? -SHIMENAWA_ENERGY * (own.shimenawaProcs ?? 0)
          : 0
      sources.gear =
        exileEnergy +
        scrollEnergy +
        shimenawaEnergy +
        energyWeaponFlat(weapons?.[recipient], refinements?.[recipient]) *
          weaponTriggers(recipient) +
        teamWeaponEnergy
      sources.skills =
        ownData.skills[own.skillMode].flatEnergy * own.skillUses +
        ownData.skills[own.secondaryMode].flatEnergy * own.secondaryUses
      for (const [giver, base] of Object.entries(own.scaledEnergy ?? {}) as [
        CharacterKey,
        number,
      ][]) {
        const scale = SCALED_ENERGY[giver]
        if (!scale || !keys.includes(giver)) continue
        if (giver === recipient) {
          sources.skills += base * scale.flat
          particles += base * scale.perER
          sources.own += base * scale.perER
        } else
          sources.skills +=
            base * (scale.flat + scale.perER * (giverER[giver] ?? 1))
      }
      const flat = sources.bonus + sources.gear + sources.skills
      const cost = Math.max(0, ownData.burstCost - ownData.burstDiscount)
      // (without the Burst, still the energy it spends: Varesa's Kablam is -30 a use)
      const spend =
        checkpoint?.characterKey === recipient
          ? checkpoint.cost
          : own.burstEvery === 0 || cost === 0
            ? 0
            : cost / own.burstEvery
      const needed = spend - flat
      let required =
        needed <= 0
          ? 100
          : particles > 0
            ? Math.max(100, (needed / particles - ownData.erDiscount) * 100)
            : Number.POSITIVE_INFINITY
      // (past 300% ER Dori's A4 gives its 15 a use, and the other particles give the rest)
      if (doriA4 && required > 300 && Number.isFinite(required)) {
        const rest = particles - doriA4
        required =
          rest > 0
            ? Math.max(
                300,
                ((needed - 3 * doriA4) / rest - ownData.erDiscount) * 100
              )
            : Number.POSITIVE_INFINITY
      }
      result.members[recipient] = {
        particleEnergy: particles,
        flatEnergy: flat,
        burstCost: cost,
        required,
        sources,
        fromMembers,
        burstSpend: spend,
      }
      if (!Number.isFinite(required))
        result.errors.push(
          `${recipient} has no particle energy. Add particle sources or disable its burst.`
        )
      else result.targets[recipient] = Math.ceil(required * 10 - 1e-9) / 10
    }
  }
  const useTiming =
    !checkpoint &&
    energyMethod(settings) === 'timed' &&
    timedEnergyStatus(keys, settings) === 'ready'
  const { rotation, opening } = settings.timeline ?? {}
  if (
    (!useTiming || !traceMatches(keys, opening)) &&
    settings.opening?.length
  ) {
    const opening: NonNullable<EnergyCalcResult['opening']> = {}
    for (const window of settings.opening) {
      const {
        characterKey,
        castTime,
        seconds,
        electroInterval,
        nightsoulBursts,
        members,
      } = window
      if (!keys.includes(characterKey) || keys.some((key) => !members[key]))
        continue
      const fromStart = castTime - seconds < 1e-6
      const dropSeconds = Math.max(
        0,
        seconds - (fromStart ? enemyDropStart(settings) : 0)
      )
      const required = calculateEnergyRecharge(
        keys,
        {
          rotationTime: Math.max(0.1, seconds),
          clearTime: settings.clearTime,
          enemyParticles:
            (settings.enemyParticles * dropSeconds) / Math.max(0.1, seconds),
          rng: settings.rng,
          electroInterval,
          nightsoulBursts,
          members,
        },
        weapons,
        refinements,
        sets,
        window
      ).members[characterKey]?.required
      if (required === undefined) continue
      // (a first Burst no build's ER charges by its cast waits for its Energy)
      if (required > MAX_BUILD_ER && fromStart) {
        ;(result.waiting ??= {})[characterKey] ??= { castTime }
        continue
      }
      if (!opening[characterKey] || required > opening[characterKey].required)
        opening[characterKey] = { castTime, required }
      const requiredInLoop = result.targets[characterKey]
      if (Number.isFinite(required) && requiredInLoop !== undefined)
        result.targets[characterKey] = Math.max(
          requiredInLoop,
          Math.ceil(required * 10 - 1e-9) / 10
        )
    }
    result.opening = opening
    for (const [key, check] of Object.entries(opening))
      if (!Number.isFinite(check.required))
        delete result.targets[key as CharacterKey]
  }
  if (!useTiming) return result

  const hasRotation = traceMatches(keys, rotation)
  if (hasRotation) {
    result.averageTargets = { ...result.targets }
    result.tracked = trackEnergyRecharge(
      rotation,
      settings,
      { weapons, refinements, sets },
      false
    )
    // Validation already ran above. A timed trace can have sources the aggregate inputs missed.
    result.errors = []
    for (const key of keys) {
      const required = result.tracked[key]?.required
      if (required !== undefined && Number.isFinite(required))
        result.targets[key] = required
      else delete result.targets[key]
    }
  }
  if (traceMatches(keys, opening)) {
    const requirements = trackEnergyRecharge(
      opening,
      settings,
      { weapons, refinements, sets },
      true
    )
    if (!hasRotation) {
      result.errors = []
      result.targets = {}
    }
    result.opening = {}
    for (const key of keys) {
      const entry = requirements[key]
      const firstCast = opening.events.find(
        (event) =>
          event.kind === 'burst' && event.character === key && event.amount > 0
      )
      if (!entry) continue
      if (entry.waits !== undefined)
        (result.waiting ??= {})[key] = { castTime: entry.waits }
      if (!firstCast) {
        if (!hasRotation) result.targets[key] = 100
        continue
      }
      const castTime =
        entry.castTime ??
        (entry.waits === undefined ? firstCast.frame / 60 : undefined)
      if (castTime !== undefined)
        result.opening[key] = { required: entry.required, castTime }
      if (!Number.isFinite(entry.required)) delete result.targets[key]
      else if (!hasRotation || result.targets[key] !== undefined)
        result.targets[key] = Math.max(
          result.targets[key] ?? 100,
          entry.required
        )
    }
  }
  return result
}

const traceMatches = (
  keys: readonly CharacterKey[],
  trace: TeamEnergyTrace | undefined
): trace is TeamEnergyTrace =>
  !!trace &&
  trace.members.length === keys.length &&
  keys.every((key) => trace.members.includes(key))

/** How the calculator works out ER: Timed rotation unless the rotation average was chosen */
export const energyMethod = (
  settings: Pick<TeamOptEnergyCalculator, 'method'>
) => settings.method ?? 'timed'

/** Keep the calculator and its method selector in agreement when a trace cannot be used. */
export function timedEnergyStatus(
  keys: readonly CharacterKey[],
  settings: TeamOptEnergyCalculator
):
  | 'ready'
  | 'noRotation'
  | 'editedSources'
  | 'pendingCadence'
  | 'skippedBurst' {
  const trace = settings.timeline?.rotation ?? settings.timeline?.opening
  if (!traceMatches(keys, trace)) return 'noRotation'
  if (
    settings.edited?.length ||
    keys.some((key) => {
      const member = settings.members[key]
      return (
        member?.edited?.some((field) => field !== 'burstEvery') ||
        (!!member?.weaponEnergyTriggers &&
          member.weaponEnergyTriggers !==
            filledWeaponTriggers(key, member.weaponTriggers))
      )
    })
  )
    return 'editedSources'
  if (
    trace.pendingOptional?.some(
      (key) => !settings.members[key]?.edited?.includes('burstEvery')
    )
  )
    return 'pendingCadence'
  for (const key of keys) {
    const member = settings.members[key]
    if (!member?.edited?.includes('burstEvery')) continue
    if (
      member.burstEvery === 0 &&
      // (a full Burst: Varesa's Kablam and Flins' Symphony spend part of it, with the Burst skipped)
      trace.events.some(
        (event) =>
          event.kind === 'burst' &&
          event.character === key &&
          event.amount > 0 &&
          event.amount >=
            (energyCalcData[key]?.burstCost ?? 0) -
              (energyCalcData[key]?.burstDiscount ?? 0) -
              1e-9
      )
    )
      return 'skippedBurst'
    if (
      member.burstEvery > 0 &&
      Math.max(1, Math.round(member.burstEvery)) !==
        Math.max(1, Math.round(trace.cadence?.[key] ?? 1))
    )
      return 'pendingCadence'
  }
  return 'ready'
}

/** Solver targets include an infeasible constraint for a Burst with no timely energy. */
export function solverEnergyTargets(result: EnergyCalcResult) {
  const targets = { ...result.targets }
  for (const checks of [result.tracked, result.opening])
    for (const [key, check] of Object.entries(checks ?? {}))
      if (!Number.isFinite(check.required))
        targets[key as CharacterKey] = UNREACHABLE_OPENING_ER
  return targets
}

/**
 * Before KQM picks the weapons, the weapons an estimate assumes: per member, from the weapons it
 * may use, a Favonius one when it has Favonius triggers, else an energy weapon when it has
 * energy weapon triggers. With none allowed, those triggers count for nothing (as in the run).
 */
export function energyCalcWeapons(
  keys: readonly CharacterKey[],
  settings: TeamOptEnergyCalculator,
  allowed: (
    key: CharacterKey
  ) => readonly { key: WeaponKey; refinement: number }[]
) {
  const weapons: Partial<Record<CharacterKey, WeaponKey>> = {}
  const refinements: Partial<Record<CharacterKey, number>> = {}
  for (const key of keys) {
    const member = settings.members[key]
    if (!member) continue
    const candidates = allowed(key)
    // (Favonius and energy-weapon triggers filled in from the rotation are what such a weapon
    // would give: assumed held only when set by hand; KQM's runs count them for the builds that
    // do hold one)
    const weapon =
      (member.favoniusProcs > 0 && member.edited?.includes('favoniusProcs')
        ? candidates.find((w) => isFavonius(w.key))
        : undefined) ??
      ((member.weaponEnergyTriggers ?? 0) > 0 &&
      // (set by hand: other than the rotation's last fill, as `withRotationEnergy` tells it)
      member.weaponEnergyTriggers !==
        filledWeaponTriggers(key, member.weaponTriggers)
        ? candidates.find((w) => isCalcEnergyWeapon(w.key))
        : undefined)
    if (!weapon) continue
    weapons[key] = weapon.key
    refinements[key] = weapon.refinement
  }
  return { weapons, refinements }
}

/**
 * The particles a member's turret or hits made a rotation as the written rotation played it
 * (`TeamOptEnergyMember.turretParticles`), when they count: a turret option or a kit whose hits
 * drop them (`HIT_MARKED`), its Skill not set by hand
 */
export function turretParticlesOf(
  key: CharacterKey,
  member: TeamOptEnergyMember,
  data: { skills: { perSecond: number }[] }
): number | undefined {
  if (member.turretParticles === undefined) return undefined
  if (
    !HIT_MARKED.has(key) &&
    !((data.skills[member.skillMode]?.perSecond ?? 0) > 0)
  )
    return undefined
  const typed = member.edited ?? []
  return typed.includes('skillUses') ||
    typed.includes('skillMode') ||
    typed.includes('secondaryUses') ||
    typed.includes('secondaryMode')
    ? undefined
    : member.turretParticles
}
