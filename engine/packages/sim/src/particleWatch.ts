import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { energyCalcData } from './energyCalcData'
import type { RotationAction } from './parse'
import {
  ELECTRO_RESONANCE_REACTIONS,
  PARTICLE_MARKED,
  particlesMarked,
} from './particleSources'
import type { SimContext, SimHit } from './types'

/** The particles an effect reacts to picking up (Raiden's A1, Barbara's A4, Crescent Pike) */
export interface ParticleWatch {
  /** Each member's marked turret particles short of a whole one */
  owed: Partial<Record<CharacterKey, number>>
  /** Members whose Skill was used and has not hit yet (its first hit makes the particles) */
  skillUsed: Partial<Record<CharacterKey, RotationAction>>
  /** The last reaction that made Electro Resonance's particle */
  resonance: number
}

export const particleWatch = (): ParticleWatch => ({
  owed: {},
  skillUsed: {},
  resonance: Number.NEGATIVE_INFINITY,
})

/** In `onPartyAction`: a member's Skill, for `watchParticles` */
export function watchSkillUse(
  watch: ParticleWatch,
  actor: CharacterKey,
  action: RotationAction
) {
  if (action.kind === 'skill') watch.skillUsed[actor] = action
}

/** Electro Resonance: a party of four with two Electro members */
const electroResonance = (members: readonly CharacterKey[]) =>
  members.length === 4 &&
  members.filter((key) => getCharEle(key) === 'electro').length >= 2

/** The whole particles one use of a Skill makes: the ER sheet's expected count, rounded */
const particlesOf = (option?: { particles: number }) =>
  Math.max(1, Math.round(option?.particles ?? 1))

/**
 * In `onHit`: runs `pickup` as the party picks up particles (`count` of them together),
 * `particleDelay` after the hit that makes them, as the energy timeline has them: kits' particle
 * hits, marked turret and hit particles (a whole one at a time), marked Skill particles, other
 * Skills' first hit (a turret option's each second) and Electro Resonance's. Favonius and enemy
 * drops are not simulated.
 */
export function watchParticles(
  ctx: SimContext,
  watch: ParticleWatch,
  hit: SimHit,
  pickup: (ctx: SimContext, count: number) => void
) {
  const maker = hit.characterKey
  const arrive = (delay: number, count = 1) =>
    ctx.at(delay, (c) => pickup(c, count))
  const options = energyCalcData[maker]?.skills ?? []
  switch (hit.path[0]) {
    case '_particle':
      pickup(ctx, Math.max(1, Math.round(hit.weight ?? 1)))
      return
    case '_marker':
      if (hit.path[1] === 'particles')
        arrive(
          ctx.particleDelay(maker),
          particlesOf(
            options.find((skill) => skill.label === hit.path[2]) ?? options[0]
          )
        )
      else if (hit.path[1] === 'turretParticles') {
        const owed = (watch.owed[maker] ?? 0) + (Number(hit.path[2]) || 0)
        watch.owed[maker] = owed % 1
        if (owed >= 1) arrive(ctx.particleDelay(maker), Math.floor(owed))
      }
      return
    case '_reaction':
      if (
        electroResonance(ctx.members) &&
        ELECTRO_RESONANCE_REACTIONS.includes(hit.path[1]) &&
        hit.t - watch.resonance >= 300
      ) {
        watch.resonance = hit.t
        arrive(ctx.resonanceDelay(maker))
      }
      return
  }
  const use = watch.skillUsed[maker]
  if (
    !use ||
    hit.path[0].startsWith('_') ||
    (hit.tag !== 'skill' && hit.path[0] !== 'skill')
  )
    return
  delete watch.skillUsed[maker]
  if (particlesMarked(maker) || PARTICLE_MARKED.has(maker)) return
  const option =
    options.find((skill) =>
      (use.hold ? /hold/i : /press|tap/i).test(skill.label)
    ) ?? options[0]
  if (option?.perSecond)
    for (let second = 0; second < option.duration; second++)
      arrive((second + 1) * 60 + ctx.particleDelay(maker))
  else if (option?.particles)
    arrive(ctx.particleDelay(maker), particlesOf(option))
}
