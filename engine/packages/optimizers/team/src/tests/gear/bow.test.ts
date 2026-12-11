import { SandboxStorage } from '@genshin-optimizer/common/database'
import { weaponData } from '@genshin-optimizer/engine/formulas'
import type {
  HitElement,
  HitTag,
  KitModel,
  SimGear,
  SimHit,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import {
  parseRotation,
  rotationAttacks,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import { getTeamDataWith } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { computeUIData, uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import type { Data, NumNode } from '@genshin-optimizer/gi/wr'
import { constant } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { evaluateTeamRotation } from '../../evaluate'

/**
 * Weapon audit batch bow2: the rotation simulation times Hunter's Path, Alley Hunter,
 * Cloudforged, Fading Twilight, Ibis Piercer, Range Gauge and Scion of the Blazing Sun from the
 * wielder's own triggers (rotation/weapons/bow2.ts), with small test kits; Scion's Sunfire Arrow
 * is a proc on its new display node; and the sheet fixes (Cloudforged's and Scion's durations,
 * Range Gauge's self-only buff).
 */
describe('procs of sim weapons/bow2.ts on a team', () => {
  const members: CharacterKey[] = ['Fischl', 'Bennett']

  /**
   * A bow user: each action is 60 frames, its hit 10 frames in (a Charged Attack's `caHits` hits,
   * 2 frames apart); its Skill also hits 500 frames in (off the field by then), and with `heals`
   * its Burst heals the party 5 frames in
   */
  function bow({
    caHits = 1,
    heals = false,
  }: {
    caHits?: number
    heals?: boolean
  } = {}): KitModel {
    return {
      characterKey: 'Fischl',
      element: 'electro',
      source: 'test',
      act(c, _s, action) {
        const hit = (delay: number, tag: HitTag) =>
          c.hit(delay, {
            path: [tag, 'dmg'],
            tag,
            element: 'electro',
            label: action.text,
          })
        if (action.kind === 'charged')
          for (let i = 0; i < caHits; i++) hit(10 + 2 * i, 'charged')
        else if (action.kind === 'skill') {
          hit(10, 'skill')
          hit(500, 'skill')
        } else if (action.kind === 'burst') {
          hit(10, 'burst')
          if (heals)
            c.hit(5, {
              path: ['_heal', 'burst', 'heal'],
              tag: 'other',
              element: 'physical',
              healTargets: members,
              label: 'heal',
            })
        } else if (action.kind === 'normal') hit(10, 'normal')
        return { frames: 60 }
      },
    }
  }

  /** A teammate whose Burst heals the bow user 5 frames in */
  const healer: KitModel = {
    characterKey: 'Bennett',
    element: 'pyro',
    source: 'test',
    act(c, _s, action) {
      if (action.kind === 'burst')
        c.hit(5, {
          path: ['_heal', 'burst', 'heal'],
          tag: 'other',
          element: 'physical',
          healTargets: ['Fischl'],
          label: 'heal',
        })
      return { frames: 60 }
    },
  }

  function play(
    text: string,
    weapon: string,
    kit: KitModel = bow(),
    refinement = 1
  ) {
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: { Fischl: 'electro', Bennett: 'pyro' },
      kits: { Fischl: kit, Bennett: healer },
      gear: { Fischl: { weapon, refinement } },
      repeats: 1,
      keep: 'all',
    })
  }

  /**
   * The bow user's windows of a conditional while it is on, in order (without the declaration at
   * 0, or the off state the timed buffs set when they end: value '')
   */
  const windowsOf = (sim: SimulationResult, path: string) =>
    sim.buffWindows
      .filter(
        (w) =>
          w.owner === 'Fischl' &&
          w.path.join('.') === path &&
          w.value !== '' &&
          w.end > w.start
      )
      .map(({ value, start, end }) => ({ value, start, end }))
      .sort((a, b) => a.start - b.start)
  /** The state of a conditional at frame `t` ('' when off) */
  const valueAt = (sim: SimulationResult, path: string, t: number) =>
    windowsOf(sim, path).find((w) => w.start <= t && t < w.end)?.value ?? ''
  const hitTimes = (sim: SimulationResult, tag: HitTag) =>
    sim.hits
      .filter((h) => h.characterKey === 'Fischl' && h.tag === tag)
      .map((h) => h.t)
  const starts = (sim: SimulationResult, text: string, who = 'Fischl') =>
    sim.actions
      .filter((a) => a.characterKey === who && a.text === text)
      .map((a) => a.start)

  describe("Hunter's Path: Tireless Hunt", () => {
    it('covers the 12 Charged Attack hits after its trigger, then waits out 12 s', () => {
      // (5 hits per Charged Attack: the 1st triggers, the next 12 are covered)
      const sim = play(
        'Fischl CA CA CA W10 CA',
        'HuntersPath',
        bow({ caHits: 5 })
      )
      const ca = hitTimes(sim, 'charged')
      const w = windowsOf(sim, 'HuntersPath.passive')
      expect(w).toHaveLength(2)
      expect(w[0]).toEqual({ value: 'on', start: ca[0] + 1, end: ca[12] + 1 })
      // (the third Charged Attack's last two hits are not covered, and start no new hunt)
      expect(valueAt(sim, 'HuntersPath.passive', ca[13])).toBe('')
      expect(valueAt(sim, 'HuntersPath.passive', ca[14])).toBe('')
      // after 12 s, the next Charged Attack hit starts another
      expect(ca[15] - ca[0]).toBeGreaterThanOrEqual(720)
      expect(w[1].start).toBe(ca[15] + 1)
      expect(w[1].end).toBeGreaterThan(ca[19])
    })
    it('ends after 10 s', () => {
      const sim = play('Fischl CA W12 CA', 'HuntersPath')
      const ca = hitTimes(sim, 'charged')
      const w = windowsOf(sim, 'HuntersPath.passive')
      expect(w[0]).toEqual({ value: 'on', start: ca[0] + 1, end: ca[0] + 601 })
      expect(w[1].start).toBe(ca[1] + 1)
    })
  })

  describe('Alley Hunter', () => {
    it('gains a stack a second off the field, keeps them 4 s on it, then loses 2 a second', () => {
      const sim = play(
        'Bennett W5 -> Fischl N1 W7 -> Bennett W2',
        'AlleyHunter'
      )
      const path = 'AlleyHunter.OppidanAmbush'
      const on = starts(sim, 'N1')[0]
      const off = (sim.waits ?? []).find(
        (w) => w.characterKey === 'Bennett' && w.start > on
      )!.start
      // off the field from the start: a stack at frames 1, 61, 121…
      expect(valueAt(sim, path, 0)).toBe('')
      expect(valueAt(sim, path, 30)).toBe('1')
      expect(valueAt(sim, path, 250)).toBe('5')
      const held = Math.floor((on - 2) / 60) + 1
      expect(valueAt(sim, path, on - 1)).toBe(`${held}`)
      expect(valueAt(sim, path, on + 239)).toBe(`${held}`)
      expect(valueAt(sim, path, on + 241)).toBe(`${held - 2}`)
      expect(valueAt(sim, path, on + 60 * Math.ceil(held / 2) + 181)).toBe('')
      // off the field again: from 1 s after the swap
      expect(off - on).toBeGreaterThan(240 + 60 * Math.ceil(held / 2))
      expect(valueAt(sim, path, off + 30)).toBe('')
      expect(valueAt(sim, path, off + 61)).toBe('1')
    })
  })

  describe('Cloudforged', () => {
    it('stacks from the wielder’s Bursts, up to 2, each refreshing both for 18 s', () => {
      const sim = play('Fischl Q W5 Q W20 Q', 'Cloudforged')
      const [q1, q2, q3] = starts(sim, 'Q')
      const w = windowsOf(sim, 'Cloudforged.energyStacks')
      expect(w.slice(0, 2)).toEqual([
        { value: '1', start: q1, end: q2 },
        { value: '2', start: q2, end: q2 + 1080 },
      ])
      // (expired: the next Burst starts again from 1)
      expect(q3).toBeGreaterThan(q2 + 1080)
      expect(w[2]).toMatchObject({ value: '1', start: q3 })
    })
  })

  describe('Fading Twilight', () => {
    it('moves to the next state on a hit once per 7 s, off the field too', () => {
      // (the Skill's hits at 10 frames, on the field, and at 500, off it)
      const sim = play('Fischl E -> Bennett W10', 'FadingTwilight')
      const [h1, h2] = hitTimes(sim, 'skill')
      expect(h2 - h1).toBeGreaterThanOrEqual(420)
      const path = 'FadingTwilight.state'
      expect(valueAt(sim, path, h1)).toBe('evengleam')
      expect(valueAt(sim, path, h1 + 1)).toBe('afterglow')
      expect(valueAt(sim, path, h2)).toBe('afterglow')
      expect(valueAt(sim, path, h2 + 1)).toBe('dawnblaze')
    })
    it('does not move again within 7 s', () => {
      const sim = play('Fischl N1 N1 N1 N1', 'FadingTwilight')
      const n = hitTimes(sim, 'normal')
      expect(valueAt(sim, 'FadingTwilight.state', n[3])).toBe('afterglow')
    })
  })

  describe('Ibis Piercer', () => {
    it('stacks after Charged Attack hits, up to 2 for 6 s, from the next hit', () => {
      const sim = play('Fischl CA CA CA W7 CA', 'IbisPiercer')
      const ca = hitTimes(sim, 'charged')
      const path = 'IbisPiercer.passiveStacks'
      expect(valueAt(sim, path, ca[0])).toBe('')
      expect(valueAt(sim, path, ca[1])).toBe('1')
      expect(valueAt(sim, path, ca[2])).toBe('2')
      expect(valueAt(sim, path, ca[2] + 360)).toBe('2')
      expect(valueAt(sim, path, ca[2] + 362)).toBe('')
      // (expired before the fourth: it starts again)
      expect(valueAt(sim, path, ca[3] + 1)).toBe('1')
    })
    it('gains one stack per 0.5 s', () => {
      const sim = play('Fischl CA', 'IbisPiercer', bow({ caHits: 5 }))
      const ca = hitTimes(sim, 'charged')
      expect(valueAt(sim, 'IbisPiercer.passiveStacks', ca[4])).toBe('1')
    })
  })

  describe('Range Gauge', () => {
    const path = 'RangeGauge.marksConsumed'
    it('consumes the Symbols from heals on its Skill, once per 15 s', () => {
      const sim = play(
        'Bennett Q Q Q Q -> Fischl E -> Bennett Q -> Fischl E W15 E',
        'RangeGauge'
      )
      const [e1, e2, e3] = starts(sim, 'E')
      expect(e2 - e1).toBeLessThan(900)
      expect(e3 - e1).toBeGreaterThanOrEqual(900)
      // 4 heals: 3 Symbols; the second Skill is within 15 s; the third uses the 1 Symbol since
      expect(windowsOf(sim, path)).toEqual([
        { value: '3', start: e1, end: e1 + 600 },
        { value: '1', start: e3, end: e3 + 600 },
      ])
    })
    it('gains a Symbol per character the wielder heals, and none without heals', () => {
      const healing = play('Fischl Q E', 'RangeGauge', bow({ heals: true }))
      expect(windowsOf(healing, path)[0]).toMatchObject({
        value: '2',
        start: starts(healing, 'E')[0],
      })
      expect(windowsOf(play('Fischl E', 'RangeGauge'), path)).toEqual([])
    })
  })

  function team(weapon: string) {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    db.chars.set('Fischl', {
      key: 'Fischl',
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    const teamCharId = db.teamChars.new('Fischl', {})
    const buildTcId = db.buildTcs.new({
      characterKey: 'Fischl',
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

  describe('Scion of the Blazing Sun', () => {
    const sim = play('Fischl CA CA W10 CA W12', 'ScionOfTheBlazingSun')
    const ca = hitTimes(sim, 'charged')
    it('drops a Sunfire Arrow 15 frames after a Charged Attack hit, once per 10 s', () => {
      const arrows = sim.hits
        .filter((h) => h.path[0] === 'weapon:ScionOfTheBlazingSun')
        .map((h) => h.t)
      expect(arrows).toEqual([ca[0] + 15, ca[2] + 15])
    })
    it('gives Heartsearer for 10 s from the arrow', () => {
      expect(windowsOf(sim, 'ScionOfTheBlazingSun.afterHit')).toEqual([
        { value: 'on', start: ca[0] + 15, end: ca[0] + 615 },
        { value: 'on', start: ca[2] + 15, end: ca[2] + 615 },
      ])
    })
    it('counts the arrow’s damage, for the build holding it only', () => {
      const attack = rotationAttacks(sim, () => undefined).Fischl!.find(
        (a) => a.path[0] === 'weapon:ScionOfTheBlazingSun'
      )!
      expect(attack.path).toEqual(['weapon:ScionOfTheBlazingSun', 'dmg'])
      const scion = team('ScionOfTheBlazingSun')
      expect(
        evaluateTeamRotation(scion.db, scion.teamId, 'F', {
          arts: {},
          attacks: { Fischl: [attack] },
        })!.total
      ).toBeGreaterThan(0)
      const other = team('Slingshot')
      expect(
        evaluateTeamRotation(other.db, other.teamId, 'F', {
          arts: {},
          attacks: { Fischl: [attack] },
        })?.total ?? 0
      ).toBe(0)
    })
  })
})

describe('procs of sim weapons/bow3.ts on a team', () => {
  type Event = Partial<SimHit> & { t: number; label: string }
  const probe = (t: number): Event => ({
    t,
    label: `Probe ${t}`,
    tag: 'other',
    path: ['probe', String(t)],
  })
  const attack = (t: number, tag: HitTag = 'normal'): Event => ({
    t,
    tag,
    path: [tag, 'dmg'],
    label: `${tag} ${t}`,
  })
  const marker = (t: number, kind: string): Event => ({
    t,
    tag: 'other',
    path: ['_marker', kind],
    label: `${kind} ${t}`,
  })
  const swirl = (t: number, kind = 'pyroSwirl'): Event => ({
    t,
    tag: 'other',
    path: ['_reaction', kind],
    label: kind,
  })

  function play(
    weapon: string,
    events: Event[],
    options: {
      frames?: number
      refinement?: number
      candidate?: boolean
      teammate?: CharacterKey
      rotation?: string
    } = {}
  ) {
    const members: CharacterKey[] = [
      'Fischl',
      ...(options.teammate ? [options.teammate] : []),
    ]
    const kit: KitModel = {
      characterKey: 'Fischl',
      element: 'electro',
      source: 'bow3 test',
      act(ctx) {
        for (const { t, ...event } of events)
          ctx.hit(t, {
            path: ['normal', 'dmg'],
            tag: 'normal',
            element: 'physical',
            ...event,
          })
        return { frames: options.frames ?? 2400 }
      },
    }
    return simulateRotation({
      rotation: parseRotation(
        options.rotation ?? 'Fischl E',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: {
        Fischl: 'electro',
        ...(options.teammate ? { [options.teammate]: 'pyro' as const } : {}),
      },
      constellations: {},
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
      kits: {
        Fischl: kit,
        ...(options.teammate
          ? {
              [options.teammate]: {
                ...kit,
                characterKey: options.teammate,
                act: () => ({ frames: 1 }),
              },
            }
          : {}),
      },
      gear: {
        Fischl: options.candidate
          ? { weapon: 'Slingshot', candidates: { weapons: [weapon] } }
          : { weapon, refinement: options.refinement ?? 1 },
      },
    })
  }
  function state(
    sim: ReturnType<typeof play>,
    label: string,
    weapon: string,
    conditional: string
  ) {
    const a = rotationAttacks(sim, () => '__saved__').Fischl?.find(
      (a) => a.description === label
    )
    expect(a, label).toBeDefined()
    return (
      a?.states?.find(
        (s) =>
          s.owner === 'Fischl' &&
          s.path.join('.') === `${weapon}.${conditional}`
      )?.value ?? ''
    )
  }
  function sheetValue(
    weapon: string,
    stat: string,
    conditional: Record<string, string>,
    refinement = 1,
    owner = 'Fischl',
    active = owner
  ) {
    const premod = { data: weaponData(weapon as never)! }.data.premod as Record<
      string,
      NumNode
    >
    return computeUIData([
      {
        charKey: constant(owner),
        activeCharKey: constant(active),
        weapon: { refinement: constant(refinement) },
        conditional: {
          [weapon]: Object.fromEntries(
            Object.entries(conditional).map(([k, v]) => [k, constant(v)])
          ),
        },
      } as unknown as Data,
    ]).get(premod[stat]).value
  }

  describe('bow3 sheets', () => {
    it('uses exactly 52.5% ATK at Polar Star R4 with three stacks', () => {
      expect(
        sheetValue('PolarStar', 'atk_', { GoldenMajesty: '3' }, 4)
      ).toBeCloseTo(0.525)
      expect(sheetValue('PolarStar', 'atk_', { GoldenMajesty: '' }, 4)).toBe(0)
    })
    it('keeps Daybreak Normal, Skill and Burst bonuses independent at every refinement', () => {
      for (const [r, bonus] of [0, 0.1, 0.125, 0.15, 0.175, 0.2].entries()) {
        if (!r) continue
        const conditions = {
          normalStacks: '6',
          skillStacks: '2',
          burstStacks: '',
        }
        expect(
          sheetValue('TheDaybreakChronicles', 'normal_dmg_', conditions, r)
        ).toBeCloseTo(6 * bonus)
        expect(
          sheetValue('TheDaybreakChronicles', 'skill_dmg_', conditions, r)
        ).toBeCloseTo(2 * bonus)
        expect(
          sheetValue('TheDaybreakChronicles', 'burst_dmg_', conditions, r)
        ).toBe(0)
      }
      expect(
        sheetValue('TheDaybreakChronicles', 'normal_dmg_', { passive: '6' })
      ).toBe(0)
    })
    it('grants Predator ATK only to an Aloy owner, including off field', () => {
      const stacks = { PressTheAdvantage: '2' }
      expect(sheetValue('Predator', 'atk', stacks, 1, 'Aloy', 'Fischl')).toBe(
        66
      )
      expect(sheetValue('Predator', 'atk', stacks, 1, 'Fischl', 'Aloy')).toBe(0)
      for (const stat of ['normal_dmg_', 'charged_dmg_']) {
        expect(sheetValue('Predator', stat, stacks)).toBeCloseTo(0.2)
        expect(sheetValue('Predator', stat, {})).toBe(0)
      }
    })
  })

  describe('Astral Vulture’s Crimson Plumage', () => {
    it('opens on owned Swirl, refreshes on Stellar Swirl and expires on the owner hitlag clock', () => {
      const sim = play('AstralVulturesCrimsonPlumage', [
        probe(0),
        attack(10),
        swirl(10),
        probe(11),
        swirl(700, 'stellarSwirl'),
        { ...marker(1000, 'hitlag'), animationPause: 20 },
        probe(1439),
        probe(1440),
      ])
      const value = (label: string) =>
        state(sim, label, 'AstralVulturesCrimsonPlumage', 'passive')
      expect(value('Probe 0')).toBe('')
      expect(value('normal 10')).toBe('')
      expect(value('Probe 11')).toBe('on')
      expect(value('Probe 1439')).toBe('on')
      expect(value('Probe 1440')).toBe('')
    })
    it('does not open from an off-field reaction or another reaction type', () => {
      const sim = play(
        'AstralVulturesCrimsonPlumage',
        [swirl(0, 'melt'), swirl(100), probe(101)],
        { teammate: 'Amber', frames: 1, rotation: 'Fischl E -> Amber W15' }
      )
      expect(
        state(sim, 'Probe 101', 'AstralVulturesCrimsonPlumage', 'passive')
      ).toBe('')
    })
    it('opens only its own stat window for a candidate weapon', () => {
      const sim = play(
        'AstralVulturesCrimsonPlumage',
        [swirl(0), probe(1), probe(721)],
        { candidate: true }
      )
      expect(
        state(sim, 'Probe 1', 'AstralVulturesCrimsonPlumage', 'passive')
      ).toBe('on')
      expect(
        state(sim, 'Probe 721', 'AstralVulturesCrimsonPlumage', 'passive')
      ).toBe('')
    })
  })

  describe('Polar Star', () => {
    it('acquires four distinct categories, refreshes just one, and expires the others independently', () => {
      const sim = play('PolarStar', [
        attack(0),
        probe(1),
        attack(60, 'charged'),
        probe(61),
        attack(120, 'skill'),
        probe(121),
        attack(180, 'burst'),
        probe(181),
        attack(600),
        probe(721),
        probe(781),
        probe(841),
        probe(901),
        probe(1320),
      ])
      expect(
        [1, 61, 121, 181, 721, 781, 841, 901, 1320].map((t) =>
          state(sim, `Probe ${t}`, 'PolarStar', 'GoldenMajesty')
        )
      ).toEqual(['1', '2', '3', '4', '4', '3', '2', '1', ''])
      expect(state(sim, 'normal 0', 'PolarStar', 'GoldenMajesty')).toBe('')
      expect(state(sim, 'burst 180', 'PolarStar', 'GoldenMajesty')).toBe('3')
    })
    it('preserves stacks on swap but never acquires them from off-field damage or plunge', () => {
      const sim = play(
        'PolarStar',
        [
          attack(0),
          attack(100, 'skill'),
          attack(110, 'plunge'),
          probe(120),
          probe(721),
        ],
        { teammate: 'Amber', frames: 1, rotation: 'Fischl E -> Amber W15' }
      )
      expect(state(sim, 'Probe 120', 'PolarStar', 'GoldenMajesty')).toBe('1')
      expect(state(sim, 'Probe 721', 'PolarStar', 'GoldenMajesty')).toBe('')
    })
  })

  describe('The Daybreak Chronicles', () => {
    it('preloads six, decays independently, and respects the separate six-frame recovery cooldowns', () => {
      const sim = play('TheDaybreakChronicles', [
        probe(0),
        attack(121),
        attack(123),
        attack(127),
        attack(127, 'skill'),
        probe(128),
        probe(188),
        probe(488),
      ])
      const counts = (label: string) =>
        ['normal', 'skill', 'burst'].map((kind) =>
          state(sim, label, 'TheDaybreakChronicles', `${kind}Stacks`)
        )
      expect(counts('Probe 0')).toEqual(['6', '6', '6'])
      // (each hit counts its own recovery, as kqmsim's OnEnemyHit; the ICD blocks 123)
      expect(counts('normal 121')).toEqual(['5', '4', '4'])
      expect(counts('normal 123')).toEqual(['5', '4', '4'])
      expect(counts('normal 127')).toEqual(['6', '4', '4'])
      expect(counts('skill 127')).toEqual(['6', '5', '4'])
      expect(counts('Probe 128')).toEqual(['6', '5', '4'])
      expect(counts('Probe 188')).toEqual(['5', '4', '3'])
      expect(counts('Probe 488')).toEqual(['', '', ''])
    })
    it('Secret Rite recovers two of every type even off field, with an independent ICD for each triggering tag', () => {
      const sim = play(
        'TheDaybreakChronicles',
        [
          attack(361),
          attack(364),
          attack(364, 'skill'),
          probe(365),
          probe(665),
        ],
        { teammate: 'Klee', frames: 1, rotation: 'Fischl E -> Klee W15' }
      )
      for (const kind of ['normal', 'skill', 'burst']) {
        expect(
          state(sim, 'normal 361', 'TheDaybreakChronicles', `${kind}Stacks`)
        ).toBe('2')
        expect(
          state(sim, 'Probe 365', 'TheDaybreakChronicles', `${kind}Stacks`)
        ).toBe('4')
        expect(
          state(sim, 'Probe 665', 'TheDaybreakChronicles', `${kind}Stacks`)
        ).toBe('')
      }
    })
    it('counts a leading wait as combat decay instead of postponing preload until the first attack', () => {
      const sim = play('TheDaybreakChronicles', [probe(0)], {
        rotation: 'Fischl W2 E',
      })
      expect(
        state(sim, 'Probe 0', 'TheDaybreakChronicles', 'normalStacks')
      ).toBe('4')
      expect(sim.notes.some((n) => n.includes('3 s out of combat'))).toBe(true)
    })
  })

  describe('Blackcliff Warbow', () => {
    it('requires explicit credited deaths, cycles three slots, and expires each slot independently', () => {
      const sim = play('BlackcliffWarbow', [
        probe(0),
        attack(1),
        marker(10, 'targetDied'),
        probe(11),
        marker(100, 'targetDied'),
        probe(101),
        marker(200, 'targetDied'),
        probe(201),
        marker(400, 'targetDied'),
        probe(1811),
        probe(1900),
        probe(2000),
        probe(2200),
      ])
      expect(
        [0, 11, 101, 201, 1811, 1900, 2000, 2200].map((t) =>
          state(sim, `Probe ${t}`, 'BlackcliffWarbow', 'PressTheAdvantage')
        )
      ).toEqual(['', '1', '2', '3', '3', '2', '1', ''])
    })
    it('ignores off-field deaths and deaths credited to teammates', () => {
      const sim = play(
        'BlackcliffWarbow',
        [
          { ...marker(0, 'targetDied'), characterKey: 'Amber' },
          marker(100, 'targetDied'),
          probe(101),
        ],
        { teammate: 'Amber', frames: 1, rotation: 'Fischl E -> Amber W15' }
      )
      expect(
        state(sim, 'Probe 101', 'BlackcliffWarbow', 'PressTheAdvantage')
      ).toBe('')
    })
  })

  describe('Compound Bow', () => {
    it('ramps with an 18-frame gain ICD, refreshes all four stacks at cap and expires after hitlag', () => {
      const sim = play('CompoundBow', [
        attack(0),
        attack(10),
        attack(18),
        attack(36),
        attack(54),
        attack(100),
        { ...marker(200, 'hitlag'), animationPause: 20 },
        probe(479),
        probe(480),
        attack(481),
        probe(482),
      ])
      expect(
        [0, 10, 18, 36, 54, 100].map((t) =>
          state(sim, `normal ${t}`, 'CompoundBow', 'InfusionArrow')
        )
      ).toEqual(['', '1', '1', '2', '3', '4'])
      expect(
        [479, 480, 482].map((t) =>
          state(sim, `Probe ${t}`, 'CompoundBow', 'InfusionArrow')
        )
      ).toEqual(['4', '', '1'])
    })
    it('retains stacks on swap without refreshing them from off-field hits', () => {
      const sim = play(
        'CompoundBow',
        [attack(0), attack(100), probe(101), probe(360)],
        { teammate: 'Amber', frames: 1, rotation: 'Fischl E -> Amber W15' }
      )
      expect(state(sim, 'Probe 101', 'CompoundBow', 'InfusionArrow')).toBe('1')
      expect(state(sim, 'Probe 360', 'CompoundBow', 'InfusionArrow')).toBe('')
    })
    it('speeds up played Normals only when worn; a candidate keeps the original timeline', () => {
      const run = (weapon: string, candidate = false) =>
        simulateRotation({
          rotation: parseRotation('Fischl N5 N5 C N5', [
            { characterKey: 'Fischl', name: 'Fischl' },
          ]),
          members: ['Fischl'],
          elements: { Fischl: 'electro' },
          constellations: {},
          repeats: 1,
          gear: {
            Fischl: {
              weapon,
              refinement: 5,
              ...(candidate
                ? { candidates: { weapons: ['CompoundBow'] } }
                : {}),
            },
          },
        })
      const base = run('Slingshot'),
        worn = run('CompoundBow'),
        candidate = run('Slingshot', true)
      expect(worn.actions[1].frames).toBeLessThan(base.actions[1].frames)
      expect(worn.actions[2].frames).toBe(base.actions[2].frames)
      expect(candidate.actions).toEqual(base.actions)
      expect(
        candidate.buffWindows.some(
          (w) => w.path[0] === 'CompoundBow' && w.value === '4'
        )
      ).toBe(true)
    })
  })

  describe('bow3 damage procs', () => {
    it('Sequence of Solitude uses a 15-second owner-clock cooldown, triggers at +1 frame and snapshots at activation', () => {
      const sim = play(
        'SequenceOfSolitude',
        [
          attack(0),
          attack(10),
          { ...marker(500, 'hitlag'), animationPause: 10 },
          attack(900),
          attack(910),
        ],
        { frames: 1000 }
      )
      const procs = sim.hits.filter(
        (h) => h.path[0] === 'weapon:SequenceOfSolitude'
      )
      expect(procs.map((h) => h.t)).toEqual([1, 911])
      expect(procs.map((h) => h.snapshotT)).toEqual([0, 910])
      expect(
        procs.every(
          (h) =>
            h.tag === 'other' && h.element === 'physical' && h.applies === false
        )
      ).toBe(true)
    })
    it.each([
      1, 5,
    ])('Viridescent R%i uses chance credit and emits nine half-second ticks per activation', (r) => {
      const ready = 10 + 900 - 60 * r
      const sim = play(
        'TheViridescentHunt',
        [
          attack(0),
          attack(10),
          attack(100),
          attack(ready - 1),
          attack(ready),
          attack(ready + 10, 'charged'),
        ],
        { refinement: r }
      )
      const procs = sim.hits.filter(
        (h) => h.path[0] === 'weapon:TheViridescentHunt'
      )
      expect(procs.map((h) => h.t)).toEqual([
        ...Array.from({ length: 9 }, (_, i) => 11 + 30 * i),
        ...Array.from({ length: 9 }, (_, i) => ready + 11 + 30 * i),
      ])
      expect(
        procs
          .slice(0, 9)
          .every(
            (h) =>
              h.snapshotT === 10 &&
              h.tag === 'other' &&
              h.element === 'physical' &&
              !h.applies
          )
      ).toBe(true)
      expect(sim.notes.some((n) => n.includes('expected timing'))).toBe(true)
    })
    it('keeps queued cyclone ticks after swapping, but off-field attacks never activate either proc', () => {
      const cyclone = play('TheViridescentHunt', [attack(0), attack(10)], {
        teammate: 'Amber',
        frames: 20,
        rotation: 'Fischl E -> Amber W10',
      })
      const ticks = cyclone.hits.filter(
        (h) => h.path[0] === 'weapon:TheViridescentHunt'
      )
      expect(ticks).toHaveLength(9)
      expect(ticks.some((h) => h.onField === 'Amber')).toBe(true)
      for (const weapon of ['SequenceOfSolitude', 'TheViridescentHunt']) {
        const sim = play(weapon, [attack(100), attack(110)], {
          teammate: 'Amber',
          frames: 1,
          rotation: 'Fischl E -> Amber W15',
        })
        expect(sim.hits.some((h) => h.path[0] === `weapon:${weapon}`)).toBe(
          false
        )
      }
    })
    it('does not inject procs from candidate weapons into another weapon’s timeline', () => {
      for (const weapon of ['SequenceOfSolitude', 'TheViridescentHunt']) {
        const sim = play(weapon, [attack(0), attack(10)], { candidate: true })
        expect(sim.hits.some((h) => h.path[0].startsWith('weapon:'))).toBe(
          false
        )
      }
    })
    it.each([
      'SequenceOfSolitude',
      'TheViridescentHunt',
    ])('%s damage evaluates only for the equipped bow and doubles its coefficient from R1 to R5', (weapon) => {
      const damageFor = (equipped: string, refinement: number) => {
        const db = new ArtCharDatabase(1, new SandboxStorage({}))
        const character = {
          level: 90,
          ascension: 6,
          constellation: 0,
          talent: { auto: 9, skill: 9, burst: 9 },
        } as const
        db.chars.set('Fischl', { key: 'Fischl', ...character })
        const teamCharId = db.teamChars.new('Fischl', {})
        const buildTcId = db.buildTcs.new({
          characterKey: 'Fischl',
          character,
          weapon: { key: equipped, level: 90, ascension: 6, refinement },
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
        return (
          evaluateTeamRotation(db, teamId, 'F', {
            arts: {},
            attacks: {
              Fischl: [
                {
                  path: [`weapon:${weapon}`, 'dmg'],
                  hits: 1,
                  hitMode: 'avgHit',
                },
              ],
            },
          })?.total ?? 0
        )
      }
      const r1 = damageFor(weapon, 1)
      expect(r1).toBeGreaterThan(0)
      expect(damageFor(weapon, 5)).toBeCloseTo(2 * r1, 6)
      expect(damageFor('Slingshot', 1)).toBe(0)
    })
  })
})

/**
 * Weapon audit batch bow4 (rotation/weapons/bow4): rotation timing, stack, and proc behavior
 * for ElegyForTheEnd, Silverdawn, BreezeborneRefrain, CovenantOfFrostAndSnow,
 * FlowerWreathedFeathers, KingsSquire, SnareHook, and WindblumeOde, plus the sheet fixes on
 * KingsSquire (Physical proc element) and SnareHook (afterReaction conditional gating).
 */
describe('procs of sim weapons/bow4.ts on a team', () => {
  type HitSpec = {
    at: number
    path?: string[]
    tag?: HitTag
    element?: HitElement
    label?: string
  }

  function makeKit(
    characterKey: CharacterKey,
    element: HitElement,
    script: Partial<Record<string, { hits: HitSpec[]; frames: number }>>
  ): KitModel {
    return {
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
            label: h.label ?? action.text,
          } as Omit<SimHit, 't' | 'characterKey' | 'onField'>)
        return { frames: s.frames }
      },
    }
  }

  const ELEMENTS: Partial<Record<CharacterKey, HitElement>> = {
    Fischl: 'electro',
    Bennett: 'pyro',
  }

  function play(
    text: string,
    kits: Partial<Record<CharacterKey, KitModel>>,
    gear: Partial<Record<CharacterKey, SimGear>>,
    repeats = 1
  ) {
    const members = Object.keys(kits) as CharacterKey[]
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: Object.fromEntries(
        members.map((m) => [m, ELEMENTS[m] ?? 'electro'])
      ),
      repeats,
      keep: 'all',
      kits,
      reactions: { onHit() {} },
      gear,
    })
  }

  const windowsOf = (
    sim: SimulationResult,
    path: string,
    owner: CharacterKey = 'Fischl'
  ) =>
    sim.buffWindows
      .filter(
        (w) =>
          w.owner === owner &&
          w.path.join('.') === path &&
          w.end > w.start &&
          // (a timed buff's off state is a window of '')
          w.value !== ''
      )
      .sort((a, b) => a.start - b.start)
      .map(({ value, start, end }) => ({ value, start, end }))

  const isDeclared = (
    sim: SimulationResult,
    path: string,
    owner: CharacterKey = 'Fischl'
  ) =>
    sim.buffWindows.some(
      (w) => w.owner === owner && w.path.join('.') === path && w.end === w.start
    )

  function buildFischl(
    weapon: string,
    {
      gobletMain = 'atk_',
      conditional,
      extraMembers = [],
    }: {
      gobletMain?: 'physical_dmg_' | 'electro_dmg_' | 'atk_'
      conditional?: Record<string, Record<string, string>>
      extraMembers?: CharacterKey[]
    } = {}
  ) {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    const loadoutData: LoadoutDatum[] = []
    const add = (
      characterKey: CharacterKey,
      wKey: string,
      cond?: Record<string, Record<string, string>>
    ) => {
      db.chars.set(characterKey, {
        key: characterKey,
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 9, skill: 9, burst: 9 },
      })
      const teamCharId = db.teamChars.new(characterKey, {
        conditional: cond as never,
      })
      const buildTcId = db.buildTcs.new({
        characterKey,
        character: {
          level: 90,
          ascension: 6,
          constellation: 0,
          talent: { auto: 9, skill: 9, burst: 9 },
        },
        weapon: { key: wKey, level: 90, ascension: 6, refinement: 1 },
        artifact: {
          slots: {
            flower: { level: 20, rarity: 5, statKey: 'hp' },
            plume: { level: 20, rarity: 5, statKey: 'atk' },
            sands: { level: 20, rarity: 5, statKey: 'atk_' },
            goblet: { level: 20, rarity: 5, statKey: gobletMain },
            circlet: { level: 20, rarity: 5, statKey: 'critRate_' },
          },
          substats: { type: 'max', stats: {}, rarity: 5 },
          sets: {},
        },
      } as never)
      loadoutData.push({
        teamCharId,
        buildType: 'tc',
        buildTcId,
      } as LoadoutDatum)
    }
    add('Fischl', weapon, conditional)
    for (const m of extraMembers) add(m, 'FavoniusLance')
    const teamId = db.teams.new({ loadoutData } as never)
    return { db, teamId }
  }

  describe('Elegy for the End', () => {
    it('grants 12 s Farewell Song after 4 Skill/Burst hits (0.2 s ICD, on/off-field) with a 20 s lockout', () => {
      // Skill at t=0: hits at 10, 15 (blocked by 12f ICD), 30, 50, 70 -> 4th sigil at t=70.
      // Swaps to Bennett at t=90; Skill hits at 200 (during 20s lockout) and 1300 (after lockout):
      // 1300..1360 re-accumulates 4 sigils while off-field and triggers a 2nd window at 1360.
      const sim = play(
        'Fischl E Bennett N1 W25',
        {
          Fischl: makeKit('Fischl', 'electro', {
            skill: {
              hits: [
                { at: 10, label: 's1' },
                { at: 15, label: 's-icd' },
                { at: 30, label: 's2' },
                { at: 50, label: 's3' },
                { at: 70, label: 's4' },
                { at: 200, label: 's-locked' },
                { at: 1300, label: 's5' },
                { at: 1320, label: 's6' },
                { at: 1340, label: 's7' },
                { at: 1360, label: 's8' },
              ],
              frames: 90,
            },
          }),
          Bennett: makeKit('Bennett', 'pyro', {
            normal: { hits: [{ at: 10, label: 'bennett-n1' }], frames: 30 },
          }),
        },
        { Fischl: { weapon: 'ElegyForTheEnd', refinement: 1 } }
      )
      expect(isDeclared(sim, 'ElegyForTheEnd.ThePartingRefrain')).toBe(true)
      expect(windowsOf(sim, 'ElegyForTheEnd.ThePartingRefrain')).toEqual([
        { value: 'on', start: 70, end: 790 },
        { value: 'on', start: 1360, end: 2080 },
      ])
      // Triggering 4th hit is pinned off; teammate hit inside [70, 790) receives the party buff.
      const fischlS4 = rotationAttacks(sim, () => undefined).Fischl!.find(
        (a) => a.description === 's4'
      )
      expect(
        fischlS4?.states?.find((s) => s.path[0] === 'ElegyForTheEnd')?.value ??
          ''
      ).toBe('')
      const bennettN1 = rotationAttacks(sim, () => undefined).Bennett!.find(
        (a) => a.description === 'bennett-n1'
      )
      expect(
        bennettN1?.states?.find((s) => s.path[0] === 'ElegyForTheEnd')?.value
      ).toBe('on')
    })
  })

  describe('Silverdawn', () => {
    it('opens for 6 s after Skill/Burst and extends +3 s per Stellar Glimmer trigger (0.1 s ICD, max 8x)', () => {
      const noExt = play(
        'Fischl E W10',
        {
          Fischl: makeKit('Fischl', 'cryo', {
            skill: { hits: [{ at: 10 }], frames: 30 },
          }),
        },
        { Fischl: { weapon: 'Silverdawn', refinement: 1 } }
      )
      expect(isDeclared(noExt, 'Silverdawn.whiteCrownsBequest')).toBe(true)
      expect(windowsOf(noExt, 'Silverdawn.whiteCrownsBequest')).toEqual([
        { value: 'on', start: 0, end: 360 },
      ])

      // 10 Stellar Glimmer hits at 20, 23 (blocked by 6f ICD), 30, 40, ..., 110 (9 eligible -> capped at 8).
      // 360 + 8 * 180 = 1800.
      const hits: HitSpec[] = [
        { at: 10 },
        { at: 20, path: ['_reaction', 'stellarConduct'], tag: 'other' },
      ]
      hits.push({ at: 23, path: ['_reaction', 'stellarConduct'], tag: 'other' })
      for (let i = 0; i < 8; i++)
        hits.push({
          at: 30 + i * 10,
          tag: 'directStellarSwirl',
          path: ['skill', `ss${i}`],
        })
      const extended = play(
        'Fischl E W40',
        {
          Fischl: makeKit('Fischl', 'cryo', {
            skill: { hits, frames: 30 },
          }),
        },
        { Fischl: { weapon: 'Silverdawn', refinement: 1 } }
      )
      expect(windowsOf(extended, 'Silverdawn.whiteCrownsBequest')).toEqual([
        { value: 'on', start: 0, end: 1800 },
      ])
    })

    it('resets extensions on a new Skill/Burst instance', () => {
      // E at 0 extends once (+180 -> 540); Q at 200 resets to 200+360 = 560.
      const sim = play(
        'Fischl E W3 Q W15',
        {
          Fischl: makeKit('Fischl', 'cryo', {
            skill: {
              hits: [
                { at: 10, path: ['_reaction', 'stellarConduct'], tag: 'other' },
              ],
              frames: 20,
            },
            burst: { hits: [{ at: 10 }], frames: 30 },
          }),
        },
        { Fischl: { weapon: 'Silverdawn', refinement: 1 } }
      )
      expect(windowsOf(sim, 'Silverdawn.whiteCrownsBequest')).toEqual([
        { value: 'on', start: 0, end: 200 },
        { value: 'on', start: 200, end: 560 },
      ])
    })
  })

  describe('Breezeborne Refrain', () => {
    it('opens for 12 s on 3rd Skill/Burst hit (2f ICD) and blocks stack gain while active', () => {
      const sim = play(
        'Fischl E W20',
        {
          Fischl: makeKit('Fischl', 'anemo', {
            skill: {
              hits: [
                { at: 10 },
                { at: 11 }, // blocked by 2f ICD
                { at: 20 },
                { at: 30 }, // 3rd stack -> opens [30, 750)
                { at: 100 }, // locked out during [30, 750)
                { at: 200 }, // locked out
                { at: 750 },
                { at: 760 },
                { at: 770 }, // 3rd stack after expiry -> opens [770, 1490)
              ],
              frames: 30,
            },
          }),
        },
        { Fischl: { weapon: 'BreezeborneRefrain', refinement: 1 } }
      )
      expect(isDeclared(sim, 'BreezeborneRefrain.viper')).toBe(true)
      expect(windowsOf(sim, 'BreezeborneRefrain.viper')).toEqual([
        { value: 'on', start: 30, end: 750 },
        { value: 'on', start: 770, end: 1490 },
      ])
    })
  })

  describe('Covenant of Frost and Snow & Windblume Ode', () => {
    it('opens Covenant of Frost and Snow for 12 s and Windblume Ode for 6 s after Skill', () => {
      const k = makeKit('Fischl', 'electro', {
        skill: { hits: [{ at: 10 }], frames: 30 },
        burst: { hits: [{ at: 10 }], frames: 30 },
      })
      const cov = play(
        'Fischl Q E W15',
        { Fischl: k },
        {
          Fischl: { weapon: 'CovenantOfFrostAndSnow', refinement: 1 },
        }
      )
      expect(isDeclared(cov, 'CovenantOfFrostAndSnow.passive')).toBe(true)
      expect(windowsOf(cov, 'CovenantOfFrostAndSnow.passive')).toEqual([
        { value: 'on', start: 30, end: 750 },
      ])

      const wind = play(
        'Fischl Q E W15',
        { Fischl: k },
        {
          Fischl: { weapon: 'WindblumeOde', refinement: 1 },
        }
      )
      expect(isDeclared(wind, 'WindblumeOde.WindblumeWish')).toBe(true)
      expect(windowsOf(wind, 'WindblumeOde.WindblumeWish')).toEqual([
        { value: 'on', start: 30, end: 390 },
      ])
    })
  })

  describe('Flower-Wreathed Feathers', () => {
    it('stacks on Charged Attack actions (30f ICD, max 6) and clears 10 s after the last', () => {
      const sim = play(
        'Fischl CA CA CA CA CA CA CA W15',
        {
          Fischl: makeKit('Fischl', 'pyro', {
            charged: { hits: [{ at: 40 }], frames: 60 },
          }),
        },
        { Fischl: { weapon: 'FlowerWreathedFeathers', refinement: 1 } }
      )
      expect(isDeclared(sim, 'FlowerWreathedFeathers.passive')).toBe(true)
      expect(windowsOf(sim, 'FlowerWreathedFeathers.passive')).toEqual([
        { value: '1', start: 0, end: 60 },
        { value: '2', start: 60, end: 120 },
        { value: '3', start: 120, end: 180 },
        { value: '4', start: 180, end: 240 },
        { value: '5', start: 240, end: 300 },
        // (the 7th refreshes all 6 for 10 s: the state stays '6' until then)
        { value: '6', start: 300, end: 960 },
      ])
    })
  })

  describe("King's Squire", () => {
    const fischlKit = makeKit('Fischl', 'electro', {
      skill: { hits: [{ at: 10 }], frames: 30 },
      burst: { hits: [{ at: 10 }], frames: 30 },
    })
    const bennettKit = makeKit('Bennett', 'pyro', {
      normal: { hits: [{ at: 10 }], frames: 30 },
    })

    it('opens for 12 s (20 s ICD) and emits Physical proc on expiry when worn', () => {
      const sim = play(
        'Fischl E W15',
        { Fischl: fischlKit },
        { Fischl: { weapon: 'KingsSquire', refinement: 1 } }
      )
      expect(isDeclared(sim, 'KingsSquire.passive')).toBe(true)
      expect(windowsOf(sim, 'KingsSquire.passive')).toEqual([
        { value: 'on', start: 0, end: 720 },
      ])
      const procs = sim.hits.filter((h) => h.path[0] === 'weapon:KingsSquire')
      expect(procs).toHaveLength(1)
      expect(procs[0]).toMatchObject({
        t: 721,
        element: 'physical',
        path: ['weapon:KingsSquire', 'dmg'],
      })

      // Candidate-only opens the buff window without emitting a damage proc.
      const cand = play(
        'Fischl E W15',
        { Fischl: fischlKit },
        {
          Fischl: {
            weapon: 'Slingshot',
            candidates: { weapons: ['KingsSquire'] },
          },
        }
      )
      expect(windowsOf(cand, 'KingsSquire.passive')).toEqual([
        { value: 'on', start: 0, end: 720 },
      ])
      expect(
        cand.hits.filter((h) => h.path[0] === 'weapon:KingsSquire')
      ).toHaveLength(0)
    })

    it('closes on swap-out and emits its proc 1 frame after swap, respecting 20 s ICD', () => {
      // E at 0, swap to Bennett at 30+12=42 (Wait: swapFrames=12, swap finishes at 42;
      // actually let's check when onSwap runs: at swap completion or start), Q at 84 blocked by 20s ICD.
      const sim = play(
        'Fischl E Bennett N1 Fischl Q W25',
        { Fischl: fischlKit, Bennett: bennettKit },
        { Fischl: { weapon: 'KingsSquire', refinement: 1 } }
      )
      const wins = windowsOf(sim, 'KingsSquire.passive')
      expect(wins).toHaveLength(1)
      expect(wins[0].start).toBe(0)
      expect(wins[0].end).toBeLessThan(720)
      const procs = sim.hits.filter((h) => h.path[0] === 'weapon:KingsSquire')
      expect(procs).toHaveLength(1)
      expect(procs[0].t).toBe(wins[0].end + 1)
    })

    it('deals Physical DMG (sheet fix: scales with Physical DMG% goblet, not Electro DMG%)', () => {
      const sim = play(
        'Fischl E W15',
        { Fischl: fischlKit },
        { Fischl: { weapon: 'KingsSquire', refinement: 1 } }
      )
      const procAttack = rotationAttacks(sim, () => undefined).Fischl!.find(
        (a) => a.path[0] === 'weapon:KingsSquire'
      )!
      expect(procAttack).toBeDefined()

      const atkGoblet = buildFischl('KingsSquire', { gobletMain: 'atk_' })
      const physGoblet = buildFischl('KingsSquire', {
        gobletMain: 'physical_dmg_',
      })
      const elecGoblet = buildFischl('KingsSquire', {
        gobletMain: 'electro_dmg_',
      })

      // Compare Electro vs Physical goblet (both lack the ATK% goblet, so Phys > Elec proves Physical element).
      const physTotal = evaluateTeamRotation(
        physGoblet.db,
        physGoblet.teamId,
        'F',
        {
          arts: {},
          attacks: { Fischl: [procAttack] },
        }
      )!.total
      const elecTotal = evaluateTeamRotation(
        elecGoblet.db,
        elecGoblet.teamId,
        'F',
        {
          arts: {},
          attacks: { Fischl: [procAttack] },
        }
      )!.total
      const atkTotal = evaluateTeamRotation(
        atkGoblet.db,
        atkGoblet.teamId,
        'F',
        {
          arts: {},
          attacks: { Fischl: [procAttack] },
        }
      )!.total
      expect(physTotal).toBeGreaterThan(elecTotal)
      expect(atkTotal).toBeGreaterThan(0)
    })
  })

  describe('Snare Hook', () => {
    it('opens afterReaction for 12 s on any wielder reaction (on- or off-field)', () => {
      const sim = play(
        'Fischl E Bennett N1 W15',
        {
          Fischl: makeKit('Fischl', 'electro', {
            skill: {
              hits: [
                { at: 10, label: 'before' },
                {
                  at: 10,
                  path: ['_reaction', 'overloaded'],
                  tag: 'other',
                },
                { at: 20, label: 'after' },
                {
                  at: 800,
                  path: ['_reaction', 'overloaded'],
                  tag: 'other',
                },
              ],
              frames: 30,
            },
          }),
          Bennett: makeKit('Bennett', 'pyro', {
            normal: { hits: [{ at: 10 }], frames: 30 },
          }),
        },
        { Fischl: { weapon: 'SnareHook', refinement: 1 } }
      )
      expect(isDeclared(sim, 'SnareHook.afterReaction')).toBe(true)
      expect(windowsOf(sim, 'SnareHook.afterReaction')).toEqual([
        { value: 'on', start: 10, end: 730 },
        { value: 'on', start: 800, end: 1520 },
      ])
      const attacks = rotationAttacks(sim, () => undefined).Fischl!
      expect(
        attacks
          .find((a) => a.description === 'before')
          ?.states?.find((s) => s.path[0] === 'SnareHook')?.value ?? ''
      ).toBe('')
      expect(
        attacks
          .find((a) => a.description === 'after')
          ?.states?.find((s) => s.path[0] === 'SnareHook')?.value
      ).toBe('on')
    })

    it('gates EM on afterReaction conditional, including Ascendant Gleam (sheet fix)', () => {
      const readEm = (build: ReturnType<typeof buildFischl>) => {
        const ui = uiDataForTeam(
          getTeamDataWith(build.db, build.teamId, {}) as never,
          'F',
          'Fischl'
        ).Fischl
        return (
          (
            ui!.target as {
              get: (node: never) => { value: number } | undefined
            }
          ).get({ operation: 'read', path: ['premod', 'eleMas'] } as never)
            ?.value ?? 0
        )
      }

      const hookOff = buildFischl('SnareHook')
      const hookOn = buildFischl('SnareHook', {
        conditional: { SnareHook: { afterReaction: 'on' } },
      })
      const gleamOff = buildFischl('SnareHook', {
        extraMembers: ['Aino', 'Ineffa'],
      })
      const gleamOn = buildFischl('SnareHook', {
        extraMembers: ['Aino', 'Ineffa'],
        conditional: { SnareHook: { afterReaction: 'on' } },
      })

      expect(readEm(hookOff)).toBe(0)
      expect(readEm(hookOn)).toBeCloseTo(60, 6)
      expect(readEm(gleamOff)).toBe(0)
      expect(readEm(gleamOn)).toBeCloseTo(120, 6)

      const ozAggravate = {
        path: ['skill', 'ozDmg'],
        hits: 1,
        hitMode: 'avgHit' as const,
        reaction: 'aggravate' as const,
      }
      const offDmg = evaluateTeamRotation(hookOff.db, hookOff.teamId, 'F', {
        arts: {},
        attacks: { Fischl: [ozAggravate] },
      })!.total
      const onDmg = evaluateTeamRotation(hookOn.db, hookOn.teamId, 'F', {
        arts: {},
        attacks: { Fischl: [ozAggravate] },
      })!.total

      expect(onDmg).toBeGreaterThan(offDmg)
    })
  })
})
