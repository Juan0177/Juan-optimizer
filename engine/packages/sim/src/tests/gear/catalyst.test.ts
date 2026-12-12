import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationActionKind } from '../../parse'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import type {
  HitTag,
  KitModel,
  RotationCalculation,
  SimContext,
} from '../../types'

/**
 * Weapon audit batch catalyst1: the rotation opens each weapon's own conditional from its trigger
 * (kqmsim and the game's text) and closes it after its duration, on swap-out or on the next
 * Skill; outside its windows it is declared off.
 */
describe('procs of weapons/catalyst1.ts', () => {
  /**
   * A Catalyst user: Skill and Burst 60 frames (a hit at 10), a Normal Attack string a hit every
   * 20 frames from 10, a Charged Attack 60 frames (a hit at 10), a dash 20 frames
   */
  const probe: KitModel = {
    characterKey: 'Klee',
    element: 'pyro',
    source: 'test',
    act(ctx, _state, action) {
      const hit = (
        delay: number,
        tag: 'normal' | 'charged' | 'skill' | 'burst'
      ) =>
        ctx.hit(delay, {
          path: [tag, 'dmg'],
          tag,
          element: 'pyro',
          label: tag,
        })
      if (action.kind === 'normal') {
        const n = action.count ?? 1
        for (let i = 0; i < n; i++) hit(10 + 20 * i, 'normal')
        return { frames: 20 * n + 10 }
      }
      if (action.kind === 'dash') return { frames: 20 }
      if (
        action.kind === 'skill' ||
        action.kind === 'burst' ||
        action.kind === 'charged'
      )
        hit(10, action.kind)
      return { frames: 60 }
    },
  }
  /** A teammate whose Skill triggers a reaction 5 frames in */
  const reactor: KitModel = {
    characterKey: 'Bennett',
    element: 'pyro',
    source: 'test',
    act(ctx, _state, action) {
      if (action.kind === 'skill')
        ctx.hit(5, {
          path: ['_reaction', 'vaporize'],
          tag: 'other',
          element: 'pyro',
          label: 'Vaporize',
        })
      return { frames: 60 }
    },
  }

  const play = (
    text: string,
    weapon: string,
    refinement = 1,
    kit: KitModel = probe
  ) => {
    const members: CharacterKey[] = ['Klee', 'Bennett']
    const sim = simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Klee: 'pyro', Bennett: 'pyro' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      kits: { Klee: kit, Bennett: reactor },
      reactions: { onHit() {} },
      gear: { Klee: { weapon, refinement } },
    })
    const windows = (cond: string) =>
      sim.buffWindows
        .filter((w) => w.path[0] === weapon && w.path[1] === cond)
        // (on windows only: a timed buff's off state is a window with value '')
        .filter((w) => w.end > w.start && w.value !== '')
        .map((w) => [w.value, w.start, w.end] as [string, number, number])
        .sort((a, b) => a[1] - b[1])
    const declared = (cond: string) =>
      sim.buffWindows.some(
        (w) => w.path[0] === weapon && w.path[1] === cond && w.end === w.start
      )
    const hits = (tag: string) =>
      sim.hits
        .filter((h) => h.characterKey === 'Klee' && h.tag === tag)
        .map((h) => h.t)
    const actions = (kind: string) =>
      sim.actions
        .filter((a) => a.characterKey === 'Klee' && a.text.startsWith(kind))
        .map((a) => a.start)
    const swaps = (sim.swaps ?? []).map((s) => s.start + s.frames)
    return { sim, windows, declared, hits, actions, swaps }
  }

  describe('Lost Prayer to the Sacred Winds', () => {
    const cond = 'BoundlessBlessing'
    it('a stack per 4 s tick on the field, up to 4', () => {
      const r = play('Klee W20', 'LostPrayerToTheSacredWinds')
      expect(r.declared(cond)).toBe(true)
      const w = r.windows(cond)
      expect(w.slice(0, 3)).toEqual([
        ['1', 240, 480],
        ['2', 480, 720],
        ['3', 720, 960],
      ])
      expect(w[3][0]).toBe('4')
      expect(w[3][1]).toBe(960)
      expect(w).toHaveLength(4)
    })
    it('all lost on leaving the field; counted again from the next tick back on it', () => {
      const r = play(
        'Klee W10 -> Bennett W3 -> Klee W10',
        'LostPrayerToTheSacredWinds'
      )
      const [out, back] = r.swaps
      const w = r.windows(cond)
      expect(w.slice(0, 2)).toEqual([
        ['1', 240, 480],
        ['2', 480, out],
      ])
      // none off the field
      expect(w.every(([, s, e]) => e <= out || s >= back)).toBe(true)
      const first = (Math.floor(back / 240) + 1) * 240
      expect(w[2]).toEqual(['1', first, first + 240])
    })
  })

  describe("Tulaytullah's Remembrance", () => {
    const cond = 'timePassive'
    it('stacks from the 1 s timer and Normal Attack hits, up to 10, for 14 s', () => {
      const r = play('Klee E N4 W20', 'TulaytullahsRemembrance')
      expect(r.declared(cond)).toBe(true)
      expect(r.declared('hitPassive')).toBe(true)
      expect(r.windows('hitPassive')).toEqual([])
      const [s] = r.actions('E')
      const [h1, h2, h3, h4] = r.hits('normal')
      const w = r.windows(cond)
      expect(w.slice(0, 5)).toEqual([
        ['1', s + 60, h1 + 1],
        ['3', h1 + 1, h2 + 1],
        ['5', h2 + 1, h3 + 1],
        ['7', h3 + 1, s + 120],
        ['8', s + 120, h4 + 1],
      ])
      expect(w.slice(5).every(([v]) => v === '10')).toBe(true)
      expect(Math.max(...w.map(([, , e]) => e))).toBe(s + 840)
    })
    it('ends when the wielder leaves the field', () => {
      const r = play('Klee E N2 -> Bennett W5', 'TulaytullahsRemembrance')
      const w = r.windows(cond)
      expect(Math.max(...w.map(([, , e]) => e))).toBe(r.swaps[0])
    })
    it('the next Skill resets the stacks', () => {
      const r = play('Klee E N4 W2 E W20', 'TulaytullahsRemembrance')
      const [, again] = r.actions('E')
      const w = r.windows(cond)
      expect(w.some(([, s, e]) => s < again + 60 && e > again)).toBe(false)
      expect(w.find(([, s]) => s >= again)).toEqual([
        '1',
        again + 60,
        again + 120,
      ])
    })
  })

  /** The probe, its Normal Attack hit taking its stats when queued and landing 30 frames later */
  const queued: KitModel = {
    ...probe,
    act(ctx, state, action, previous) {
      if (action.kind !== 'normal')
        return probe.act(ctx, state, action, previous)
      ctx.hit(30, {
        path: ['normal', 'dmg'],
        tag: 'normal',
        element: 'pyro',
        label: 'normal',
        snapshotDelay: 0,
      })
      return { frames: 40 }
    },
  }

  describe('custom states are set at once', () => {
    it("a hit that snapshots when queued sees Tulaytullah's stacks", () => {
      const r = play('Klee E W1.5 N1 W5', 'TulaytullahsRemembrance', 1, queued)
      const [h] = r.sim.hits.filter(
        (x) => x.characterKey === 'Klee' && x.tag === 'normal'
      )
      // (queued 150 frames after the Skill: two of the timer's stacks)
      expect(
        h.snapshotStates?.find(
          (x) => x.path.join('.') === 'TulaytullahsRemembrance.timePassive'
        )?.value
      ).toBe('2')
    })
  })

  describe('Starsealed Edict', () => {
    it('Crystal Compounding 20 s after the Skill; a stack per party reaction, up to 3', () => {
      const r = play('Klee E -> Bennett E E E E W25', 'StarsealedEdict')
      const [s] = r.actions('E')
      expect(r.windows('crystalCompounding')).toEqual([['on', s, s + 1200]])
      const reactions = r.sim.hits
        .filter((h) => h.path[0] === '_reaction')
        .map((h) => h.t)
      expect(reactions).toHaveLength(4)
      const [a, b, c] = reactions
      expect(r.windows('lawOfCombustion')).toEqual([
        ['1', a + 1, b + 1],
        ['2', b + 1, c + 1],
        ['3', c + 1, s + 1200],
      ])
    })
    it('no stacks without reactions; declared off', () => {
      const r = play('Klee E W25', 'StarsealedEdict')
      expect(r.declared('lawOfCombustion')).toBe(true)
      expect(r.windows('lawOfCombustion')).toEqual([])
      expect(r.windows('crystalCompounding')).toHaveLength(1)
    })
  })

  describe('Dodoco Tales', () => {
    it('Normal Attack hits give Charged Attack DMG, Charged Attack hits ATK, 6 s after each', () => {
      const r = play('Klee N1 W3 CA W10', 'DodocoTales')
      const [n] = r.hits('normal')
      const [c] = r.hits('charged')
      expect(r.windows('DodoventureNormal')).toEqual([['on', n + 1, n + 361]])
      expect(r.windows('DodoventureCharged')).toEqual([['on', c + 1, c + 361]])
    })
  })

  describe('Solar Pearl', () => {
    it('a Normal Attack hit gives Skill and Burst DMG, a Skill hit Normal Attack DMG, 6 s', () => {
      const r = play('Klee N1 W1 E W10', 'SolarPearl')
      const [n] = r.hits('normal')
      const [e] = r.hits('skill')
      expect(r.windows('solarShineNormal')).toEqual([
        ['normal', n + 1, n + 361],
      ])
      expect(r.windows('solarShineSkillBurst')).toEqual([
        ['skillBurst', e + 1, e + 361],
      ])
    })
  })

  describe('Ring of Yaxche', () => {
    it('10 s after each Skill', () => {
      const r = play('Klee E W12 E W12', 'RingOfYaxche')
      const [a, b] = r.actions('E')
      expect(r.windows('afterSkill')).toEqual([
        ['on', a, a + 600],
        ['on', b, b + 600],
      ])
    })
  })

  describe('Wine and Song', () => {
    it('ATK for 5 s after a dash, refreshed by the next', () => {
      const r = play('Klee D W1 D W10', 'WineAndSong')
      const [a, b] = r.actions('D')
      expect(r.windows('EverChanging')).toEqual([['on', a, b + 300]])
    })
    it('never without a dash', () => {
      const r = play('Klee N3 E W10', 'WineAndSong')
      expect(r.declared('EverChanging')).toBe(true)
      expect(r.windows('EverChanging')).toEqual([])
    })
  })
})

/**
 * Weapon audit batch catalyst2: the rotation opens each weapon's own conditionals from the
 * wielder's triggers (kqmsim and the game's text) and closes them after their duration, on their
 * cooldown or when used up; outside their windows they are declared off. Also the sheet fixes
 * (Reliquary of Truth's shown duration, self-only conditionals not listed as team buffs).
 */
describe('procs of weapons/catalyst2.ts', () => {
  type HitInput = Parameters<SimContext['hit']>[1]
  type Emits = Partial<Record<RotationActionKind, [number, HitInput][]>>

  /** A test kit: each action emits `emits[kind]` (delay, hit); dash and jump 20 frames, others 60 */
  const kit = (characterKey: CharacterKey, emits: Emits = {}): KitModel => ({
    characterKey,
    element: 'pyro',
    source: 'test',
    act(ctx, _state, action) {
      for (const [delay, hit] of emits[action.kind] ?? []) ctx.hit(delay, hit)
      return {
        frames: action.kind === 'dash' || action.kind === 'jump' ? 20 : 60,
      }
    },
  })
  const dmg = (tag: HitTag, label: string = tag): HitInput => ({
    path: [tag, 'dmg'],
    tag,
    element: 'pyro',
    label,
  })
  const mark = (reaction: string): HitInput => ({
    path: ['_reaction', reaction],
    tag: 'other',
    element: 'pyro',
    label: reaction,
  })
  const heal = (targets: CharacterKey[]): HitInput => ({
    path: ['_heal', 'skill', 'heal'],
    tag: 'other',
    element: 'physical',
    label: 'Heal',
    healTargets: targets,
  })

  const members: CharacterKey[] = ['Klee', 'Bennett']
  const play = (
    text: string,
    weapon: string,
    emits: { Klee?: Emits; Bennett?: Emits },
    refinement = 1,
    calculate?: RotationCalculation
  ) => {
    const sim = simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Klee: 'pyro', Bennett: 'pyro' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      kits: {
        Klee: kit('Klee', emits.Klee),
        Bennett: kit('Bennett', emits.Bennett),
      },
      reactions: { onHit() {} },
      gear: { Klee: { weapon, refinement } },
      calculate,
    })
    const start = sim.actions[0].start
    const of = (cond: string) =>
      sim.buffWindows.filter((w) => w.path.join('.') === `${weapon}.${cond}`)
    return {
      sim,
      /** The frames (from the start) of the hits on `path` */
      times: (path: string) =>
        sim.hits
          .filter((h) => h.path.join('.') === path)
          .map((h) => h.t - start),
      /** Its windows up: [state, from, to] (from the start) */
      on: (cond: string) =>
        of(cond)
          .filter((w) => w.end > w.start && w.value !== '')
          .map((w) => [w.value, w.start - start, w.end - start]),
      declared: (cond: string) => of(cond).some((w) => w.end === w.start),
    }
  }

  describe('Hymn of the Maelstrom', () => {
    it('a stack per heal the wielder performs, 10 s from the last, up to 3', () => {
      const r = play('Klee E W1 E W1 E W1 E W12', 'HymnOfTheMaelstrom', {
        Klee: { skill: [[0, heal(['Klee'])]] },
      })
      const [h0, h1, h2, h3] = r.times('_heal.skill.heal')
      expect(r.declared('stacks')).toBe(true)
      expect(r.on('stacks')).toEqual([
        ['1', h0, h1],
        ['2', h1, h2],
        ['3', h2, h3],
        ['3', h3, h3 + 600],
      ])
    })
    it('no heal of its own: no stacks; +75% for 5 s after a party Frozen', () => {
      const r = play('Klee E -> Bennett E W6', 'HymnOfTheMaelstrom', {
        Bennett: {
          skill: [
            [0, heal(['Klee', 'Bennett'])],
            [5, mark('frozen')],
          ],
        },
      })
      const [frozen] = r.times('_reaction.frozen')
      expect(r.on('stacks')).toEqual([])
      expect(r.on('frozenSwirl')).toEqual([['on', frozen, frozen + 300]])
    })
  })

  describe('Reliquary of Truth', () => {
    it('Secret of Lies 12 s after the Skill; Moon of Truth 4 s after Lunar-Bloom DMG', () => {
      const r = play('Klee E W2 CA N1 W8', 'ReliquaryOfTruth', {
        Klee: {
          charged: [[10, dmg('charged', 'CA (Lunar-Bloom)')]],
          normal: [[10, dmg('normal')]],
        },
      })
      const lb = r.sim.hits.find((h) => h.label === 'CA (Lunar-Bloom)')!.t
      expect(r.declared('afterSkill')).toBe(true)
      expect(r.on('afterSkill')).toEqual([['on', 0, 720]])
      // (from the frame after the hit, not from the Normal Attack's)
      const start = r.sim.actions[0].start
      expect(r.on('afterLunarBloom')).toEqual([
        ['on', lb - start + 1, lb - start + 241],
      ])
    })
  })

  describe('Sunny Morning Sleep-In', () => {
    it('EM after the wielder’s Swirl (6 s), Skill hits (9 s) and Burst hits (30 s) on the field', () => {
      const r = play('Klee J E Q W31', 'SunnyMorningSleepIn', {
        Klee: {
          jump: [[5, mark('pyroSwirl')]],
          skill: [[10, dmg('skill')]],
          burst: [[10, dmg('burst')]],
        },
      })
      const [swirl] = r.times('_reaction.pyroSwirl')
      const [skill] = r.times('skill.dmg')
      const [burst] = r.times('burst.dmg')
      expect(r.on('swirl')).toEqual([['on', swirl, swirl + 360]])
      expect(r.on('afterSkill')).toEqual([['on', skill + 1, skill + 541]])
      expect(r.on('afterBurst')).toEqual([['on', burst + 1, burst + 1801]])
    })
    it('not from a Swirl that lands after the wielder left the field', () => {
      const r = play('Klee J -> Bennett W5', 'SunnyMorningSleepIn', {
        Klee: { jump: [[200, mark('cryoSwirl')]] },
      })
      expect(r.sim.hits.find((h) => h.path[1] === 'cryoSwirl')?.onField).toBe(
        'Bennett'
      )
      expect(r.declared('swirl')).toBe(true)
      expect(r.on('swirl')).toEqual([])
    })
  })

  describe('Vivid Notions', () => {
    const plunge: [number, HitInput][] = [
      [5, { ...dmg('plunge', 'Collision'), applies: false, durability: 0 }],
      [20, { ...dmg('plunge', 'Impact'), applies: true }],
    ]
    it('Twilight from the Skill and Dawn from the plunge, used up 0.1 s after its impact', () => {
      const r = play('Klee E W1 P W1 P W1', 'VividNotions', {
        Klee: { plunge },
      })
      const impacts = r.sim.hits
        .filter((h) => h.label === 'Impact')
        .map((h) => h.t - r.sim.actions[0].start)
      const plunges = r.sim.actions
        .filter((a) => a.text === 'P')
        .map((a) => a.start - r.sim.actions[0].start)
      expect(r.declared('twilight')).toBe(true)
      // (the second plunge gets Dawn only: no Skill or Burst since the first impact)
      expect(r.on('twilight')).toEqual([['on', 0, impacts[0] + 6]])
      expect(r.on('dawn')).toEqual([
        ['on', plunges[0], impacts[0] + 6],
        ['on', plunges[1], impacts[1] + 6],
      ])
    })
    it('Twilight lasts 15 s without a plunge', () => {
      const r = play('Klee Q W16 P', 'VividNotions', { Klee: { plunge } })
      expect(r.on('twilight')).toEqual([['on', 0, 900]])
    })
  })

  describe('Echoes of the Heart', () => {
    it('EM 12 s after the wielder’s reactions (off the field too), not a teammate’s', () => {
      const r = play('Klee D W1 D -> Bennett D W13', 'EchoesOfTheHeart', {
        Klee: { dash: [[5, mark('melt')]] },
        Bennett: { dash: [[5, mark('vaporize')]] },
      })
      const [m0, m1] = r.times('_reaction.melt')
      expect(r.declared('react')).toBe(true)
      expect(r.on('react')).toEqual([['on', m0 + 1, m1 + 721]])
      expect(r.on('stellar')).toEqual([])
    })
    it('a reaction’s own damage (Burning’s ticks) is no new reaction; Stellar Glimmer DMG after Stellar Conduct', () => {
      const burning: HitInput = {
        path: ['reaction', 'burning'],
        tag: 'other',
        element: 'pyro',
        label: 'Burning',
      }
      const r = play('Klee D W1 J W13', 'EchoesOfTheHeart', {
        Klee: {
          dash: [[5, burning]],
          jump: [[5, mark('stellarConduct')]],
        },
      })
      const [sc] = r.times('_reaction.stellarConduct')
      expect(r.on('react')).toEqual([['on', sc + 1, sc + 721]])
      expect(r.on('stellar')).toEqual([['on', sc + 1, sc + 721]])
    })
  })

  describe('Flowing Purity', () => {
    it('the Skill: 15 s, once per 10 s; the Bond cleared by a heal (tracked HP): 15 s more', () => {
      // (Max HP 20,000: its Bond of 4,800 cleared by a 6,000 heal)
      const calculate: RotationCalculation = (_k, path) =>
        path.join('.') === 'total.hp' ? 20000 : path[0] === 'total' ? 0 : 6000
      const r = play(
        'Klee E W1 E -> Bennett E W16',
        'FlowingPurity',
        { Bennett: { skill: [[0, heal(['Klee', 'Bennett'])]] } },
        1,
        calculate
      )
      const [h] = r.times('_heal.skill.heal')
      expect(r.declared('afterSkill')).toBe(true)
      expect(r.on('afterSkill')).toEqual([['on', 0, 900]])
      expect(r.on('bond')).toEqual([['on', h, h + 900]])
      // (its Bond of Life changes: given by the Skill, cleared by the heal)
      expect(r.times('_marker.bondOfLife.gain')).toEqual([0])
      expect(r.times('_marker.bondOfLife.clear')).toEqual([h])
    })
    it('no healer: the Bond is never cleared', () => {
      const r = play('Klee E W16', 'FlowingPurity', {})
      expect(r.declared('bond')).toBe(true)
      expect(r.on('bond')).toEqual([])
    })
  })

  describe('Mappa Mare', () => {
    it('a stack per reaction of the wielder’s on the field, up to 2, 10 s from the last', () => {
      const r = play('Klee D D D W11', 'MappaMare', {
        Klee: { dash: [[5, mark('overloaded')]] },
      })
      const [a, b, c] = r.times('_reaction.overloaded')
      expect(r.declared('InfusionScroll')).toBe(true)
      expect(r.on('InfusionScroll')).toEqual([
        ['1', a + 1, b + 1],
        ['2', b + 1, c + 1],
        ['2', c + 1, c + 601],
      ])
    })
    it('none from a reaction off the field', () => {
      const r = play('Klee D -> Bennett W5', 'MappaMare', {
        Klee: { dash: [[200, mark('overloaded')]] },
      })
      expect(r.on('InfusionScroll')).toEqual([])
    })
  })
})

/**
 * Clash of Kings (gcsim/kqmsim): the wielder's Elemental Skill on the field grants Laws of the
 * Board for 6 s, once per 12 s; one Charged Attack hit while it is up (within those 12 s) extends
 * it by 6 s. Declared off outside its windows, so no rule or saved switch keeps it on all rotation.
 */
describe('Clash of Kings', () => {
  /** A Catalyst user whose Skill and Charged Attack each take 60 frames (the CA hits at 10) */
  const probe: KitModel = {
    characterKey: 'Klee',
    element: 'pyro',
    source: 'test',
    act(ctx, _state, action) {
      if (action.kind === 'charged')
        ctx.hit(10, {
          path: ['charged', 'dmg'],
          tag: 'charged',
          element: 'pyro',
          label: 'CA',
        })
      return { frames: 60 }
    },
  }

  const play = (text: string) => {
    const members: CharacterKey[] = ['Klee', 'Bennett']
    const sim = simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Klee: 'pyro', Bennett: 'pyro' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      kits: { Klee: probe, Bennett: probe },
      reactions: { onHit() {} },
      gear: { Klee: { weapon: 'ClashOfKings' } },
    })
    const start = sim.actions[0].start
    const windows = sim.buffWindows.filter((w) => w.path[0] === 'ClashOfKings')
    return {
      declared: windows.some((w) => w.end === w.start),
      on: windows
        .filter((w) => w.end > w.start)
        .map((w) => [w.start - start, w.end - start]),
    }
  }

  it('6 s after the Skill; declared off', () => {
    expect(play('Klee E W10')).toEqual({ declared: true, on: [[0, 360]] })
  })

  it('a Charged Attack hit while it is up extends it by 6 s, once', () => {
    const { on } = play('Klee E CA CA W15')
    // the CA at 60 hits at 70: the buff then runs to 360 + 360 from the Skill
    expect(on).toEqual([
      [0, 360],
      [70, 720],
    ])
  })

  it('once per 12 s: a second Skill within it grants nothing', () => {
    expect(play('Klee E W5 E W10').on).toEqual([[0, 360]])
    // after 12 s, again
    expect(play('Klee E W12 E W10').on).toEqual([
      [0, 360],
      [780, 1140],
    ])
  })

  it('no extension once the buff has run out', () => {
    // the CA hits at 7 s: Laws of the Board ended at 6 s
    expect(play('Klee E W6 CA W10').on).toEqual([[0, 360]])
  })
})
