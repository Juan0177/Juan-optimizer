import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { rotationAttacks } from '../../rotationAttacks'
import { simulateRotation } from '../../simulate'
import type { KitModel } from '../../types'
import { play } from '../kit'

/**
 * Instructor 4pc (gcsim): the party's EM +120 for 8 s when the wearer triggers a reaction while it
 * is on the field; its reactions off the field do not count.
 */
describe('Instructor', () => {
  /** A kit that lands `reaction` markers at the given frames of its Skill, each action 60 frames */
  const kit = (characterKey: CharacterKey, reactions: number[]): KitModel => ({
    characterKey,
    element: 'electro',
    source: 'test',
    act(ctx, _state, action) {
      if (action.kind === 'skill')
        for (const t of reactions)
          ctx.hit(t, {
            path: ['_reaction', 'overloaded'],
            tag: 'other',
            element: 'electro',
            label: 'Overloaded',
          })
      return { frames: 60 }
    },
  })
  const members: CharacterKey[] = ['Fischl', 'Bennett']
  const instructor = (text: string, reactions: number[], candidate = false) => {
    const sim = simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: { Fischl: 'electro', Bennett: 'pyro' },
      repeats: 1,
      kits: { Fischl: kit('Fischl', reactions), Bennett: kit('Bennett', []) },
      reactions: { onHit() {} },
      gear: {
        Fischl: candidate
          ? { candidates: { sets: ['Instructor'] } }
          : { sets: { Instructor: 4 } },
      },
    })
    const fischl = sim.actions.find((a) => a.characterKey === 'Fischl')!.start
    const windows = sim.buffWindows
      .filter((w) => w.path.join('.') === 'Instructor.set4' && w.end > w.start)
      .map((w) => [w.start - fischl, w.end - w.start])
    return windows
  }

  it('8 s for the party from the wearer’s reaction on the field', () => {
    expect(instructor('Fischl E -> Bennett E', [10])).toEqual([[10, 480]])
  })
  it('not from the wearer’s reactions while it is off the field', () => {
    // (Fischl leaves at 60 frames, plus the swap: her reaction at 200 comes off the field)
    expect(instructor('Fischl E -> Bennett E N1 N1', [200])).toEqual([])
  })
  it('only the on-field one, when both happen', () => {
    expect(
      instructor('Fischl E -> Bennett E N1 N1', [10, 200]).map(([s]) => s)
    ).toEqual([10])
  })
  it('the same for a KQM candidate set', () => {
    expect(instructor('Fischl E -> Bennett E N1 N1', [200], true)).toEqual([])
    expect(instructor('Fischl E -> Bennett E', [10], true)).toEqual([[10, 480]])
  })
})

/**
 * Moonsign: Ascendant Gleam (kqmsim's setupAscendantGleam): with two or more Moonsign members, the
 * latest non-Moonsign member to use a Skill or Burst gives it, for 20 s; a newer one replaces it.
 */
describe('Ascendant Gleam', () => {
  const members: CharacterKey[] = ['Flins', 'Aino', 'Dori', 'Durin']
  const windowsOf = (text: string) => {
    const sim = simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations: {},
      repeats: 1,
      keep: 'all',
    })
    const start = (who: CharacterKey) =>
      sim.actions.find((a) => a.characterKey === who)!.start
    const windows = (who: CharacterKey) =>
      sim.buffWindows
        .filter(
          (w) =>
            w.owner === who &&
            w.path.join('.') === `${who}.moonsignAfterSkillBurst` &&
            w.end > w.start
        )
        .map((w) => [w.start, w.end])
    return { start, windows }
  }

  it("is the latest non-Moonsign member's: Durin's Skill ends Dori's", () => {
    const { start, windows } = windowsOf('Dori E -> Durin E -> Flins E')
    expect(windows('Dori')).toEqual([[start('Dori'), start('Durin')]])
    expect(windows('Durin')).toEqual([[start('Durin'), start('Durin') + 1200]])
  })
  it("a Moonsign member's Skill leaves it as it is", () => {
    const { start, windows } = windowsOf('Dori E -> Flins E -> Aino E')
    expect(windows('Dori')).toEqual([[start('Dori'), start('Dori') + 1200]])
  })
})

/**
 * Epochal Advent's 4-piece in the rotation: a Starspark (2 at most) when the wearer uses a Skill
 * or Burst or performs a Normal Attack, one lost every 3 s on the field, Undying Radiance while
 * one is held.
 */
describe('Epochal Advent Starsparks', () => {
  const play = (members: CharacterKey[], text: string, repeats?: number) => {
    const sim = simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      gear: { Sandrone: { sets: { LegacyOfTheFirstChronicle: 4 } } },
      ...(repeats ? { repeats, keep: 'all' as const } : {}),
    })
    return { sim, attacks: rotationAttacks(sim) }
  }
  /** Sandrone's hits with Undying Radiance, of all hers (by hits) */
  const radianceShare = (attacks: ReturnType<typeof play>['attacks']) => {
    let on = 0
    let all = 0
    for (const a of attacks.Sandrone ?? []) {
      all += a.hits
      const st = a.states?.find(
        (s) => s.path.join('.') === 'LegacyOfTheFirstChronicle.undyingRadiance'
      )
      if (st?.value === 'on') on += a.hits
    }
    return on / all
  }
  /** When each of Sandrone's hits lands, and whether it has Undying Radiance */
  const timeline = (sim: ReturnType<typeof play>['sim']) => {
    const windows = sim.buffWindows.filter(
      (b) =>
        b.owner === 'Sandrone' &&
        b.path.join('.') === 'LegacyOfTheFirstChronicle.undyingRadiance' &&
        b.end > b.start
    )
    return sim.hits
      .filter(
        (h) => h.characterKey === 'Sandrone' && !h.path[0].startsWith('_')
      )
      .map((h) => ({
        t: h.t,
        on: windows.some((w) => w.start <= h.t && h.t < w.end),
      }))
  }

  it('holds Undying Radiance for 3 s on the field after one Skill', () => {
    const { sim } = play(['Sandrone'], 'Sandrone E W6', 1)
    const hits = timeline(sim)
    // the Skill's Prism Shots land within 3 s: with Radiance
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((h) => h.on === h.t < 180)).toBe(true)
  })
  it('keeps it 3 s longer with a second Starspark, and loses none off the field', () => {
    // Skill then Burst: 2 Starsparks, Radiance for about 6 s of field time
    const two = play(['Sandrone', 'Odette'], 'Sandrone E Q W8', 1).sim
    const windows = two.buffWindows.filter(
      (b) =>
        b.path.join('.') === 'LegacyOfTheFirstChronicle.undyingRadiance' &&
        b.end > b.start
    )
    expect(windows).toHaveLength(1)
    expect(windows[0].end - windows[0].start).toBeGreaterThan(330)
    expect(windows[0].end - windows[0].start).toBeLessThan(400)
    // off the field (Odette's turn) the clock waits: Radiance lasts past 6 s of rotation time
    const away = play(
      ['Sandrone', 'Odette'],
      'Sandrone E Q -> Odette W8 -> Sandrone W8',
      1
    ).sim
    const span = away.buffWindows
      .filter(
        (b) =>
          b.path.join('.') === 'LegacyOfTheFirstChronicle.undyingRadiance' &&
          b.end > b.start
      )
      .reduce((n, b) => n + b.end - b.start, 0)
    expect(span).toBeGreaterThan(600)
  })
  it('measures Sandrone’s uptime in a Stellar team', () => {
    const members: CharacterKey[] = ['Mitya', 'Alyosha', 'Odette', 'Sandrone']
    const { attacks } = play(
      members,
      'Mitya tE -> Alyosha E Q -> Odette E E -> Sandrone E CA Q E CA E CA -> Mitya'
    )
    // (82.6% as played on 2026-12-11: the rotation's opening hits land before the first Radiance)
    expect(radianceShare(attacks)).toBeCloseTo(0.826, 2)
  })
})

/**
 * Shimenawa's Reminiscence 4pc (gcsim): its 10 s, and the cooldown of the same length, run on the
 * wearer's own clock, which hitlag holds.
 */
const boostedBy =
  (set: ArtifactSetKey, state: string) =>
  /** The frames of the hits with the bonus, of two Skills `gap` frames apart, held `pause` frames */
  (pause: number, gap: number, hits: number[]) => {
    let casts = 0
    const kit: KitModel = {
      characterKey: 'HuTao',
      element: 'pyro',
      source: 'test',
      act(ctx) {
        if (casts++) return { frames: 700 }
        ctx.hit(100, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: pause,
          label: 'Pause',
        })
        for (const t of hits)
          ctx.hit(t, {
            path: ['normal', '0'],
            tag: 'normal',
            element: 'pyro',
            label: `${t}`,
          })
        return { frames: gap }
      },
    }
    const sim = play('HuTao E E', ['HuTao'], {
      kits: { HuTao: kit },
      gear: { HuTao: { sets: { [set]: 4 } } },
    })
    return rotationAttacks(sim)
      .HuTao!.filter((a) => a.path[0] === 'normal')
      .filter((a) => a.states?.some((x) => x.path.at(-1) === state && x.value))
      .map((a) => Number(a.description))
      .sort((a, b) => a - b)
  }

describe("Shimenawa's Reminiscence", () => {
  const boosted = boostedBy('ShimenawasReminiscence', 'usedEnergy')

  it('lasts 10 s, longer by the hitlag of the wearer', () => {
    expect(boosted(0, 1400, [590, 610, 630])).toEqual([590])
    expect(boosted(20, 1400, [590, 610, 630])).toEqual([590, 610])
  })

  it('a Skill gives it again once those 10 s are over', () => {
    expect(boosted(0, 610, [605, 700])).toEqual([700])
    // (610 frames later, 590 of them on the wearer's clock)
    expect(boosted(20, 610, [605, 700])).toEqual([605])
    expect(boosted(20, 630, [605, 700])).toEqual([605, 700])
  })
})

describe('effects after the wearer’s Skill, on the wearer’s own clock (gcsim)', () => {
  it.each([
    ['CrimsonWitchOfFlames', 'stack', 600],
    ['MartialArtist', 'state', 480],
  ] as const)('%s lasts longer by the hitlag of the wearer', (set, state, lasts) => {
    const boosted = boostedBy(set, state)
    const hits = [lasts - 10, lasts + 10, lasts + 30]
    expect(boosted(0, 1400, hits)).toEqual(hits.slice(0, 1))
    expect(boosted(20, 1400, hits)).toEqual(hits.slice(0, 2))
  })

  it('Crimson Witch: every Skill restarts the 10 s of its stacks, 3 at most', () => {
    const sim = play('HuTao E W5 E W5 E W5 E W11 E W1', ['HuTao'], {
      kits: {
        HuTao: {
          characterKey: 'HuTao',
          element: 'pyro',
          source: 'test',
          act: () => ({ frames: 10 }),
        },
      },
      gear: { HuTao: { sets: { CrimsonWitchOfFlames: 4 } } },
    })
    const stacks = sim.buffWindows
      .filter((w) => w.path.at(-1) === 'stack' && w.end > w.start)
      .map((w) => w.value)
    expect(stacks.slice(0, 5)).toEqual(['1', '2', '3', '3', '1'])
  })
})
