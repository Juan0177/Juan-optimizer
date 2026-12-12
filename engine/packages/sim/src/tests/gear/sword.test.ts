import { weaponData } from '@genshin-optimizer/engine/formulas'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { computeUIData } from '@genshin-optimizer/gi/uidata'
import type { Data, NumNode } from '@genshin-optimizer/gi/wr'
import { constant } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import type { RotationActionKind } from '../../parse'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import type { SimulationResult } from '../../simulationTypes'
import type {
  HitElement,
  HitTag,
  KitModel,
  RotationCalculation,
  SimContext,
  SimGear,
  SimHit,
} from '../../types'

/**
 * Weapon audit batch sword1: the rotation simulation times Absolution, Beyond the Chrysalis, Key
 * of Khaj-Nisut, Peak Patrol Song, Flute of Ezpitzal, Silver Light and Toukabou Shigure from the
 * wielder's own triggers (rotation/weapons/sword1.ts), with a small test kit.
 */
describe('procs of weapons/sword1.ts', () => {
  const members: CharacterKey[] = ['Clorinde', 'Bennett']
  const hitAt = (
    c: SimContext,
    delay: number,
    tag: HitTag,
    path: string[],
    label: string
  ) => c.hit(delay, { path, tag, element: 'electro', label })

  /**
   * The wielder: E, Q and P hit 5 frames in (30-frame actions), a Normal string's hits 10 frames
   * in and every 20 frames; `own` replaces an action's hits
   */
  function blade(
    own: Partial<Record<RotationActionKind, (c: SimContext) => void>> = {}
  ): KitModel {
    return {
      characterKey: 'Clorinde',
      element: 'electro',
      source: 'test',
      act(c, _s, action) {
        const replace = own[action.kind]
        if (replace) {
          replace(c)
          return { frames: 30 }
        }
        if (action.kind === 'normal') {
          const n = action.count ?? 1
          for (let i = 0; i < n; i++)
            hitAt(c, 10 + 20 * i, 'normal', ['normal', '0'], `N${i + 1}`)
          return { frames: 20 * n + 10 }
        }
        if (action.kind === 'skill') hitAt(c, 5, 'skill', ['skill', 'dmg'], 'E')
        else if (action.kind === 'burst')
          hitAt(c, 5, 'burst', ['burst', 'dmg'], 'Q')
        else if (action.kind === 'plunge')
          hitAt(c, 5, 'plunge', ['plunge', 'dmg'], 'P')
        return { frames: 30 }
      },
    }
  }
  const idle: KitModel = {
    characterKey: 'Bennett',
    element: 'pyro',
    source: 'test',
    act: () => ({ frames: 30 }),
  }

  function run(text: string, weapon: string, kit = blade()) {
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Clorinde: 'electro', Bennett: 'pyro' },
      constellations: {},
      kits: { Clorinde: kit, Bennett: idle },
      gear: { Clorinde: { weapon, refinement: 1 } },
      repeats: 1,
      keep: 'all',
    })
  }
  /**
   * The wielder's buff spans of a conditional (value, start, end): touching windows of one value
   * merged (a refresh re-sets the state), the off state ('') and declared ones left out
   */
  const windows = (sim: SimulationResult, path: string) => {
    const out: [string, number, number][] = []
    const list = sim.buffWindows
      .filter(
        (w) =>
          w.owner === 'Clorinde' &&
          w.path.join('.') === path &&
          w.value !== '' &&
          w.end > w.start
      )
      .sort((a, b) => a.start - b.start)
    for (const w of list) {
      const last = out[out.length - 1]
      if (last && last[0] === w.value && last[2] === w.start) last[2] = w.end
      else out.push([w.value, w.start, w.end])
    }
    return out
  }
  const declared = (sim: SimulationResult, path: string) =>
    sim.buffWindows.some(
      (w) => w.owner === 'Clorinde' && w.path.join('.') === path
    )
  /** When the wielder's hits with this label land */
  const times = (sim: SimulationResult, label: string) =>
    sim.hits
      .filter((h) => h.characterKey === 'Clorinde' && h.label === label)
      .map((h) => h.t)
  /** When the wielder's actions start */
  const starts = (sim: SimulationResult, text: string) =>
    sim.actions
      .filter((a) => a.characterKey === 'Clorinde' && a.text === text)
      .map((a) => a.start)

  describe('Absolution: DMG stacks from Bond of Life gains', () => {
    const marker = (kind?: string) => (c: SimContext) =>
      c.hit(5, {
        path: ['_marker', 'bondOfLife', ...(kind ? [kind] : [])],
        tag: 'other',
        element: 'electro',
        label: `bond ${kind ?? 'changed'}`,
      })
    const kit = blade({
      skill: marker('gain'),
      burst: marker('loss'),
      charged: marker(),
    })
    const sim = run('Clorinde E E Q CA E E W7 E', 'Absolution', kit)
    const gains = times(sim, 'bond gain')
    it('stacks to 3 from gains only, all refreshed, and starts over after 6 s', () => {
      expect(gains).toHaveLength(5)
      const [g1, g2, g3, g4, g5] = gains.map((t) => t + 1)
      expect(windows(sim, 'Absolution.bondStacks')).toEqual([
        ['1', g1, g2],
        ['2', g2, g3],
        ['3', g3, g4 + 360],
        ['1', g5, g5 + 360],
      ])
    })
    it('is declared off, and not for another sword', () => {
      expect(declared(sim, 'Absolution.bondStacks')).toBe(true)
      const other = run('Clorinde E E', 'FavoniusSword', kit)
      expect(declared(other, 'Absolution.bondStacks')).toBe(false)
    })
  })

  describe('Beyond the Chrysalis: Devotion, Defiance, Plenty in turn, ended on swap-out', () => {
    const sim = run(
      'Clorinde E Q E E -> Bennett E -> Clorinde Q',
      'BeyondTheChrysalis'
    )
    const [e1, , e3] = starts(sim, 'E')
    const [q1, q2] = starts(sim, 'Q')
    const out = sim.swaps![0].start + sim.swaps![0].frames
    it('opens Devotion, then Defiance; the third use (Plenty) opens neither', () => {
      // (the 4th use is Devotion again: its window goes on from the first)
      expect(windows(sim, 'BeyondTheChrysalis.devotion')).toEqual([
        ['on', e1, out],
        ['on', q2, q2 + 600],
      ])
      expect(windows(sim, 'BeyondTheChrysalis.defiance')).toEqual([
        ['on', q1, out],
      ])
      expect(e3).toBeLessThan(out)
    })
  })

  describe('Key of Khaj-Nisut: Grand Hymn from Skill hits on the field', () => {
    const kit = blade({
      // two Skill hits 5 frames apart (the second inside the 0.3 s ICD)
      skill: (c) => {
        hitAt(c, 5, 'skill', ['skill', 'dmg'], 'E')
        hitAt(c, 10, 'skill', ['skill', 'dmg'], 'E2')
      },
      // a Skill hit that lands after the wielder has left the field
      burst: (c) => hitAt(c, 200, 'skill', ['skill', 'late'], 'late'),
    })
    const sim = run('Clorinde E E Q -> Bennett E W5', 'KeyOfKhajNisut', kit)
    it('stacks once per 0.3 s for 20 s, all refreshed; not from an off-field hit', () => {
      const [a, b] = times(sim, 'E').map((t) => t + 1)
      expect(times(sim, 'late')).toHaveLength(1)
      expect(windows(sim, 'KeyOfKhajNisut.afterSkill')).toEqual([
        ['1', a, b],
        ['2', b, b + 1200],
      ])
    })
  })

  describe('Peak Patrol Song: Ode to Flowers from Normal and Plunging hits', () => {
    const kit = blade({
      // (a Skill hit never counts)
      skill: (c) => hitAt(c, 5, 'skill', ['skill', 'dmg'], 'E'),
    })
    const sim = run('Clorinde N3 E W8 P', 'PeakPatrolSong', kit)
    it('stacks to 2 for 6 s each hit; each hit at 2 gives the party buff for 15 s', () => {
      const [n1, n2, n3] = [1, 2, 3].map((i) => times(sim, `N${i}`)[0] + 1)
      const p = times(sim, 'P')[0] + 1
      expect(windows(sim, 'PeakPatrolSong.odeStacks')).toEqual([
        ['1', n1, n2],
        ['2', n2, n3 + 360],
        ['1', p, p + 360],
      ])
      expect(windows(sim, 'PeakPatrolSong.odeMaxed')).toEqual([
        ['on', n2, n3 + 900],
      ])
    })
  })

  describe('Flute of Ezpitzal: DEF for 15 s after a Skill', () => {
    const sim = run('Clorinde E W5 E W20 E', 'FluteOfEzpitzal')
    it('opens on each Skill use and refreshes while up', () => {
      const [a, b, c] = starts(sim, 'E')
      expect(windows(sim, 'FluteOfEzpitzal.afterSkill')).toEqual([
        ['on', a, b + 900],
        ['on', c, c + 900],
      ])
    })
  })

  describe('Silver Light: EM stacks for 12 s after each Skill, on their own clocks', () => {
    const sim = run('Clorinde E E W13 E', 'SilverLight')
    it('adds a stack per Skill use, up to 2', () => {
      const [a, b, c] = starts(sim, 'E')
      expect(windows(sim, 'SilverLight.passive')).toEqual([
        ['1', a, a + 720],
        ['1', b, b + 720],
        ['1', c, c + 720],
      ])
      expect(
        sim.buffWindows
          .filter((w) => w.path.join('.') === 'SilverLight.passive')
          .filter((w) => w.end > w.start)
          .every((w) => w.max === 2)
      ).toBe(true)
    })
  })

  describe('Toukabou Shigure: Cursed Parasol for 10 s, once per 15 s', () => {
    const sim = run('Clorinde N1 W5 E W10 E', 'ToukabouShigure')
    it('opens from the hit after the trigger and keeps to its cooldown', () => {
      const n = times(sim, 'N1')[0]
      const [, late] = times(sim, 'E')
      expect(late - n).toBeGreaterThanOrEqual(900)
      expect(windows(sim, 'ToukabouShigure.passive')).toEqual([
        ['on', n + 1, n + 601],
        ['on', late + 1, late + 601],
      ])
    })
  })
})

/**
 * Weapon audit batch sword2: the rotation simulation's windows for Exaiphanes Blade, Light of
 * Foliar Incision, Uraku Misugiri, Moonweaver's Dawn, Sturdy Bone and Wolf-Fang (as kqmsim), and
 * the sheet fixes of Exaiphanes Blade (permanent CRIT DMG) and Aquila Favonia (total ATK heal).
 */
describe('procs of weapons/sword2.ts', () => {
  /**
   * A test kit: N<n> makes n Normal hits 10 frames apart (its element), CA one Physical Normal hit,
   * E one Skill hit, Q Burst hits at 1, 4 and 20 frames, D a dash (no hit)
   */
  const kit = (characterKey: CharacterKey, element: HitElement): KitModel => ({
    characterKey,
    element,
    source: 'test',
    act(ctx, _state, action) {
      if (action.kind === 'normal') {
        const n = action.count ?? 1
        for (let i = 0; i < n; i++)
          ctx.hit(i * 10, {
            path: ['normal', '0'],
            tag: 'normal',
            element,
            label: 'Normal',
          })
        return { frames: n * 10 + 10 }
      }
      if (action.kind === 'charged') {
        ctx.hit(0, {
          path: ['normal', '0'],
          tag: 'normal',
          element: 'physical',
          label: 'Physical Normal',
        })
        return { frames: 20 }
      }
      if (action.kind === 'skill') {
        ctx.hit(1, {
          path: ['skill', 'dmg'],
          tag: 'skill',
          element,
          label: 'Skill',
        })
        return { frames: 60 }
      }
      if (action.kind === 'burst') {
        for (const d of [1, 4, 20])
          ctx.hit(d, {
            path: ['burst', 'dmg'],
            tag: 'burst',
            element,
            label: 'Burst',
          })
        return { frames: 60 }
      }
      return { frames: 20 }
    },
  })

  function play(
    text: string,
    members: [CharacterKey, HitElement][],
    weapon: string,
    refinement = 1
  ): SimulationResult {
    const keys = members.map(([k]) => k)
    return simulateRotation({
      rotation: parseRotation(
        text,
        keys.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members: keys,
      constellations: {},
      elements: Object.fromEntries(members),
      kits: Object.fromEntries(members.map(([k, e]) => [k, kit(k, e)])),
      reactions: { onHit() {} },
      gear: { [keys[0]]: { weapon, refinement } },
      repeats: 1,
      keep: 'all',
    })
  }

  /**
   * The windows where the buff is on for a while, as [start, end, value]: not the declarations or
   * the off state (''), neighbours of one value merged (a refresh keeps the state)
   */
  const windows = (sim: SimulationResult, path: string) => {
    const out: [number, number, string][] = []
    for (const w of sim.buffWindows
      .filter((w) => w.path.join('.') === path && w.end > w.start && w.value)
      .sort((x, y) => x.start - y.start)) {
      const last = out[out.length - 1]
      if (last && last[1] === w.start && last[2] === w.value) last[1] = w.end
      else out.push([w.start, w.end, w.value])
    }
    return out
  }
  const times = (sim: SimulationResult, label: string) =>
    sim.hits.filter((h) => h.label === label).map((h) => h.t)

  describe('Exaiphanes Blade', () => {
    it('gives the Traveler ATK for 8 s after a hit, once per 5 s, from the next frame', () => {
      const sim = play(
        'TravelerAnemo N1 N1 N1 W10 N1',
        [['TravelerAnemo', 'anemo']],
        'ExaiphanesBlade'
      )
      const [a, b, c, d] = times(sim, 'Normal')
      expect(b - a).toBeLessThan(300) // (in its cooldown: neither restarts it)
      expect(c - a).toBeLessThan(300)
      const w = windows(sim, 'ExaiphanesBlade.passive')
      expect(w[0]).toEqual([a + 1, a + 481, 'on'])
      expect(w[1][0]).toBe(d + 1)
      expect(w).toHaveLength(2)
    })
    it('keeps its CRIT DMG without the after-hit bonus; the ATK still needs it', () => {
      const premod = { data: weaponData('ExaiphanesBlade')! }.data
        .premod as Record<string, NumNode>
      const resonances = Object.fromEntries(
        ['anemo', 'geo', 'electro', 'dendro', 'hydro', 'pyro', 'cryo'].map(
          (e) => [`traveler${e}`, constant('on')]
        )
      )
      const value = (stat: string, passive?: string) =>
        computeUIData([
          {
            charKey: constant('TravelerAnemo'),
            weapon: { refinement: constant(5) },
            conditional: {
              Traveler: resonances,
              ...(passive && {
                ExaiphanesBlade: { passive: constant(passive) },
              }),
            },
          } as unknown as Data,
        ]).get(premod[stat]).value
      expect(value('critDMG_')).toBeCloseTo(0.42)
      expect(value('critDMG_', 'on')).toBeCloseTo(0.42)
      expect(value('atk_')).toBe(0)
      expect(value('atk_', 'on')).toBeCloseTo(0.4)
    })
  })

  describe('Light of Foliar Incision', () => {
    const path = 'LightOfFoliarIncision.afterNormalEle'
    it('starts after an elemental Normal hit and ends after 28 Normal or Skill hits', () => {
      const sim = play(
        'Alhaitham CA N1 N5 N5 N5 N5 N5 E N5',
        [['Alhaitham', 'dendro']],
        'LightOfFoliarIncision'
      )
      const normals = times(sim, 'Normal')
      const covered = [...normals.slice(1), ...times(sim, 'Skill')].sort(
        (x, y) => x - y
      )
      // (the first elemental Normal hit triggers it; the Physical one before it does not)
      expect(times(sim, 'Physical Normal')[0]).toBeLessThan(normals[0])
      expect(windows(sim, path)).toEqual([
        [normals[0] + 1, covered[27] + 1, 'on'],
      ])
    })
    it('lasts 12 s, is gained once per 12 s, and never from Physical Normal hits', () => {
      const sim = play(
        'Alhaitham N1 W5 N1 W8 N1',
        [['Alhaitham', 'dendro']],
        'LightOfFoliarIncision'
      )
      const [a, , c] = times(sim, 'Normal')
      const w = windows(sim, path)
      expect(w[0]).toEqual([a + 1, a + 721, 'on'])
      expect(w[1][0]).toBe(c + 1)
      expect(w).toHaveLength(2)
      expect(
        windows(
          play(
            'Alhaitham CA CA CA',
            [['Alhaitham', 'dendro']],
            'LightOfFoliarIncision'
          ),
          path
        )
      ).toEqual([])
    })
  })

  describe('Uraku Misugiri', () => {
    const path = 'UrakuMisugiri.teamGeo'
    it('doubles for 15 s after a teammate’s Geo DMG', () => {
      const sim = play(
        'KamisatoAyato N1 -> Zhongli E -> KamisatoAyato N1',
        [
          ['KamisatoAyato', 'hydro'],
          ['Zhongli', 'geo'],
        ],
        'UrakuMisugiri'
      )
      const [geo] = times(sim, 'Skill')
      const w = windows(sim, path)
      expect(w).toHaveLength(1)
      expect(w[0][0]).toBe(geo + 1)
      expect(w[0][1]).toBeLessThanOrEqual(geo + 901)
    })
    it('stays off in a team without Geo DMG', () => {
      const sim = play(
        'KamisatoAyato N5 E N5',
        [['KamisatoAyato', 'hydro']],
        'UrakuMisugiri'
      )
      expect(windows(sim, path)).toEqual([])
    })
  })

  describe("Moonweaver's Dawn", () => {
    const path = 'MoonweaversDawn.energy'
    const tierOf = (k: CharacterKey) => {
      const sim = play(`${k} Q`, [[k, 'hydro']], 'MoonweaversDawn')
      return windows(sim, path).map((w) => w[2])
    }
    it('follows the wielder’s Energy capacity: 40 or less, 60 or less, none above', () => {
      expect(tierOf('Keqing')).toEqual(['40'])
      expect(tierOf('Kaeya')).toEqual(['60'])
      expect(tierOf('Xingqiu')).toEqual([])
    })
  })

  describe('Sturdy Bone', () => {
    const path = 'SturdyBone.afterSprint'
    it('starts on a dash and ends after 18 Normal hits', () => {
      const sim = play(
        'Keqing N1 D N5 N5 N5 N5',
        [['Keqing', 'electro']],
        'SturdyBone'
      )
      const normals = times(sim, 'Normal')
      const dash = sim.actions.find((a) => a.text === 'D')!.start
      expect(normals[0]).toBeLessThan(dash)
      expect(windows(sim, path)).toEqual([[dash, normals[18] + 1, 'on']])
    })
    it('lasts 7 s at most, and never without a dash', () => {
      const sim = play('Keqing D W8 N1', [['Keqing', 'electro']], 'SturdyBone')
      const dash = sim.actions.find((a) => a.text === 'D')!.start
      expect(windows(sim, path)).toEqual([[dash, dash + 420, 'on']])
      expect(
        windows(
          play('Keqing N5 N5', [['Keqing', 'electro']], 'SturdyBone'),
          path
        )
      ).toEqual([])
    })
  })

  describe('Wolf-Fang', () => {
    it('stacks Skill CRIT Rate up to 4, each stack refreshing 10 s, from the next frame', () => {
      const sim = play('Kaeya E E E E E W11 E', [['Kaeya', 'cryo']], 'WolfFang')
      const [a, b, c, d, e, f] = times(sim, 'Skill')
      const w = windows(sim, 'WolfFang.skillStacks')
      // (the fifth hit keeps 4 stacks and refreshes them: 10 s from it)
      expect(w.slice(0, 4)).toEqual([
        [a + 1, b + 1, '1'],
        [b + 1, c + 1, '2'],
        [c + 1, d + 1, '3'],
        [d + 1, e + 601, '4'],
      ])
      // (expired after the wait: the next Skill hit starts again at one)
      expect(w[4][0]).toBe(f + 1)
      expect(w[4][2]).toBe('1')
    })
    it('stacks Burst CRIT Rate apart, at most once per 0.1 s', () => {
      const sim = play('Kaeya Q', [['Kaeya', 'cryo']], 'WolfFang')
      const [a, , c] = times(sim, 'Burst')
      expect(
        windows(sim, 'WolfFang.burstStacks').map(([s, , v]) => [s, v])
      ).toEqual([
        [a + 1, '1'],
        [c + 1, '2'],
      ])
      expect(windows(sim, 'WolfFang.skillStacks')).toEqual([])
    })
  })

  describe('Aquila Favonia', () => {
    it('heals from total ATK with the Healing Bonus', () => {
      const display = { data: weaponData('AquilaFavonia')! }.data
        .display as Record<string, Record<string, NumNode>>
      const heal = computeUIData([
        {
          weapon: { key: constant('AquilaFavonia'), refinement: constant(1) },
          total: {
            atk: constant(1000),
            heal_: constant(0.5),
            incHeal_: constant(0),
            healInc: constant(0),
          },
        } as unknown as Data,
      ]).get(display['weapon:AquilaFavonia']['heal']).value
      expect(heal).toBeCloseTo(1500)
    })
  })
})

/**
 * Weapon audit batch sword3 (rotation/weapons/sword3): each weapon's window, stacks or proc
 * opened by its wielder's own triggers in the simulation, closed after its duration or held back
 * by its cooldown (kqmsim, or the game's text where kqmsim has none), and the sheet fixes.
 */
describe('procs of weapons/sword3.ts', () => {
  type Mark = {
    at: number
    path?: string[]
    tag?: HitTag
    element?: HitElement
    healTargets?: CharacterKey[]
  }
  /** A test kit: each action kind lands its hits at frames from its start and lasts `frames` */
  const kit = (
    characterKey: CharacterKey,
    element: HitElement,
    script: Partial<Record<string, { hits: Mark[]; frames: number }>>
  ): KitModel => ({
    characterKey,
    element,
    source: 'test',
    act(ctx, _state, action) {
      const s = script[action.kind] ?? { hits: [], frames: 30 }
      for (const h of s.hits)
        ctx.hit(h.at, {
          path: h.path ?? [action.kind, '0'],
          tag: h.tag ?? (action.kind === 'normal' ? 'normal' : action.kind),
          element: h.element ?? element,
          label: 'hit',
          ...(h.healTargets && { healTargets: h.healTargets }),
        } as Omit<SimHit, 't' | 'characterKey' | 'onField'>)
      return { frames: s.frames }
    },
  })

  const ELEMENTS: Partial<Record<CharacterKey, string>> = {
    Xiangling: 'pyro',
    Bennett: 'pyro',
  }
  function play(
    text: string,
    kits: Partial<Record<CharacterKey, KitModel>>,
    gear: Partial<Record<CharacterKey, SimGear>>,
    calculate?: RotationCalculation
  ) {
    const members = Object.keys(kits) as CharacterKey[]
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: Object.fromEntries(members.map((m) => [m, ELEMENTS[m]])),
      repeats: 1,
      kits,
      reactions: { onHit() {} },
      gear,
      calculate,
    })
  }
  /**
   * A conditional's opened windows: [start, end] or [start, end, value] (not the off state between
   * them, a window with value '', nor its declaration)
   */
  const windows = (
    sim: ReturnType<typeof play>,
    path: string,
    owner: CharacterKey = 'Xiangling',
    withValue = false
  ) =>
    sim.buffWindows
      .filter(
        (w) =>
          w.owner === owner &&
          w.path.join('.') === path &&
          w.end > w.start &&
          w.value !== ''
      )
      .sort((a, b) => a.start - b.start)
      .map((w) => (withValue ? [w.start, w.end, w.value] : [w.start, w.end]))
  const declared = (
    sim: ReturnType<typeof play>,
    path: string,
    owner: CharacterKey = 'Xiangling'
  ) =>
    sim.buffWindows.some(
      (w) => w.owner === owner && w.path.join('.') === path && w.end === w.start
    )
  const wear = (weapon: string, refinement = 1): SimGear => ({
    weapon,
    refinement,
  })

  describe('Athame Artis', () => {
    it('3 s after each Burst hit, refreshed by the next, from the next hit on', () => {
      const sim = play(
        'Xiangling N1 Q W8 Q',
        {
          Xiangling: kit('Xiangling', 'pyro', {
            normal: { hits: [{ at: 5 }], frames: 20 },
            burst: { hits: [{ at: 10 }, { at: 100 }], frames: 60 },
          }),
        },
        { Xiangling: wear('AthameArtis') }
      )
      // (Bursts at 20 and 560: hits at 30 and 120, then 570 and 660; the Normal hit opens nothing)
      expect(windows(sim, 'AthameArtis.burstHit')).toEqual([
        [31, 301],
        [571, 841],
      ])
      expect(declared(sim, 'AthameArtis.burstHit')).toBe(true)
    })
  })

  describe('Freedom-Sworn', () => {
    it('two Sigils from the wielder’s reactions (0.5 s apart) give the party 12 s, then 20 s without', () => {
      const sim = play(
        'Xiangling E W30',
        {
          Xiangling: kit('Xiangling', 'pyro', {
            skill: {
              hits: [
                { at: 0, path: ['_reaction', 'vaporize'], tag: 'other' },
                // (within the 0.5 s Sigil cooldown: none)
                { at: 10, path: ['_reaction', 'melt'], tag: 'other' },
                // (Moondrift is no reaction for it)
                { at: 35, path: ['_reaction', 'moondrift'], tag: 'other' },
                { at: 40, path: ['_reaction', 'overloaded'], tag: 'other' },
                // (in the 20 s cooldown: none)
                { at: 900, path: ['_reaction', 'melt'], tag: 'other' },
                { at: 1000, path: ['_reaction', 'melt'], tag: 'other' },
                // (after it: Hyperbloom's damage counts, it has no marker)
                { at: 1300, path: ['_reaction', 'quicken'], tag: 'other' },
                {
                  at: 1340,
                  path: ['reaction', 'hyperbloom'],
                  tag: 'other',
                  element: 'dendro',
                },
              ],
              frames: 60,
            },
          }),
          Bennett: kit('Bennett', 'pyro', {}),
        },
        { Xiangling: wear('FreedomSworn') }
      )
      expect(windows(sim, 'FreedomSworn.MillennialMovement')).toEqual([
        [40, 760],
        [1340, 2060],
      ])
    })
    it('a teammate’s reactions give no Sigil', () => {
      const sim = play(
        'Bennett E W30',
        {
          Xiangling: kit('Xiangling', 'pyro', {}),
          Bennett: kit('Bennett', 'pyro', {
            skill: {
              hits: [
                { at: 0, path: ['_reaction', 'vaporize'], tag: 'other' },
                { at: 60, path: ['_reaction', 'vaporize'], tag: 'other' },
              ],
              frames: 60,
            },
          }),
        },
        { Xiangling: wear('FreedomSworn') }
      )
      expect(windows(sim, 'FreedomSworn.MillennialMovement')).toEqual([])
      expect(declared(sim, 'FreedomSworn.MillennialMovement')).toBe(true)
    })
  })

  describe('Lightbearing Moonshard', () => {
    it('5 s after each Skill', () => {
      const sim = play(
        'Xiangling E W5 E W10',
        {
          Xiangling: kit('Xiangling', 'geo', {
            skill: { hits: [{ at: 10 }], frames: 60 },
          }),
        },
        { Xiangling: wear('LightbearingMoonshard') }
      )
      expect(windows(sim, 'LightbearingMoonshard.passive')).toEqual([
        [0, 300],
        [360, 660],
      ])
    })
  })

  describe('Skyward Blade', () => {
    const rotation = 'Xiangling Q N3 W12 N3'
    /** The attack speed each Normal Attack string starts with */
    const speeds: number[] = []
    const base = kit('Xiangling', 'pyro', {
      burst: { hits: [{ at: 30 }], frames: 60 },
      normal: {
        hits: [{ at: 10 }, { at: 25 }, { at: 40 }],
        frames: 50,
      },
    })
    const kits = {
      Xiangling: {
        ...base,
        act(ctx, state, action, previous) {
          if (action.kind === 'normal') speeds.push(ctx.attackSpeed)
          return base.act(ctx, state, action, previous)
        },
      } as KitModel,
    }
    it('12 s of Skypiercing Might after the Burst: a proc per Normal hit in it, ATK SPD +10%', () => {
      speeds.length = 0
      const sim = play(rotation, kits, { Xiangling: wear('SkywardBlade') })
      expect(windows(sim, 'SkywardBlade.SkyPiercingMight')).toEqual([[0, 720]])
      const procs = sim.hits.filter((h) => h.path[0] === 'weapon:SkywardBlade')
      // (the first string's 3 hits; the second one, after 12 s, none)
      expect(procs.map((h) => h.t)).toEqual([70, 85, 100])
      expect(procs[0].path).toEqual(['weapon:SkywardBlade', 'dmg'])
      expect(procs.every((h) => h.element === 'physical')).toBe(true)
      expect(speeds).toEqual([0.1, 0])
    })
    it('a KQM candidate opens its window but plays no proc nor speed', () => {
      speeds.length = 0
      const sim = play(rotation, kits, {
        Xiangling: {
          weapon: 'Other',
          candidates: { weapons: ['SkywardBlade'] },
        },
      })
      expect(windows(sim, 'SkywardBlade.SkyPiercingMight')).toEqual([[0, 720]])
      expect(sim.hits.some((h) => h.path[0] === 'weapon:SkywardBlade')).toBe(
        false
      )
      expect(speeds).toEqual([0, 0])
    })
  })

  describe('Whitelake Frostfeather', () => {
    it('a stack per Skill hit (0.1 s apart), each 8 s on its own', () => {
      const sim = play(
        'Xiangling N1 E',
        {
          Xiangling: kit('Xiangling', 'cryo', {
            normal: { hits: [{ at: 1 }], frames: 10 },
            skill: {
              hits: [{ at: 5 }, { at: 8 }, { at: 20 }, { at: 40 }],
              frames: 60,
            },
          }),
        },
        { Xiangling: wear('WhitelakeFrostfeather') }
      )
      // (Skill from 10: hits at 15, 18 (in the 0.1 s cooldown), 30, 50; the Normal hit none)
      expect(windows(sim, 'WhitelakeFrostfeather.passive')).toEqual([
        [15, 495],
        [30, 510],
        [50, 530],
      ])
    })
  })

  describe('Cinnabar Spindle', () => {
    it('Skill hits within 0.1 s of a window’s first, the next window 1.5 s after it closes', () => {
      const sim = play(
        'Xiangling E',
        {
          Xiangling: kit('Xiangling', 'geo', {
            skill: {
              hits: [0, 3, 10, 50, 96, 100, 150, 192].map((at) => ({ at })),
              frames: 240,
            },
          }),
        },
        { Xiangling: wear('CinnabarSpindle') }
      )
      const states = sim.hits
        .filter((h) => h.tag === 'skill')
        .map((h) => [
          h.t,
          h.states?.find(
            (s) => s.path.join('.') === 'CinnabarSpindle.SpotlessHeart'
          )?.value,
        ])
      expect(states).toEqual([
        [0, 'on'],
        [3, 'on'],
        [10, ''],
        [50, ''],
        [96, 'on'],
        [100, 'on'],
        [150, ''],
        [192, 'on'],
      ])
    })
  })

  describe('Finale of the Deep', () => {
    it('15 s of ATK after a Skill, once per 10 s', () => {
      const sim = play(
        'Xiangling E W5 E W20 E W20',
        {
          Xiangling: kit('Xiangling', 'pyro', {
            skill: { hits: [{ at: 10 }], frames: 60 },
          }),
        },
        { Xiangling: wear('FinaleOfTheDeep') }
      )
      // (the Skill at 6 s is in the 10 s cooldown: it does not extend the first window)
      expect(windows(sim, 'FinaleOfTheDeep.afterSkill')).toEqual([
        [0, 900],
        [1620, 2520],
      ])
      // (no heal: its Bond of Life is never cleared)
      expect(declared(sim, 'FinaleOfTheDeep.bond')).toBe(true)
      expect(windows(sim, 'FinaleOfTheDeep.bond')).toEqual([])
    })

    it('heals that clear its Bond (tracked HP): flat ATK for 15 s from the Bond cleared', () => {
      // (Max HP 20,000: a Bond of 5,000 that two 3,000 heals clear, 25% of Max HP)
      const calculate: RotationCalculation = (_k, path) =>
        path.join('.') === 'total.hp' ? 20000 : path[0] === 'total' ? 0 : 3000
      const sim = play(
        'Xiangling E N1 N1 W20',
        {
          Xiangling: kit('Xiangling', 'pyro', {
            skill: { hits: [], frames: 60 },
            normal: {
              hits: [
                {
                  at: 5,
                  path: ['_heal', 'burst', 'heal'],
                  tag: 'other',
                  healTargets: ['Xiangling'],
                },
              ],
              frames: 20,
            },
          }),
        },
        { Xiangling: wear('FinaleOfTheDeep') },
        calculate
      )
      expect(windows(sim, 'FinaleOfTheDeep.bond', 'Xiangling', true)).toEqual([
        [85, 985, 'on'],
      ])
    })

    it('marks its Bond of Life only when held: a candidate times its own windows only', () => {
      const marks = (gear: SimGear) =>
        play(
          'Xiangling E W20',
          {
            Xiangling: kit('Xiangling', 'pyro', {
              skill: { hits: [{ at: 10 }], frames: 60 },
            }),
          },
          { Xiangling: gear }
        ).hits.filter(
          (h) => h.path[0] === '_marker' && h.path[1] === 'bondOfLife'
        ).length
      expect(marks(wear('FinaleOfTheDeep'))).toBe(1)
      expect(
        marks({
          weapon: 'DullBlade',
          candidates: { weapons: ['FinaleOfTheDeep'] },
        })
      ).toBe(0)
    })
  })

  describe('Iron Sting', () => {
    it('Elemental DMG on the field: a stack per 1 s, 6 s, refreshing both, up to 2', () => {
      const sim = play(
        'Xiangling N5 W12 E W10',
        {
          Xiangling: kit('Xiangling', 'pyro', {
            skill: { hits: [{ at: 0 }], frames: 30 },
            normal: {
              hits: [
                { at: 0 },
                { at: 30 },
                { at: 70 },
                { at: 140 },
                { at: 300, element: 'physical' },
              ],
              frames: 310,
            },
          }),
        },
        { Xiangling: wear('IronSting') }
      )
      // (the Skill's hit at 1030 starts a new count: the stacks expired at 501)
      expect(
        windows(sim, 'IronSting.InfusionStinger', 'Xiangling', true)
      ).toEqual([
        // (the refresh at 141 keeps 2 stacks: one window to 501)
        [1, 71, '1'],
        [71, 501, '2'],
        [1031, 1391, '1'],
      ])
    })
    it('not from the wielder’s hits off the field', () => {
      const sim = play(
        'Bennett E -> Xiangling W10',
        {
          Bennett: kit('Bennett', 'pyro', {
            skill: { hits: [{ at: 5 }, { at: 300 }], frames: 60 },
          }),
          Xiangling: kit('Xiangling', 'pyro', {}),
        },
        { Bennett: wear('IronSting') }
      )
      expect(
        windows(sim, 'IronSting.InfusionStinger', 'Bennett', true)
      ).toEqual([[6, 366, '1']])
    })
  })

  describe('New Bough', () => {
    it('hits within 12 s of a Skill: a stack per 1 s, 6 s, up to 3', () => {
      const sim = play(
        'Xiangling E N1 W12 N1',
        {
          Xiangling: kit('Xiangling', 'dendro', {
            skill: { hits: [{ at: 10 }], frames: 60 },
            normal: {
              hits: [{ at: 10 }, { at: 30 }, { at: 70 }],
              frames: 80,
            },
          }),
        },
        { Xiangling: wear('NewBough') }
      )
      // (Skill hit at 10, Normal hits at 70, 90 (cooldown), 130; the next Normals after 12 s none)
      expect(windows(sim, 'NewBough.passive', 'Xiangling', true)).toEqual([
        [11, 71, '1'],
        [71, 131, '2'],
        [131, 491, '3'],
      ])
    })
  })

  describe('Sword of Descension', () => {
    it('a 50% chance per Normal hit on the field: a proc per second hit, then 10 s of cooldown', () => {
      const sim = play(
        'Xiangling N2 W10 N2 N2',
        {
          Xiangling: kit('Xiangling', 'pyro', {
            normal: { hits: [{ at: 10 }, { at: 30 }], frames: 60 },
          }),
        },
        { Xiangling: wear('SwordOfDescension') }
      )
      const procs = sim.hits.filter(
        (h) => h.path[0] === 'weapon:SwordOfDescension'
      )
      expect(procs.map((h) => h.t)).toEqual([30, 690])
      expect(procs[0].path).toEqual(['weapon:SwordOfDescension', 'dmg_'])
    })
  })

  describe('The Dockhand’s Assistant', () => {
    it('Symbols from heals, consumed by its Skill: EM per Symbol for 10 s, once per 15 s', () => {
      const sim = play(
        'Xiangling N1 E W5 E N1 W12 E',
        {
          Xiangling: kit('Xiangling', 'pyro', {
            // (a heal of the whole party by the wielder: a Symbol per member healed, up to 3)
            normal: {
              hits: [
                {
                  at: 5,
                  path: ['_heal', 'skill', 'heal'],
                  tag: 'other',
                  healTargets: ['Xiangling', 'Bennett'],
                },
              ],
              frames: 20,
            },
            skill: { hits: [], frames: 60 },
          }),
          Bennett: kit('Bennett', 'pyro', {}),
        },
        { Xiangling: wear('TheDockhandsAssistant') }
      )
      // (N1 at 0: 2 Symbols at 5, the Skill at 20 consumes them; the Skill at 380 has none; N1 at
      // 440: 2 more, consumed by the Skill at 1180, past the 15 s cooldown)
      expect(
        windows(sim, 'TheDockhandsAssistant.symbolsConsumed', 'Xiangling', true)
      ).toEqual([
        [20, 620, '2'],
        [1180, 1780, '2'],
      ])
    })
  })

  describe('sheet fixes', () => {
    /** Whether a formula reads `path` anywhere inside it */
    const reads = (
      node: unknown,
      path: string,
      seen = new Set<unknown>()
    ): boolean => {
      if (!node || typeof node !== 'object' || seen.has(node)) return false
      seen.add(node)
      const n = node as { operation?: string; path?: string[] }
      if (n.operation === 'read' && n.path?.join('.') === path) return true
      return Object.values(node).some((v) => reads(v, path, seen))
    }
    it.each([
      ['SkywardBlade', 'dmg'],
      ['SwordOfDescension', 'dmg_'],
    ] as const)('%s’s proc scales from total ATK', (key, node) => {
      const display = weaponData(key)!.display?.[`weapon:${key}`] as
        | Record<string, unknown>
        | undefined
      expect(reads(display?.[node], 'total.atk')).toBe(true)
      expect(reads(display?.[node], 'premod.atk')).toBe(false)
    })
    it('Finale of the Deep’s Bond ATK cap is flat ATK, not shown as a percentage', () => {
      const subscripts: { list?: number[]; info?: { unit?: string } }[] = []
      const walk = (node: unknown, seen = new Set<unknown>()) => {
        if (!node || typeof node !== 'object' || seen.has(node)) return
        seen.add(node)
        const n = node as { operation?: string }
        if (n.operation === 'subscript') subscripts.push(node as never)
        for (const v of Object.values(node)) walk(v, seen)
      }
      walk(
        (
          weaponData('FinaleOfTheDeep')!.display?.[
            'weapon:FinaleOfTheDeep'
          ] as Record<string, unknown>
        )?.['bond_atk']
      )
      const cap = subscripts.find((s) => s.list?.includes(150))
      expect(cap).toBeTruthy()
      expect(cap?.info?.unit).not.toBe('%')
      // (its 2.4% of the Bond stays a percentage)
      expect(subscripts.find((s) => s.list?.includes(0.024))?.info?.unit).toBe(
        '%'
      )
    })
  })
})

/**
 * Heretic's Molten Blade (gcsim): Gleam of First Light after the wielder's Elemental Skill while
 * it is on the field, 14 s, once per 14 s, removed when it leaves the field. Its ATK bonus follows
 * the distance travelled, which is not modelled: counted at its most while it is up.
 */
describe('Heretic’s Molten Blade', () => {
  /** A kit whose every action takes `frames` (its Skill hits once, right away) */
  const kit = (characterKey: CharacterKey, frames: number): KitModel => ({
    characterKey,
    element: 'cryo',
    source: 'test',
    act(ctx, _state, action) {
      if (action.kind === 'skill')
        ctx.hit(1, {
          path: ['skill', 'press'],
          tag: 'skill',
          element: 'cryo',
          label: 'Skill',
        })
      return { frames }
    },
  })
  const members: CharacterKey[] = ['Odette', 'Bennett']
  const gleam = (text: string) => {
    const sim = simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: { Odette: 'cryo', Bennett: 'pyro' },
      repeats: 1,
      kits: { Odette: kit('Odette', 120), Bennett: kit('Bennett', 120) },
      reactions: { onHit() {} },
      gear: { Odette: { weapon: 'HereticsMoltenBlade', refinement: 1 } },
    })
    const start = (who: CharacterKey, nth = 0) =>
      sim.actions.filter((a) => a.characterKey === who)[nth].start
    const windows = sim.buffWindows
      .filter(
        (w) =>
          w.path.join('.') === 'HereticsMoltenBlade.passive' &&
          w.end > w.start &&
          !!w.value
      )
      .map((w) => [w.value, w.start, Math.min(w.end, sim.start + sim.frames)])
    return { sim, start, windows }
  }

  it('is up from the wielder’s Skill until it leaves the field', () => {
    const { start, windows, sim } = gleam('Odette E N1 -> Bennett E N1 N1')
    const left = sim.swaps!.find((w) => w.from === 'Odette')!
    expect(windows).toEqual([['18', start('Odette'), left.start + left.frames]])
  })
  it('lasts 14 s on the field, and comes again only 14 s after it began', () => {
    // (eight 2 s actions: Skills at 0, 4, 8, 12 and 14 s)
    const { start, windows } = gleam('Odette E N1 E N1 E N1 E E N1')
    const first = start('Odette')
    expect(windows).toEqual([
      ['18', first, first + 840],
      // (the Skill at 14 s: the first one off cooldown)
      ['18', first + 840, expect.any(Number)],
    ])
  })
  it('is not up without a Skill, nor from a Skill used off the field', () => {
    expect(gleam('Odette N1 N1 -> Bennett E').windows).toEqual([])
  })
})
