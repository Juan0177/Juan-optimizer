import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../util/teamOpt/rotation/parse'
import {
  type RotationReactions,
  simulateRotation,
} from '../util/teamOpt/rotation/simulate'

const KEY: CharacterKey = 'YumemizukiMizuki'
/** Every Mizuki Anemo hit swirls Pyro (a reaction mark, then the Swirl's DMG 1 frame later) */
const swirling: RotationReactions = {
  onHit(ctx, hit) {
    if (
      hit.characterKey !== KEY ||
      hit.element !== 'anemo' ||
      hit.path[0].startsWith('_') ||
      hit.path[0] === 'reaction'
    )
      return
    ctx.hit(0, {
      characterKey: KEY,
      path: ['_reaction', 'pyroSwirl'],
      tag: 'other',
      element: 'pyro',
      label: 'pyroSwirl',
    })
    ctx.hit(1, {
      characterKey: KEY,
      path: ['reaction', 'pyroSwirl'],
      tag: 'other',
      element: 'pyro',
      label: 'Swirl (Pyro)',
    })
  },
}
const run = (
  text: string,
  cons: number,
  reactions: RotationReactions = { onHit() {} }
) =>
  simulateRotation({
    rotation: parseRotation(text, [{ characterKey: KEY, name: KEY }]),
    members: [KEY],
    elements: { [KEY]: 'anemo' },
    constellations: { [KEY]: cons },
    repeats: 1,
    keep: 'all',
    reactions,
  })

describe('Yumemizuki Mizuki', () => {
  it('holds a normal attack until the Dreamdrifter ends', () => {
    const sim = run('YumemizukiMizuki E N1', 0)
    expect(sim.warnings).toEqual([])
    expect(sim.actions.find((a) => a.text === 'N1')?.start).toBe(300)
    // its clouds: from 18 frames, every 44, each landing 30 later
    const clouds = sim.hits.filter((h) => h.path.join('.') === 'skill.contDmg')
    expect(clouds.slice(0, 3).map((h) => h.t)).toEqual([48, 92, 136])
  })

  it('extends the Dreamdrifter twice on Swirls (A1) and enhances the next cloud (Revelation)', () => {
    const sim = run('YumemizukiMizuki E N1', 0, swirling)
    // 300 + 2 × 150
    expect(sim.actions.find((a) => a.text === 'N1')?.start).toBe(600)
    const enhanced = sim.hits.filter(
      (h) => h.path.join('.') === 'lockedPassive.skillContDmg'
    )
    // one per 2.5 s (the swirl ICD of Revelation)
    expect(enhanced.length).toBeGreaterThanOrEqual(3)
    expect(enhanced.length).toBeLessThanOrEqual(4)
  })

  it('spends C1’s Twenty-Three Nights’ Awaiting on one Swirl per application', () => {
    const sim = run('YumemizukiMizuki E W12', 1, swirling)
    const extra = sim.hits.filter((h) => h.label === 'Mizuki C1')
    // applications at 4, 214 and 424 (the Dreamdrifter lasts 600 frames): the first cloud
    // Swirl in each (clouds land at 48 + 44k, their Swirl 1 frame later), the extra hit 3 later.
    // The skill's own Swirl at 3 is before the first application.
    expect(extra.map((h) => h.t)).toEqual([52, 228, 448])
    const covered = sim.buffWindows.filter(
      (w) => w.path[1] === 'c1Awaiting' && w.value === 'on'
    )
    expect(covered.every((w) => w.end - w.start <= 180)).toBe(true)
  })

  it('picks up each snack 0.3 s after it spawns', () => {
    const sim = run('YumemizukiMizuki Q W14', 0)
    const shock = sim.hits.filter((h) => h.label === 'Munen Shockwave')
    expect(shock.map((h) => h.t)).toEqual(
      Array.from({ length: 8 }, (_, k) => 93 + 90 * (k + 1) + 18)
    )
  })
})

describe('Mizuki out of cloud range', () => {
  const members: CharacterKey[] = ['Odette', 'Faruzan', 'TravelerCryo', KEY]
  const names = members.map((characterKey) => ({
    characterKey,
    name: characterKey,
  }))
  const elements = Object.fromEntries(
    members.map((key) => [key, getCharEle(key)])
  )
  const playTeam = (waits: string) => {
    const rotation = parseRotation(
      `Odette E E -> Faruzan Q -> TravelerCryo E Q N1C -> Mizuki E ${waits} -> Odette`,
      names
    )
    expect(rotation.warnings).toEqual([])
    return simulateRotation({
      rotation,
      members,
      elements,
      constellations: { Faruzan: 6, TravelerCryo: 6 },
      repeats: 4,
      keep: 'last2',
      auraTimeline: true,
    })
  }
  const nukesBySkill = (sim: ReturnType<typeof simulateRotation>) => {
    const activations = sim.actions.filter(
      (a) => a.characterKey === KEY && a.text === 'E'
    )
    const nukes = sim.hits.filter(
      (h) => h.path.join('.') === 'lockedPassive.skillContSsDmg'
    )
    return activations.map(({ start }, i) =>
      nukes
        .filter(
          (h) =>
            h.t >= start &&
            h.t < (activations[i + 1]?.start ?? Number.POSITIVE_INFINITY)
        )
        .map((h) => h.t - start)
    )
  }

  it('advances Revelation across both counted rotations in a Stellar Swirl team', () => {
    const baseline = playTeam('W9')
    const delayed = playTeam('W0.8 OUT0.8 W7.4')
    expect(delayed.warnings).toEqual([])
    expect(delayed.frames).toBe(baseline.frames)
    expect(nukesBySkill(baseline)).toEqual([
      [50, 270, 446],
      [50, 270, 446],
    ])
    expect(nukesBySkill(delayed)).toEqual([
      [50, 202, 378, 554],
      [50, 202, 378, 554],
    ])

    const moves = delayed.waits?.filter((w) => w.outOfRange) ?? []
    expect(moves).toHaveLength(2)
    for (const move of moves) {
      expect(move).toMatchObject({
        characterKey: KEY,
        frames: 48,
        during: 'Dreamdrifter',
      })
      const start = delayed.actions.findLast(
        (a) => a.characterKey === KEY && a.text === 'E' && a.start < move.start
      )!.start
      expect(move.start - start).toBe(78)
      // Cloud 2 is already travelling and lands inside OUT. Cloud 3 launches when she returns.
      const clouds = delayed.hits.filter(
        (h) =>
          h.label.startsWith('Dreamdrifter Continuous Attack') && h.t >= start
      )
      expect(clouds.slice(0, 4).map((h) => h.t - start)).toEqual([
        48, 92, 156, 200,
      ])
      const dream = delayed.buffWindows.find(
        (w) =>
          w.owner === KEY && w.path[1] === 'skillDream' && w.start === start
      )
      expect(dream?.end).toBeGreaterThan(start + 554)
    }
  })

  it('marks her Revelation clouds and their Stellar Swirl hits as Skill hits', () => {
    const revelation = playTeam('W9').hits.filter(
      (h) => h.characterKey === KEY && h.path[0] === 'lockedPassive'
    )
    expect(revelation.map((h) => h.path[1])).toContain('skillContSsDmg')
    expect(new Set(revelation.map((h) => h.talent))).toEqual(new Set(['skill']))
  })

  it('lets a timed Burst enhance the final cloud while it is in flight', () => {
    const sim = playTeam('W0.8 OUT0.8 W4.5 Q W0.5')
    const skill = sim.actions.find(
      (a) => a.characterKey === KEY && a.text === 'E'
    )!
    const burst = sim.hits.find(
      (h) =>
        h.characterKey === KEY && h.label === 'Anraku Secret Spring Therapy'
    )!
    expect(burst.t - skill.start).toBe(489) // cloud 11 launches at 478 and hits at 508
    expect(nukesBySkill(sim)).toEqual([
      [50, 202, 378, 510],
      [50, 202, 378, 510],
    ])
  })

  it('also supports the early Burst timing without an out-of-range step', () => {
    const sim = playTeam('W0.5 Q W6.9')
    expect(nukesBySkill(sim)).toEqual([
      [50, 182, 358, 534],
      [50, 182, 358, 534],
    ])
    expect(sim.waits?.some((w) => w.outOfRange)).toBe(false)
  })

  it('requires both a Swirl and an elapsed Revelation cooldown for an in-flight upgrade', () => {
    // The Skill Swirls at frame 2. Burst at frame 151 is 1f too early;
    // Burst at 152 can enhance cloud 4, which launched at 150 and lands at 180.
    expect(nukesBySkill(playTeam('W28f Q W7'))[0][1]).toBe(270)
    expect(nukesBySkill(playTeam('W29f Q W7'))[0][1]).toBe(182)

    const noAura = simulateRotation({
      rotation: parseRotation('Mizuki E W29f Q W7', names),
      members: [KEY],
      elements: { [KEY]: 'anemo' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      auraTimeline: true,
    })
    expect(
      noAura.hits.some((h) => h.label === 'Anraku Secret Spring Therapy')
    ).toBe(true)
    expect(noAura.hits.some((h) => h.path[0] === 'lockedPassive')).toBe(false)
  })

  it('keeps a cloud enhanced at launch when Mizuki swaps before impact', () => {
    const sim = simulateRotation({
      rotation: parseRotation('Mizuki E -> Odette W2', names),
      members: [KEY, 'Odette'],
      elements,
      constellations: {},
      repeats: 1,
      keep: 'all',
      reactions: swirling,
    })
    const end = sim.buffWindows.find((w) => w.path[1] === 'skillDream')?.end
    expect(end).toBeLessThan(48)
    const clouds = sim.hits.filter((h) =>
      h.label.startsWith('Dreamdrifter Continuous Attack')
    )
    expect(clouds.map(({ t, path }) => [t, path.join('.')])).toEqual([
      [48, 'lockedPassive.skillContDmg'],
    ])
  })

  it('handles frame notation and returning too early or too late', () => {
    expect(nukesBySkill(playTeam('W48f OUT48f W444f'))).toEqual(
      nukesBySkill(playTeam('W0.8 OUT0.8 W7.4'))
    )
    const early = playTeam('W0.8 OUT0.3 W7.9')
    expect(nukesBySkill(early)).toEqual(nukesBySkill(playTeam('W9')))
    expect(nukesBySkill(playTeam('W0.8 OUT3 W5.2'))).toEqual([
      [50, 334, 510],
      [50, 334, 510],
    ])
  })

  it('cancels a deferred launch when Dreamdrifter expires and can cast a fresh Skill', () => {
    const sim = run('Mizuki E W3.6 OUT3 W10 E W3', 0)
    const starts = sim.actions.filter((a) => a.text === 'E').map((a) => a.start)
    const clouds = sim.hits.filter((h) => h.path.join('.') === 'skill.contDmg')
    expect(clouds.filter((h) => h.t < starts[1]).map((h) => h.t)).toEqual([
      48, 92, 136, 180, 224, 268,
    ])
    expect(
      clouds
        .filter((h) => h.t >= starts[1])
        .slice(0, 2)
        .map((h) => h.t - starts[1])
    ).toEqual([48, 92])
    expect(run('Mizuki OUT0.8 E W1', 0).warnings).toContain(
      'Mizuki: OUT0.8 only delays clouds during Dreamdrifter.'
    )
  })

  it('rejects the range token for other characters and malformed durations', () => {
    const rotation = parseRotation(
      'Odette E OUT0.8 -> Mizuki E OUT OUT0 OUT1.2.3 OUT-0.5 OUT9999999999999999f W1',
      names
    )
    expect(rotation.warnings).toHaveLength(6)
    expect(
      rotation.steps.flatMap(({ actions }) => actions.map((a) => a.text))
    ).toEqual(['E', 'E', 'W1'])
  })
})
