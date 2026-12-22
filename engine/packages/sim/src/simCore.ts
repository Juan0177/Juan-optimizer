import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { unledCharge } from './chargedAttacks'
import { gearEffects } from './gearEffects'
import type { RotationAction } from './parse'
import { rotationAttacks, sameRef } from './rotationAttacks'
import type { ContextSources } from './simContext'
import { contextAt } from './simContext'
import { createSimHealth } from './simHealth'
import type { SimSnapshots } from './simSnapshots'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import { MELEE } from './simulationTypes'
import { createStamina } from './stamina'
import type { SimHit } from './types'

/**
 * The kits' context (ctxAt) and what a landing hit does (land), with the gear effects, Geo
 * Resonance, healing and action readiness they share
 */
export function createSimCore(
  timeline: SimTimeline,
  snapshots: SimSnapshots,
  {
    calculate,
    constellations,
    elements,
    gear,
    kits,
    manualShards,
    members,
    normalStrings,
    random,
    sacrificial,
    sacrificialRandom,
    swapFrames,
    target,
  }: {
    /** The rotation picks up Crystallize shards where it says ("PU"), none on their own */
    manualShards: boolean
    calculate: SimulationRequest['calculate']
    constellations: SimulationRequest['constellations']
    elements: SimulationRequest['elements']
    gear: NonNullable<SimulationRequest['gear']>
    kits: NonNullable<SimulationRequest['kits']>
    members: SimulationRequest['members']
    normalStrings: SimulationRequest['normalStrings']
    random: NonNullable<SimulationRequest['random']>
    sacrificial: NonNullable<SimulationRequest['sacrificial']>
    sacrificialRandom: NonNullable<SimulationRequest['sacrificialRandom']>
    swapFrames: NonNullable<SimulationRequest['swapFrames']>
    target: NonNullable<SimulationRequest['target']>
  }
) {
  const {
    actionModifierAt,
    addWindow,
    characterFrameAt,
    characterTasks,
    cooldowns,
    enemyTasks,
    hits,
    infusions,
    live,
    pauseEnds,
    pauseTotals,
    pendingSkillSpends,
    push,
    reactions,
    setResource,
    speedWindows,
    states,
    windows,
  } = timeline
  const { calculateAt } = snapshots

  let enemyFrozenUntil = 0
  const stamina = createStamina(timeline, {
    ctxAt: (t, actor) => ctxAt(t, actor),
    elements,
    kits,
    members,
  })
  /** Whether a member is in their own Nightsoul's Blessing (their kit's state, else its windows) */
  const inNightsoulAt = (k: CharacterKey, t: number): boolean =>
    kits[k]?.nightsoul?.(ctxAt(t, k), states.get(k)).active ??
    windows.some(
      (w) =>
        w.owner === k &&
        /nightsoul|nsBlessing/i.test(w.path[1] ?? '') &&
        w.start <= t &&
        t < w.end
    )
  /** Whether its kit leaves an action out: a Charged Attack no Normal Attack leads (it waits for nothing) */
  const leavesOut = (characterKey: CharacterKey, action: RotationAction) => {
    const kit = kits[characterKey]
    return (
      !!kit?.dropsUnledCharge &&
      !!unledCharge(
        kit,
        ctxAt(live.now, characterKey),
        states.get(characterKey),
        action,
        live,
        { opener: false, r: 0 }
      )
    )
  }
  /** When a member's action is ready: its cooldown, its kit's resources and the Stamina it takes */
  const actionReadyAt = (
    characterKey: CharacterKey,
    action: RotationAction,
    t: number
  ) => {
    const kit = kits[characterKey]
    if (!kit) return t
    const cdKey = kit.cooldownKey
      ? kit.cooldownKey(states.get(characterKey), action, t)
      : action.kind === 'skill' || action.kind === 'burst'
        ? action.kind
        : undefined
    const cooldownReady = cdKey
      ? cooldowns.readyAt(`${characterKey}.${cdKey}`, t)
      : t
    const resourceReady =
      kit.actionReadyAt?.(
        ctxAt(t, characterKey),
        states.get(characterKey),
        action
      ) ?? t
    return Math.max(
      cooldownReady,
      resourceReady,
      stamina.readyAt(characterKey, action, t)
    )
  }
  /**
   * The cooldowns an effect on `key` acts on at `t`: a Skill's is the kit's own key then (Kazuha's
   * and Arlecchino's 'skill<n>', which a Sacrificial reset or a cooldown cut otherwise missed)
   */
  const linkedCooldowns = (k: CharacterKey, key: string, t: number) => {
    const own =
      key === 'skill'
        ? kits[k]?.cooldownKey?.(
            states.get(k),
            { kind: 'skill' } as RotationAction,
            t
          )
        : undefined
    return [
      own && /^skill\d+$/.test(own) ? own : key,
      ...(kits[k]?.linkedCooldowns?.[key] ?? []),
    ]
  }
  // set effects the simulation plays (gearEffects.ts)
  const gearFx = gearEffects({
    members,
    gear,
    manualShards,
    inNightsoul: (k, t) => inNightsoulAt(k, t),
    onField: live.onField,
    window: (owner, path, value, start, end, offOnly) =>
      addWindow({
        owner,
        path,
        value,
        start,
        end,
        late: true,
        ...(offOnly ? { offOnly: true } : {}),
      }),
    reduceCooldown: (k, key, frames, t) => {
      for (const linked of linkedCooldowns(k, key, t))
        cooldowns.reduce(`${k}.${linked}`, t, frames)
    },
    ...(sacrificial && {
      sacrificial: {
        random: sacrificialRandom,
        reset: (k, t) => {
          const pending = pendingSkillSpends.get(k)
          if (pending) {
            pending.cancelled = true
            pendingSkillSpends.delete(k)
            return
          }
          for (const key of linkedCooldowns(k, 'skill', t))
            cooldowns.reset(`${k}.${key}`, t)
        },
      },
    }),
    onShield: (t) => refreshGeoResonance(t),
  })
  const natlan = members.filter(
    (m) => getCharStat(m).region === 'natlan'
  ).length
  const nightsoulInterval = [0, 1080, 720, 540, 540][natlan] ?? 540
  // Enduring Rock (gcsim): while the member on the field is shielded or Moondrifts are near,
  // checked every 1 s and on each swap and shield
  const geoTeam =
    members.length === 4 &&
    members.filter((m) => elements[m] === 'geo').length >= 2
  let geoResonance = false
  let geoResonanceToken = 0
  const refreshGeoResonance = (frame: number) => {
    if (!geoTeam) return
    const token = ++geoResonanceToken
    const tick = (t: number) => {
      if (token !== geoResonanceToken) return
      geoResonance =
        gearFx.shieldedAt(live.onField, t) ||
        (reactions?.moondriftsAt?.(t) ?? 0) > 0
      ctxAt(t, live.onField).state(
        'team',
        ['resonance', 'EnduringRock'],
        geoResonance ? 'on' : ''
      )
      push(t + 60, () => tick(t + 60))
    }
    tick(frame)
  }
  let nightsoulReady = 0
  const reportedConsumption = new Map<CharacterKey, number>()
  const health = createSimHealth({
    live,
    kits,
    members,
    states,
    calculateAt,
    ctxAt: (t, actor) => ctxAt(t, actor),
    setResource,
  })
  const attackSpeedAt = (t: number, actor: CharacterKey) => {
    let speed = actionModifierAt('attackSpeed', actor, t)
    for (const w of speedWindows)
      if (
        (w.path[1] === '_attackSpeed' ||
          (w.path[1] === '_selfAttackSpeed' && w.owner === actor)) &&
        w.start <= t &&
        t < w.end &&
        (!w.recipient || w.recipient === actor)
      )
        speed += Number(w.value)
    return speed
  }

  const setsOf = new Map<CharacterKey, Partial<Record<string, number>>>()
  const contexts: ContextSources = {
    timeline,
    snapshots,
    health,
    stamina,
    gearFx,
    constellations,
    elements,
    kits,
    members,
    normalStrings,
    random,
    swapFrames,
    target,
    damageTracked: !!calculate?.damage,
    // (a KQM candidate set counts as worn for the per-hit set states: Blizzard Strayer…)
    setsOf: (member) => {
      let sets = setsOf.get(member)
      if (!sets)
        setsOf.set(
          member,
          (sets = {
            ...Object.fromEntries(
              (gear[member]?.candidates?.sets ?? []).map((set) => [set, 4])
            ),
            ...(gear[member]?.sets ?? {}),
          })
        )
      return sets
    },
    attackSpeedAt,
    inNightsoulAt,
    linkedCooldowns,
    land: (hit) => land(hit),
    reportedConsumption,
    constructsSpawned: 0,
  }
  const ctxAt = (t: number, actor: CharacterKey) =>
    contextAt(contexts, t, actor)

  const land = (hit: SimHit) => {
    // a party infusion on the on-field melee member's Physical attacks (the first one up)
    if (
      hit.element === 'physical' &&
      (hit.tag === 'normal' || hit.tag === 'charged' || hit.tag === 'plunge') &&
      hit.characterKey === hit.onField &&
      MELEE.includes(getCharStat(hit.characterKey).weaponType)
    ) {
      const inf = infusions.find(
        (i) =>
          i.start <= hit.t &&
          (!i.recipient || i.recipient === hit.characterKey) &&
          (i.recipient && i.characterEnd !== undefined
            ? characterFrameAt(i.recipient, hit.t) < i.characterEnd
            : hit.t < i.end)
      )
      if (inf) hit.element = inf.element
    }
    hits.push(hit)
    // Character-clock pauses carry no attack, element application, or coordinated-hit proc.
    if (hit.path.join('.') === '_marker.hitlag') {
      hit.enemyAnimationPause ??= hit.animationPause
      const oldEnd = pauseEnds.get(hit.characterKey) ?? hit.t
      const end = Math.max(oldEnd, hit.t + (hit.animationPause ?? 0))
      hit.animationPause = Math.max(0, end - Math.max(hit.t, oldEnd))
      pauseEnds.set(hit.characterKey, end)
      pauseTotals.set(
        hit.characterKey,
        (pauseTotals.get(hit.characterKey) ?? 0) + (hit.animationPause ?? 0)
      )
      for (const task of characterTasks)
        if (task.member === hit.characterKey && task.end >= hit.t)
          task.end += hit.animationPause ?? 0
      // a triggered hitlag on the acting character pauses its current action too
      if (
        hit.extendsAction &&
        live.currentAction?.actor === hit.characterKey &&
        hit.t >= live.currentAction.start &&
        hit.t < live.now
      ) {
        const trace = live.currentAction.trace
        if (trace)
          trace.extension = (trace.extension ?? 0) + (hit.animationPause ?? 0)
        live.now += hit.animationPause ?? 0
      }
      kits[hit.characterKey]?.onHitlag?.(
        ctxAt(hit.t, hit.characterKey),
        states.get(hit.characterKey),
        hit.animationPause ?? 0
      )
      // the enemy is frozen too (its aura decay and hitlag statuses pause) and its task queue
      // waits (gcsim: max(new, frozen) − frozen frames)
      const enemyEnd = Math.max(
        enemyFrozenUntil,
        hit.t + Math.ceil(hit.enemyAnimationPause ?? 0)
      )
      const ext = enemyEnd - Math.max(enemyFrozenUntil, hit.t)
      enemyFrozenUntil = enemyEnd
      if (ext > 0) for (const task of enemyTasks) task.end += ext
      reactions?.onHit(ctxAt(hit.t, hit.characterKey), hit)
      return
    }
    if (hit.path[0] === '_heal') {
      health.healFromHit(hit)
      gearFx.onHit(ctxAt(hit.t, hit.characterKey), hit)
      return
    }
    const index = hits.length - 1
    for (const m of members)
      kits[m]?.onBeforeHit?.(ctxAt(hit.t, m), states.get(m), hit)
    const damageListeners = members.filter(
      (m) =>
        kits[m]?.onDamage &&
        (kits[m]?.observesDamage?.(ctxAt(hit.t, m), states.get(m), hit) ?? true)
    )
    // Capture before hit-triggered buffs change. Reaction assignment is resolved below.
    const damageAttack =
      damageListeners.length && !hit.path[0].startsWith('_')
        ? rotationAttacks(
            {
              hits: [hit],
              frames: 0,
              start: 0,
              buffWindows: windows,
              countedBuffs: members.flatMap((m) =>
                (
                  kits[m]?.countedBuffs?.(hits, constellations[m] ?? 0, members)
                    .buffs ?? []
                ).map((buff) => ({
                  ...buff,
                  hits: new Set(buff.hits.has(index) ? [0] : []),
                }))
              ),
              hitlagEvents: hits,
              notes: [],
              warnings: [],
              unsupported: [],
              actions: [],
            },
            () => '__timeline__'
          )[hit.characterKey]?.[0]
        : undefined
    for (const m of members) {
      const kit = kits[m]
      kit?.onHit?.(ctxAt(hit.t, m), states.get(m), hit, index)
    }
    reactions?.onHit(ctxAt(hit.t, hit.characterKey), hit)
    if (damageAttack) {
      damageAttack.reaction = hit.reaction
      damageAttack.bonusStats = hit.bonusStats
      const auraStates =
        hit.states?.filter((s) =>
          [
            'resonance.ShatteringIce',
            'BlizzardStrayer.state',
            'Lavawalker.state',
            'Thundersoother.state',
          ].includes(s.path.join('.'))
        ) ?? []
      if (auraStates.length)
        damageAttack.states = [
          ...(damageAttack.states ?? []).filter(
            (s) => !auraStates.some((a) => sameRef(a, s))
          ),
          ...auraStates,
        ]
      const outcomes = calculate?.damage?.(hit.characterKey, damageAttack)
      for (const m of damageListeners)
        kits[m]?.onDamage?.(ctxAt(hit.t, m), states.get(m), hit, outcomes)
    }
    gearFx.onHit(ctxAt(hit.t, hit.characterKey), hit)
    if (
      geoTeam &&
      geoResonance &&
      hit.characterKey === hit.onField &&
      !hit.path[0].startsWith('_')
    )
      ctxAt(hit.t, hit.characterKey).buff(
        'team',
        ['resonance', 'EnduringRockHit'],
        'on',
        1,
        900,
        { hitlag: 'recipient' }
      )
    if (
      natlan &&
      hit.element !== 'physical' &&
      !hit.path[0].startsWith('_') &&
      hit.t >= nightsoulReady
    ) {
      nightsoulReady = hit.t + nightsoulInterval
      ctxAt(hit.t, hit.characterKey).nightsoulBurst()
    }
  }

  return {
    actionReadyAt,
    leavesOut,
    ctxAt,
    gearFx,
    geoTeam,
    health,
    natlan,
    refreshGeoResonance,
    reportedConsumption,
    stamina,
  }
}

export type SimCore = ReturnType<typeof createSimCore>
