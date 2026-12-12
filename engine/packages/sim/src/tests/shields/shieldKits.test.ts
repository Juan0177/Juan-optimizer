import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import type { SimGear } from '../../types'

/**
 * Shield markers of the real kits (kqmsim's Shields.Add sites): Baizhu, Beidou, Candace, Citlali,
 * Columbina, Dahlia, Danica and Diona
 */
describe('kit shield markers', () => {
  function run(
    text: string,
    members: CharacterKey[],
    constellations: Partial<Record<CharacterKey, number>> = {}
  ) {
    const sim = simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
      constellations,
      repeats: 1,
      keep: 'all',
    })
    /** The nth action of a member: its start frame */
    const start = (who: CharacterKey, nth = 0) =>
      sim.actions.filter((a) => a.characterKey === who)[nth].start
    const markers = sim.hits.filter(
      (h) => h.path[0] === '_marker' && h.path[1] === 'shield'
    )
    // (the first member is the creator)
    for (const h of markers) expect(h.characterKey).toBe(members[0])
    /** [frame, duration, target, kind] of each shield marker */
    const shields = markers
      .map((h) => [h.t, +h.path[2], h.path[3], h.path[4]])
      .sort((a, b) => +a[0] - +b[0])
    return { sim, start, shields }
  }

  it('Baizhu: a Seamless Shield at 81 frames, refreshed 5 times 146 apart (152 frames each); C6 on Gossamer Sprite hits', () => {
    const { start, shields } = run('Baizhu Q W14', ['Baizhu'])
    const q = start('Baizhu')
    expect(shields).toEqual(
      [81, 223, 369, 515, 661, 807].map((d) => [q + d, 152, '', ''])
    )
    // (C6: the skill's first hit, then the C2 Splice it starts, 13 frames later, each make one)
    const c6 = run('Baizhu E W1', ['Baizhu'], { Baizhu: 6 })
    const e = c6.start('Baizhu')
    expect(c6.shields).toEqual([
      [e + 13, 152, '', ''],
      [e + 26, 152, '', ''],
    ])
  })

  it("Beidou: Tidecaller's shield on her until the hitmark; C1 a 15 s party shield at the burst", () => {
    const { start, shields } = run('Beidou E Q W1', ['Beidou'], { Beidou: 1 })
    expect(shields).toEqual([
      [start('Beidou'), 23, 'Beidou', 'BeidouThunderShield'],
      [start('Beidou', 1), 900, '', 'BeidouC1'],
    ])
    // (the hold lasts until its later hitmark; no C1 shield at C0)
    const hold = run('Beidou hE Q W1', ['Beidou'])
    expect(hold.shields).toEqual([
      [hold.start('Beidou'), 96 + 23, 'Beidou', 'BeidouThunderShield'],
    ])
  })

  it("Candace: Heron's Sanctum's shield on her until the skill hits (tap 16, hold 91)", () => {
    const tap = run('Candace E W1', ['Candace'])
    expect(tap.shields).toEqual([[tap.start('Candace'), 16, 'Candace', '']])
    const hold = run('Candace hE W1', ['Candace'])
    expect(hold.shields).toEqual([[hold.start('Candace'), 91, 'Candace', '']])
  })

  it('Citlali: the Opal Shield, a 20 s party shield 37 frames into the skill', () => {
    const { start, shields } = run('Citlali E W2', ['Citlali'])
    expect(shields).toEqual([[start('Citlali') + 37, 1200, '', '']])
  })

  it('Columbina: C1 a Lunar-Crystallize Gravity Interference gives her the 8 s Rainsea Shield', () => {
    const members: CharacterKey[] = ['Columbina', 'Zibai', 'Ningguang']
    // (C1's cast-time Gravity Interference, 21 frames in: Lunar-Crystallize in a Geo team)
    const { start, shields } = run('Columbina E W2', members, { Columbina: 1 })
    expect(shields).toEqual([[start('Columbina') + 21, 480, '', '']])
    expect(run('Columbina E W2', members).shields).toEqual([])
    expect(
      run('Columbina E W2', ['Columbina', 'Zhongli', 'Ningguang'], {
        Columbina: 1,
      }).shields
    ).toEqual([])
    // (a Lunar-Charged one gives none)
    expect(
      run('Columbina E W2', ['Columbina', 'Ineffa', 'Beidou'], {
        Columbina: 1,
      }).shields
    ).toEqual([])
  })

  it('Dahlia: a party shield 31 frames into the burst until Favonian Favor ends (+1 frame; +3 s at C4)', () => {
    const { start, shields } = run('Dahlia Q W2', ['Dahlia'])
    expect(shields).toEqual([[start('Dahlia') + 31, 721, '', '']])
    const c4 = run('Dahlia Q W2', ['Dahlia'], { Dahlia: 4 })
    expect(c4.shields).toEqual([[c4.start('Dahlia') + 31, 901, '', '']])
  })

  it("Danica: the Entry Skill's Defense Maid gives a 25 s party shield", () => {
    const { sim, shields } = run('Danica E N4 -> Kaeya E -> Danica N1 W1', [
      'Danica',
      'Kaeya',
    ])
    const entry = sim.swaps!.filter((s) => s.to === 'Danica')[0]
    expect(shields).toEqual([[entry.start + entry.frames, 1500, '', '']])
  })

  it("Diona: each paw that hits adds a paw's duration (2.4 s at level 10) to the Icy Paws shield", () => {
    const tap = run('Diona E W1', ['Diona'])
    const e = tap.start('Diona')
    // (the second paw: the first's 144 frames plus its own, from a frame later)
    expect(tap.shields).toEqual([
      [e + 10, 144, '', ''],
      [e + 11, 287, '', ''],
    ])
    const hold = run('Diona hE W1', ['Diona'])
    const h = hold.start('Diona')
    expect(hold.shields).toEqual(
      [0, 1, 2, 3, 4].map((i) => [h + 34 + i, (i + 1) * 144 - i, '', ''])
    )
  })
})

/**
 * The shield markers of the real kits (Ineffa, Kaeya, Kirara, Lan Yan, Layla, Nicole, Noelle,
 * Sigewinne), at kqmsim's Shields.Add frames and durations
 */
describe('shield markers (kqmsim Shields.Add)', () => {
  const run = (
    text: string,
    members: CharacterKey[],
    constellations: Partial<Record<CharacterKey, number>> = {},
    gear: Partial<Record<CharacterKey, SimGear>> = {}
  ) => {
    const sim = simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(
        members.map((m) => [m, kitModels[m]!.element])
      ) as never,
      constellations,
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {}, absorbAt: () => undefined },
      gear,
    })
    /** The nth action of `who` whose text is `text` */
    const start = (who: CharacterKey, text: string, nth = 0) =>
      sim.actions.filter((a) => a.characterKey === who && a.text === text)[nth]
        .start
    /** Each shield marker: [frame, duration, target, kind] */
    const shields = sim.hits
      .filter((h) => h.path[0] === '_marker' && h.path[1] === 'shield')
      .map((h) => [h.t, +h.path[2], h.path[3], h.path[4]])
    return { sim, start, shields }
  }

  it('Nicole: a 20 s party shield 8 frames into each skill', () => {
    const { start, shields } = run('Nicole E N3 N3 N3 N3 N3 N3 E W1', [
      'Nicole',
    ])
    const e1 = start('Nicole', 'E')
    const e2 = start('Nicole', 'E', 1)
    expect(shields).toEqual([
      [e1 + 8, 1200, '', ''],
      [e2 + 8, 1200, '', ''],
    ])
    // the burst makes none
    expect(run('Nicole Q W1', ['Nicole']).shields).toEqual([])
    // Angelos Heptades: Pathfinder's Light from the shield, 20 s
    const angelos = run(
      'Nicole E W1',
      ['Nicole'],
      {},
      {
        Nicole: { weapon: 'AngelosHeptades', refinement: 1 },
      }
    )
    const at = angelos.start('Nicole', 'E') + 8
    expect(
      angelos.sim.buffWindows
        .filter(
          (w) =>
            w.path.join('.') === 'AngelosHeptades.shield' &&
            !!w.value &&
            w.end > w.start
        )
        .map((w) => [w.start, w.end])
    ).toEqual([[at, at + 1200]])
  })

  it('Ineffa: the skill at 4 frames; C2 also the burst at 37 (20 s, party)', () => {
    const text = 'Ineffa E Q W1'
    const c0 = run(text, ['Ineffa'])
    expect(c0.shields).toEqual([[c0.start('Ineffa', 'E') + 4, 1200, '', '']])
    const c2 = run(text, ['Ineffa'], { Ineffa: 2 })
    expect(c2.shields).toEqual([
      [c2.start('Ineffa', 'E') + 4, 1200, '', ''],
      [c2.start('Ineffa', 'Q') + 37, 1200, '', ''],
    ])
  })

  it("Fractured Halo: ATK for 20 s from its wielder's Skill on the field; the wielder's shield then starts Electrifying Edict for 20 s", () => {
    const halo = { weapon: 'FracturedHalo', refinement: 1 }
    const windows = ({ sim }: ReturnType<typeof run>, path: string) =>
      sim.buffWindows
        .filter(
          (w) => w.path.join('.') === path && !!w.value && w.end > w.start
        )
        .map((w) => [w.owner, w.start, w.end])
    const apart = run(
      'Ineffa E W22 Ineffa E W1',
      ['Ineffa'],
      {},
      { Ineffa: halo }
    )
    const [a1, a2] = [apart.start('Ineffa', 'E'), apart.start('Ineffa', 'E', 1)]
    expect(windows(apart, 'FracturedHalo.afterSkillBurst')).toEqual([
      ['Ineffa', a1, a1 + 1200],
      ['Ineffa', a2, a2 + 1200],
    ])
    // (her shield 4 frames into the skill, the ATK up)
    expect(windows(apart, 'FracturedHalo.afterShield')).toEqual([
      ['Ineffa', a1 + 4, a1 + 1204],
      ['Ineffa', a2 + 4, a2 + 1204],
    ])
    // a new shield while it is up refreshes it
    const close = run(
      'Ineffa E W17 Ineffa E W1',
      ['Ineffa'],
      {},
      { Ineffa: halo }
    )
    const [c1, c2] = [close.start('Ineffa', 'E'), close.start('Ineffa', 'E', 1)]
    expect(windows(close, 'FracturedHalo.afterShield')).toEqual([
      ['Ineffa', c1 + 4, c2 + 1204],
    ])
    // another member's shield starts none, the wielder's ATK up or not
    const other = run(
      'Flins E -> Ineffa E W1',
      ['Ineffa', 'Flins'],
      {},
      { Flins: halo }
    )
    const f = other.start('Flins', 'E')
    expect(windows(other, 'FracturedHalo.afterSkillBurst')).toEqual([
      ['Flins', f, f + 1200],
    ])
    expect(windows(other, 'FracturedHalo.afterShield')).toEqual([])
  })

  it('Kaeya: none (C4 needs his HP below 20%)', () => {
    expect(run('Kaeya E Q W1', ['Kaeya'], { Kaeya: 6 }).shields).toEqual([])
  })

  it('Kirara: 12 s party shields, 15 frames in; the hold adds A1 at its end', () => {
    const tap = run('Kirara E W1', ['Kirara'])
    expect(tap.shields).toEqual([[tap.start('Kirara', 'E') + 15, 720, '', '']])
    const hold = run('Kirara hE W1', ['Kirara'])
    const at = hold.start('Kirara', 'hE')
    expect(hold.shields).toEqual([
      [at + 15, 720, '', ''],
      [at + 600 + 15, 720, '', ''],
    ])
  })

  it("Lan Yan: 12.5 s, 18 frames in; C2 restores it on the active member's normal hits", () => {
    const c0 = run('LanYan E W1', ['LanYan'])
    expect(c0.shields).toEqual([[c0.start('LanYan', 'E') + 18, 750, '', '']])
    const { sim, start, shields } = run(
      'LanYan E -> Bennett N1 N1 N1 N1 N1 N1 N1 N1',
      ['LanYan', 'Bennett'],
      { LanYan: 2 }
    )
    const made = start('LanYan', 'E') + 18
    const until = made + 750
    // (Bennett's hits once per 2 s: the same expiry)
    const normals = sim.hits.filter(
      (h) => h.characterKey === 'Bennett' && h.tag === 'normal'
    )
    const restored: number[] = []
    for (const h of normals)
      if (
        h.t < until &&
        (restored.length === 0 || h.t > restored.at(-1)! + 120)
      )
        restored.push(h.t)
    expect(restored.length).toBeGreaterThan(1)
    expect(shields).toEqual([
      [made, 750, '', ''],
      ...restored.map((t) => [t, until - t, '', '']),
    ])
  })

  it('Layla: a 12 s party shield 19 frames into the skill', () => {
    const { start, shields } = run('Layla E W1', ['Layla'])
    expect(shields).toEqual([[start('Layla', 'E') + 19, 720, '', '']])
  })

  it('Noelle: a 12 s party shield at the skill cast (NoelleSkill)', () => {
    const { start, shields } = run('Noelle E W1', ['Noelle'])
    expect(shields).toEqual([[start('Noelle', 'E'), 720, '', 'NoelleSkill']])
  })

  it('Sigewinne C2: a shield on her for her skill and burst animations', () => {
    const text = 'Sigewinne E W1 Q W1'
    expect(run(text, ['Sigewinne']).shields).toEqual([])
    const { start, shields } = run(text, ['Sigewinne'], { Sigewinne: 2 })
    // (until the frame after the animation: 41 frames, the burst's 99 + 142)
    expect(shields).toEqual([
      [start('Sigewinne', 'E'), 43, 'Sigewinne', ''],
      [start('Sigewinne', 'Q'), 243, 'Sigewinne', ''],
    ])
  })
})

/**
 * Shield markers of the real kits (Thoma, Traveler Hydro, Valeriy, Xinyan, Yanfei, Yun Jin,
 * Zhongli): each Shields.Add of kqmsim, at its frame and with its duration
 */
describe('kit shield markers (kqmsim Shields.Add)', () => {
  /** Plays `text` once with `who` (at `cons`) and Xingqiu; its shield markers, from its first action */
  function shields(who: CharacterKey, cons: number, text: string) {
    const members: CharacterKey[] = [who, 'Xingqiu']
    const sim = simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations: { [who]: cons },
      repeats: 1,
      keep: 'all',
    })
    const start = sim.actions.find((a) => a.characterKey === who)!.start
    const markers = sim.hits
      .filter((h) => h.path[0] === '_marker' && h.path[1] === 'shield')
      .map((h) => ({
        t: h.t - start,
        by: h.characterKey,
        frames: +h.path[2],
        target: h.path[3],
        kind: h.path[4],
      }))
    const at = (label: string) =>
      sim.hits.filter((h) => h.label === label).map((h) => h.t - start)
    return { markers, at }
  }
  const party = (by: CharacterKey, t: number, frames: number) => ({
    t,
    by,
    frames,
    target: '',
    kind: '',
  })

  it('Thoma: the Blazing Barrier 10 frames into his Skill, and a frame after each Fiery Collapse', () => {
    expect(shields('Thoma', 0, 'Thoma E W1').markers).toEqual([
      party('Thoma', 10, 480),
    ])
    const { markers, at } = shields('Thoma', 0, 'Thoma Q N4 W1')
    const collapses = at('Fiery Collapse')
    expect(collapses.length).toBeGreaterThan(0)
    expect(markers).toEqual(collapses.map((t) => party('Thoma', t + 1, 480)))
  })
  it('Traveler Hydro C4: Aquacrest Aegis on the Traveler from the cast to a frame after the next action', () => {
    expect(shields('TravelerHydro', 4, 'TravelerHydro E N1').markers).toEqual([
      {
        t: 0,
        by: 'TravelerHydro',
        frames: 44,
        target: 'TravelerHydro',
        kind: '',
      },
    ])
    // (the hold: 22 Dewdrops, its swap at 89 + 315 frames)
    expect(
      shields('TravelerHydro', 4, 'TravelerHydro hE -> Xingqiu N1').markers
    ).toEqual([
      {
        t: 0,
        by: 'TravelerHydro',
        frames: 405,
        target: 'TravelerHydro',
        kind: '',
      },
    ])
    expect(shields('TravelerHydro', 3, 'TravelerHydro E N1').markers).toEqual(
      []
    )
  })
  it('Valeriy: the party shield 29 frames into his Skill (kqmsim skillGainShield), for 18 s', () => {
    expect(shields('Valeriy', 0, 'Valeriy E W1').markers).toEqual([
      party('Valeriy', 29, 1080),
    ])
  })
  it("Xinyan: the shield 28 frames into her Skill (her clock, after its 9-frame hitlag), C2's Rave 43 into her Burst", () => {
    expect(shields('Xinyan', 0, 'Xinyan E W1').markers).toEqual([
      party('Xinyan', 37, 720),
    ])
    // (after the initial hit's 4-frame defense halt; a Skill while the Rave is up makes none)
    expect(shields('Xinyan', 2, 'Xinyan Q W1 E W1').markers).toEqual([
      party('Xinyan', 47, 720),
    ])
    expect(shields('Xinyan', 1, 'Xinyan Q W1').markers).toEqual([])
  })
  it('Yanfei C4: a party shield at the Burst cast, for 15 s', () => {
    expect(shields('Yanfei', 4, 'Yanfei Q W1').markers).toEqual([
      party('Yanfei', 0, 900),
    ])
    expect(shields('Yanfei', 3, 'Yanfei Q W1').markers).toEqual([])
  })
  it('Yun Jin: a shield on herself from the cast until the hit', () => {
    const self = (frames: number) => ({
      t: 0,
      by: 'YunJin',
      frames,
      target: 'YunJin',
      kind: '',
    })
    expect(shields('YunJin', 0, 'YunJin E W1').markers).toEqual([self(13)])
    expect(shields('YunJin', 0, 'YunJin hE W1').markers).toEqual([self(50)])
  })
  it('Zhongli: the Jade Shield 48 frames into the hold, and at a C2 Burst’s Planet Befall hit (game files’ GeoOrder_End; kqmsim at the cast)', () => {
    expect(shields('Zhongli', 0, 'Zhongli hE W1').markers).toEqual([
      party('Zhongli', 48, 1200),
    ])
    expect(shields('Zhongli', 1, 'Zhongli E W1 Q W1').markers).toEqual([])
    expect(shields('Zhongli', 2, 'Zhongli Q W1').markers).toEqual([
      party('Zhongli', 101, 1200),
    ])
  })
})
