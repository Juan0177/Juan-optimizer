import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import { energyCalcData } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamEnergyEvent,
  TeamEnergyTimeline,
  TeamOptEnergyCalculator,
  TeamOptEnergyMember,
  TeamOptEnergyRotationField,
  TeamOptOpeningEnergy,
} from '@genshin-optimizer/gi/db'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import { burstEnergyFrames } from './burstEnergyFrames'
import { defaultSkillMode, SKILL_FLAT_ENERGY } from './calculatorSettings'
import { energySkillConstellation } from './energyCalc'
import { particleDelay } from './energyParticles'
import type { KitEnergy } from './kitEnergy'
import {
  FLAT_ENERGY_KIT_MARKED,
  flatEnergyRecipients,
  KIT_ENERGY,
  MARKER_OPTIONS,
  PARTICLE_MARKED,
  REACTION_ENERGY,
  SHORT_BURSTS,
  TURRET_MARKED,
  USE_OPTIONS,
} from './kitEnergy'
import {
  catchSharesOf,
  favoniusFromRotation,
  favoniusHit,
  filledWeaponTriggers,
  weaponTriggersFromRotation,
} from './weaponTriggers'

/** The reactions that make Electro resonance's particle (gcsim's, every 5 s at most) */
const ELECTRO_RESONANCE_REACTIONS = [
  'overloaded',
  'superconduct',
  'stellarConduct',
  'electroCharged',
  'lunarCharged',
  'quicken',
  'aggravate',
  'hyperbloom',
]

/** What a written rotation says about each member's energy inputs (see `energyFromRotation`) */
export interface RotationEnergy {
  /** Seconds between Electro resonance particles (its Electro reactions, 5 s apart at least) */
  electroInterval?: number
  /** Nightsoul Bursts a rotation */
  nightsoulBursts?: number
  opening?: TeamOptOpeningEnergy[]
  timeline?: TeamEnergyTimeline
  members: Partial<
    Record<
      CharacterKey,
      Partial<
        Pick<
          TeamOptEnergyMember,
          TeamOptEnergyRotationField | 'weaponEnergyTriggers'
        >
      >
    >
  >
}

/**
 * Normal and Charged Attack energy (gcsim/kqmsim `SetupOnNormalHitEnergy`, the game's): a hit has
 * a chance to restore 1 flat Energy to its attacker. The chance starts at 0 (10% with a sword),
 * grows by the weapon's step with each miss and is reset by a success or by a swap; a success
 * starts a 12-frame pause for the whole party.
 */
const ATTACK_ENERGY: Record<string, { base: number; step: number }> = {
  sword: { base: 0.1, step: 0.05 },
  claymore: { base: 0, step: 0.1 },
  polearm: { base: 0, step: 0.04 },
  bow: { base: 0, step: 0.05 },
  catalyst: { base: 0, step: 0.1 },
}

/** Runs of the rotation's hits the random energy is averaged over (seeded: the same each time) */
const ATTACK_ENERGY_RUNS = 400

/**
 * Each member's expected Energy a rotation from its Normal and Charged Attack hits in the played
 * rotation (the random energy above, averaged over seeded runs of the same hits)
 */
export function attackEnergyFromRotation(
  sim: Pick<SimulationResult, 'start' | 'frames' | 'hits' | 'swaps'>,
  keys: readonly CharacterKey[],
  rotations = 1,
  onGain?: (frame: number, character: CharacterKey, amount: number) => void
): Partial<Record<CharacterKey, number>> {
  const start = sim.start
  const end = sim.start + sim.frames
  const hits = sim.hits
    .filter(
      (h) =>
        (h.tag === 'normal' || h.tag === 'charged') &&
        !h.path[0].startsWith('_') &&
        keys.includes(h.characterKey) &&
        h.t < end
    )
    .sort((a, b) => a.t - b.t)
  if (!hits.length) return {}
  const swaps = (sim.swaps ?? []).map((s) => s.start).sort((a, b) => a - b)
  const rule = (k: CharacterKey) =>
    ATTACK_ENERGY[getCharStat(k).weaponType] ?? ATTACK_ENERGY['sword']
  const totals = new Map<CharacterKey, number>()
  const procs = onGain && new Map<SimHit, number>()
  for (let run = 0; run < ATTACK_ENERGY_RUNS; run++) {
    // (a small seeded generator: mulberry32)
    let seed = (run + 1) * 0x9e3779b9
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296
    }
    const chance = new Map<CharacterKey, number>()
    let pauseUntil = Number.NEGATIVE_INFINITY
    let swap = 0
    for (const h of hits) {
      for (; swap < swaps.length && swaps[swap] <= h.t; swap++) chance.clear()
      if (h.t < pauseUntil) continue
      const k = h.characterKey
      const { base, step } = rule(k)
      const p = chance.get(k) ?? base
      if (random() > p) {
        chance.set(k, p + step)
        continue
      }
      chance.set(k, base)
      pauseUntil = h.t + 12
      if (h.t >= start) {
        totals.set(k, (totals.get(k) ?? 0) + 1)
        procs?.set(h, (procs.get(h) ?? 0) + 1)
      }
    }
  }
  const per = Math.max(1, rotations) * ATTACK_ENERGY_RUNS
  if (onGain && procs)
    for (const [hit, count] of procs)
      onGain(hit.t, hit.characterKey, count / ATTACK_ENERGY_RUNS)
  return Object.fromEntries(
    [...totals].map(([k, n]) => [k, Math.round((n / per) * 100) / 100])
  )
}

export interface EnergyEventCollector {
  add: (event: TeamEnergyEvent) => void
  pendingOptional: CharacterKey[]
  repeat: boolean
}

/**
 * How long each member is on the field in a played rotation's kept span, frames (a swap's outgoing
 * member keeps the field until the swap ends)
 */
export function fieldFrames(
  sim: Pick<SimulationResult, 'start' | 'frames' | 'swaps' | 'actions'>,
  keys: readonly CharacterKey[]
) {
  const start = sim.start
  const end = sim.start + sim.frames
  const swaps = [...(sim.swaps ?? [])].sort((a, b) => a.start - b.start)
  let who =
    swaps[0]?.from ??
    sim.actions.find((a) => a.start >= start)?.characterKey ??
    keys[0]
  const field = new Map<CharacterKey, number>()
  let from = start
  for (const s of swaps) {
    const at = Math.min(end, Math.max(from, s.start + s.frames))
    field.set(who, (field.get(who) ?? 0) + at - from)
    from = at
    who = s.to
  }
  field.set(who, (field.get(who) ?? 0) + Math.max(0, end - from))
  return field
}

/**
 * The ER calculator's inputs as a played rotation has them, per written rotation (`rotations` of
 * them in the simulation's kept span):
 * - field time: how long each member is on the field;
 * - skill uses: each particle drop its kit marks (`particleMarker`, with the sheet option when the
 *   kit knows it), else each time its Skill's cooldown starts; the option as played
 *   (`USE_OPTIONS`), else pressed or held; a "Burst" option (Emilie's case, replaced by her Burst)
 *   counts the Bursts;
 * - the particle catcher: who is on the field when a Skill's particles arrive (they give energy
 *   on arrival, `particleDelay` after the hit that makes them; past the end, as the rotation
 *   loops), and the share they catch; and every catcher's share (`catchShares`), the same for
 *   marked turret particles and Favonius triggers;
 * - Burst cadence: unused without a Burst, otherwise once per its Bursts in a rotation;
 * - bonus energy a Skill use restores directly (`SKILL_FLAT_ENERGY`), or a constellation on the
 *   party's reactions (`REACTION_ENERGY`);
 * - energy weapon triggers: what each weapon would trigger, and in the triggers field those of the
 *   one energy weapon of its type that has some (`filledWeaponTriggers`).
 * Turrets the kits don't mark keep the catcher: the calculator shares them out by field time.
 */
export function energyFromRotation(
  sim: Pick<
    SimulationResult,
    | 'start'
    | 'frames'
    | 'hits'
    | 'swaps'
    | 'skillUses'
    | 'skippedOptionalBursts'
    | 'actions'
    | 'rotationStarts'
  >,
  keys: readonly CharacterKey[],
  rotations = 1,
  constellations?: Partial<Record<CharacterKey, number>>,
  trace?: EnergyEventCollector,
  bounded = false
): RotationEnergy {
  const start = sim.start
  const end = sim.start + sim.frames
  const per = Math.max(1, rotations)
  const swaps = [...(sim.swaps ?? [])].sort((a, b) => a.start - b.start)
  const first =
    swaps[0]?.from ??
    sim.actions.find((a) => a.start >= start)?.characterKey ??
    keys[0]
  /** Who is on the field at `t` (a swap's incoming member from its end) */
  const onFieldAt = (t: number) => {
    let who = first
    for (const s of swaps)
      if (s.start + s.frames <= t) who = s.to
      else break
    return who
  }
  // Who catches particles arriving at `t`: past the end, the rotation loops, so the next one plays
  // as the last kept one did from its start (its swap in included)
  const lastStart = sim.rotationStarts?.at(-1) ?? start
  const arrivalAt = (t: number) =>
    onFieldAt(bounded || t < end ? t : lastStart + (t - end))
  const inWindow = (t: number) => t >= start && t < end
  const timelineCatcher = (frame: number) =>
    onFieldAt(trace?.repeat ? start + ((frame - start) % sim.frames) : frame)
  const flatAt = (
    frame: number,
    character: CharacterKey,
    amount: number,
    giver?: CharacterKey
  ) =>
    trace?.add({
      kind: 'flat',
      frame,
      character,
      amount,
      ...(giver && { giver }),
    })
  const particlesAt = (
    frame: number,
    element: ElementKey,
    amount: number,
    variance: number
  ) =>
    trace?.add({
      kind: 'particle',
      frame,
      element,
      amount,
      variance,
      catcher: timelineCatcher(frame),
    })
  const field = fieldFrames(sim, keys)
  const total = keys.reduce((n, k) => n + (field.get(k) ?? 0), 0)
  // Electro resonance (a party of 4 with 2 Electro members): a particle on an Electro reaction,
  // 5 s apart at least
  let electroInterval: number | undefined
  if (
    keys.length === 4 &&
    keys.filter((k) => getCharEle(k) === 'electro').length >= 2
  ) {
    let last = Number.NEGATIVE_INFINITY
    let procs = 0
    // (a proc before the window still holds its 5 s in it)
    for (const h of sim.hits)
      if (
        h.t < end &&
        h.path[0] === '_reaction' &&
        ELECTRO_RESONANCE_REACTIONS.includes(h.path[1]) &&
        h.t - last >= 300
      ) {
        last = h.t
        if (!bounded && h.t < start) continue
        if (!bounded || inWindow(h.t + 100)) procs++
        trace?.add({
          kind: 'resonance',
          frame: h.t + 100,
          catcher: timelineCatcher(h.t + 100),
        })
      }
    electroInterval = procs
      ? bounded
        ? Math.max(0.1, sim.frames / 60) / procs
        : Math.round((sim.frames / 60 / procs) * 10) / 10
      : 0
  }
  // (the random Energy of Normal and Charged Attack hits, a member's own)
  const attackEnergy = attackEnergyFromRotation(sim, keys, per, trace && flatAt)
  // (Favonius: what each member's hits would trigger with one, counted only if it holds one)
  const favonius = favoniusFromRotation(sim, keys, per, arrivalAt, bounded)
  // (energy weapons: what each member would trigger with one, counted only if it holds one)
  const weaponTriggers = weaponTriggersFromRotation(
    sim,
    keys,
    per,
    trace &&
      ((frame, character, weapon) =>
        trace.add({ kind: 'weapon', frame, character, weapon }))
  )
  if (trace)
    for (const hit of sim.hits)
      if (inWindow(hit.t) && favoniusHit(hit))
        trace.add({
          kind: 'favonius',
          frame: hit.t,
          character: hit.characterKey,
        })
  // (members whose constellations give flat Energy as the rotation plays them)
  const kitEnergy: Partial<Record<CharacterKey, number>> = {}
  for (const [owner, count] of Object.entries(KIT_ENERGY) as [
    CharacterKey,
    KitEnergy,
  ][])
    if (keys.includes(owner))
      for (const [k, v] of Object.entries(
        count(owner, sim, keys, per, constellations, trace && flatAt)
      ) as [CharacterKey, number][])
        kitEnergy[k] = (kitEnergy[k] ?? 0) + v
  // (flat Energy the kits mark where it is restored, `flatEnergy`: the marker's member's, else
  // the members its recipient names; one that grows with the giver's ER kept by giver)
  const scaledEnergy: Partial<
    Record<CharacterKey, Partial<Record<CharacterKey, number>>>
  > = {}
  for (const h of sim.hits)
    if (
      h.path[0] === '_marker' &&
      h.path[1] === 'flatEnergy' &&
      keys.includes(h.characterKey) &&
      h.t >= sim.start &&
      h.t < sim.start + sim.frames
    )
      for (const k of flatEnergyRecipients(h, keys)) {
        const amount = (Number(h.path[2]) || 0) / per
        if (trace)
          flatAt(
            h.t,
            k,
            amount * per,
            h.path[4] === 'scaled' ? h.characterKey : undefined
          )
        if (h.path[4] === 'scaled') {
          const by = (scaledEnergy[k] ??= {})
          by[h.characterKey] =
            Math.round(((by[h.characterKey] ?? 0) + amount) * 100) / 100
        } else kitEnergy[k] = (kitEnergy[k] ?? 0) + amount
      }
  const members: RotationEnergy['members'] = {}
  for (const key of keys) {
    const data = energyCalcData[key]
    if (!data) continue
    const cons =
      constellations?.[key] ?? (getCharStat(key).rarity === 4 ? 6 : 0)
    const usable = (i: number) =>
      energySkillConstellation(data.skills[i].label) <= cons
    const base = FLAT_ENERGY_KIT_MARKED.has(key)
      ? 0
      : defaultSkillMode(key, constellations?.[key])
    const modeFor = (hold: boolean) => {
      const found = data.skills.findIndex(
        (skill, i) =>
          usable(i) && (hold ? /hold/i : /press|tap/i).test(skill.label)
      )
      return found >= 0 ? found : base
    }
    // a use per particle marker its kit sets (`particleMarker`: the hits that make them), or else
    // per start of its Skill cooldown
    const markers = sim.hits.filter(
      (h) =>
        h.characterKey === key &&
        (bounded || h.t >= start) &&
        h.t < end &&
        h.path[0] === '_marker' &&
        h.path[1] === 'particles'
    )
    const actionAt = (t: number) =>
      [...sim.actions]
        .reverse()
        .find((a) => a.characterKey === key && a.start <= t)
    // (the sheet option a marker names: the kit's, or the one its markers count as: Flins)
    const skillUses: {
      t: number
      hold: boolean
      particlesAt?: number
      option?: string
    }[] =
      markers.length || PARTICLE_MARKED.has(key)
        ? markers.map((m) => ({
            t: m.t,
            hold: /^h/i.test(actionAt(m.t)?.text ?? ''),
            particlesAt: m.t,
            option: m.path[2] || MARKER_OPTIONS[key],
          }))
        : (sim.skillUses ?? []).filter(
            (u) =>
              u.characterKey === key && (bounded || u.t >= start) && u.t < end
          )
    skillUses.sort((a, b) => a.t - b.t)
    // each use's first Skill hit (its particles' for most kits) before the next use
    const skillHits = skillUses.map((u, i) => {
      const until = skillUses[i + 1]?.t ?? u.t + 20 * 60
      return sim.hits.find(
        (h) =>
          h.characterKey === key &&
          h.t >= u.t &&
          h.t < until &&
          !h.path[0].startsWith('_') &&
          (h.tag === 'skill' || h.path[0] === 'skill')
      )
    })
    const useIndices = skillUses.flatMap((use, i) => {
      if (!bounded) return [i]
      const made = use.particlesAt ?? skillHits[i]?.t ?? use.t
      return inWindow(made + particleDelay(key)) ? [i] : []
    })
    const uses = useIndices.map((i) => skillUses[i])
    const firstHits = useIndices.map((i) => skillHits[i])
    // (the rotation loops: the last use lasts to the first one's next loop, its hits past the end
    // are the first ones of the kept span)
    const useHits = (i: number) => {
      const from = uses[i].t
      const to = uses[i + 1]?.t ?? uses[0].t + sim.frames
      return sim.hits
        .filter((h) => h.characterKey === key)
        .flatMap((h) =>
          h.t >= from && h.t < to
            ? [h]
            : !bounded && h.t >= start && h.t < to - sim.frames
              ? [{ ...h, t: h.t + sim.frames }]
              : []
        )
        .sort((a, b) => a.t - b.t)
    }
    const optionIndex = (label: string | undefined) =>
      label
        ? data.skills.findIndex((s, i) => s.label === label && usable(i))
        : -1
    const modeOf = uses.map((u, i) => {
      const found = optionIndex(
        u.option ??
          USE_OPTIONS[key]?.({
            hold: u.hold,
            hit: firstHits[i],
            hits: () => useHits(i),
            all: sim.hits,
          })
      )
      return found >= 0 ? found : modeFor(u.hold)
    })
    const byMode = new Map<number, number>()
    for (const mode of modeOf) byMode.set(mode, (byMode.get(mode) ?? 0) + 1)
    const modes = [...byMode].sort((a, b) => b[1] - a[1])
    const burstActions = sim.actions.filter(
      (a) =>
        a.characterKey === key &&
        a.start >= start &&
        a.start < end &&
        (a.frameKey ?? '').startsWith('burst')
    )
    // a special Burst that spends only part of the Energy (Varesa's Volcanic Kablam, Flins'
    // Thunderous Symphony): its sheet option, -30 a use, not the full Burst
    const short = SHORT_BURSTS[key]
    const shortOption = short
      ? data.skills.findIndex((s) => s.label === short.label)
      : -1
    const fullBurstActions =
      shortOption >= 0
        ? burstActions.filter((a) => a.variant?.key !== short!.variant)
        : burstActions
    const shortBursts = burstActions.length - fullBurstActions.length
    // Optional / alternative Bursts ("Q?", "Q?/N3", "Q/N3", "EQ/E") that played every time (never
    // skipped by cooldown or `everyNthBursts`) auto-default to every 2nd burst for ER calc.
    const optionalBursts = fullBurstActions.filter(
      (a) => a.optional || /\?$/.test(a.text)
    ).length
    const mandatoryBursts = fullBurstActions.length - optionalBursts
    const skippedOptional = (sim.skippedOptionalBursts ?? []).filter(
      (s) => s.characterKey === key && s.t >= start && s.t < end
    ).length
    if (trace) {
      if (optionalBursts > 0 && skippedOptional === 0)
        trace.pendingOptional.push(key)
      const cost = Math.max(0, data.burstCost - data.burstDiscount)
      for (const action of burstActions) {
        const partial =
          shortOption >= 0 && action.variant?.key === short?.variant
        const drainDelay = partial
          ? key === 'Flins'
            ? 3
            : 0
          : key === 'Tartaglia' && action.variant?.key === 'melee'
            ? 71
            : burstEnergyFrames[key]
        trace.add({
          kind: 'burst',
          frame: action.start,
          character: key,
          amount: partial
            ? Math.max(0, -data.skills[shortOption].flatEnergy)
            : cost,
          ...(drainDelay && { drainDelay }),
        })
      }
    }
    const bursts =
      mandatoryBursts +
      (optionalBursts > 0 && skippedOptional === 0
        ? optionalBursts / 2
        : optionalBursts)
    const member: Partial<TeamOptEnergyMember> = {
      fieldTime:
        total > 0 ? Math.round(((field.get(key) ?? 0) / total) * 1000) / 10 : 0,
      skillMode: modes[0]?.[0] ?? base,
      skillUses: (modes[0]?.[1] ?? 0) / per,
      secondaryMode: modes[1]?.[0] ?? modes[0]?.[0] ?? base,
      secondaryUses: (modes[1]?.[1] ?? 0) / per,
      burstEvery: bursts ? per / bursts : 0,
    }
    // (Emilie: her Burst replaces her Lumidouce Case, the sheet's "Burst" option)
    const burstOption = data.skills.findIndex((s) => s.label === 'Burst')
    if (burstOption >= 0 && !modes[1]) {
      member.secondaryMode = burstOption
      member.secondaryUses = bursts / per
    }
    if (shortOption >= 0 && !modes[1] && !bounded) {
      member.secondaryMode = shortOption
      member.secondaryUses = shortBursts / per
    }
    // the particles its turret made, as its kit marks them (`turretParticles`): a turret that needs
    // the party's hits, ends early, or is replaced by its Burst's counts what it made
    // (and who is on the field as each lot arrives, `particleDelay` after its hit)
    member.turretCatchShares = undefined
    if (TURRET_MARKED.has(key)) {
      let made = 0
      const caught = new Map<CharacterKey, number>()
      for (const h of sim.hits)
        if (
          h.characterKey === key &&
          (bounded ? inWindow(h.t + particleDelay(key)) : inWindow(h.t)) &&
          h.path[0] === '_marker' &&
          h.path[1] === 'turretParticles'
        ) {
          const count = Number(h.path[2]) || 0
          made += count
          const who = arrivalAt(h.t + particleDelay(key))
          caught.set(who, (caught.get(who) ?? 0) + count)
          if (trace)
            particlesAt(
              h.t + particleDelay(key),
              getCharEle(key),
              count,
              data.skills[member.skillMode!]?.variance ?? 0
            )
        }
      member.turretParticles = Math.round((made / per) * 100) / 100
      member.turretCatchShares = catchSharesOf(caught)
    }
    // (every field it fills is set, none left out: a rotation without, after one with, clears it)
    member.flatEnergy =
      SKILL_FLAT_ENERGY[key] !== undefined && !FLAT_ENERGY_KIT_MARKED.has(key)
        ? (SKILL_FLAT_ENERGY[key]! *
            skillUses.filter((use) => inWindow(use.t)).length) /
          per
        : 0
    // energy on the party's reactions (Flins' C1: 8 on a Lunar-Charged, once per 5.5 s), counted
    // as the rotation triggers them
    const reactionEnergy = REACTION_ENERGY[key]
    if (reactionEnergy && cons >= reactionEnergy.constellation) {
      let last = Number.NEGATIVE_INFINITY
      let procs = 0
      // (a proc before the window still holds its cooldown in it)
      for (const h of sim.hits)
        if (
          h.t < end &&
          h.path[0] === '_reaction' &&
          h.path[1] === reactionEnergy.reaction &&
          h.t > last + reactionEnergy.icd
        ) {
          last = h.t
          if (h.t < start) continue
          procs++
          if (trace) flatAt(h.t, key, reactionEnergy.energy)
        }
      member.flatEnergy =
        (member.flatEnergy ?? 0) + (reactionEnergy.energy * procs) / per
    }
    // flat Energy from members' constellations, as the rotation plays them (KIT_ENERGY)
    if (kitEnergy[key])
      member.flatEnergy =
        Math.round(((member.flatEnergy ?? 0) + kitEnergy[key]!) * 100) / 100
    member.scaledEnergy = scaledEnergy[key] ?? {}
    member.weaponTriggers = weaponTriggers[key] ?? {}
    member.weaponEnergyTriggers = filledWeaponTriggers(key, weaponTriggers[key])
    member.favoniusProcs = favonius[key]?.procs ?? 0
    member.favoniusCatchBy = favonius[key]?.catchBy ?? key
    member.favoniusCatchShares = favonius[key]?.shares
    if (attackEnergy[key])
      member.flatEnergy =
        Math.round(((member.flatEnergy ?? 0) + attackEnergy[key]!) * 100) / 100
    // the catcher: who is on the field when each use's particles arrive (the first hit of the
    // member's Skill after the use, then the particles' travel); and each catcher's share, which
    // the calculator counts (one catcher and the share fed to it can't say two members caught them)
    const primary = data.skills[member.skillMode!]
    if (trace) {
      const element = getCharEle(key)
      uses.forEach((use, i) => {
        const skill = data.skills[modeOf[i]]
        const hit = use.particlesAt ?? firstHits[i]?.t ?? use.t
        if (key === 'Dori') flatAt(use.t, key, 5, key)
        if (skill.flatEnergy) flatAt(hit, key, skill.flatEnergy)
        if (TURRET_MARKED.has(key)) return
        if (skill.perSecond > 0) {
          // Kits without a particle marker use the workbook's expected turret rate.
          const duration = Math.min(
            skill.duration,
            ((uses[i + 1]?.t ?? hit + sim.frames) - hit) / 60
          )
          for (let second = 0; second < duration; second++)
            particlesAt(
              hit + (second + 1) * 60 + particleDelay(key),
              element,
              skill.perSecond * Math.min(1, duration - second),
              skill.variance
            )
        } else if (skill.particles)
          particlesAt(
            hit + particleDelay(key),
            element,
            skill.particles,
            skill.variance
          )
      })
      const flat = SKILL_FLAT_ENERGY[key]
      if (flat && !FLAT_ENERGY_KIT_MARKED.has(key))
        for (const use of uses) flatAt(use.t, key, flat)
    }
    member.catchShares = undefined
    if (primary && !(primary.perSecond > 0) && uses.length) {
      const caught = new Map<CharacterKey, number>()
      uses.forEach((u, i) => {
        const made = u.particlesAt ?? firstHits[i]?.t
        if (made === undefined) return
        const who = arrivalAt(made + particleDelay(key))
        caught.set(who, (caught.get(who) ?? 0) + 1)
      })
      member.catchShares = catchSharesOf(caught)
      const counted = [...caught.values()].reduce((n, c) => n + c, 0)
      const [catcher, count] = [...caught]
        .filter(([who]) => who !== key)
        .sort((a, b) => b[1] - a[1])[0] ?? [key, 0]
      member.catchBy = count ? catcher : key
      member.funnelShare =
        count && counted ? Math.round((count / counted) * 100) : 100
    }
    members[key] = member
  }
  const nightsoulBursts =
    sim.hits.filter(
      (h) => h.path[0] === '_nightsoulBurst' && h.t >= start && h.t < end
    ).length / per
  if (trace)
    for (const hit of sim.hits)
      if (hit.path[0] === '_nightsoulBurst' && inWindow(hit.t))
        trace.add({ kind: 'nightsoul', frame: hit.t })
  return {
    members,
    ...(electroInterval !== undefined && { electroInterval }),
    ...(nightsoulBursts > 0 && { nightsoulBursts }),
  }
}

/**
 * The calculator's settings with a rotation's inputs filled in, except those set by hand
 * (`TeamOptEnergyMember.edited`). Field time stays 100% in total: the members set by hand keep
 * theirs and the others share the rest as the rotation does.
 */
export function withRotationEnergy(
  settings: TeamOptEnergyCalculator,
  keys: readonly CharacterKey[],
  energy: RotationEnergy | undefined
): TeamOptEnergyCalculator {
  if (!energy) return settings
  const electro =
    energy.electroInterval !== undefined &&
    !settings.edited?.includes('electroInterval')
      ? { electroInterval: energy.electroInterval }
      : {}
  const nightsoul = energy.nightsoulBursts
    ? { nightsoulBursts: energy.nightsoulBursts }
    : {}
  const members = { ...settings.members }
  for (const key of keys) {
    const member = members[key]
    const filled = energy.members[key]
    if (!member || !filled) continue
    const next: TeamOptEnergyMember = { ...member }
    // (a Burst cadence set by hand also keeps the partial-Energy Bursts out: Flins' Thunderous
    // Symphony, Varesa's Kablam are Bursts too, so the rotation's count of them would add to the
    // Bursts entered)
    const keepShort =
      !!SHORT_BURSTS[key] && !!member.edited?.includes('burstEvery')
    for (const [field, value] of Object.entries(filled) as [
      TeamOptEnergyRotationField | 'weaponEnergyTriggers',
      never,
    ][])
      if (
        field !== 'fieldTime' &&
        field !== 'weaponEnergyTriggers' &&
        !member.edited?.includes(field) &&
        !(keepShort && (field === 'secondaryMode' || field === 'secondaryUses'))
      )
        next[field] = value
    // (the energy weapon triggers field has no `edited` mark: a value other than the one the
    // rotation filled in last time, from the saved `weaponTriggers`, was set by hand)
    const lastFilled = filledWeaponTriggers(key, member.weaponTriggers)
    if (
      filled.weaponEnergyTriggers !== undefined &&
      !(
        (member.weaponEnergyTriggers ?? 0) > 0 &&
        member.weaponEnergyTriggers !== lastFilled
      )
    )
      next.weaponEnergyTriggers = filled.weaponEnergyTriggers
    members[key] = next
  }
  const auto = keys.filter(
    (k) =>
      members[k] &&
      energy.members[k]?.fieldTime !== undefined &&
      !members[k]!.edited?.includes('fieldTime')
  )
  if (auto.length) {
    const fixed = keys
      .filter((k) => !auto.includes(k))
      .reduce((n, k) => n + (members[k]?.fieldTime ?? 0), 0)
    const rest = Math.max(0, 100 - fixed)
    const sum = auto.reduce((n, k) => n + energy.members[k]!.fieldTime!, 0)
    // (in tenths of a percent, rounded so they still add up to the rest: rounded one by one, three
    // equal shares made 99.9% and a run stopped on "Field time must add up to 100%")
    const tenths = auto.map(
      (k) =>
        (sum > 0
          ? (energy.members[k]!.fieldTime! / sum) * rest
          : rest / auto.length) * 10
    )
    const rounded = tenths.map((x) => Math.floor(x + 1e-9))
    let left = Math.round(rest * 10) - rounded.reduce((n, x) => n + x, 0)
    for (const i of tenths
      .map((_, i) => i)
      .sort((a, b) => tenths[b]! - rounded[b]! - (tenths[a]! - rounded[a]!))) {
      if (left <= 0) break
      rounded[i]!++
      left--
    }
    auto.forEach((k, i) => {
      members[k] = { ...members[k]!, fieldTime: rounded[i]! / 10 }
    })
  }
  const next = { ...settings, ...electro, ...nightsoul, members }
  if (energy.opening?.length) next.opening = energy.opening
  else delete next.opening
  if (energy.timeline) next.timeline = energy.timeline
  else delete next.timeline
  return next
}
