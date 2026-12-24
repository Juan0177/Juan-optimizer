/**
 * Electro characters' kits played by the simulator, one describe per character: frames, hits,
 * states and constellations, each checked against its source (game files, gcsim or kqmsim).
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { lastRotation } from '../../lastRotation'
import { parseRotation } from '../../parse'
import { actionVariants } from '../../parseActions'
import { rotationAttacks } from '../../rotationAttacks'
import { simulateRotation } from '../../simulate'
import type { KitModel, RotationCalculation, SimHit } from '../../types'
import { type Cons, play } from '../kit'

describe('Clorinde kit', () => {
  function playOnce(text: string) {
    const members: CharacterKey[] = ['Clorinde']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations: { Clorinde: 0 },
      repeats: 1,
      keep: 'all',
    })
  }

  it('runs Night Vigil on her clock: Surging Blade’s hitlag extends it (gcsim’s hitlag status)', () => {
    // E at 0: 6 + 450 frames, and the shot's Surging Blade pauses her for 4 (at 81, in the written
    // wait, which it does not lengthen): until 460
    const inVigil = playOnce('Clorinde E N1 W420f E W1')
    expect(inVigil.actions[2].start).toBe(459)
    expect(inVigil.actions[2].variant?.key).toBe('nightVigil')
    const after = playOnce('Clorinde E N1 W422f E W1')
    expect(after.actions[2].variant?.key).toBeUndefined()
  })
  it('marks Impale the Night’s heal as clearing the whole Bond of Life', () => {
    const sim = playOnce('Clorinde E N3 E W1')
    expect(
      sim.hits
        .filter(
          (h) => h.path[1] === 'bondOfLife' && h.bondChange?.kind === 'loss'
        )
        .map((h) => [h.path[2], h.bondChange?.after])
    ).toEqual([['clear', 0]])
  })
})

describe('Cyno Diona Yae', () => {
  const run = (
    members: CharacterKey[],
    text: string,
    kits: Partial<Record<CharacterKey, KitModel>>,
    constellations: Partial<Record<CharacterKey, number>> = {},
    target?: { radius: number; distance: number }
  ) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(
        members.map((m) => [m, kits[m]?.element ?? 'physical'])
      ) as never,
      constellations,
      repeats: 1,
      keep: 'all',
      kits,
      reactions: { onHit() {} },
      target,
    })

  describe('Cyno Revelation (upstream gcsim)', () => {
    it('enters Pactsworn from Secret Rite; Mortuary Rite waits for its own 180-frame CD', () => {
      const sim = run(['Cyno'], 'Cyno E E N1 W1', { Cyno: kitModels.Cyno })
      const [e1, e2, n1] = sim.actions
      expect(e2.start - e1.start).toBe(197)
      expect(sim.hits.some((h) => h.path.join('.') === 'skill.riteDmg')).toBe(
        true
      )
      // the normal attack after the Rite is a Pactsworn one
      expect(
        sim.hits.find((h) => h.t >= n1.start && h.tag === 'normal')?.path
      ).toEqual(['burst', 'normal_0'])
    })
    it('C1: a Judication gives Normal Attack SPD on its own, no Burst needed (game files)', () => {
      const play = (cons: number) =>
        run(
          ['Cyno'],
          'Cyno E W4 E N4 N1 W1',
          { Cyno: kitModels.Cyno },
          { Cyno: cons }
        )
      const c0 = play(0)
      const c1 = play(1)
      // the second Secret Rite is a Judication (in the Endseer window of the Pactsworn the first one
      // started): its Duststalker Bolts
      expect(c1.hits.some((h) => h.label.startsWith('Duststalker Bolt'))).toBe(
        true
      )
      // (the N1 after the sped-up string starts sooner)
      const next = (sim: typeof c0) => sim.actions[sim.actions.length - 1].start
      expect(next(c1)).toBeLessThan(next(c0))
    })
    it('C1 (Revelation): Together We Rise passes once, to the first member switched in, who keeps it', () => {
      const members: CharacterKey[] = ['Cyno', 'Fischl', 'Bennett']
      const sim = simulateRotation({
        rotation: parseRotation(
          'Cyno Q N2 -> Fischl E -> Bennett E W1',
          members.map((characterKey) => ({ characterKey, name: characterKey }))
        ),
        members,
        elements: { Cyno: 'electro', Fischl: 'electro', Bennett: 'pyro' },
        constellations: { Cyno: 1 },
        repeats: 1,
        keep: 'all',
        // (in a Polestar Field: Stellar-Conduct radiance)
        reactions: { onHit() {}, radianceAt: () => 'conduct' },
      })
      const holders = sim.buffWindows
        .filter((w) => w.path.join('.') === 'Cyno.c1Together' && w.value)
        .map((w) => w.value)
      // Cyno in Pactsworn, then Fischl (switched in first) to its end: never Bennett after her
      expect([...new Set(holders)]).toEqual(['Cyno', 'Fischl'])
    })
  })

  describe('Diona Revelation (Choice Treasures)', () => {
    const probe = (delays: number[]): KitModel => ({
      characterKey: 'Keqing',
      element: 'electro',
      source: 'test',
      act(c) {
        for (const delay of delays)
          c.hit(delay, {
            path: ['_reaction', 'superconduct'],
            tag: 'other',
            element: 'electro',
            label: 'Reaction probe',
          })
        return { frames: 400 }
      },
    })
    const paws = (delays: number[]) => {
      const sim = run(['Diona', 'Keqing'], 'Diona E -> Keqing E W1', {
        Diona: kitModels.Diona,
        Keqing: probe(delays),
      })
      const entry = sim.actions[1].start
      return sim.hits
        .filter((h) => h.label === 'Icy Paw (Revelation)')
        .map((h) => h.t - entry)
    }
    it('fires 3 paws 5-7 frames after a Superconduct, once per 3.5 s (inclusive expiry)', () => {
      expect(paws([0, 100, 210, 211])).toEqual([5, 6, 7, 216, 217, 218])
    })
  })

  describe('Yae Miko', () => {
    // (kqmsim: five 2×2 m boxes 9 frames apart, centred 1.65 m further ahead each; the YaeCharged
    // group deals damage once per 0.5 s)
    it('a Charged Attack hits a target once, from the first of its boxes to reach it', () => {
      const hits = (target?: { radius: number; distance: number }) =>
        run(
          ['YaeMiko'],
          'YaeMiko CA W3',
          { YaeMiko: kitModels.YaeMiko },
          {},
          target
        )
          .hits.filter((h) => h.tag === 'charged')
          .map((h) => h.t)
      // (the default 2 m target at 2.4 m: two boxes reach it, the second does no damage)
      expect(hits()).toEqual([90])
      expect(hits({ radius: 1, distance: 6 })).toEqual([108])
      // (a target so large that the fifth box reaches it after the 0.5 s)
      expect(hits({ radius: 4, distance: 4 })).toEqual([90, 126])
    })
  })
})

describe('Fischl', () => {
  it('runs Fischl’s A4 ICD on the reaction triggerer’s clock, including their hitlag', () => {
    const members: CharacterKey[] = ['Fischl', 'Keqing']
    const probe: KitModel = {
      characterKey: 'Keqing',
      element: 'electro',
      source: 'test',
      act(c) {
        // (gcsim's 0.5 s ICD status is active through its expiry: 31 frames of Keqing's clock)
        for (const delay of [0, 30, 41])
          c.hit(delay, {
            path: ['_reaction', 'electroCharged'],
            tag: 'other',
            element: 'electro',
            label: 'Reaction probe',
          })
        c.hit(10, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: 10,
          label: 'Keqing hitlag',
        })
        return { frames: 100 }
      },
    }
    const sim = simulateRotation({
      rotation: parseRotation(
        'Fischl E -> Keqing E W1',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Fischl: 'electro', Keqing: 'electro' },
      constellations: { Fischl: 6 },
      repeats: 1,
      keep: 'all',
      kits: { Fischl: kitModels.Fischl, Keqing: probe },
      reactions: { onHit() {} },
    })
    const entry = sim.actions[1].start
    expect(
      sim.hits
        .filter((h) => h.label === 'Thundering Retribution (A4)')
        .map((h) => h.t - entry)
    ).toEqual([4, 45])
  })

  it('summons a new Oz only once the Burst’s Oz has left (gcsim ActionReady); recalls it only on cooldown', () => {
    const members: CharacterKey[] = ['Fischl', 'Keqing']
    const play = (text: string) =>
      simulateRotation({
        rotation: parseRotation(
          text,
          members.map((characterKey) => ({ characterKey, name: characterKey }))
        ),
        members,
        elements: { Fischl: 'electro', Keqing: 'electro' },
        constellations: {},
        repeats: 1,
        keep: 'all',
        kits: { Fischl: kitModels.Fischl },
        reactions: { onHit() {} },
      })
    // (Keqing only fills the party: no actions)
    const summons = (sim: ReturnType<typeof play>) =>
      sim.hits.filter((h) => h.label === 'Oz (Summon)').length
    // E, then the Burst 15 s later (its Oz comes 113 frames in and lasts 10 s), then E once the
    // skill is ready (25 s): it waits for the Burst's Oz to leave, then summons (summon hit, 10 s)
    const ready = play('Fischl E W900f Q W630f E W60f')
    expect(summons(ready)).toBe(2)
    const [, q, e] = ready.actions
    expect(e.start - q.start).toBe(113 + 600)
    // E again 5 s after the first (skill on cooldown, Oz out): the recall, no summon hit, no wait
    const recall = play('Fischl E W300f E W60f')
    expect(summons(recall)).toBe(1)
    expect(recall.stalls ?? {}).toEqual({})
  })

  it('spawns a swap-cut Burst’s Oz a frame after the swap, its first tick 63 frames plus the swap later (gcsim)', () => {
    const members: CharacterKey[] = ['Fischl', 'Keqing']
    const sim = simulateRotation({
      rotation: parseRotation(
        'Fischl Q -> Keqing W15',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Fischl: 'electro', Keqing: 'electro' },
      constellations: { Fischl: 6 },
      repeats: 1,
      keep: 'all',
      kits: { Fischl: kitModels.Fischl, Keqing: kitModels.Keqing },
      reactions: { onHit() {} },
    })
    // Q -> swap at 24, 12 frames of swap: Oz at 37, first tick 75 later, each shot 10 frames' travel
    const oz = sim.hits.filter((h) => h.label === 'Oz').map((h) => h.t)
    expect(oz[0]).toBe(122)
    // C6's 12 s: the tick that would come at its expiry does not
    expect(oz).toHaveLength(11)
  })

  it('snapshots Oz’s Electro DMG Bonus with his ATK and CRIT DMG at his spawn (gcsim ozSnapshot)', () => {
    const members: CharacterKey[] = ['Fischl', 'Keqing']
    const sim = simulateRotation({
      rotation: parseRotation(
        'Fischl E W3',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Fischl: 'electro', Keqing: 'electro' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      kits: { Fischl: kitModels.Fischl },
      reactions: { onHit() {} },
    })
    const shot = sim.hits.find((h) => h.label === 'Oz')!
    expect(shot.statSnapshots?.map((s) => [s.stat, s.t])).toEqual([
      ['atk', 18],
      ['critRate_', 18],
      ['critDMG_', 18],
      ['eleMas', 18],
      ['electro_dmg_', 18],
      ['all_dmg_', 18],
      ['skill_dmg_', 18],
    ])
  })
})

describe("Fischl's E[recast]: the Oz out called back, not a new summon", () => {
  const members: CharacterKey[] = ['Fischl', 'Yoimiya']
  const run = (text: string) => {
    const rotation = parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    )
    const sim = simulateRotation({
      rotation,
      members,
      elements: Object.fromEntries(
        members.map((m) => [m, kitModels[m]!.element])
      ) as never,
      constellations: { Fischl: 6 },
      repeats: 1,
      keep: 'all',
    })
    const skill = sim.actions.findLast(
      (a) => a.characterKey === 'Fischl' && !!a.frameKey?.startsWith('skill')
    )
    return { rotation, sim, skill }
  }
  const summons = (sim: ReturnType<typeof run>['sim']) =>
    sim.hits.filter((h) => h.label === 'Oz (Summon)').length

  /**
   * A player report: "Fischl Q -> Yoimiya 3N5 -> Fischl E" waited for the Burst's Oz to leave and
   * summoned a new one, where the player meant E to call that Oz back to her side (gcsim's
   * skill[recast=1], which recalls any Oz out, the Burst's too)
   */

  it('reads E[recast] and gcsim’s E[recast=1], also optional, for Fischl only', () => {
    const fischl = (text: string) =>
      run(`Fischl ${text}`).rotation.steps[0]?.actions[0]
    expect(fischl('E[recast]')).toMatchObject({
      kind: 'skill',
      recast: true,
    })
    expect(fischl('E[recast=1]')).toMatchObject({ recast: true })
    expect(fischl('E[recast]?')).toMatchObject({
      recast: true,
      optional: true,
    })
    const yoimiya = run('Yoimiya E[recast]').rotation
    expect(yoimiya.steps[0]?.actions[0]).not.toHaveProperty('recast')
    expect(yoimiya.warnings.join(' ')).toMatch(
      /only Fischl's Skill recalls a summon/
    )
  })

  it("recalls the Burst's Oz at once; a plain E waits for him to leave, then summons", () => {
    const plain = run('Fischl Q -> Yoimiya N3 -> Fischl E W1')
    const recast = run('Fischl Q -> Yoimiya N3 -> Fischl E[recast] W1')
    expect(recast.skill?.variant?.key).toBe('recast')
    expect(summons(recast.sim)).toBe(0)
    expect(plain.skill?.variant).toBeUndefined()
    expect(summons(plain.sim)).toBe(1)
    // (the Burst's Oz lasts 12 s at C6: the plain E starts once he has left)
    expect(plain.skill!.start - recast.skill!.start).toBeGreaterThan(300)
    expect(plain.sim.notes.join(' ')).toMatch(/E\[recast\] recalls him/)
    expect(recast.sim.notes.join(' ')).not.toMatch(/E\[recast\]/)
  })

  it('a recall after the Burst keeps the Burst’s Oz attacking to his end, no new summon', () => {
    // (the Burst's animation is 148 frames with no Skill cancel; Oz spawns at 113 and stays 12 s at
    // C6; the recall restarts his attack timer, as gcsim's recast does)
    const early = run('Fischl Q E[recast] W14')
    expect(early.skill?.variant?.key).toBe('recast')
    expect(early.skill?.start).toBe(148)
    expect(summons(early.sim)).toBe(0)
    const ticks = early.sim.hits.filter((h) => h.label === 'Oz').map((h) => h.t)
    expect(ticks.length).toBeGreaterThanOrEqual(10)
    expect(Math.min(...ticks)).toBeGreaterThan(148 + 60)
    expect(Math.max(...ticks)).toBeLessThan(113 + 720 + 60)
  })

  it('reads hE[recast] as a held recall', () => {
    expect(
      run('Fischl hE[recast]').rotation.steps[0]?.actions[0]
    ).toMatchObject({ kind: 'skill', hold: true, recast: true })
  })

  it('is written by the player, not a word a rotation search tries', () => {
    expect(actionVariants('Fischl', 6)).not.toContain('E[recast]')
  })

  it('summons when there is no Oz to recall, and says so', () => {
    const { sim, skill } = run('Fischl E[recast] W1')
    expect(skill?.variant).toBeUndefined()
    expect(summons(sim)).toBe(1)
    expect(sim.notes.join(' ')).toMatch(/no Oz out summons him/)
  })

  it('waits for a new summon at most 2 s away, rather than recall an Oz about to leave', () => {
    // (the first summon at 0 is ready again at 1518; the Burst's Oz, out for 12 s, is gone by then)
    const at = (wait: number) =>
      run(
        `Fischl E -> Yoimiya W10 -> Fischl Q -> Yoimiya W${wait}f -> Fischl E W1`
      )
    const base = at(300).skill!.start - 300
    const late = at(1518 - 120 - base)
    expect(late.skill?.start).toBeGreaterThanOrEqual(1518)
    expect(late.skill?.variant).toBeUndefined()
    expect(summons(late.sim)).toBe(2)
    const early = at(1518 - 400 - base)
    expect(early.skill?.start).toBe(1518 - 400)
    expect(early.skill?.variant?.key).toBe('recast')
    expect(summons(early.sim)).toBe(1)
  })

  it('still recalls on its own while the skill is on cooldown (unchanged)', () => {
    const { sim, skill } = run('Fischl E -> Yoimiya N3 -> Fischl E W1')
    expect(skill?.variant?.key).toBe('recast')
    expect(summons(sim)).toBe(1)
  })
})

describe('Flins', () => {
  const run = (text: string, cons: number, members: CharacterKey[]) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Flins: 'electro', Ineffa: 'electro', Fischl: 'electro' },
      constellations: { Flins: cons },
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
    })

  it('C2: the next flame normal hit after Northland Spearstorm adds a Lunar-Charged hit', () => {
    // the string continues at N2 after the spearstorm: any step can trigger it, once
    const sim = run('Flins E N1 E N2 W1', 2, ['Flins'])
    const c2 = sim.hits.filter((h) => h.path.join('.') === 'constellation2.dmg')
    expect(c2).toHaveLength(1)
    const firstAfter = sim.hits.find(
      (h) =>
        h.path[0] === 'skill' &&
        h.path[1].startsWith('na') &&
        h.t > sim.hits.find((x) => x.label === 'Northland Spearstorm')!.t
    )!
    expect(c2[0].t - firstAfter.t).toBe(20)
  })

  it('C2 (Ascendant Gleam): his on-field Electro DMG shreds Electro RES for 7 s', () => {
    const shred = (members: CharacterKey[]) =>
      run('Flins E N2 W1', 2, members).buffWindows.filter(
        (w) => w.path[1] === 'c2AfterElectro'
      )
    expect(shred(['Flins'])).toHaveLength(0)
    const windows = shred(['Flins', 'Ineffa'])
    expect(windows.length).toBeGreaterThan(0)
    expect(windows[0].end - windows[0].start).toBe(420)
  })
})

describe('Iansan', () => {
  const run = (text: string, cons: number) =>
    simulateRotation({
      rotation: parseRotation(text, [
        { characterKey: 'Iansan', name: 'Iansan' },
      ]),
      members: ['Iansan'],
      elements: { Iansan: 'electro' },
      constellations: { Iansan: cons },
      repeats: 1,
      keep: 'all',
    })

  const precise = (sim: ReturnType<typeof run>) =>
    sim.buffWindows.filter(
      (w) => w.path.join('.') === 'Iansan.a1Precise' && w.value === 'on'
    )

  it('gains Precise Movement from the burst only at C2', () => {
    expect(precise(run('Iansan Q W3', 0))).toHaveLength(0)
    const [window] = precise(run('Iansan Q W3', 2))
    expect(window.start).toBe(0)
  })

  it('ends Precise Movement with her Nightsoul’s Blessing', () => {
    const sim = run('Iansan E CA W20', 0)
    const [window] = precise(sim)
    // the Swift Stormflight's hit starts it; the 16 s blessing (or its points) ends it before 15 s
    expect(window.start).toBeGreaterThan(0)
    expect(window.end - window.start).toBeLessThan(15 * 60)
  })

  it('restores the Scale’s points from the active member’s movement, 6 m an action unless written', () => {
    const members = [
      { characterKey: 'Iansan' as const, name: 'Iansan' },
      { characterKey: 'Bennett' as const, name: 'Bennett' },
    ]
    const points = (bennett: string) => {
      const sim = simulateRotation({
        rotation: parseRotation(`Iansan E Q CA -> Bennett ${bennett}`, members),
        members: ['Iansan', 'Bennett'],
        elements: { Iansan: 'electro', Bennett: 'pyro' },
        constellations: {},
        repeats: 1,
        keep: 'all',
      })
      return Number(
        sim.buffWindows
          .filter((w) => w.path.join('.') === 'Iansan.burstNs' && w.value)
          .at(-1)?.value
      )
    }
    // waits don't move; each normal attack is an action that moves 6 m unless written
    expect(points('W8')).toBeLessThan(42)
    expect(points('6[N4]')).toBe(42)
    expect(points('6[N4[movement=0]]')).toBeLessThan(42)
    expect(points('6[N4[movement=0]]')).toBe(points('W8'))
    expect(points('6[N4[movement=3]]')).toBeGreaterThan(points('W8'))
  })

  it('reads [movement=N] after any action', () => {
    const parsed = parseRotation(
      'Bennett N3[movement=4] Q[movement=2]? hE[movement=1.5] D[movement=8] WK[movement=3] W1[movement=2] CA[movement=x]',
      [{ characterKey: 'Bennett', name: 'Bennett' }]
    )
    expect(
      parsed.steps[0].actions.map((a) => [a.kind, a.movement, !!a.optional])
    ).toEqual([
      ['normal', 4, false],
      ['burst', 2, true],
      ['skill', 1.5, false],
      ['dash', 8, false],
      ['wait', 3, false],
      ['wait', undefined, false],
      ['charged', undefined, false],
    ])
    expect(parsed.steps[0].actions[1].text).toBe('Q[movement=2]?')
    expect(parsed.warnings).toEqual([
      'Bennett: "W1[movement=2]": a wait doesn\'t move, a walk does (WK) (played without it)',
      'Bennett: "CA[movement=x]": write the metres it moves, as [movement=6] (played without it)',
    ])
  })
})

describe('Kujou Sara', () => {
  const play = (text: string, cons: number) => {
    const members: CharacterKey[] = ['KujouSara', 'RaidenShogun']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: { KujouSara: cons },
      elements: { KujouSara: 'electro', RaidenShogun: 'electro' },
      repeats: 1,
      keep: 'all',
    })
  }

  it('hits a single enemy with the first two ticks of each Stormcluster only', () => {
    for (const [cons, clusters] of [
      [0, 4],
      [4, 6],
    ] as const) {
      const ticks = play('KujouSara Q W5', cons)
        .hits.filter((h) => h.path.join('.') === 'burst.stormcluster')
        .map((h) => h.t)
      expect(ticks).toEqual([
        ...Array(clusters).fill(100),
        ...Array(clusters).fill(118),
      ])
    }
  })

  it('gives the ATK bonus to the member on the field when it lands, for its 6 s', () => {
    const sim = play('KujouSara Q -> RaidenShogun W8', 0)
    const raiden = sim.buffWindows.filter(
      (w) =>
        w.path.join('.') === 'KujouSara.tenguRecipient' &&
        w.recipient === 'RaidenShogun'
    )
    // the Stormclusters reaching the player land after the swap
    expect(raiden.length).toBeGreaterThan(0)
    expect(
      sim.buffWindows.some(
        (w) =>
          w.path.join('.') === 'KujouSara.tenguRecipient' &&
          w.recipient === 'KujouSara'
      )
    ).toBe(true)
  })

  it('C1: a Tengu Juurai cuts Tengu Stormcall’s cooldown by 1 s, once per 3 s', () => {
    const c0 = play('KujouSara E W2 Q W1 E', 0)
    const c1 = play('KujouSara E W2 Q W1 E', 1)
    const second = (s: typeof c0) =>
      s.actions.filter((a) => a.text === 'E')[1].start
    expect(second(c0) - second(c1)).toBeGreaterThanOrEqual(60)
  })
})

describe('Raiden Shogun', () => {
  const level9 = { auto: 8, skill: 8, burst: 8 }
  const resolveAt = (
    text: string,
    members: CharacterKey[],
    cons: Cons = {}
  ) => {
    const sim = play(text, members, {
      cons,
      talents: Object.fromEntries(members.map((k) => [k, level9])),
    })
    const windows = sim.buffWindows.filter(
      (w) => w.path.join('.') === 'RaidenShogun.burstResolve'
    )
    // (two Bursts with the same Resolve are one window)
    return sim.hits
      .filter((h) => h.path.join('.') === 'burst.dmg')
      .filter((h) => h.characterKey === 'RaidenShogun')
      .map((h) =>
        Number(windows.find((w) => w.start <= h.t && h.t < w.end)?.value)
      )
  }

  it('A1: a teammate’s Skill particles give 2 Resolve, kept to a tenth (Bennett’s Burst 60 × 0.19 = 11.4)', () => {
    expect(
      resolveAt('Bennett E Q -> RaidenShogun Q', ['Bennett', 'RaidenShogun'])
    ).toEqual([13.4])
  })

  it('A1: a teammate’s turret particles count too (Xiangling’s Burst 80 × 0.19 = 15.2, then Guoba’s first)', () => {
    expect(
      resolveAt('Xiangling E Q -> RaidenShogun Q', [
        'Xiangling',
        'RaidenShogun',
      ])
    ).toEqual([17.2])
  })

  it('Resolve at each Musou Shinsetsu is within one A1 proc of kqmsim 47a6bc7d6 (Bennett/Xiangling/Sara C6)', () => {
    const rotation =
      'Bennett E Q -> Xiangling E Q -> KujouSara E CA Q -> RaidenShogun Q N3C N3C E N3C N3C N3C'
    const text = ['RaidenShogun E', ...Array(4).fill(rotation)].join(' -> ')
    const members: CharacterKey[] = [
      'Bennett',
      'Xiangling',
      'KujouSara',
      'RaidenShogun',
    ]
    const at = (raiden: number) =>
      resolveAt(text, members, {
        Bennett: 6,
        Xiangling: 6,
        KujouSara: 6,
        RaidenShogun: raiden,
      })
    const c0 = at(0)
    expect(c0).toHaveLength(4)
    ;[45.8, 53.8, 51.8, 53.8].forEach((kqmsim, i) =>
      expect(Math.abs(c0[i]! - kqmsim)).toBeLessThanOrEqual(2)
    )
    // (C1's ×1.8 and ×1.2 reach the cap from the three Bursts)
    expect(at(2)).toEqual([60, 60, 60, 60])
  })
})

describe('Razor', () => {
  const run = (text: string, hp = 40000, dahliaCons = 6) => {
    const members: CharacterKey[] = ['Razor', 'Dahlia']
    const calculate: RotationCalculation = (_member, path) =>
      path.join('.') === 'total.hp' ? hp : undefined
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: { Razor: 6, Dahlia: dahliaCons },
      elements: { Razor: 'electro', Dahlia: 'hydro' },
      calculate,
      repeats: 1,
      keep: 'all',
    })
  }

  it('applies Razor’s burst speed to normals without requiring Dahlia', () => {
    const sim = run('Razor Q N4 N4 W1')
    expect(sim.actions.filter((a) => a.text === 'N4')[0].frames).toBe(225)
  })

  it('uses Dahlia’s normal-state-only speed after the first normal, including inside grouped strings', () => {
    const sim = run('Dahlia Q -> Razor Q N4 N4 W1')
    const actions = sim.actions.filter((a) => a.text === 'N4')
    // W1 queues at N4's hitmark, before that hit's 13-frame pause.
    expect(actions.map((a) => a.frames)).toEqual([206, 151])
    const first = actions[0].start
    expect(
      sim.hits
        .filter((h) => h.characterKey === 'Razor' && h.tag === 'normal')
        .slice(0, 4)
        .map((h) => h.t - first)
    ).toEqual([25, 60, 89, 155])
  })

  it('scales Dahlia A4 from evaluated HP and adds C6 separately', () => {
    const text = 'Dahlia Q -> Razor Q N4 N4 W1'
    expect(
      run(text, 20000, 0).actions.filter((a) => a.text === 'N4')[0].frames
    ).toBe(216)
    expect(
      run(text, 20000, 6).actions.filter((a) => a.text === 'N4')[0].frames
    ).toBe(206)
    expect(
      run(text, 80000, 6).actions.filter((a) => a.text === 'N4')[0].frames
    ).toBe(206)
  })

  it('expires Dahlia’s speed and Razor’s stance before later unbuffed normals', () => {
    const sim = run('Dahlia Q -> Razor Q W17 N4 N4 W1')
    // (KQM's counts with hitlag: 54 + 43 + 57 + 129 = 283)
    expect(sim.actions.filter((a) => a.text === 'N4')[0].frames).toBe(284)
  })

  it('keeps the C6 discharge cooldown on Razor’s paused character clock', () => {
    const sim = run('Dahlia Q -> Razor E Q N4 N4 N4 N4 W1')
    expect(
      sim.hits.filter((h) => h.label === 'Lupus Fulguris (C6)')
    ).toHaveLength(1)
  })
})

describe('Valeriy tooltip and constellations', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })

  it('a Normal Attack right after his Skill becomes Direct-Fire Mortar', () => {
    const sim = run('Valeriy E N3 W1', ['Valeriy'])
    expect(
      sim.hits.filter((h) => h.path.join('.') === 'charged.mortarDmg')
    ).toHaveLength(1)
    expect(sim.hits.filter((h) => h.tag === 'normal')).toHaveLength(2)
    const later = run('Valeriy E W1 N1 W1', ['Valeriy'])
    expect(
      later.hits.some((h) => h.path.join('.') === 'charged.mortarDmg')
    ).toBe(false)
  })

  it('plays both written Skills and counts the cooldown wait between them', () => {
    const sim = run('Val E E C', ['Valeriy'], { Valeriy: 6 })
    const [first, second] = sim.actions.filter(({ text }) => text === 'E')
    expect(first).toBeDefined()
    expect(second).toBeDefined()
    expect(second.start - first.start).toBeGreaterThanOrEqual(600)
    expect(sim.stalls?.['Valeriy E']).toBeGreaterThan(0)
  })

  it('C2 grants 100 EM for 18 s', () => {
    const sim = run('Valeriy E W20', ['Valeriy'], { Valeriy: 2 })
    const c2 = sim.buffWindows.find(
      (w) => w.path.join('.') === 'Valeriy.c2Skill' && w.value === 'on'
    )!
    expect(c2.end - c2.start).toBe(1080)
  })
})

describe('Varesa', () => {
  const run = (
    text: string,
    cons = 0,
    members: CharacterKey[] = ['Varesa'],
    extra?: Partial<Parameters<typeof simulateRotation>[0]>
  ) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations: { Varesa: cons },
      repeats: 1,
      keep: 'all',
      ...extra,
    })

  const pinned = (hit: SimHit, cond: string) =>
    hit.states?.find((s) => s.path.join('.') === `Varesa.${cond}`)?.value

  describe('Varesa', () => {
    it('turns a normal attack after the Rush into the quick Follow-Up Strike', () => {
      const sim = run('Varesa E N1 W2')
      // the Rush's hit pauses her 4 frames (defense halt): E -> N1 is 22 + 4
      expect(sim.actions[1].start - sim.actions[0].start).toBe(26)
      const hits = sim.hits.filter((h) => h.characterKey === 'Varesa')
      expect(hits.some((h) => /^N\d/.test(h.label))).toBe(false)
      const strike = hits.find((h) => h.label.includes('Follow-Up Strike'))!
      expect(strike.path.join('.')).toBe('charged.dmg')
      expect(strike.t - sim.actions[1].start).toBe(11)
    })

    it('spends Rainbow Crash on the first plunge impact and picks the high plunge after a CA', () => {
      // the Rush's 20 points and the first plunge's 25 fill the gauge: the second is Fiery Passion
      const sim = run('Varesa E N1 P CA P W2')
      const all = sim.hits.filter(
        (h) => h.characterKey === 'Varesa' && h.tag === 'plunge'
      )
      const plunges = all.filter((h) => h.label !== 'Plunge Collision')
      expect(plunges.map((h) => h.path.join('.'))).toEqual([
        'plunging.high',
        'plunging.fphigh',
      ])
      expect(plunges.map((h) => pinned(h, 'a1Rainbow'))).toEqual(['on', ''])
      // (each with its falling hit, as KQM's sims play it: Plunge DMG, no Electro applied)
      const collisions = all.filter((h) => h.label === 'Plunge Collision')
      expect(collisions.map((h) => h.path.join('.'))).toEqual([
        'plunging.dmg',
        'plunging.dmg',
      ])
      expect(collisions.every((h) => !h.applies)).toBe(true)
    })

    it('gives C4’s Diligent Refinement to the next plunge and +100% only to bursts in Fiery Passion or Apex Drive', () => {
      const sim = run('Varesa Q CA P Q W2', 4)
      const hits = sim.hits.filter((h) => h.characterKey === 'Varesa')
      const kick = hits.find((h) => h.label === 'Flying Kick')!
      expect(pinned(kick, 'c4FpApex')).toBe('')
      const plunge = hits.find((h) => h.label === 'Fiery Passion High Plunge')!
      expect(pinned(plunge, 'c4Diligent')).toBe('on')
      const kablam = hits.find((h) => h.label === 'Volcanic Kablam')!
      expect(pinned(kablam, 'c4Diligent')).toBe('')
      expect(pinned(kablam, 'c4FpApex')).toBe('on')
    })
  })

  describe('Varesa: notes that explain her Kablam and her Rush charges (a player report)', () => {
    const notes = (text: string) => run(text).notes.join(' ')
    it('says nothing when the Q after a Fiery Passion plunge is the Kablam', () => {
      const sim = run('Varesa E CA P E CA P Q')
      expect(sim.actions.at(-1)?.variant?.label).toBe('Volcanic Kablam')
      expect(sim.notes.join(' ')).not.toMatch(/Flying Kick|Rush charge/)
    })
    it('says a Rush after the plunge ended Apex Drive, when the Q is a full Flying Kick', () => {
      const sim = run('Varesa E CA P E CA P E Q')
      expect(sim.actions.at(-1)?.variant).toBeUndefined()
      expect(sim.notes.join(' ')).toContain(
        'a Rush after her Fiery Passion plunge ended Apex Drive'
      )
    })
    it("says Apex Drive's 2.3 s ran out, when the Q comes too late", () => {
      expect(notes('Varesa E CA P E CA P W3 Q')).toContain(
        'Apex Drive lasts 2.3 s'
      )
    })
    it('explains a Q that waits for the Flying Kick, and an E that waits for a charge', () => {
      expect(notes('Varesa Q W1 Q')).toContain(
        "waited for the Flying Kick's 18 s cooldown"
      )
      expect(notes('Varesa E E E')).toContain('waited for a Rush charge')
    })
  })

  describe('Varesa: Rush charge queue, cooldown reduction, and Fiery Passion exit', () => {
    it('uses Cooldowns charge queue so 6 Es spend 3 paid charges (9 s each, 27 s steady state)', () => {
      // Rot 1 starts with 2 full charges: E1 (0.00 s) paid, E2 free, E3 (4.00 s) paid, E4 free,
      // E5 waits 1.00 s until E1's 9 s charge returns at 9.00 s, E6 free.
      const r1 = run('Varesa E CA P E CA P Q E CA P E CA P Q E CA P E CA P Q')
      const r1Es = r1.actions.filter(
        (a) => a.characterKey === 'Varesa' && a.text === 'E'
      )
      expect(r1Es).toHaveLength(6)
      expect(r1Es[4].start - r1Es[0].start).toBe(540)
      expect(r1.stalls?.['Varesa E']).toBe(60)
      expect(r1.warnings).toEqual([])

      // Steady state: 3 paid charges per loop = 27.0 s minimum rotation length
      const steady = lastRotation(
        run(
          'Iansan E Q -> Varesa E CA P E CA P Q E CA P E CA P Q E CA P E CA P Q -> Iansan',
          0,
          ['Varesa', 'Iansan'],
          { repeats: 4, keep: 'last2' }
        )
      )
      expect(steady.frames).toBe(27 * 60)
      expect(steady.warnings).toEqual([])
    })

    it('applies Anemo resonance (-5% CD) to Rush charges without failing or skipping E', () => {
      const sim = run(
        'Varesa E CA P E CA P Q E CA P E CA P Q E CA P E CA P Q',
        0,
        // (a party of 4: Elemental Resonance needs one)
        ['Varesa', 'Xianyun', 'Faruzan', 'Bennett']
      )
      const es = sim.actions.filter(
        (a) => a.characterKey === 'Varesa' && a.text === 'E'
      )
      expect(es).toHaveLength(6)
      // 540 * 0.95 = 513 frames (8.55 s) for charge #1 to return
      expect(es[4].start - es[0].start).toBe(513)
      expect(sim.stalls?.['Varesa E']).toBe(33)
      expect(sim.warnings).toEqual([])
    })

    it('applies 4pc Thundering Fury (-1 s CD) to running Rush charges right from the first paid E', () => {
      const sim = run(
        'Bennett Q -> Varesa E CA P E CA P Q E CA P E CA P Q E CA P E CA P Q',
        0,
        ['Varesa', 'Bennett'],
        {
          gear: { Varesa: { sets: { ThunderingFury: 4 } } },
        }
      )
      const es = sim.actions.filter(
        (a) => a.characterKey === 'Varesa' && a.text === 'E'
      )
      expect(es).toHaveLength(6)
      // Overloaded procs shorten the 9 s charge timer so E5 fires at 8.00 s with zero stall
      expect(es[4].start - es[0].start).toBeLessThan(540)
      expect(sim.stalls?.['Varesa E'] ?? 0).toBe(0)
      expect(sim.warnings).toEqual([])
    })

    it('waits for a Rush charge instead of failing when exitNS ends an unused free Rush before E', () => {
      // E1 (paid), E2 (paid -> 0 charges), Q enters Fiery Passion (freeSkill = true),
      // CA P spends Nightsoul points (exitNS = true, freeSkill still unused),
      // next E exits Fiery Passion first so it must wait for E1's 9 s charge instead of failing.
      const sim = run('Varesa E E Q CA P E')
      const es = sim.actions.filter(
        (a) => a.characterKey === 'Varesa' && a.text === 'E'
      )
      expect(es).toHaveLength(3)
      expect(es[2].start - es[0].start).toBe(540)
      expect(sim.warnings).toEqual([])
    })

    it('exits Fiery Passion on swap-out after a Fiery Passion plunge, but keeps it when points remain', () => {
      // After Fiery Passion plunge (exitNS = true) -> swap out -> Apex Drive expires -> Q is base Flying Kick
      const afterFiery = run(
        'Varesa E CA P E CA P -> Bennett E W3 -> Varesa Q',
        0,
        ['Varesa', 'Bennett']
      )
      const kicks = afterFiery.hits.filter(
        (h) => h.characterKey === 'Varesa' && h.tag === 'burst'
      )
      expect(kicks.map((h) => h.label)).toEqual(['Flying Kick'])

      // After normal plunge filling Nightsoul (exitNS = false) -> swap out -> swap back -> E is free Fiery Passion Rush
      const carried = run('Varesa E CA P -> Bennett E -> Varesa E CA P', 0, [
        'Varesa',
        'Bennett',
      ])
      const carriedEs = carried.actions.filter(
        (a) => a.characterKey === 'Varesa' && a.text === 'E'
      )
      expect(carriedEs.map((a) => a.variant?.key ?? 'base')).toEqual([
        'base',
        'fiery',
      ])
    })
  })
})

describe('Sethos and the Electro Traveler (kqmsim internal/characters)', () => {
  const frames = (sim: ReturnType<typeof play>, path: string) =>
    sim.hits.filter((h) => h.path.join('.') === path).map((h) => h.t)

  it('Sethos: in his Burst, Normal Attacks are Dusk Bolts and aiming is refused, said', () => {
    const bolts = play('Sethos Q N1 N1 N1 W1', ['Sethos'])
    expect(bolts.hits.map((h) => h.path[1])).toEqual([
      'dusk_0',
      'dusk_1',
      'dusk_2',
      'dusk_3',
    ])
    const aimed = play('Sethos Q CA W1', ['Sethos'])
    expect(aimed.hits).toEqual([])
    expect(aimed.warnings).toEqual(['Sethos: cannot aim while in burst'])
    expect(frames(play('Sethos CA W1', ['Sethos']), 'charged.shadow')).toEqual([
      37,
    ])
  })

  it('Traveler (Electro): E hits at 21 f (skill.go), Q at 37 f (burst.go); each Falling Thunder gives the active member 1 Energy', () => {
    expect(
      frames(play('TravelerElectro E W3', ['TravelerElectro']), 'skill.dmg')
    ).toEqual([21])
    const q = play('TravelerElectro Q -> Bennett N1 W1 N1 W1 N1 W1 N1 W5', [
      'TravelerElectro',
      'Bennett',
    ])
    expect(frames(q, 'burst.pressDmg')).toEqual([37])
    expect(frames(q, 'burst.thunderDmg')).toEqual([87, 156, 229, 314])
    expect(frames(q, '_marker.flatEnergy.1.active')).toEqual(
      frames(q, 'burst.thunderDmg')
    )
  })
})

describe('Keqing', () => {
  it('the recast slash has 0.09 s of hitlag (kqmsim skill.go, game files): N1 after E E at 84 - 1, a dash at 58 - 1', () => {
    // (kqmsim's E is at frame 1: E E N1 at 1, 36, 84; E E D N1 at 1, 36, 58, 78)
    expect(
      play('Keqing E E N1', ['Keqing']).actions.map((a) => a.start)
    ).toEqual([0, 35, 83])
    expect(
      play('Keqing E E D N1', ['Keqing']).actions.map((a) => a.start)
    ).toEqual([0, 35, 57, 77])
  })

  it('C6: a stack lasts 8 s of her clock, which her hitlag stops (kqmsim cons.go NewBaseWithHitlag)', () => {
    const sim = play('Keqing E N5 N5 N5 N5 N5', ['Keqing'], { cons: 6 })
    const hitsWith = (stacks: string) =>
      rotationAttacks(sim)
        .Keqing!.filter(
          (a) =>
            a.path[0] === 'normal' &&
            a.states?.find((s) => s.path.join('.') === 'Keqing.c6Stack')
              ?.value === stacks
        )
        .reduce((n, a) => n + a.hits, 0)
    // (the Skill's stack ends at 558, 480 frames of her clock and 3 strings × 26 of hitlag: every
    // hit of the first three strings, the third's N4 and N5 past 480 too, has both stacks)
    expect(hitsWith('2')).toBe(18)
    expect(hitsWith('1')).toBe(11)
  })
})

describe('Keqing Enlightened (7.4 beta text)', () => {
  const starslashes = (sim: ReturnType<typeof play>) =>
    sim.hits.filter((h) => h.label === 'Sublime Starslash').map((h) => h.t)
  const at = (sim: ReturnType<typeof play>, path: string) =>
    sim.hits
      .filter((h) => h.characterKey === 'Keqing' && h.path.join('.') === path)
      .map((h) => h.t)

  it('Accord: the Stiletto applies Thunderbrand; Starward Sword’s final strike spends a Sublime Starslash on it (Skill DMG)', () => {
    const sim = play('Keqing E Q W3', ['Keqing', 'Xianyun'])
    expect(starslashes(sim)).toEqual(at(sim, 'burst.final'))
    const hit = sim.hits.find((h) => h.label === 'Sublime Starslash')!
    expect([hit.tag, hit.element, hit.characterKey]).toEqual([
      'skill',
      'electro',
      'Keqing',
    ])
    // no Profound Yin character: no Accord, no Thunderbrand from the Stiletto
    expect(starslashes(play('Keqing E Q W3', ['Keqing', 'Fischl']))).toEqual([])
  })

  it('Accord: a Charged Attack dispels Thunderbrand for one Sublime Starslash; C1: +15% Electro DMG 10 s from applying it', () => {
    const sim = play('Keqing E N1 CA CA W1', ['Keqing', 'Xianyun'], {
      cons: { Keqing: 1 },
    })
    expect(starslashes(sim)).toEqual([at(sim, 'charged.dmg1')[0]])
    expect(
      sim.buffWindows
        .filter((w) => w.path.join('.') === 'Keqing.c1Thunderbrand')
        .map((w) => [w.start, w.end - w.start])
    ).toEqual([[25, 600]])
  })

  it('C2: the first strike spends a Sublime Starslash too, else applies Thunderbrand (no Accord needed)', () => {
    const withAccord = play('Keqing E Q W3', ['Keqing', 'Xianyun'], {
      cons: { Keqing: 2 },
    })
    expect(starslashes(withAccord)).toEqual([
      ...at(withAccord, 'burst.initial'),
      ...at(withAccord, 'burst.final'),
    ])
    // alone: the first strike applies it, the final strike (Accord) does nothing with it
    expect(
      starslashes(play('Keqing Q W3', ['Keqing', 'Fischl'], { cons: 2 }))
    ).toEqual([])
  })

  it('C4: an off-field member’s hit on a Thunderbranded enemy opens the 10 s window', () => {
    const sim = play(
      'Fischl E -> Keqing E N3 W1',
      ['Fischl', 'Keqing', 'Xianyun'],
      {
        cons: { Keqing: 4 },
      }
    )
    const windows = sim.buffWindows.filter(
      (w) => w.path.join('.') === 'Keqing.c4Thunderbrand'
    )
    expect(windows.length).toBeGreaterThan(0)
    const keqingE = sim.actions.find((a) => a.characterKey === 'Keqing')!.start
    expect(windows[0].start).toBeGreaterThan(keqingE + 25)
    expect(windows[0].end - windows[0].start).toBe(600)
    const oz = sim.hits.filter(
      (h) => h.characterKey === 'Fischl' && h.t === windows[0].start
    )
    expect(oz.length).toBeGreaterThan(0)
  })
})
