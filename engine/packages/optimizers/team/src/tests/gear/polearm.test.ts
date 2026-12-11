import { SandboxStorage } from '@genshin-optimizer/common/database'
import type {
  HitElement,
  HitTag,
  KitModel,
  RotationAction,
  RotationActionKind,
  SimContext,
  SimGear,
  SimHit,
} from '@genshin-optimizer/engine/sim'
import {
  parseRotation,
  rotationAttacks,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import { getTeamDataWith } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { describe, expect, it } from 'vitest'
import { evaluateTeamRotation } from '../../evaluate'

/**
 * Weapon audit batch polearm1 (rotation/weapons/polearm1.ts), as kqmsim: Bloodsoaked Ruins,
 * Disaster and Remorse, Lumidouce Elegy, Crescent Pike's proc, Footprint of the Rainbow,
 * Mountain-Bracing Bolt, Prototype Starglitter and Sacrificer's Staff, each opened by its own
 * triggers in a played rotation (small test kits) and closed after its duration.
 */
describe('procs of sim weapons/polearm1.ts on a team', () => {
  type Script = Partial<Record<RotationActionKind, (ctx: SimContext) => void>>
  /** A test kit: each action takes `frames` (by kind) and runs its script */
  const kit = (
    characterKey: CharacterKey,
    element: HitElement,
    script: Script = {},
    frames: Partial<Record<RotationActionKind, number>> = {}
  ): KitModel => ({
    characterKey,
    element,
    source: 'test',
    act(ctx, _state, action) {
      script[action.kind]?.(ctx)
      return { frames: frames[action.kind] ?? 120 }
    },
  })
  /** Hits of the acting member, `delay` frames from now */
  const hits = (
    ctx: SimContext,
    tag: HitTag,
    element: HitElement,
    delays: number[]
  ) => {
    for (const delay of delays)
      ctx.hit(delay, {
        path: [tag, `${delay}`],
        tag,
        element,
        label: tag,
      })
  }
  /** A reaction marker of the acting member, `delay` frames from now */
  const reaction = (ctx: SimContext, name: string, delay: number) =>
    ctx.hit(delay, {
      path: ['_reaction', name],
      tag: 'other',
      element: 'physical',
      label: name,
    })

  function play(
    text: string,
    kits: Partial<Record<CharacterKey, KitModel>>,
    gear: Partial<Record<CharacterKey, SimGear>>,
    burningAt?: (t: number) => boolean
  ) {
    const members = Object.keys(kits) as CharacterKey[]
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: Object.fromEntries(members.map((m) => [m, kits[m]!.element])),
      repeats: 1,
      keep: 'all',
      kits,
      reactions: { onHit() {}, ...(burningAt && { burningAt }) },
      gear,
    })
  }
  /** A conditional's windows with a value: [start, end, value] */
  const windows = (sim: ReturnType<typeof play>, path: string) =>
    sim.buffWindows
      .filter((w) => w.path.join('.') === path && w.end > w.start && w.value)
      .map((w) => [w.start, w.end, w.value])
  const markers = (sim: ReturnType<typeof play>, weapon: string) =>
    sim.hits
      .filter((h) => h.path.join('.') === `_marker.weaponEnergy.${weapon}`)
      .map((h) => [h.characterKey, h.t])

  describe('Bloodsoaked Ruins', () => {
    it('Lunar-Charged DMG for 3.5 s after the wielder’s Burst', () => {
      const sim = play(
        'Flins Q',
        { Flins: kit('Flins', 'electro') },
        { Flins: { weapon: 'BloodsoakedRuins', refinement: 1 } }
      )
      expect(windows(sim, 'BloodsoakedRuins.afterBurst')).toEqual([
        [0, 210, 'on'],
      ])
    })
    it('CRIT DMG for 6 s and Energy once per 14 s after its own Lunar-Charged on the field', () => {
      const sim = play(
        'Flins E -> Ineffa E',
        {
          Flins: kit(
            'Flins',
            'electro',
            {
              skill: (ctx) => {
                reaction(ctx, 'lunarCharged', 30)
                reaction(ctx, 'lunarCharged', 400)
                // (lands with Ineffa on the field, after the Energy's cooldown: nothing)
                reaction(ctx, 'lunarCharged', 1000)
              },
            },
            { skill: 600 }
          ),
          Ineffa: kit('Ineffa', 'electro', {
            skill: (ctx) => reaction(ctx, 'lunarCharged', 10),
          }),
        },
        { Flins: { weapon: 'BloodsoakedRuins', refinement: 1 } }
      )
      expect(windows(sim, 'BloodsoakedRuins.afterLc')).toEqual([
        [30, 390, 'on'],
        [400, 760, 'on'],
      ])
      expect(markers(sim, 'BloodsoakedRuins')).toEqual([['Flins', 30]])
      expect(windows(sim, 'BloodsoakedRuins.afterBurst')).toEqual([])
    })
  })

  describe('Disaster and Remorse', () => {
    const gear = { Xiao: { weapon: 'DisasterAndRemorse', refinement: 1 } }
    it('3 s each after the Skill, extended by the other kind’s hits once per 0.1 s', () => {
      const sim = play(
        'Xiao E',
        {
          Xiao: kit(
            'Xiao',
            'anemo',
            {
              skill: (ctx) => {
                // Skill hits extend Unforgivable: 180 → 240 → 300 (the one at 12 is in the 0.1 s)
                hits(ctx, 'skill', 'anemo', [10, 12, 20])
                // Normal hits extend Irreparable: 180 → 240 → 300 → 360
                hits(ctx, 'normal', 'anemo', [100, 200, 260])
              },
            },
            { skill: 600 }
          ),
        },
        gear
      )
      expect(windows(sim, 'DisasterAndRemorse.unforgivable')).toEqual([
        [0, 300, 'on'],
      ])
      expect(windows(sim, 'DisasterAndRemorse.irreparable')).toEqual([
        [0, 360, 'on'],
      ])
    })
    it('ends with Path of Conflict (17 s) and keeps to its 18 s cooldown', () => {
      let first = true
      const sim = play(
        'Xiao E E',
        {
          Xiao: kit(
            'Xiao',
            'anemo',
            {
              skill: (ctx) => {
                if (!first) return
                first = false
                hits(
                  ctx,
                  'normal',
                  'anemo',
                  Array.from({ length: 50 }, (_, i) => 30 + 30 * i)
                )
              },
            },
            { skill: 600 }
          ),
        },
        gear
      )
      expect(windows(sim, 'DisasterAndRemorse.irreparable')).toEqual([
        [0, 1020, 'on'],
      ])
      // (the second Skill at 10 s is within 18 s: no new Path)
      expect(windows(sim, 'DisasterAndRemorse.unforgivable')).toEqual([
        [0, 180, 'on'],
      ])
    })
    it('both end when the wielder leaves the field', () => {
      const sim = play(
        'Xiao E -> Bennett E',
        {
          Xiao: kit('Xiao', 'anemo', {
            skill: (ctx) => {
              hits(ctx, 'normal', 'anemo', [30, 60, 90])
              hits(ctx, 'skill', 'anemo', [300])
            },
          }),
          Bennett: kit('Bennett', 'pyro'),
        },
        gear
      )
      const swap = sim.actions.find((a) => a.characterKey === 'Bennett')!.start
      expect(swap).toBeGreaterThan(120)
      expect(swap).toBeLessThan(180)
      expect(windows(sim, 'DisasterAndRemorse.unforgivable')).toEqual([
        [0, swap, 'on'],
      ])
      expect(windows(sim, 'DisasterAndRemorse.irreparable')).toEqual([
        [0, swap, 'on'],
      ])
    })
  })

  describe('Lumidouce Elegy', () => {
    const gear = { Emilie: { weapon: 'LumidouceElegy', refinement: 1 } }
    it('a stack per Burning it triggers, 8 s, Energy at 2 stacks once per 12 s', () => {
      const sim = play(
        'Emilie E -> Bennett E',
        {
          Emilie: kit('Emilie', 'dendro', {
            skill: (ctx) => {
              reaction(ctx, 'burning', 0)
              reaction(ctx, 'burning', 100)
              // (off the field too)
              reaction(ctx, 'burning', 300)
            },
          }),
          // (a teammate's Burning: none)
          Bennett: kit('Bennett', 'pyro', {
            skill: (ctx) => reaction(ctx, 'burning', 700),
          }),
        },
        gear
      )
      expect(windows(sim, 'LumidouceElegy.stacks')).toEqual([
        [0, 100, '1'],
        // (a refresh at 2 stacks keeps the state: one window, to 8 s from the last)
        [100, 780, '2'],
      ])
      expect(markers(sim, 'LumidouceElegy')).toEqual([['Emilie', 100]])
    })
    it('a stack per Dendro hit on a Burning enemy, after the hit itself', () => {
      const sim = play(
        'Emilie E',
        {
          Emilie: kit(
            'Emilie',
            'dendro',
            {
              skill: (ctx) => {
                hits(ctx, 'skill', 'dendro', [100, 600, 650])
                hits(ctx, 'skill', 'pyro', [700])
              },
            },
            { skill: 900 }
          ),
        },
        gear,
        (t) => t >= 500
      )
      expect(windows(sim, 'LumidouceElegy.stacks')).toEqual([
        [600, 650, '1'],
        [650, 1130, '2'],
      ])
      const own = (t: number) =>
        sim.hits
          .find((h) => h.t === t && h.tag === 'skill')!
          .states?.find((s) => s.path.join('.') === 'LumidouceElegy.stacks')
          ?.value
      expect(own(600)).toBe('')
      expect(own(650)).toBe('1')
    })
  })

  /** A Rosaria with `weapon` (Team optimize's build), for the attacks the simulation makes */
  function rosaria(weapon: string) {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    db.chars.set('Rosaria', {
      key: 'Rosaria',
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    const teamCharId = db.teamChars.new('Rosaria', {})
    const buildTcId = db.buildTcs.new({
      characterKey: 'Rosaria',
      character: {
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 9, skill: 9, burst: 9 },
      },
      weapon: { key: weapon, level: 90, ascension: 6, refinement: 5 },
      artifact: {
        slots: {},
        substats: { type: 'max', stats: {}, rarity: 5 },
        sets: {},
      },
    } as never)
    const teamId = db.teams.new({
      loadoutData: [
        { teamCharId, buildType: 'tc', buildTcId },
      ] as LoadoutDatum[],
    } as never)
    return { db, teamId }
  }

  describe('Crescent Pike', () => {
    const pike = (weapon: string) =>
      play(
        'Rosaria E N1',
        {
          Rosaria: kit(
            'Rosaria',
            'cryo',
            {
              // (its first hit makes the particles: picked up 100 frames later, at 110)
              skill: (ctx) => hits(ctx, 'skill', 'cryo', [10, 20]),
              // (from 60: Normal hits at 80, 160, 400 and 420, a Charged one at 200, a Skill one at 300)
              normal: (ctx) => {
                hits(ctx, 'normal', 'physical', [20, 100, 340, 360])
                hits(ctx, 'charged', 'physical', [140])
                hits(ctx, 'skill', 'cryo', [240])
              },
            },
            { skill: 60, normal: 600 }
          ),
        },
        { Rosaria: { weapon, refinement: 5 } }
      )
    it('a Physical hit after each Normal or Charged hit for 5 s from a particle pickup', () => {
      const sim = pike('CrescentPike')
      const procs = sim.hits.filter((h) => h.path[0] === 'weapon:CrescentPike')
      // (5 s from 110: to 410)
      expect(procs.map((h) => h.t)).toEqual([161, 201, 401])
      expect(procs[0].path).toEqual(['weapon:CrescentPike', 'hit'])
      expect(procs[0].element).toBe('physical')
    })
    it('is an attack Team optimize counts, for the build holding it only', () => {
      const sim = pike('CrescentPike')
      const attack = rotationAttacks(sim, () => undefined).Rosaria!.find(
        (a) => a.path[0] === 'weapon:CrescentPike'
      )!
      expect(attack.hits).toBe(3)
      const held = rosaria('CrescentPike')
      expect(
        evaluateTeamRotation(held.db, held.teamId, 'F', {
          arts: {},
          attacks: { Rosaria: [attack] },
        })!.total
      ).toBeGreaterThan(0)
      const other = rosaria('Deathmatch')
      expect(
        evaluateTeamRotation(other.db, other.teamId, 'F', {
          arts: {},
          attacks: { Rosaria: [attack] },
        })?.total ?? 0
      ).toBe(0)
    })
    it('is not played for another polearm', () => {
      expect(
        pike('Deathmatch').hits.some((h) => h.path[0].startsWith('weapon:'))
      ).toBe(false)
    })
  })

  describe('Footprint of the Rainbow', () => {
    it('DEF for 15 s after the Skill, refreshed by the next', () => {
      const sim = play(
        'Rosaria E E',
        { Rosaria: kit('Rosaria', 'cryo', {}, { skill: 600 }) },
        { Rosaria: { weapon: 'FootprintOfTheRainbow', refinement: 1 } }
      )
      expect(windows(sim, 'FootprintOfTheRainbow.afterSkill')).toEqual([
        [0, 1500, 'on'],
      ])
    })
  })

  describe('Mountain-Bracing Bolt', () => {
    it('Skill DMG for 8 s after another member’s Skill, not its own', () => {
      const sim = play(
        'Bennett E -> Rosaria E',
        {
          Bennett: kit('Bennett', 'pyro'),
          Rosaria: kit('Rosaria', 'cryo'),
        },
        { Rosaria: { weapon: 'MountainBracingBolt', refinement: 1 } }
      )
      expect(windows(sim, 'MountainBracingBolt.afterOtherSkill')).toEqual([
        [0, 480, 'on'],
      ])
    })
  })

  describe('Prototype Starglitter', () => {
    it('a stack per Skill, up to 2, all refreshed, 12 s', () => {
      const sim = play(
        'Rosaria E E',
        { Rosaria: kit('Rosaria', 'cryo', {}, { skill: 300 }) },
        { Rosaria: { weapon: 'PrototypeStarglitter', refinement: 1 } }
      )
      expect(windows(sim, 'PrototypeStarglitter.stack')).toEqual([
        [0, 300, '1'],
        [300, 1020, '2'],
      ])
    })
  })

  describe('Sacrificer’s Staff', () => {
    it('a stack per Skill hit, up to 3, 6 s, off the field too', () => {
      const sim = play(
        'Rosaria E -> Bennett E',
        {
          Rosaria: kit('Rosaria', 'cryo', {
            skill: (ctx) => hits(ctx, 'skill', 'cryo', [10, 20, 30, 40, 1000]),
          }),
          Bennett: kit('Bennett', 'pyro'),
        },
        { Rosaria: { weapon: 'SacrificersStaff', refinement: 1 } }
      )
      expect(windows(sim, 'SacrificersStaff.passive')).toEqual([
        [10, 20, '1'],
        [20, 30, '2'],
        // (a refresh at 3 stacks keeps the state: one window, to 6 s from the last)
        [30, 400, '3'],
        [1000, 1360, '1'],
      ])
    })
  })
})

/**
 * Weapon audit batch polearm2 (rotation/weapons/polearm2.ts), as kqmsim: Calamity Queller's
 * Consummation ramp, Engulfing Lightning's ER after the Burst, Primordial Jade Winged-Spear's and
 * Staff of the Scarlet Sands' stacks, Dragonspine Spear's Everfrost Icicle, Missive Windspear's
 * on-field reactions, Prospector's Drill's Symbols and Struggle, Song of the Vigil's Stellar ATK.
 */
describe('procs of sim weapons/polearm2.ts on a team', () => {
  type KitHit = Omit<SimHit, 't' | 'characterKey' | 'onField'>
  type Plan = { frames: number; hits?: [number, KitHit][] }

  /** A kit that plays each action as `plan` says: its frames and the hits it lands (delays) */
  const testKit = (
    characterKey: CharacterKey,
    element: HitElement,
    plan: (action: RotationAction, index: number) => Plan
  ): KitModel => {
    let index = 0
    return {
      characterKey,
      element,
      source: 'test',
      act(ctx, _state, action) {
        const p = plan(action, index++)
        for (const [t, h] of p.hits ?? []) ctx.hit(t, h)
        return { frames: p.frames }
      },
    }
  }

  function play(
    text: string,
    kits: Partial<Record<CharacterKey, KitModel>>,
    gear: Partial<Record<CharacterKey, SimGear>>,
    reactions = false
  ) {
    const members = Object.keys(kits) as CharacterKey[]
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: Object.fromEntries(members.map((m) => [m, kits[m]!.element])),
      repeats: 1,
      kits,
      gear,
      ...(reactions ? {} : { reactions: { onHit() {} } }),
    })
  }

  /** The windows a conditional is on: [start, end, value] */
  const on = (
    sim: ReturnType<typeof simulateRotation>,
    path: string,
    owner?: CharacterKey
  ) =>
    sim.buffWindows
      .filter(
        (w) =>
          w.path.join('.') === path &&
          w.end > w.start &&
          w.value !== '' &&
          (!owner || w.owner === owner)
      )
      .map((w) => [w.start, w.end, w.value])

  const normal = (
    element: HitElement = 'physical',
    applies = false
  ): KitHit => ({
    path: ['normal', '0'],
    tag: 'normal',
    element,
    label: 'Normal',
    ...(applies && { applies: true, durability: 25 }),
  })
  const skillHit: KitHit = {
    path: ['skill', 'press'],
    tag: 'skill',
    element: 'electro',
    label: 'Skill',
  }
  const mark = (reaction: string): KitHit => ({
    path: ['_reaction', reaction],
    tag: 'other',
    element: 'physical',
    label: reaction,
  })
  const heal = (healTargets: CharacterKey[]): KitHit => ({
    path: ['_heal', 'skill', 'heal'],
    tag: 'other',
    element: 'physical',
    label: 'Heal',
    healTargets,
  })

  describe('Calamity Queller: Consummation', () => {
    const gear = { Shenhe: { weapon: 'CalamityQueller', refinement: 1 } }
    it('a stack each second from 1 s after the Skill, up to 6; reset 20 s after it', () => {
      const sim = play(
        'Shenhe E',
        { Shenhe: testKit('Shenhe', 'cryo', () => ({ frames: 1500 })) },
        gear
      )
      expect(on(sim, 'CalamityQueller.stack')).toEqual([
        [60, 120, '1'],
        [120, 180, '2'],
        [180, 240, '3'],
        [240, 300, '4'],
        [300, 360, '5'],
        [360, 1200, '6'],
      ])
    })
    it('a new Skill within 20 s keeps the stacks and moves the reset', () => {
      const sim = play(
        'Shenhe E E',
        {
          Shenhe: testKit('Shenhe', 'cryo', (_a, i) => ({
            frames: i ? 1500 : 900,
          })),
        },
        gear
      )
      expect(on(sim, 'CalamityQueller.stack').at(-1)).toEqual([360, 2100, '6'])
    })
    it('after the reset, the next Skill ramps from 0 again', () => {
      const sim = play(
        'Shenhe E E',
        {
          Shenhe: testKit('Shenhe', 'cryo', (_a, i) => ({
            frames: i ? 600 : 1300,
          })),
        },
        gear
      )
      const w = on(sim, 'CalamityQueller.stack')
      expect(w).toContainEqual([360, 1200, '6'])
      expect(w).toContainEqual([1360, 1420, '1'])
    })
  })

  describe('Engulfing Lightning: ER after the Burst', () => {
    it('12 s from the Burst', () => {
      const sim = play(
        'RaidenShogun Q',
        {
          RaidenShogun: testKit('RaidenShogun', 'electro', () => ({
            frames: 1000,
          })),
        },
        { RaidenShogun: { weapon: 'EngulfingLightning', refinement: 1 } }
      )
      expect(on(sim, 'EngulfingLightning.TimelessDream')).toEqual([
        [0, 720, 'on'],
      ])
    })
  })

  describe('Primordial Jade Winged-Spear: stacks', () => {
    const gear = {
      Xiao: { weapon: 'PrimordialJadeWingedSpear', refinement: 1 },
    }
    it('a stack per on-field hit once per 0.3 s, after the hit; all refreshed; 6 s', () => {
      const times = [0, 10, 20, 40, 60, 80, 100, 120, 140, 900]
      const sim = play(
        'Xiao N1',
        {
          Xiao: testKit('Xiao', 'anemo', () => ({
            frames: 1200,
            hits: times.map((t) => [t, normal('anemo')]),
          })),
        },
        gear
      )
      const w = on(sim, 'PrimordialJadeWingedSpear.stack')
      // (the hit at 10 is within the 0.3 s cooldown; 7 at most; lapsed at 501, from 1 at 900)
      expect(w.slice(0, 8)).toEqual([
        [1, 21, '1'],
        [21, 41, '2'],
        [41, 61, '3'],
        [61, 81, '4'],
        [81, 101, '5'],
        [101, 121, '6'],
        [121, 141, '7'],
        [141, 501, '7'],
      ])
      expect(w[8].slice(0, 1)).toEqual([901])
      expect(w[8][2]).toBe('1')
    })
    it('no stack from the wielder’s hits off the field', () => {
      const sim = play(
        'Xiao N1 Bennett E',
        {
          Xiao: testKit('Xiao', 'anemo', () => ({
            frames: 100,
            hits: [
              [0, normal('anemo')],
              [300, normal('anemo')],
            ],
          })),
          Bennett: testKit('Bennett', 'pyro', () => ({ frames: 600 })),
        },
        gear
      )
      expect(on(sim, 'PrimordialJadeWingedSpear.stack')).toEqual([
        [1, 361, '1'],
      ])
    })
  })

  describe('Staff of the Scarlet Sands: Skill stacks', () => {
    it('a stack per on-field Skill hit, 3 gains per 0.3 s at most, all refreshed for 10 s', () => {
      const sim = play(
        'Cyno E',
        {
          Cyno: testKit('Cyno', 'electro', () => ({
            frames: 1000,
            hits: [
              [0, skillHit],
              [2, skillHit],
              [4, skillHit],
              [6, skillHit], // (a 4th gain within 0.3 s: none)
              [100, normal('electro')], // (not a Skill hit)
              [300, skillHit],
            ],
          })),
        },
        { Cyno: { weapon: 'StaffOfTheScarletSands', refinement: 1 } }
      )
      expect(on(sim, 'StaffOfTheScarletSands.stacks')).toEqual([
        [1, 3, '1'],
        [3, 5, '2'],
        [5, 301, '3'],
        [301, 901, '3'],
      ])
    })
  })

  describe('Dragonspine Spear: Everfrost Icicle', () => {
    const hits = (element: HitElement, applies: boolean) =>
      Array.from({ length: 50 }, (_, i): [number, KitHit] => [
        i * 30,
        normal(element, applies),
      ])
    const icicles = (sim: ReturnType<typeof simulateRotation>) =>
      sim.hits
        .filter((h) => h.path[0] === 'weapon:DragonspineSpear')
        .map((h) => [h.t, h.path[1]])
    it('60% credit per Normal hit on the field, 10 s from a proc, 1 frame later', () => {
      const sim = play(
        'Rosaria N1',
        {
          Rosaria: testKit('Rosaria', 'cryo', () => ({
            frames: 1500,
            hits: hits('physical', false),
          })),
        },
        { Rosaria: { weapon: 'DragonspineSpear', refinement: 1 } }
      )
      expect(icicles(sim)).toEqual([
        [31, 'dmgAoe'],
        [661, 'dmgAoe'],
        [1261, 'dmgAoe'],
      ])
    })
    it('its Cryo multiplier on an enemy affected by Cryo', () => {
      const sim = play(
        'Rosaria N1',
        {
          Rosaria: testKit('Rosaria', 'cryo', () => ({
            frames: 1500,
            hits: hits('cryo', true),
          })),
        },
        { Rosaria: { weapon: 'DragonspineSpear', refinement: 1 } },
        true
      )
      const procs = icicles(sim)
      expect(procs.length).toBe(3)
      for (const [, node] of procs) expect(node).toBe('dmgOnCryoOp')
    })
    it('is an attack Team optimize counts, for the build holding it only', () => {
      const sim = play(
        'Rosaria N1',
        {
          Rosaria: testKit('Rosaria', 'cryo', () => ({
            frames: 1500,
            hits: hits('physical', false),
          })),
        },
        { Rosaria: { weapon: 'DragonspineSpear', refinement: 1 } }
      )
      const attack = rotationAttacks(sim, () => undefined).Rosaria!.find(
        (a) => a.path[0] === 'weapon:DragonspineSpear'
      )!
      expect(attack.path).toEqual(['weapon:DragonspineSpear', 'dmgAoe'])
      expect(attack.hits).toBe(3)
      const total = (weapon: string) => {
        const { db, teamId } = rosaria(weapon)
        return (
          evaluateTeamRotation(db, teamId, 'F', {
            arts: {},
            attacks: { Rosaria: [attack] },
          })?.total ?? 0
        )
      }
      expect(total('DragonspineSpear')).toBeGreaterThan(0)
      expect(total('WhiteTassel')).toBe(0)
    })
    it('procs only for the spear worn', () => {
      const sim = play(
        'Rosaria N1',
        {
          Rosaria: testKit('Rosaria', 'cryo', () => ({
            frames: 1500,
            hits: hits('physical', false),
          })),
        },
        { Rosaria: { weapon: 'WhiteTassel', refinement: 1 } }
      )
      expect(icicles(sim)).toEqual([])
    })
  })

  function rosaria(weapon: string) {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    db.chars.set('Rosaria', {
      key: 'Rosaria',
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    const teamCharId = db.teamChars.new('Rosaria', {})
    const buildTcId = db.buildTcs.new({
      characterKey: 'Rosaria',
      character: {
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 9, skill: 9, burst: 9 },
      },
      weapon: { key: weapon, level: 90, ascension: 6, refinement: 1 },
      artifact: {
        slots: {},
        substats: { type: 'max', stats: {}, rarity: 5 },
        sets: {},
      },
    } as never)
    const teamId = db.teams.new({
      loadoutData: [
        { teamCharId, buildType: 'tc', buildTcId },
      ] as LoadoutDatum[],
    } as never)
    return { db, teamId }
  }

  describe('Missive Windspear: after the wielder’s reactions on the field', () => {
    const gear = { Cyno: { weapon: 'MissiveWindspear', refinement: 1 } }
    it('10 s from the next hit; not off the field, nor a teammate’s reaction', () => {
      const sim = play(
        'Cyno E Bennett E',
        {
          Cyno: testKit('Cyno', 'electro', () => ({
            frames: 100,
            hits: [
              [0, mark('aggravate')],
              [300, mark('aggravate')], // (Bennett is on the field)
            ],
          })),
          Bennett: testKit('Bennett', 'pyro', () => ({
            frames: 900,
            hits: [[0, mark('overloaded')]],
          })),
        },
        gear
      )
      expect(on(sim, 'MissiveWindspear.passive')).toEqual([[1, 601, 'on']])
    })
    it('Hyperbloom from its damage; no Moondrift', () => {
      const sim = play(
        'Cyno E',
        {
          Cyno: testKit('Cyno', 'electro', () => ({
            frames: 900,
            hits: [
              [0, mark('moondrift')],
              [
                50,
                {
                  path: ['reaction', 'hyperbloom'],
                  tag: 'other',
                  element: 'dendro',
                  label: 'Hyperbloom',
                },
              ],
            ],
          })),
        },
        gear
      )
      expect(on(sim, 'MissiveWindspear.passive')).toEqual([[51, 651, 'on']])
    })
  })

  describe('Prospector’s Drill: Symbols and Struggle', () => {
    const gear = { Xiangling: { weapon: 'ProspectorsDrill', refinement: 1 } }
    it('3 Symbols from heals, consumed by the Skill for 10 s; once per 15 s', () => {
      const sim = play(
        'Xiangling N1 Xiangling E Xiangling N1 Xiangling Q',
        {
          Xiangling: testKit('Xiangling', 'pyro', (action) => ({
            frames: 100,
            hits:
              action.kind === 'normal'
                ? [0, 5, 10].map((t) => [t, heal(['Xiangling'])])
                : [],
          })),
        },
        gear
      )
      expect(on(sim, 'ProspectorsDrill.marksConsumed')).toEqual([
        [100, 700, '3'],
      ])
    })
    it('a teammate’s party heal: one Symbol; none without a heal', () => {
      const healed = play(
        'Bennett E Xiangling E',
        {
          Bennett: testKit('Bennett', 'pyro', () => ({
            frames: 100,
            hits: [[0, heal(['Bennett', 'Xiangling'])]],
          })),
          Xiangling: testKit('Xiangling', 'pyro', () => ({ frames: 900 })),
        },
        gear
      )
      const w = on(healed, 'ProspectorsDrill.marksConsumed')
      expect(w).toHaveLength(1)
      expect(w[0][2]).toBe('1')
      expect(Number(w[0][1]) - Number(w[0][0])).toBe(600)
      const dry = play(
        'Xiangling E',
        { Xiangling: testKit('Xiangling', 'pyro', () => ({ frames: 900 })) },
        gear
      )
      expect(on(dry, 'ProspectorsDrill.marksConsumed')).toEqual([])
    })
  })

  describe('Song of the Vigil: Stellar ATK', () => {
    it('12 s after the wielder’s Stellar-Conduct or Stellar Swirl, from the next hit', () => {
      const sim = play(
        'Ineffa E',
        {
          Ineffa: testKit('Ineffa', 'electro', () => ({
            frames: 1800,
            hits: [
              [0, mark('stellarConduct')],
              [100, mark('melt')],
              [1000, mark('stellarSwirl')],
            ],
          })),
        },
        { Ineffa: { weapon: 'SongOfTheVigil', refinement: 1 } }
      )
      expect(on(sim, 'SongOfTheVigil.stellar')).toEqual([
        [1, 721, 'on'],
        [1001, 1721, 'on'],
      ])
    })
  })
})

/**
 * Tests for polearm3 weapon modules (SkywardSpine, SymphonistOfScents, TamayurateiNoOhanashi)
 * and sheet fixes (BlackcliffPole, FracturedHalo, RoyalSpear, TamayurateiNoOhanashi).
 */
describe('procs of sim weapons/polearm3.ts on a team', () => {
  function setupPolearmTeam(
    char: CharacterKey,
    weapon: WeaponKey,
    conditional: Record<string, Record<string, string>> = {},
    teammate?: CharacterKey
  ) {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    const addMember = (key: CharacterKey, wKey: WeaponKey, cond = {}) => {
      db.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 9, skill: 9, burst: 9 },
      })
      const teamCharId = db.teamChars.new(key, { conditional: cond })
      const buildTcId = db.buildTcs.new({
        characterKey: key,
        character: {
          level: 90,
          ascension: 6,
          constellation: 0,
          talent: { auto: 9, skill: 9, burst: 9 },
        },
        weapon: { key: wKey, level: 90, ascension: 6, refinement: 1 },
        artifact: {
          slots: {},
          substats: { type: 'max', stats: {}, rarity: 5 },
          sets: {},
        },
      } as never)
      return { teamCharId, buildType: 'tc', buildTcId } as LoadoutDatum
    }
    const loadoutData = [addMember(char, weapon, conditional)]
    if (teammate) loadoutData.push(addMember(teammate, 'DullBlade'))
    const teamId = db.teams.new({ loadoutData } as never)
    return { db, teamId }
  }

  const stateValue = (
    attacks: ReturnType<typeof rotationAttacks>,
    actor: CharacterKey,
    label: string,
    weapon: string,
    cond: string
  ) =>
    attacks[actor]
      ?.find((a) => a.description === label)
      ?.states?.find((s) => s.path[0] === weapon && s.path[1] === cond)
      ?.value ?? ''

  describe('SkywardSpine module', () => {
    const runNormals = (gear: Parameters<typeof simulateRotation>[0]['gear']) =>
      simulateRotation({
        rotation: parseRotation('Xiangling N5 N5 N5 N5', [
          { characterKey: 'Xiangling', name: 'Xiangling' },
        ]),
        members: ['Xiangling'],
        constellations: {},
        elements: { Xiangling: 'pyro' },
        gear,
        repeats: 1,
        keep: 'all',
      })

    it('speeds up Normal Attacks by 12% and procs Physical vacuum blades with a 2s ICD', () => {
      const withSpine = runNormals({
        Xiangling: { weapon: 'SkywardSpine', refinement: 1 },
      })
      const withOther = runNormals({
        Xiangling: { weapon: 'FavoniusLance', refinement: 1 },
      })
      expect(withSpine.frames).toBeLessThan(withOther.frames)

      const procs = withSpine.hits.filter(
        (h) => h.path[0] === 'weapon:SkywardSpine'
      )
      expect(procs.length).toBeGreaterThanOrEqual(2)
      for (const p of procs) {
        expect(p.path).toEqual(['weapon:SkywardSpine', 'dmg'])
        expect(p.element).toBe('physical')
      }
      for (let i = 1; i < procs.length; i++)
        expect(procs[i].t - procs[i - 1].t).toBeGreaterThanOrEqual(120)

      const attack = rotationAttacks(
        withSpine,
        () => undefined
      ).Xiangling!.find((a) => a.path[0] === 'weapon:SkywardSpine')!
      expect(attack.hits).toBe(procs.length)

      const spineTeam = setupPolearmTeam('Xiangling', 'SkywardSpine')
      expect(
        evaluateTeamRotation(spineTeam.db, spineTeam.teamId, 'F', {
          arts: {},
          attacks: { Xiangling: [attack] },
        })!.total
      ).toBeGreaterThan(0)

      const otherTeam = setupPolearmTeam('Xiangling', 'FavoniusLance')
      expect(
        evaluateTeamRotation(otherTeam.db, otherTeam.teamId, 'F', {
          arts: {},
          attacks: { Xiangling: [attack] },
        })?.total ?? 0
      ).toBe(0)
    })

    it('does not apply ATK SPD or procs when only a KQM candidate', () => {
      const withCand = runNormals({
        Xiangling: {
          weapon: 'FavoniusLance',
          candidates: { weapons: ['SkywardSpine'] },
        },
      })
      const withOther = runNormals({
        Xiangling: { weapon: 'FavoniusLance', refinement: 1 },
      })
      expect(withCand.frames).toBe(withOther.frames)
      expect(
        withCand.hits.some((h) => h.path[0] === 'weapon:SkywardSpine')
      ).toBe(false)
    })
  })

  describe('SymphonistOfScents module', () => {
    const baseHit: Omit<SimHit, 't' | 'characterKey' | 'onField'> = {
      path: ['normal', '0'],
      tag: 'normal',
      element: 'pyro',
      label: 'Hit',
    }

    it('windows healing for wielder + healed characters for 3s (hitlag-extended) and excludes unhealed teammates', () => {
      const kits: Partial<Record<CharacterKey, KitModel>> = {
        Escoffier: {
          characterKey: 'Escoffier',
          element: 'cryo',
          source: 'test',
          act(c) {
            c.hit(0, {
              ...baseHit,
              element: 'cryo',
              label: 'BeforeHeal',
            })
            // Single-target heal at t=10 while on-field (will later heal Xiangling off-field)
            c.hit(10, {
              path: ['_heal', 'skill'],
              tag: 'other',
              element: 'cryo',
              label: 'HealSelf',
            })
            // Off-field periodic single-target heal at t=300 (hits active character Xiangling)
            c.at(300, (c2) => {
              c2.hit(0, {
                path: ['_heal', 'passive'],
                tag: 'other',
                element: 'cryo',
                label: 'HealActive',
              })
            })
            // Team-wide heal at t=700
            c.at(700, (c2) => {
              c2.hit(0, {
                path: ['_heal', 'burst'],
                tag: 'other',
                element: 'cryo',
                weight: 3,
                label: 'HealAll',
              })
            })
            c.hit(200, {
              ...baseHit,
              element: 'cryo',
              label: 'EscoffierExpired',
            })
            return { frames: 220 }
          },
        },
        Xiangling: {
          characterKey: 'Xiangling',
          element: 'pyro',
          source: 'test',
          act(c) {
            // Off-field Escoffier passive heals at t=300; hitlag of 20f extends Xiangling's 180f buff to 500
            c.hit(50, { ...baseHit, label: 'XianglingBefore' })
            c.hit(100, { ...baseHit, label: 'XianglingHealed' })
            c.hit(150, {
              path: ['_marker', 'hitlag'],
              tag: 'other',
              element: 'physical',
              animationPause: 20,
              label: 'Pause',
            })
            c.hit(250, { ...baseHit, label: 'XianglingExtended' })
            c.hit(300, { ...baseHit, label: 'XianglingAfter' })
            return { frames: 320 }
          },
        },
        Bennett: {
          characterKey: 'Bennett',
          element: 'pyro',
          source: 'test',
          act(c) {
            c.hit(0, { ...baseHit, label: 'BennettUnhealed' })
            c.hit(200, { ...baseHit, label: 'BennettTeamHeal' })
            return { frames: 220 }
          },
        },
      }

      const sim = simulateRotation({
        rotation: parseRotation('Escoffier E Xiangling N1 Bennett N1', [
          { characterKey: 'Escoffier', name: 'Escoffier' },
          { characterKey: 'Xiangling', name: 'Xiangling' },
          { characterKey: 'Bennett', name: 'Bennett' },
        ]),
        members: ['Escoffier', 'Xiangling', 'Bennett'],
        elements: { Escoffier: 'cryo', Xiangling: 'pyro', Bennett: 'pyro' },
        constellations: {},
        kits,
        gear: { Escoffier: { weapon: 'SymphonistOfScents', refinement: 1 } },
        repeats: 1,
        swapFrames: 12,
        keep: 'all',
        reactions: { onHit() {} },
      })

      const attacks = rotationAttacks(sim)
      expect(
        stateValue(
          attacks,
          'Escoffier',
          'BeforeHeal',
          'SymphonistOfScents',
          'healing'
        )
      ).toBe('')
      expect(
        stateValue(
          attacks,
          'Escoffier',
          'EscoffierExpired',
          'SymphonistOfScents',
          'healing'
        )
      ).toBe('')
      expect(
        stateValue(
          attacks,
          'Xiangling',
          'XianglingBefore',
          'SymphonistOfScents',
          'healing'
        )
      ).toBe('')
      expect(
        stateValue(
          attacks,
          'Xiangling',
          'XianglingHealed',
          'SymphonistOfScents',
          'healing'
        )
      ).toBe('on')
      expect(
        stateValue(
          attacks,
          'Xiangling',
          'XianglingExtended',
          'SymphonistOfScents',
          'healing'
        )
      ).toBe('on')
      expect(
        stateValue(
          attacks,
          'Xiangling',
          'XianglingAfter',
          'SymphonistOfScents',
          'healing'
        )
      ).toBe('')
      // Unhealed teammate never receives the buff from single-target healing, only from team-wide heal
      expect(
        stateValue(
          attacks,
          'Bennett',
          'BennettUnhealed',
          'SymphonistOfScents',
          'healing'
        )
      ).toBe('')
      expect(
        stateValue(
          attacks,
          'Bennett',
          'BennettTeamHeal',
          'SymphonistOfScents',
          'healing'
        )
      ).toBe('on')
    })
  })

  describe('TamayurateiNoOhanashi module', () => {
    it('opens afterSkill for 10s (600f, hitlag-extended) on on-field Skill and closes after expiry', () => {
      const hit: Omit<SimHit, 't' | 'characterKey' | 'onField'> = {
        path: ['normal', '0'],
        tag: 'normal',
        element: 'pyro',
        label: 'Hit',
      }
      const kit: KitModel = {
        characterKey: 'Xiangling',
        element: 'pyro',
        source: 'test',
        act(c, _s, action) {
          if (action.kind === 'normal') {
            c.hit(0, { ...hit, label: 'Before' })
            return { frames: 20 }
          }
          // Skill at t=20: 600f base + 20f hitlag -> expires at t=640
          c.hit(10, { ...hit, label: 'Active' })
          c.hit(100, {
            path: ['_marker', 'hitlag'],
            tag: 'other',
            element: 'physical',
            animationPause: 20,
            label: 'Pause',
          })
          c.hit(610, { ...hit, label: 'Extended' })
          c.hit(620, { ...hit, label: 'Expired' })
          return { frames: 650 }
        },
      }

      const sim = simulateRotation({
        rotation: parseRotation('Xiangling N1 E', [
          { characterKey: 'Xiangling', name: 'Xiangling' },
        ]),
        members: ['Xiangling'],
        elements: { Xiangling: 'pyro' },
        constellations: {},
        kits: { Xiangling: kit },
        gear: {
          Xiangling: { weapon: 'TamayurateiNoOhanashi', refinement: 1 },
        },
        repeats: 1,
        keep: 'all',
        reactions: { onHit() {} },
      })

      const attacks = rotationAttacks(sim)
      expect(
        stateValue(
          attacks,
          'Xiangling',
          'Before',
          'TamayurateiNoOhanashi',
          'afterSkill'
        )
      ).toBe('')
      expect(
        stateValue(
          attacks,
          'Xiangling',
          'Active',
          'TamayurateiNoOhanashi',
          'afterSkill'
        )
      ).toBe('on')
      expect(
        stateValue(
          attacks,
          'Xiangling',
          'Extended',
          'TamayurateiNoOhanashi',
          'afterSkill'
        )
      ).toBe('on')
      expect(
        stateValue(
          attacks,
          'Xiangling',
          'Expired',
          'TamayurateiNoOhanashi',
          'afterSkill'
        )
      ).toBe('')
    })
  })

  describe('polearm3 sheet fixes', () => {
    it('TamayurateiNoOhanashi grants +10% moveSPD_ along with +20% ATK (R1) when afterSkill is on', () => {
      const read = (
        u: ReturnType<typeof uiDataForTeam>[CharacterKey],
        stat: string
      ) =>
        (
          u!.target as {
            get: (node: never) => { value: number } | undefined
          }
        ).get({ operation: 'read', path: ['premod', stat] } as never)?.value ??
        0

      const withOn = setupPolearmTeam('Xiangling', 'TamayurateiNoOhanashi', {
        TamayurateiNoOhanashi: { afterSkill: 'on' },
      })
      const uiOn = uiDataForTeam(
        getTeamDataWith(withOn.db, withOn.teamId, {}) as never,
        'F',
        'Xiangling'
      ).Xiangling

      const withOff = setupPolearmTeam('Xiangling', 'TamayurateiNoOhanashi')
      const uiOff = uiDataForTeam(
        getTeamDataWith(withOff.db, withOff.teamId, {}) as never,
        'F',
        'Xiangling'
      ).Xiangling

      expect(read(uiOn, 'moveSPD_')).toBeCloseTo(0.1, 6)
      expect(read(uiOff, 'moveSPD_')).toBe(0)
      expect(read(uiOn, 'atk_') - read(uiOff, 'atk_')).toBeCloseTo(0.2, 6)
    })
  })
})
