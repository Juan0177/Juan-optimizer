/**
 * Anemo characters' kits played by the simulator, one describe per character: frames, hits,
 * states and constellations, each checked against its source (game files, gcsim or kqmsim).
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { Cooldowns } from '../../cooldowns'
import { betaKits } from '../../enlightened'
import { kitModels } from '../../kits'
import { lastRotation } from '../../lastRotation'
import { parseRotation } from '../../parse'
import { rotationAttacks } from '../../rotationAttacks'
import { simulateRotation } from '../../simulate'
import type { FrameData, RotationReactions } from '../../simulationTypes'
import type { HitElement, KitModel } from '../../types'
import { type Cons, hitFrames, hitsOf, play } from '../kit'

describe('Chasca', () => {
  const members: CharacterKey[] = ['Chasca', 'Bennett', 'Furina', 'Ororon']
  const run = (text: string, cons: number) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: {
        Chasca: 'anemo',
        Bennett: 'pyro',
        Furina: 'hydro',
        Ororon: 'electro',
      },
      constellations: { Chasca: cons },
      repeats: 1,
      keep: 'all',
    })

  it('counts her shells as Charged Attack DMG with their own ICD groups', () => {
    const sim = run('Chasca E CA Q W2', 4)
    const shells = sim.hits.filter(
      (h) => h.characterKey === 'Chasca' && h.label.includes('Shadowhunt Shell')
    )
    expect(shells.length).toBeGreaterThan(0)
    expect(shells.every((h) => h.tag === 'charged')).toBe(true)
    expect(
      shells
        .filter((h) => h.label.startsWith('Shining') && !h.label.includes('(C'))
        .every((h) => h.icdGroup === 'ChascaShining')
    ).toBe(true)
    expect(
      sim.hits
        .filter((h) => h.label.includes('Soulseeker Shell ('))
        .every((h) => h.icdGroup === 'ChascaBurst')
    ).toBe(true)
    const c4 = sim.hits.find(
      (h) => h.label === 'Radiant Shadowhunt Shell (C4)'
    )!
    expect(c4.tag).toBe('charged')
  })

  it('gives C6 Fatal Rounds’ CRIT DMG to the next Multitarget Fire’s shells only', () => {
    const sim = run('Chasca E CA CA W2', 6)
    const fatal = (label: string) =>
      sim.hits
        .filter((h) => h.label.includes(label) && !h.label.includes('(C'))
        .map(
          (h) =>
            h.states?.find((s) => s.path.join('.') === 'Chasca.c6FatalRounds')
              ?.value
        )
    // three PHEC elements: the conversion always happens, so the second shot is Fatal Rounds
    const shells = fatal('Shadowhunt Shell')
    expect(shells.slice(0, 6).every((v) => v === '')).toBe(true)
    expect(shells.slice(6, 12).every((v) => v === 'on')).toBe(true)
  })

  it('loads only the written bullets (CA[bullets=4]): 2 Anemo and 2 Shining shells, a shorter charge', () => {
    const sim = run('Chasca E CA[bullets=4] W2', 0)
    const shells = sim.hits.filter(
      (h) => h.characterKey === 'Chasca' && h.label.includes('Shadowhunt Shell')
    )
    expect(shells.filter((h) => h.label.startsWith('Shining'))).toHaveLength(2)
    expect(shells.filter((h) => h.label === 'Shadowhunt Shell')).toHaveLength(2)
    const start = sim.actions.find((a) => a.text === 'CA[bullets=4]')!.start
    // (the 4th bullet loads at 70 frames, no windup after the skill; the shots 4 to 13 later)
    expect(Math.min(...shells.map((h) => h.t)) - start).toBe(70 + 4)
  })

  it('falls when the blessing ends during the charge: the next action waits for the whole aim', () => {
    // the fifth Shadowhunt ends after the blessing's 10 s: Q follows at charge + 60 (gcsim 130)
    const sim = run('Chasca E 4[CA] CA[bullets=4] Q W3', 0)
    const start = (text: string) =>
      sim.actions.find((a) => a.text === text)!.start
    expect(start('Q') - start('CA[bullets=4]')).toBe(130)
  })
})

describe('Faruzan Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  const state = (
    hit: { states?: { path: string[]; value: string }[] },
    path: string
  ) => hit.states?.find((s) => s.path.join('.') === path)?.value ?? ''

  it("Faruzan's A4 adds Hurricane Guard to an Anemo hit at most once every 0.8 s", () => {
    const sim = run('Faruzan Q E CA N4 N4 W1', ['Faruzan'])
    const guarded = sim.hits
      .filter((h) => state(h, 'Faruzan.a4Active') === 'on')
      .map((h) => h.t)
    expect(guarded.length).toBeGreaterThan(1)
    for (let i = 1; i < guarded.length; i++)
      expect(guarded[i] - guarded[i - 1]).toBeGreaterThanOrEqual(49)
  })

  it("Faruzan's Whirlwind Pulses shred only from the spot that reaches the enemy", () => {
    const sim = run('Faruzan Q W14', ['Faruzan'])
    const shreds = sim.buffWindows.filter((w) => w.path[1] === 'burstHit')
    // the burst hit, and every third pulse (1.5 ahead): 43 + 377 and 43 + 737
    expect(shreds.map((w) => w.start).sort((a, b) => a - b)).toEqual([
      54, 420, 780,
    ])
  })

  it('Faruzan A1: the Hurricane Arrow vortex shreds Anemo RES', () => {
    const sim = run('Faruzan E CA W5', ['Faruzan'])
    const vortex = sim.hits.find((h) => h.label === 'Pressurized Collapse')!
    const shred = sim.buffWindows.find((w) => w.path[1] === 'burstHit')!
    expect(shred.start).toBe(vortex.t)
    expect(state(vortex, 'Faruzan.burstHit')).toBe('')
  })

  it('Faruzan particles: Pressurized Collapse drops 2 particles with a shared 5.5 s ICD across Hurricane Arrow and C6', () => {
    // E without CA at C0 produces no Pressurized Collapse and no particle markers
    const noCa = run('Faruzan E Q W3', ['Faruzan'], { Faruzan: 0 })
    expect(
      noCa.hits.filter(
        (h) => h.path.slice(0, 2).join('.') === '_marker.particles'
      )
    ).toHaveLength(0)

    // E CA Q + continuous attacks at C6: Hurricane Arrow collapse + C6 collapses share the 5.5 s (331 f) ICD
    const c6 = run(
      'Faruzan E CA Q -> Xiao E E Q 12[J P]',
      ['Faruzan', 'Xiao'],
      {
        Faruzan: 6,
      }
    )
    const collapses = c6.hits
      .filter(
        (h) =>
          h.characterKey === 'Faruzan' && h.path.join('.') === 'skill.vortexDmg'
      )
      .map((h) => h.t)
    const particles = c6.hits
      .filter(
        (h) =>
          h.characterKey === 'Faruzan' &&
          h.path.slice(0, 2).join('.') === '_marker.particles'
      )
      .map((h) => h.t)
    // Multiple collapses occur every ~3 s, while particles trigger only every >= 5.5 s (331 frames)
    expect(collapses.length).toBeGreaterThan(particles.length)
    expect(particles.length).toBeGreaterThanOrEqual(3)
    expect(particles[0]).toBe(collapses[0])
    for (let i = 1; i < particles.length; i++)
      expect(particles[i] - particles[i - 1]).toBeGreaterThanOrEqual(331)
  })
})

describe('Ifa', () => {
  const members: CharacterKey[] = ['Ifa', 'Bennett']
  const run = (text: string, cons = 0) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Ifa: 'anemo', Bennett: 'pyro' },
      constellations: { Ifa: cons },
      repeats: 1,
      keep: 'all',
    })

  it('cannot swap out during the blessing, then waits for the fall', () => {
    const sim = run('Ifa E N2 -> Bennett E W1')
    const swapIn = sim.actions.find((a) => a.characterKey === 'Bennett')!.start
    // the blessing runs out 598 frames into the E; swaps are locked 37 frames more (+12 swap)
    expect(swapIn).toBe(598 + 37 + 12)
  })

  it('lands no Tonic Shot after the blessing ends, and its Charged Attack is Anemo', () => {
    const sim = run('Ifa E N12 CA W1')
    const shots = sim.hits.filter((h) => h.label === 'Tonic Shot')
    expect(shots.every((h) => h.t < 598)).toBe(true)
    expect(shots.length).toBeLessThan(12)
    const ca = sim.hits.find((h) => h.label === 'Charged Attack')
    if (ca) expect(ca.element).toBe('anemo')
  })

  it('places a Sedation Mark only on an aura', () => {
    expect(run('Ifa Q W2').hits.some((h) => h.label === 'Sedation Mark')).toBe(
      false
    )
    expect(
      run('Bennett E -> Ifa Q W2').hits.some(
        (h) => h.label === 'Sedation Mark' && h.element === 'pyro'
      )
    ).toBe(true)
  })
})

describe('Jahoda', () => {
  const run = (
    text: string,
    extra: Partial<Parameters<typeof simulateRotation>[0]> = {}
  ) => {
    const members: CharacterKey[] = extra.members ?? ['Jahoda', 'Ineffa']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Jahoda: 'anemo', Ineffa: 'electro' },
      constellations: { Jahoda: 6 },
      repeats: 1,
      keep: 'all',
      ...extra,
    })
  }
  it('drains an unfilled flask after the pursuit timeout when there is no enemy aura', () => {
    const sim = run('Jahoda E Q W2', {
      reactions: { onHit() {}, absorbAt: () => undefined },
    })
    expect(sim.actions.find((a) => a.text === 'Q')?.start).toBe(406)
    expect(sim.hits.find((h) => h.label === 'Unfilled Treasure Flask')?.t).toBe(
      368
    )
    expect(sim.hits.some((h) => h.label.includes('Meowball'))).toBe(false)
    expect(sim.hits.some((h) => h.label.includes('Robot'))).toBe(false)
  })
  it('uses actual aura for the flask and each robot, independently of roster priority', () => {
    const sim = run('Jahoda E Q W24', {
      reactions: { onHit() {}, absorbAt: () => 'hydro' },
    })
    expect(sim.actions.find((a) => a.text === 'Q')?.start).toBe(203)
    expect(sim.hits.find((h) => h.label === 'Filled Treasure Flask')?.t).toBe(
      163
    )
    const meows = sim.hits.filter((h) => h.label === 'Meowball')
    expect(meows).toHaveLength(9)
    expect(meows.every((h) => h.element === 'hydro')).toBe(true)
    const robots = sim.hits.filter((h) => h.label.includes('Robot'))
    expect(robots).toHaveLength(17)
    expect(
      robots.every(
        (h) => h.element === 'hydro' && h.icd === 'JahodaBurst_hydro'
      )
    ).toBe(true)
    expect(robots[0].t).toBe(250)
    expect(robots[0].statSnapshots?.[0]).toEqual({
      stat: 'atk',
      path: ['total', 'atk'],
      t: 209,
      onField: 'Jahoda',
    })
    expect(
      sim.hits.filter((h) => h.label === 'Meowball (C1 bounce)')
    ).toHaveLength(4)
    const attacks = rotationAttacks(sim).Jahoda!
    expect(
      attacks
        .filter((a) => a.description === 'Meowball')
        .reduce((n, a) => n + a.hits, 0)
    ).toBe(9)
    expect(
      attacks
        .filter((a) => a.description === 'Meowball (C1 bounce)')
        .reduce((n, a) => n + a.hits, 0)
    ).toBe(4)
  })
  it('retries robot absorption when aura is absent and keeps each robot’s absorbed element', () => {
    const sim = run('Jahoda Q W14', {
      reactions: {
        onHit() {},
        absorbAt: (t) => (t < 100 ? undefined : t < 140 ? 'cryo' : 'electro'),
      },
    })
    const first = new Map<HitElement, number>()
    for (const h of sim.hits.filter((h) => h.label.includes('Robot')))
      if (!first.has(h.element)) first.set(h.element, h.t)
    expect(first.get('cryo')).toBe(175) // third robot: 88 + 46 retry + 41 travel
    expect(first.get('electro')).toBe(185) // first robot: 6 + 3*46 retry + 41 travel
  })
  it('requires Ascendant Gleam for Meowballs, robot damage and C6', () => {
    const sim = run('Jahoda E Q W24', {
      members: ['Jahoda'],
      reactions: { onHit() {}, absorbAt: () => 'hydro' },
    })
    expect(sim.hits.some((h) => /Meowball|Robot/.test(h.label))).toBe(false)
    expect(sim.buffWindows.some((w) => w.path[1] === 'c6FlaskFull')).toBe(false)
  })
  it('lets a second skill drain early without waiting for full pursuit or its cooldown', () => {
    const sim = run('Jahoda E E Q W1', {
      reactions: { onHit() {}, absorbAt: () => 'hydro' },
    })
    expect(sim.actions.map((a) => a.start)).toEqual([0, 42, 84])
    expect(sim.hits.find((h) => h.label === 'Unfilled Treasure Flask')?.t).toBe(
      46
    )
  })
  it('includes Flins’ native hitlag in normal chains and the Manifest Flame character clock', () => {
    const sim = run('Flins E N3 N3 Q W14', {
      members: ['Flins'],
      elements: { Flins: 'electro' },
      constellations: {},
    })
    expect(sim.actions.find((a) => a.text === 'Q')?.start).toBe(19 + 201)
    const hits = sim.hits.filter((h) => h.label.includes('Manifest Flame'))
    expect(hits.map((h) => h.t)).toEqual([30, 49, 75, 108, 117, 157, 215])
  })
})

describe('Jahoda Wait', () => {
  it('starts a wait after Jahoda’s skill at its earliest cancel, holding her next action for the pursuit', () => {
    const members: CharacterKey[] = ['Jahoda']
    const sim = simulateRotation({
      rotation: parseRotation('Jahoda E W1 N1', [
        { characterKey: 'Jahoda', name: 'Jahoda' },
      ]),
      members,
      elements: { Jahoda: 'anemo' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      // no aura: the pursuit runs its full length and drains the unfilled flask at 364
      reactions: { onHit() {}, absorbAt: () => undefined },
    })
    expect(sim.waits?.[0].start).toBe(41)
    const drain = sim.hits.find((h) => h.label === 'Unfilled Treasure Flask')!
    // N1 waits for the drain and its 43-frame cancel (gcsim's pursuit frames)
    expect(sim.actions.find((a) => a.text === 'N1')?.start).toBe(
      drain.t - 4 + 43
    )
  })
})

describe('Jean Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  it('Jean C1 is in the held Gale Blade, which keeps the stats of the cast', () => {
    const sim = run('Jean hE W1', ['Jean'], { Jean: 1 })
    const blade = sim.hits.find((h) => h.label === 'Gale Blade (held)')!
    expect(
      blade.snapshotStates?.some((s) => s.path[1] === 'c1' && s.value === 'on')
    ).toBe(true)
  })

  it('Jean C2: a particle picked up while she is on the field speeds up the party', () => {
    const strings = (cons: number) =>
      run('Jean E W2 N5 W1', ['Jean'], { Jean: cons }).actions.find(
        (a) => a.text === 'N5'
      )!.frames
    expect(strings(2)).toBeLessThan(strings(0))
  })

  it('Jean C2: a teammate’s particles count too, only when they land while she is on the field', () => {
    const c2 = (text: string, frameData?: FrameData) => {
      const sim = play(text, ['Bennett', 'Jean'], {
        cons: { Jean: 2 },
        frameData,
      })
      const press = sim.hits.find(
        (h) => h.characterKey === 'Bennett' && h.path[0] === 'skill'
      )!
      return sim.buffWindows
        .filter((w) => w.path.join('.') === 'Jean.c2')
        .map((w) => w.start - press.t)
    }
    // (Bennett's particles arrive 80 frames after his Skill's hit, gcsim's ParticleDelay)
    expect(c2('Bennett E -> Jean W3')).toEqual([80])
    expect(c2('Bennett E W3 -> Jean W1')).toEqual([])
    // (a time set by hand is only his own; 5 frames after the hit he is still on the field)
    const set = (member: CharacterKey, travel: number) => ({
      [member]: { particles: { travel } },
    })
    expect(c2('Bennett E -> Jean W3', set('Bennett', 130))).toEqual([130])
    expect(c2('Bennett E -> Jean W3', set('Bennett', 5))).toEqual([])
    expect(c2('Bennett E -> Jean W3', set('Jean', 130))).toEqual([80])
  })
})

describe('Freeze application and Kazuha burst timing', () => {
  it('defers an ordinary same-frame aura refill until another queued hit has reacted', () => {
    const after: { label: string; cryo: number }[] = []
    const kit: KitModel = {
      characterKey: 'KaedeharaKazuha',
      element: 'anemo',
      source: 'test',
      act(c) {
        for (const [t, element, label] of [
          [0, 'cryo', 'Initial Cryo'],
          [100, 'cryo', 'Cryo refill'],
          [100, 'anemo', 'Anemo tick'],
        ] as const)
          c.hit(t, {
            path: ['skill', label],
            tag: 'skill',
            element,
            applies: true,
            label,
          })
        return { frames: 120 }
      },
    }
    simulateRotation({
      rotation: parseRotation('Kazuha E', [
        { characterKey: 'KaedeharaKazuha', name: 'Kazuha' },
      ]),
      members: ['KaedeharaKazuha'],
      elements: { KaedeharaKazuha: 'anemo' },
      constellations: {},
      kits: { KaedeharaKazuha: kit },
      repeats: 1,
      keep: 'all',
      auraTrace: (a) =>
        after.push({ label: a.label, cryo: a.after['cryo'] ?? 0 }),
    })
    expect(after.map((a) => a.label)).toEqual([
      'Initial Cryo',
      'Anemo tick',
      'Cryo refill',
    ])
    expect(after[1].cryo).toBeLessThan(7.5)
    expect(after[2].cryo).toBe(20)
  })

  it('does not grant a first Cryo hit its own new aura CRIT bonuses retroactively', () => {
    const kit: KitModel = {
      characterKey: 'KamisatoAyaka',
      element: 'cryo',
      source: 'test',
      act(c) {
        for (const t of [10, 11])
          c.hit(t, {
            path: ['skill', 'press'],
            tag: 'skill',
            element: 'cryo',
            applies: true,
            label: `Cryo ${t}`,
          })
        return { frames: 30 }
      },
    }
    const sim = simulateRotation({
      rotation: parseRotation('Ayaka E', [
        { characterKey: 'KamisatoAyaka', name: 'Ayaka' },
      ]),
      members: ['KamisatoAyaka'],
      elements: { KamisatoAyaka: 'cryo' },
      constellations: {},
      kits: { KamisatoAyaka: kit },
      gear: { KamisatoAyaka: { sets: { BlizzardStrayer: 4 } } },
      repeats: 1,
      keep: 'all',
    })
    const attacks = rotationAttacks(sim, () => 'frozen').KamisatoAyaka!
    const state = (a: (typeof attacks)[number], path: string) =>
      a.states?.find((s) => s.path.join('.') === path)?.value ??
      (a.limits?.some((s) => s.path.join('.') === path && s.hits === 0)
        ? ''
        : undefined)
    expect(attacks.map((a) => state(a, 'BlizzardStrayer.state'))).toEqual([
      '',
      'cryo',
    ])
    expect(attacks.map((a) => state(a, 'resonance.ShatteringIce'))).toEqual([
      '',
      'on',
    ])
  })

  it('starts Kazuha’s world-time burst ticks after slash hitlag', () => {
    const characterKey = 'KaedeharaKazuha' as const
    const sim = simulateRotation({
      rotation: parseRotation('KaedeharaKazuha Q W12', [
        { characterKey, name: characterKey },
      ]),
      members: [characterKey],
      elements: { KaedeharaKazuha: 'anemo' },
      constellations: {},
      repeats: 1,
      keep: 'all',
    })
    // (a wait starts at the burst's earliest cancel, gcsim's CanQueueAfter: swap 90 + 3 hitlag)
    expect(sim.actions[0].frames).toBe(93)
    expect(
      sim.hits.filter((h) => h.label === 'Kazuha Slash (DoT)').map((h) => h.t)
    ).toEqual([143, 260, 377, 494, 611])
  })

  it('applies Cryo from Ayaka’s zero-damage sprint and freezes an existing Hydro aura', () => {
    const members: CharacterKey[] = ['KamisatoAyaka', 'SangonomiyaKokomi']
    const hydro: KitModel = {
      characterKey: 'SangonomiyaKokomi',
      element: 'hydro',
      source: 'test',
      onStart(c) {
        c.hit(0, {
          path: ['_marker', 'application'],
          tag: 'other',
          element: 'hydro',
          applies: true,
          durability: 100,
          label: 'Hydro aura',
        })
      },
      act: () => ({ frames: 1 }),
    }
    const sim = simulateRotation({
      rotation: parseRotation(
        'KamisatoAyaka D E Q W10',
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { KamisatoAyaka: 'cryo', SangonomiyaKokomi: 'hydro' },
      constellations: {},
      kits: {
        KamisatoAyaka: kitModels.KamisatoAyaka,
        SangonomiyaKokomi: hydro,
      },
      repeats: 1,
      keep: 'all',
    })
    expect(
      sim.hits.find((h) => h.path.join('.') === '_reaction.frozen')?.t
    ).toBe(20)
    expect(
      rotationAttacks(sim).KamisatoAyaka!.every(
        (a) => !a.path.includes('_marker')
      )
    ).toBe(true)
    expect(
      sim.hits.find((h) => h.label === 'Kamisato Art: Hyouka')?.snapshotT
    ).toBe(35)
    const burst = sim.actions.find((a) => a.text === 'Q')!
    expect(
      sim.hits.find((h) => h.label === 'Soumetsu (bloom)')?.snapshotT
    ).toBe(burst.start + 104)
  })
})

describe('Lan Yan', () => {
  const run = (
    text: string,
    cons: number,
    reactions: RotationReactions = { onHit() {}, absorbAt: () => undefined }
  ) => {
    const members: CharacterKey[] = ['LanYan']
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { LanYan: 'anemo' },
      constellations: { LanYan: cons },
      repeats: 1,
      keep: 'all',
      reactions,
    })
  }
  const labels = (sim: ReturnType<typeof run>) =>
    sim.hits.filter((h) => !h.path[0].startsWith('_')).map((h) => h.label)

  it('turns a normal attack during the Leap Back into the Feathermoon Rings', () => {
    const sim = run('LanYan E N1 W2', 0)
    expect(labels(sim)).toEqual([
      'Feathermoon Ring',
      'Feathermoon Ring',
      'Feathermoon Ring',
    ])
    // the rings hit 38/62/85 frames after the press at 33, each with a 4-frame defense halt
    const rings = sim.hits.filter((h) => h.label === 'Feathermoon Ring')
    expect(rings.map((h) => h.t)).toEqual([71, 95, 118])
  })

  it('adds the absorbed element (A1) and C1’s extra rings', () => {
    const hydro: RotationReactions = { onHit() {}, absorbAt: () => 'hydro' }
    const c0 = run('LanYan E E W2', 0, hydro)
    expect(
      c0.hits.filter((h) => h.path.join('.') === 'passive1.hydro')
    ).toHaveLength(3)
    const c1 = run('LanYan E E W2', 1, hydro)
    expect(
      c1.hits.filter((h) => h.label.startsWith('Feathermoon Ring (C1)'))
    ).toHaveLength(6)
    // without an aura there is nothing to absorb (and no C1 rings)
    const none = run('LanYan E E W2', 1)
    expect(labels(none)).toHaveLength(3)
  })

  it('has a second charge at C6', () => {
    const c0 = run('LanYan E W2 E', 0)
    const c6 = run('LanYan E W2 E', 6)
    const second = (sim: ReturnType<typeof run>) =>
      sim.actions.filter((a) => a.text === 'E')[1].start
    expect(second(c0)).toBeGreaterThan(900)
    expect(second(c6)).toBeLessThan(200)
  })
})

describe('Lynette constellations', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })

  it('C4: two charges of Enigmatic Feint; the hold is the shortest Pilfering Shadow', () => {
    const c0 = run('Lynette E E W1', ['Lynette'], { Lynette: 0 })
    const c4 = run('Lynette E E W1', ['Lynette'], { Lynette: 4 })
    expect(c4.frames).toBeLessThan(c0.frames - 500)
    const hold = run('Lynette hE W1', ['Lynette'])
    const thrust = hold.hits.find(
      (h) => h.path.join('.') === 'skill.thrustDmg'
    )!
    expect(thrust.t - hold.actions[0].start).toBe(51)
  })
  it('C6: 6 s of Anemo infusion, plunges included', () => {
    const sim = run('Lynette E W1', ['Lynette'], { Lynette: 6 })
    const c6 = sim.buffWindows.find(
      (w) => w.path.join('.') === 'Lynette.c6AfterThrust'
    )!
    expect(c6.end - c6.start).toBe(360)
  })
})

describe('Shikanoin Heizou', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })

  it('a full hold releases with 4 Declension stacks (Conviction) and its 8-frame hitlag', () => {
    const sim = run('ShikanoinHeizou hE W2', ['ShikanoinHeizou'], {
      ShikanoinHeizou: 6,
    })
    const hit = sim.hits.find((h) => h.path.join('.') === 'skill.dmg')!
    expect(hit.states).toContainEqual({
      owner: 'ShikanoinHeizou',
      path: ['ShikanoinHeizou', 'declensionStacks'],
      value: '4',
    })
    expect(sim.actions[0].frames).toBe(180 + 30 + 8)
  })
  it('A1: each Swirl on the field adds a Declension stack, 4 at most', () => {
    const stacks = (text: string, members: CharacterKey[]) =>
      Number(
        run(text, members)
          .hits.find((h) => h.path.join('.') === 'skill.dmg')!
          .states?.find((s) => s.path[1] === 'declensionStacks')?.value ?? 0
      )
    const heizou: CharacterKey = 'ShikanoinHeizou'
    // (no aura to Swirl: none; Bennett's one Pyro application Swirled by N1, then twice by N4)
    expect(stacks('ShikanoinHeizou N4 E W2', [heizou])).toBe(0)
    expect(
      stacks('Bennett E -> ShikanoinHeizou N1 E W2', ['Bennett', heizou])
    ).toBe(1)
    expect(
      stacks('Bennett E -> ShikanoinHeizou N4 E W2', ['Bennett', heizou])
    ).toBe(2)
    // (Pyronado keeps Pyro up: every Normal Attack Swirls, capped at 4)
    expect(
      stacks('Xiangling Q -> ShikanoinHeizou N4 N4 N4 E W2', [
        'Xiangling',
        heizou,
      ])
    ).toBe(4)
  })
})

describe('Anemo Traveler', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })

  it('absorbs Pyro into the hold Palm Vortex and Gust Surge; C6 cuts Anemo and Pyro RES after the first hit', () => {
    const sim = run(
      'Bennett E -> TravelerAnemo hE Q W6',
      ['Bennett', 'TravelerAnemo'],
      {
        TravelerAnemo: 6,
      }
    )
    const absorbed = sim.hits.filter(
      (h) => h.characterKey === 'TravelerAnemo' && h.element === 'pyro'
    )
    expect(absorbed.some((h) => h.path[1] === 'storm_ele_max')).toBe(true)
    const q = sim.hits.filter((h) => h.path.join('.') === 'burst.dmg')
    expect(q).toHaveLength(9)
    const c6 = sim.buffWindows.filter(
      (w) => w.path.join('.') === 'TravelerAnemo.anemoC6Hit'
    )
    expect(c6[0].start).toBe(q[0].t + 1)
    expect(c6.at(-1)!.end).toBe(q[8].t + 600)
  })
  it('Slitting Wind lands after the N5 hit and its hitlag', () => {
    const sim = run('TravelerAnemo N5 W1', ['TravelerAnemo'])
    const n5 = sim.hits.find((h) => h.path.join('.') === 'normal.4')!
    const a1 = sim.hits.find((h) => h.path.join('.') === 'passive1.dmg')!
    expect(a1.t - n5.t).toBe(17)
  })
})

describe('Varka', () => {
  const members: CharacterKey[] = ['Varka', 'Venti', 'Bennett']
  const run = (
    text: string,
    extra: Partial<Parameters<typeof simulateRotation>[0]> = {}
  ) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Varka: 'anemo', Venti: 'anemo', Bennett: 'pyro' },
      constellations: { Varka: 0 },
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
      ...extra,
    })

  it('starts C0 with both special charges recharging, rather than a free special', () => {
    const sim = run('Varka E E W1')
    expect(sim.warnings).toEqual([])
    // 39 + 660 (a party of 3: no Anemo Resonance, which needs 4)
    expect(sim.actions.map((a) => a.start)).toEqual([0, 699])
    expect(
      sim.hits
        .filter((h) => h.label === "Four Winds' Ascension")
        .map((h) => h.t)
    ).toEqual([733, 742])
  })

  it('reduces recharge once per normal damage instance, including both parts of multi-hit steps', () => {
    const sim = run('Varka E N5 E W1')
    expect(sim.actions.map((a) => a.start)).toEqual([0, 58, 291])
    const normals = sim.hits.filter((h) => h.tag === 'normal')
    expect(normals).toHaveLength(9)
    expect(
      sim.hits
        .filter((h) => h.label === "Four Winds' Ascension")
        .map((h) => h.t)
    ).toEqual([325, 334])
  })

  it('uses ordinary converted charged attacks while no special charge is available', () => {
    const sim = run('Varka E C W1')
    expect(
      sim.hits.filter((h) => h.label === 'Sturm und Drang Charged Attack')
    ).toHaveLength(2)
    expect(sim.hits.some((h) => h.label === 'Azure Devour')).toBe(false)
  })

  it('keeps Azure Devour hitmarks on the world clock and pauses its recovery twice', () => {
    const sim = run('Varka E N5 C N1 W1')
    const ca = sim.actions[2].start
    expect(
      sim.hits.filter((h) => h.label === 'Azure Devour').map((h) => h.t - ca)
    ).toEqual([40, 40, 60, 60])
    expect(sim.actions[3].start - ca).toBe(82) // 64f cancel + 18f hitlag
  })

  it('retains waiting recharge durations when restarting the active charge', () => {
    const cds = new Cooldowns(() => 2)
    cds.spend('special', 0, 500)
    cds.spend('special', 0, 400)
    cds.restart('special', 100, 600)
    expect(cds.readyAt('special', 100)).toBe(500)
    cds.spend('special', 500, 700)
    expect(cds.readyAt('special', 500)).toBe(1100)
    cds.reset('special', 600)
    expect(cds.readyAt('special', 600)).toBe(600)
  })

  it('polls A1 on Varka’s character clock and captures that source context on later hits', () => {
    const sim = run('Varka E N5 Q W1')
    const e = sim.hits.find((h) => h.label === 'Windbound Execution')!
    const normal = sim.hits.find((h) => h.label === 'Sturm und Drang N1')!
    expect(e.statSnapshots?.[0].t).toBe(0)
    expect(normal.statSnapshots?.[0].t).toBe(69) // initial E pauses the 60f poll by 9f
    expect(normal.statSnapshots?.[0].path).toEqual([
      'display',
      'passive1',
      'a1Phec_pyro_dmg_',
    ])
    expect(
      rotationAttacks(sim).Varka?.some((a) => a.statSnapshots?.length)
    ).toBe(true)
  })

  it('uses separate Swirl ICDs per teammate, accepts Stellar Swirl and expires A4 on Varka’s clock', () => {
    const pulse = (
      characterKey: 'Venti' | 'Bennett',
      times: number[]
    ): KitModel => ({
      characterKey,
      element: characterKey === 'Venti' ? 'anemo' : 'pyro',
      source: 'test',
      act: () => ({ frames: 1 }),
      onStart(c) {
        for (const t of times)
          c.hit(t, {
            path: [
              '_reaction',
              characterKey === 'Venti' ? 'pyroSwirl' : 'stellarSwirl',
            ],
            tag: 'other',
            element: 'pyro',
            label: 'Swirl probe',
          })
      },
    })
    const sim = run('Varka E W12', {
      kits: {
        Varka: kitModels.Varka,
        Venti: pulse('Venti', [10, 30, 70, 71]),
        Bennett: pulse('Bennett', [30]),
      },
    })
    const stacks = sim.buffWindows.filter(
      (w) => w.owner === 'Varka' && w.path[1] === 'a4Stacks'
    )
    expect(
      stacks.filter((w) => w.value).map((w) => [w.start, w.value])
    ).toEqual([
      [10, '1'],
      [30, '2'],
      [71, '3'],
    ])
    // (a status is still active on its last frame: Venti's 60-frame ICD at 70, A4 at 71 + 480)
    expect(stacks.find((w) => w.value === '3')?.end).toBe(552)
  })
})

describe('Varka Windup', () => {
  const members: CharacterKey[] = ['Varka', 'Bennett']
  const run = (text: string) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Varka: 'anemo', Bennett: 'pyro' },
      constellations: {},
      repeats: 1,
      keep: 'all',
      reactions: { onHit() {} },
    })

  it('gives Varka gcsim’s idle windups once his last animation has ended (5 for a normal, 14 for a charge)', () => {
    const sim = run('Varka N1 W2 N1 W2 C W1')
    const [n1, n2, ca] = sim.actions.map((a) => a.start)
    const hits = sim.hits.filter((h) => !h.path[0].startsWith('_'))
    // N1 (19) and, as the sequence carries over the wait, N2 (18): each 5 frames later
    expect(hits[0].t - n1).toBe(19 + 5)
    expect(hits[1].t - n2).toBe(18 + 5)
    // the charged attack's hits stay at 41; its windup delays only its cancels
    expect(hits[3].t - ca).toBe(41)
    expect(sim.waits![2].start - ca).toBe(41 + 14 + 9)
  })
})

describe('Vesna Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })

  describe('Vesna constellations', () => {
    it('C1: four max-level Windborne Swords, the first one free', () => {
      const sim = run('Vesna E E E Q E E N6 E N6 E W1', ['Vesna'], { Vesna: 1 })
      expect(
        sim.hits.filter(
          (h) => h.label === 'Windborne Sword Lv. 3 Spirit Blade Final'
        )
      ).toHaveLength(4)
      expect(sim.notes.some((n) => n.includes('Waited'))).toBe(false)
    })

    it('C1: the free first Lv. 3 needs no Sword Essence', () => {
      const sim = run('Vesna E E E E W1', ['Vesna'], { Vesna: 1 })
      expect(
        sim.hits.filter(
          (h) => h.label === 'Windborne Sword Lv. 3 Spirit Blade Final'
        )
      ).toHaveLength(1)
      expect(sim.notes.some((n) => n.includes('Waited'))).toBe(false)
    })

    it('C1: the last max-level use’s Spirit Blades still count as in Armed for Action', () => {
      const sim = run('Vesna E E E Q E E N6 E N6 E W1', ['Vesna'], { Vesna: 1 })
      const blades = sim.hits.filter((h) =>
        h.label.startsWith('Windborne Sword Lv. 3 Spirit Blade')
      )
      expect(blades).toHaveLength(20)
      for (const blade of blades.slice(-5))
        expect(
          blade.states?.find((x) => x.path.join('.') === 'Vesna.skillArmed')
            ?.value
        ).toBe('on')
    })

    it('C2: maximum Disciplinary Action on entering Armed for Action', () => {
      const sim = run('Vesna E E W1', ['Vesna'], { Vesna: 2 })
      const blade = sim.hits.find((h) => h.label === 'Windborne Sword Lv. 1')!
      expect(blade).toBeTruthy()
      expect(
        sim.buffWindows.some(
          (w) => w.path.join('.') === 'Vesna.a1Stacks' && w.value === '6'
        )
      ).toBe(true)
    })

    it('C6: leaving the field ends the Transpose window', () => {
      const sim = run(
        'Vesna E E E Q E -> Mona E -> Vesna E W1',
        ['Vesna', 'Mona'],
        {
          Vesna: 6,
        }
      )
      expect(
        sim.hits.some((h) => h.label.startsWith('Windborne Sword: Transpose'))
      ).toBe(false)
    })

    it('C6: a tap after a max-level Windborne Sword unleashes Transpose', () => {
      const sim = run('Vesna E E E Q E N6 W1', ['Vesna'], { Vesna: 6 })
      expect(
        sim.hits.filter((h) =>
          h.label.startsWith('Windborne Sword: Transpose (C6)')
        )
      ).toHaveLength(1)
      const blade = sim.hits.find((h) =>
        h.label.startsWith('Windborne Sword: Transpose Spirit Blade')
      )!
      expect(blade.path.join('.')).toBe('constellation6.swordDmg')
      // the rest of the string still plays: five normals after Transpose
      expect(sim.hits.filter((h) => h.tag === 'normal')).toHaveLength(6)
      expect(sim.warnings).toEqual([])
    })

    it('C6: the tap replaced by Transpose does not start a Normal Attack combo', () => {
      const sim = run('Vesna E E E Q E N1 C W1', ['Vesna'], { Vesna: 6 })
      expect(sim.hits.some((h) => h.tag === 'charged')).toBe(false)
      expect(sim.warnings).toEqual([
        expect.stringContaining("a Charged Attack can't follow"),
      ])

      const withNormal = run('Vesna E E E Q E N2 C W1', ['Vesna'], { Vesna: 6 })
      expect(withNormal.hits.filter((h) => h.tag === 'charged')).toHaveLength(1)
      expect(withNormal.warnings).toEqual([])
    })
  })

  describe('Vesna Lv. 3 Windborne Swords left unused', () => {
    const unused = (notes: string[]) =>
      notes.filter((n) => n.startsWith('Vesna: Armed for Action ended after'))

    it('leaving the field short of Sword Essence for the last Lv. 3', () => {
      const sim = run('Vesna E N1 CA E N1 CA Q E N1 CA E E -> Mona E', [
        'Vesna',
        'Mona',
      ])
      expect(unused(sim.notes)).toEqual([
        'Vesna: Armed for Action ended after 2 of her 3 Lv. 3 Windborne Swords: more Normal or Charged Attacks before her last E give the Sword Essence for another.',
      ])
    })

    it('leaving the field with Sword Essence still unused', () => {
      const sim = run('Vesna E N1 CA E E N1 CA Q N1 CA E -> Mona E', [
        'Vesna',
        'Mona',
      ])
      expect(unused(sim.notes)).toEqual([
        'Vesna: Armed for Action ended after 1 of her 3 Lv. 3 Windborne Swords with 1 Sword Essence unused: another E would cast one.',
      ])
    })

    it('the mode running out of time counts too', () => {
      const sim = run('Vesna E E E Q E W16', ['Vesna'])
      expect(unused(sim.notes)).toEqual([
        'Vesna: Armed for Action ended after 1 of her 3 Lv. 3 Windborne Swords: more Normal or Charged Attacks before her last E give the Sword Essence for another.',
      ])
    })

    it('no note when all three are used, or when no Lv. 3 was reached', () => {
      const full = run(
        'Vesna E N1 CA E N1 CA E E Q N1 CA E N1 CA E -> Mona E',
        ['Vesna', 'Mona']
      )
      expect(
        full.hits.filter(
          (h) => h.label === 'Windborne Sword Lv. 3 Spirit Blade Final'
        )
      ).toHaveLength(3)
      expect(unused(full.notes)).toEqual([])
      expect(
        unused(run('Vesna E N1 CA -> Mona E', ['Vesna', 'Mona']).notes)
      ).toEqual([])
    })
  })

  describe('Vesna Sword Essence on the timeline', () => {
    const essence = (sim: ReturnType<typeof run>) =>
      (sim.resources ?? [])
        .filter((w) => w.owner === 'Vesna' && w.name === 'Sword Essence')
        .map((w) => [+w.value.toFixed(2), w.text ?? ''])

    it('Armed for Action gives 2, Normal and Charged Attacks points, a Windborne Sword spends one, the mode’s end loses them', () => {
      expect(essence(run('Vesna E N1 CA E W16', ['Vesna']))).toEqual([
        [2, ''],
        [2.17, '2 +1/6'],
        [2.5, '2 +3/6'],
        [1.5, '1 +3/6'],
        [0, ''],
      ])
    })

    it('her Burst gives one, kept for her Skill; leaving the field loses them', () => {
      expect(
        essence(run('Vesna Q W1 E W1 -> Mona E', ['Vesna', 'Mona']))
      ).toEqual([
        [0, ''],
        [1, ''],
        [3, ''],
        [0, ''],
      ])
    })

    it('is only shown: no conditional carries it', () => {
      const sim = run('Vesna E N1 CA E W16', ['Vesna'])
      expect(
        sim.buffWindows.some((w) => w.path.includes('Sword Essence'))
      ).toBe(false)
    })
  })
})

describe('Wanderer', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })

  it('a Windfavored burst carries C2 points and the Kuugo multiplier stays on cancelled N3 hits', () => {
    const sim = run('Wanderer E N3 N3 N3 Q W2', ['Wanderer'], { Wanderer: 2 })
    const q = sim.hits.filter((h) => h.path.join('.') === 'burst.dmg')
    expect(q).toHaveLength(5)
    const c2 = q[0].states?.find((s) => s.path[1] === 'c2Points')
    expect(Number(c2?.value)).toBeGreaterThan(0)
    const n3 = sim.hits.filter((h) => h.label === 'Kuugo N3')
    expect(n3.length).toBe(6)
    expect(
      n3.every((h) =>
        h.states?.some((s) => s.path[1] === 'afterSkill' && s.value === 'on')
      )
    ).toBe(true)
  })
  it('the Skill cooldown starts when Windfavored ends', () => {
    const sim = run('Wanderer E W1 E W2 E W1', ['Wanderer'])
    const casts = sim.hits.filter((h) => h.path.join('.') === 'skill.dmg')
    expect(casts).toHaveLength(2)
    // the second press (1 s in) ends it; 6 s of cooldown from there
    expect(casts[1].t - casts[0].t).toBeGreaterThanOrEqual(60 + 360)
  })
  it('a swap waits for Windfavored to end and the fall (no mid-air swap)', () => {
    const held = run('Wanderer E N3 -> Bennett E W1', ['Wanderer', 'Bennett'])
    const ended = run('Wanderer E N3 E -> Bennett E W1', [
      'Wanderer',
      'Bennett',
    ])
    const swapIn = (sim: ReturnType<typeof run>) =>
      sim.actions.find((a) => a.characterKey === 'Bennett')!.start
    // 100 points drain at one per 6 frames: the swap cannot come before ~600 frames
    expect(swapIn(held)).toBeGreaterThan(500)
    // a second cast ends it at once
    expect(swapIn(ended)).toBeLessThan(swapIn(held) - 300)
    expect(held.notes.some((n) => n.includes('before swapping'))).toBe(true)
  })
})

describe('Xianyun constellations', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })

  it('C1: a second White Clouds at Dawn charge; C6: no cooldown within 16 s of the burst', () => {
    const c0 = run('Xianyun E P E P W1', ['Xianyun'], { Xianyun: 0 })
    const c1 = run('Xianyun E P E P W1', ['Xianyun'], { Xianyun: 1 })
    expect(c1.frames).toBeLessThan(c0.frames - 500)
    const c6 = run('Xianyun Q E P E P E P W1', ['Xianyun'], { Xianyun: 6 })
    expect(c6.notes.some((n) => /Waited .* E/.test(n))).toBe(false)
  })
  it('C6: Driftcloud Wave carries the Skyladders used; A1 stacks up to 4', () => {
    const sim = run('Xianyun E E E P W1', ['Xianyun'], { Xianyun: 6 })
    const wave = sim.hits.find((h) => h.path[1] === 'thirdLeapDmg')!
    expect(wave.states).toContainEqual({
      owner: 'Xianyun',
      path: ['Xianyun', 'c6SkyladderUses'],
      value: '3',
    })
    expect(
      sim.buffWindows.find((w) => w.path.join('.') === 'Xianyun.a1Stacks')?.max
    ).toBe(4)
  })
})

describe('Xiao Cons', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  it("Xiao's charges recharge one after another (C1: a third)", () => {
    const starts = (text: string, cons: number) =>
      run(text, ['Xiao'], { Xiao: cons })
        .actions.filter((a) => a.text === 'E')
        .map((a) => a.start)
    const c0 = starts('Xiao E E E W1', 0)
    expect(c0[1]).toBe(24)
    expect(c0[2]).toBe(600)
    const c1 = starts('Xiao E E E E W1', 1)
    expect(c1.slice(0, 3)).toEqual([0, 24, 48])
    expect(c1[3]).toBe(600)
  })

  it("Xiao's burst waits for its cooldown, and ends when he leaves the field", () => {
    const twice = run('Xiao Q Q W1', ['Xiao']).actions.filter(
      (a) => a.text === 'Q'
    )
    expect(twice[1].start - twice[0].start).toBe(1080 + 29)
    const sim = run('Xiao Q W2 -> Faruzan W1', ['Xiao', 'Faruzan'])
    const swapAt =
      sim.actions.find((a) => a.characterKey === 'Faruzan')?.start ?? 0
    const inBurst = sim.buffWindows.filter(
      (w) => w.path[1] === 'inBurst' && w.value === 'inBurst'
    )
    expect(inBurst).toHaveLength(1)
    expect(inBurst[0].end).toBeLessThanOrEqual(swapAt || 200)
  })

  it("Xiao's A4 stacks share one 7 s duration, refreshed by each use", () => {
    const sim = run('Xiao E E W6 E W8', ['Xiao'], { Xiao: 1 })
    const a4 = sim.buffWindows.filter((w) => w.path[1] === 'a4SkillStack')
    expect(a4.map((w) => w.value)).toEqual(['1', '2', '3', ''])
    // the third use (W6 later) refreshes all of them: the stacks end 420 frames after it
    expect(a4[3].start - a4[2].start).toBe(420)
  })
})

describe('Xiao (Enlightened, 7.4 beta game files)', () => {
  const feathered = (sim: ReturnType<typeof play>) =>
    sim.hits.filter((h) => h.path[0] === 'lockedPassive').map((h) => h.t)
  const impacts = (sim: ReturnType<typeof play>) =>
    sim.hits
      .filter((h) => h.characterKey === 'Xiao' && h.path[0] === 'plunging')
      .map((h) => h.t)

  it('Accord: E and Q each give a Feathered Fight stack; an Anemo plunge impact spends one for a 450% hit 18 frames later', () => {
    const sim = play('Xiao E Q J LP J LP J LP W1', ['Xiao', 'Xianyun'])
    const lp = impacts(sim)
    expect(lp).toHaveLength(3)
    expect(feathered(sim)).toEqual(lp.slice(0, 2).map((t) => t + 18))
    const ff = sim.hits.find((h) => h.label === 'Feathered Fight')!
    expect([ff.tag, ff.element]).toEqual(['plunge', 'anemo'])
    // without a Profound Yin character: no Accord, no Feathered Fight
    expect(feathered(play('Xiao E Q J LP W1', ['Xiao']))).toEqual([])
  })

  it('Accord: a new Feathered Fight stack refreshes the others (game files: MultipleAllRefresh)', () => {
    const plunges = (text: string) =>
      feathered(play(text, ['Xiao', 'Xianyun'])).length
    // the first E's stack is 12.4 s old at the plunges: alone it is gone, but the Q refreshed it
    expect(plunges('Xiao E W10 Q J LP J LP W1')).toBe(2)
    expect(plunges('Xiao E W12 Q J LP J LP W1')).toBe(1)
  })

  it('C1, Accord: ATK for 10 s from each Skill and Burst, as they give Feathered Fight', () => {
    const atk = (members: CharacterKey[], cons: number) =>
      play('Xiao E Q W12', members, { cons })
        .buffWindows.filter((w) => w.path.join('.') === 'Xiao.c1Feathered')
        .map((w) => [w.start, w.end])
    expect(atk(['Xiao', 'Xianyun'], 1)).toEqual([
      [0, 600],
      [24, 624],
    ])
    expect(atk(['Xiao', 'Xianyun'], 0)).toEqual([])
    expect(atk(['Xiao', 'Bennett'], 1)).toEqual([])
  })

  it('A1: his plunge and Skill hits in Bane of All Evil add 5% steps (once every 0.1 s), up to 4', () => {
    const sim = play('Xiao Q E J LP J LP J LP J LP W1', ['Xiao'])
    const steps = sim.buffWindows
      .filter((w) => w.path[1] === 'a1HitStack')
      .map((w) => w.value)
    expect(steps).toEqual(['1', '2', '3', '4', ''])
  })

  it('C6 spends every stack (180% each, no 450% hit) and gives a Skill charge; C1 restores 30 Energy once every 15 s', () => {
    const sim = play('Xiao E E Q J LP J LP W1', ['Xiao', 'Xianyun'], {
      cons: { Xiao: 6 },
    })
    const lp = impacts(sim)
    // (game files: C6's stacks fire only the 180% attacks)
    expect(feathered(sim)).toEqual([])
    expect(
      sim.hits.filter((h) => h.label === 'Feathered Fight (C6)').map((h) => h.t)
    ).toEqual([lp[0] + 18, lp[0] + 30, lp[0] + 30])
    const c1 = sim.hits.filter(
      (h) => h.path[1] === 'flatEnergy' && h.label.startsWith('Xiao C1')
    )
    expect(c1.map((h) => [h.t, h.path[2]])).toEqual([[lp[0], '30']])
  })

  it("C2: Bane of All Evil's HP drain gives a CRIT DMG stack each time (up to 3, all for 15 s from the last)", () => {
    const sim = play('Xiao Q W2 J LP W25', ['Xiao'], { cons: { Xiao: 2 } })
    const q = sim.actions.find(
      (a) => a.characterKey === 'Xiao' && a.text === 'Q'
    )!
    const stacks = (t: number) =>
      sim.buffWindows.find(
        (w) => w.path[1] === 'c2CritStack' && w.start <= t && t < w.end
      )?.value ?? ''
    // drains each second from 117 frames on, the last at 897, each refreshing all three (game
    // files: MultipleAllRefresh)
    expect(
      [116, 117, 177, 237, 897, 1677, 1796, 1797].map((d) =>
        stacks(q.start + d)
      )
    ).toEqual(['', '1', '2', '3', '3', '3', '3', ''])
    // (his plunge in Bane lands with stacks up)
    const plunge = sim.hits.find((h) => h.label === 'Low Plunge')!
    expect(stacks(plunge.t)).not.toBe('')
    // (below C2: none)
    expect(
      play('Xiao Q W2', ['Xiao'], { cons: { Xiao: 1 } }).buffWindows.filter(
        (w) => w.path[1] === 'c2CritStack'
      )
    ).toEqual([])
  })

  it('C6: for 1 s after Feathered Fight is spent his Skill ignores its cooldown (no charge used)', () => {
    const skillsAfter = (cons: number) => {
      const sim = play('Xiao E Q J LP E E E E W1', ['Xiao', 'Xianyun'], {
        cons: { Xiao: cons },
      })
      const lp = impacts(sim)[0]
      return sim.actions
        .filter(
          (a) => a.characterKey === 'Xiao' && a.text === 'E' && a.start > lp
        )
        .map((a) => a.start)
    }
    // (C6: three free, then its charge: no wait)
    const c6 = skillsAfter(6)
    expect(c6).toHaveLength(4)
    expect(c6[3] - c6[0]).toBeLessThan(120)
    // (C5, three charges and none given: the fourth waits for a charge)
    const c5 = skillsAfter(5)
    expect(c5[3] - c5[0]).toBeGreaterThan(300)
  })

  it.each([
    ['his own', ['Xiao', 'Zhongli', 'Xianyun'], 'Xiao E E E Q'],
    ['Xianyun’s', ['Xiao', 'Xianyun'], 'Xianyun E P Q -> Xiao E E E Q'],
  ] as [
    string,
    CharacterKey[],
    string,
  ][])('C6: three Skills in a row after a plunge are free, whichever plunge it is (%s)', (_, members, start) => {
    const skills = (plunge: string, each: number, cons = 6) => {
      const sim = play(
        `${start} 4[J ${plunge} ${'E '.repeat(each)}] W1`,
        members,
        { cons: { Xiao: cons } }
      )
      const lp = impacts(sim)
      expect(lp).toHaveLength(4)
      return lp.map((t) =>
        sim.actions
          .filter((a) => a.characterKey === 'Xiao' && a.text === 'E')
          .map((a) => a.start - t)
          .filter((d) => d > 0)
          .slice(0, each)
      )
    }
    for (const plunge of ['HP', 'LP']) {
      // no charge left at the first plunge: the fourth takes the one each plunge gives
      for (const [, , third, fourth] of skills(plunge, 4)) {
        expect(third).toBeLessThan(72)
        expect(fourth - third).toBe(24)
      }
    }
    // (a fifth has none left)
    expect(skills('LP', 5)[0][4]).toBeGreaterThan(300)
    expect(skills('LP', 3, 5)[0][2]).toBeGreaterThan(300)
  })

  it('C6: his charges fill up again while he plunges, for the Skills before his next Burst', () => {
    const lap =
      'Xianyun E P Q -> Xiao E E E Q 5[J HP E E E] -> Zhongli hE N1 -> '
    const sim = play(lap.repeat(2), ['Xiao', 'Xianyun', 'Zhongli'], {
      cons: { Xiao: 6 },
    })
    const [first, second] = sim.actions
      .filter((a) => a.characterKey === 'Xiao' && a.text === 'Q')
      .map((q) =>
        sim.actions
          .filter((a) => a.characterKey === 'Xiao' && a.text === 'E')
          .map((a) => q.start - a.start)
          .filter((d) => d > 0 && d < 1000)
          .slice(-3)
      )
    expect(first).toEqual([72, 48, 24])
    expect(second).toEqual(first)
  })

  it('Grand Accord: 50 Energy once per combat as the party gains it', () => {
    const sim = play('Xianyun E -> Xiao E Q W5 -> Xianyun E -> Xiao E W1', [
      'Xiao',
      'Xianyun',
    ])
    const ga = sim.hits.filter((h) => h.label === 'Xiao (Enlightenment)')
    expect(ga.map((h) => h.path.slice(1, 3))).toEqual([['flatEnergy', '50']])
    const xiaoE = sim.actions.find(
      (a) => a.characterKey === 'Xiao' && a.text === 'E'
    )!
    // (his Skill, the second cast, counts 2 frames in)
    expect(ga[0].t).toBe(xiaoE.start + 2)
  })
})

describe('Yumemizuki Mizuki', () => {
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
      const clouds = sim.hits.filter(
        (h) => h.path.join('.') === 'skill.contDmg'
      )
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
        [60, 280, 456],
        [60, 280, 456],
      ])
      expect(nukesBySkill(delayed)).toEqual([
        [60, 222, 398, 574],
        // (set off before she leaves, it counts on the play's last frame)
        [60, 222, 398, 569],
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
          (a) =>
            a.characterKey === KEY && a.text === 'E' && a.start < move.start
        )!.start
        expect(move.start - start).toBe(78)
        // Cloud 2 is already travelling and lands inside OUT. Cloud 3 is due at 106 and tried again
        // every 15f: at 136, the first try after she is back at 126.
        const clouds = delayed.hits.filter(
          (h) =>
            h.label.startsWith('Dreamdrifter Continuous Attack') && h.t >= start
        )
        expect(clouds.slice(0, 4).map((h) => h.t - start)).toEqual([
          48, 92, 166, 210,
        ])
        const dream = delayed.buffWindows.find(
          (w) =>
            w.owner === KEY && w.path[1] === 'skillDream' && w.start === start
        )
        expect(dream?.end).toBeGreaterThan(start + 562)
      }
    })

    it('marks her Revelation clouds and their Stellar Swirl hits as Skill hits', () => {
      const revelation = playTeam('W9').hits.filter(
        (h) => h.characterKey === KEY && h.path[0] === 'lockedPassive'
      )
      expect(revelation.map((h) => h.path[1])).toContain('skillContSsDmg')
      expect(new Set(revelation.map((h) => h.talent))).toEqual(
        new Set(['skill'])
      )
    })

    it('lets a timed Burst enhance the final cloud while it is in flight', () => {
      const sim = playTeam('W0.8 OUT0.8 W4.6 Q W0.5')
      const skill = sim.actions.find(
        (a) => a.characterKey === KEY && a.text === 'E'
      )!
      const burst = sim.hits.find(
        (h) =>
          h.characterKey === KEY && h.label === 'Anraku Secret Spring Therapy'
      )!
      expect(burst.t - skill.start).toBe(495) // cloud 11 launches at 488 and hits at 518
      expect(nukesBySkill(sim)).toEqual([
        [60, 222, 398, 530],
        [60, 222, 398, 522],
      ])
    })

    it('also supports the early Burst timing without an out-of-range step', () => {
      const sim = playTeam('W0.5 Q W6.9')
      expect(nukesBySkill(sim)).toEqual([
        [60, 192, 368, 544],
        [60, 192, 368, 544],
      ])
      expect(sim.waits?.some((w) => w.outOfRange)).toBe(false)
    })

    it('requires both a Swirl and an elapsed Revelation cooldown for an in-flight upgrade', () => {
      // The Skill Swirls at frame 2. Burst at frame 151 is 1f too early;
      // Burst at 152 can enhance cloud 4, which launched at 150 and lands at 180.
      expect(nukesBySkill(playTeam('W28f Q W7'))[0][1]).toBe(280)
      expect(nukesBySkill(playTeam('W29f Q W7'))[0][1]).toBe(192)
      // It takes 15f to be enhanced: a Burst at 165 still makes it, one at 166 enhances cloud 5
      expect(nukesBySkill(playTeam('W42f Q W7'))[0][1]).toBe(192)
      expect(nukesBySkill(playTeam('W43f Q W7'))[0][1]).toBe(236)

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

    const LOOP =
      'Faruzan Q -> Odette E E -> Mizuki E W1 -> TravelerCryo E Q N1C -> Mizuki E W0.8 OUT0.8 W7.4 -> Faruzan'
    const OPENER =
      'TravelerCryo E -> Faruzan Q -> Odette E E -> Mizuki E W1 -> TravelerCryo Q N1C -> Mizuki E W0.8 OUT0.8 W7.4 -> Faruzan'
    const playReset = (opener: boolean, rotations: number) => {
      const rotation = parseRotation(LOOP, names)
      if (opener) rotation.opener = parseRotation(OPENER, names).steps
      return simulateRotation({
        rotation,
        members,
        elements,
        constellations: { Faruzan: 6, TravelerCryo: 6, [KEY]: 2 },
        gear: { [KEY]: { weapon: 'SacrificialFragments', refinement: 5 } },
        repeats: rotations,
        openerCounted: opener,
        keep: 'play',
        swapFrames: 5,
      })
    }

    it("lands her attacks on gcsim's frames over 12 rotations, with an opener and without", () => {
      // (gcsim's `walk[skip_ticks=2]` for OUT0.8, swap_delay=5; the short Dreamdrifter has one)
      const all = Array.from({ length: 12 }, () => [
        [60],
        [60, 222, 398, 574],
      ]).flat()
      // (the last one lands after the play: on its last frame)
      all[23] = [60, 222, 398, 569]
      expect(nukesBySkill(playReset(false, 12))).toEqual(all)
      // Rotation 6: Faruzan's vortex and her cloud use up the Cryo 88f before the next comes
      expect(nukesBySkill(playReset(true, 12))).toEqual(
        all.map((nukes, i) => (i === 11 ? [60, 222, 486] : nukes))
      )
    })

    it('counts the attack a cloud sets off in the rotation of the cloud', () => {
      for (const rotations of [1, 2, 4]) {
        const sim = playReset(false, rotations)
        const end = sim.start + sim.frames
        const nukes = sim.hits.filter(
          (h) => h.path.join('.') === 'lockedPassive.skillContSsDmg'
        )
        expect(nukes).toHaveLength(5 * rotations)
        expect(nukes.at(-1)!.follows).toBeLessThan(end)
        expect(nukes.at(-1)!.t).toBeLessThan(end)
        expect(
          lastRotation(sim).hits.filter(
            (h) => h.path.join('.') === 'lockedPassive.skillContSsDmg'
          )
        ).toHaveLength(5)
      }
    })

    it('handles frame notation and returning too early or too late', () => {
      expect(nukesBySkill(playTeam('W48f OUT48f W444f'))).toEqual(
        nukesBySkill(playTeam('W0.8 OUT0.8 W7.4'))
      )
      const early = playTeam('W0.8 OUT0.3 W7.9')
      expect(nukesBySkill(early)).toEqual(nukesBySkill(playTeam('W9')))
      expect(nukesBySkill(playTeam('W0.8 OUT3 W5.2'))).toEqual([
        [60, 357, 533],
        [60, 357, 533],
      ])
    })

    it('cancels a deferred launch when Dreamdrifter expires and can cast a fresh Skill', () => {
      const sim = run('Mizuki E W3.6 OUT3 W10 E W3', 0)
      const starts = sim.actions
        .filter((a) => a.text === 'E')
        .map((a) => a.start)
      const clouds = sim.hits.filter(
        (h) => h.path.join('.') === 'skill.contDmg'
      )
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
})

describe('Sayu (kqmsim internal/characters/sayu)', () => {
  const frames = (sim: ReturnType<typeof play>, path: string) =>
    sim.hits.filter((h) => h.path.join('.') === path).map((h) => h.t)

  it('tap E: one Fuufuu Windwheel tick at 7 f, the kick at 25 f (skill.go)', () => {
    const sim = play('Sayu E W2', ['Sayu'])
    expect(frames(sim, 'skill.wheelDmg')).toEqual([7])
    expect(frames(sim, 'skill.kickPressDmg')).toEqual([25])
  })

  it('short hold E: the kick at 48 f (skill.go)', () => {
    expect(frames(play('Sayu hE W2', ['Sayu']), 'skill.kickHoldDmg')).toEqual([
      48,
    ])
  })

  it('Q: the press hit at 12 f, then Muji-Muji Daruma every 1.5 s for 9 s from 145 f, 2 f later for the press hit’s hitlag on her clock (burst.go)', () => {
    const sim = play('Sayu Q W12', ['Sayu', 'Bennett'])
    expect(frames(sim, 'burst.pressDmg')).toEqual([12])
    expect(frames(sim, 'burst.darumaDmg')).toEqual([
      147, 237, 327, 417, 507, 597,
    ])
  })
})

describe('Xiao (kqmsim internal/characters/xiao)', () => {
  const starts = (sim: ReturnType<typeof play>, key: CharacterKey) =>
    sim.actions.filter((a) => a.characterKey === key).map((a) => a.start)
  const plungeHits = (sim: ReturnType<typeof play>) =>
    sim.hits
      .filter((h) => h.characterKey === 'Xiao' && h.path[0] === 'plunging')
      .map((h) => h.t)

  it('a high plunge leaves his burst jump at 6 frames, the airborne jump at 9; a low plunge at 5 (jump.go, template stam.go)', () => {
    const solo = play('Xiao Q J HP J LP W1', ['Xiao'])
    const [, j1, , j2] = starts(solo, 'Xiao')
    expect(plungeHits(solo)).toEqual([j1 + 6 + 46, j2 + 5 + 46])
    // under Xianyun's buff, in Bane of All Evil or not: the template's airborne jump
    for (const q of ['Q ', '']) {
      const sim = play(`Xianyun Q -> Xiao ${q}J HP J LP W1`, [
        'Xianyun',
        'Xiao',
      ])
      const jumps = sim.actions.filter(
        (a) => a.characterKey === 'Xiao' && a.text === 'J'
      )
      expect(jumps.every((j) => !j.variant)).toBe(true)
      const [hp, lp] = q ? [47, 46] : [46, 45]
      expect(plungeHits(sim)).toEqual([
        jumps[0].start + 9 + hp,
        jumps[1].start + 5 + lp,
      ])
    }
  })

  it('a plunge under Xianyun’s Adeptal Assistance is named by the height written (a player report: HP showed as Low Plunge)', () => {
    const sim = play('Xianyun Q -> Xiao Q J HP J LP W1', ['Xianyun', 'Xiao'])
    const plunges = sim.actions.filter(
      (a) => a.characterKey === 'Xiao' && a.text.endsWith('P')
    )
    expect(plunges.map((a) => [a.text, a.variant?.label])).toEqual([
      ['HP', 'High Plunge'],
      ['LP', 'Low Plunge'],
    ])
  })

  it('a plunge with no jump before it is warned about: the jump is written (J HP), never implied', () => {
    const warning =
      'Xiao: a Plunging Attack needs a jump right before it ("J HP" or "J LP"): one without it is played without the jump’s frames.'
    expect(play('Xiao Q HP W1', ['Xiao']).warnings).toContain(warning)
    expect(play('Xiao Q J HP N1 J LP W1', ['Xiao']).warnings).toEqual([])
  })

  it('Charged Attack hitlag: 5 frames, 6 in Bane of All Evil, where N1’s first hit pauses 1 frame (charge.go, xiao.go)', () => {
    const sim = play('Xiao N1 CA Q N1 CA E W1', ['Xiao'])
    // kqmsim: CA → Q 42, Q N1 → CA 32, Q CA → E 44
    expect(starts(sim, 'Xiao')).toEqual([0, 31, 73, 155, 187, 231])
    expect(
      sim.hits
        .filter((h) => h.path[0] === '_marker' && h.path[1] === 'hitlag')
        .map((h) => [h.t, h.animationPause])
    ).toEqual([
      [17, 5],
      [47, 5],
      [159, 1],
      [173, 5],
      [203, 6],
    ])
  })
})

describe('Xianyun Enlightened (7.4 beta)', () => {
  const run = (text: string, members: CharacterKey[], cons: Cons = {}) =>
    play(text, members, { cons })
  const windows = (sim: ReturnType<typeof play>, cond: string) =>
    sim.buffWindows
      .filter((w) => w.path.join('.') === `Xianyun.${cond}` && w.value)
      .map((w) => [w.value, w.start, w.end])
  /** Bennett's every action is one plunge hit */
  const plunger: KitModel = {
    characterKey: 'Bennett',
    element: 'pyro',
    source: 'test',
    act(c) {
      c.hit(0, {
        path: ['plunging', 'low'],
        tag: 'plunge',
        element: 'physical',
        applies: true,
        label: 'Low Plunge',
      })
      return { frames: 40 }
    },
  }

  it('Accord: Stars Gather at Dusk lasts 4 s longer', () => {
    const ticks = (members: CharacterKey[]) =>
      run('Xianyun Q W20', members).hits.filter(
        (h) => h.label === 'Starwicker (heal)'
      ).length
    expect(ticks(['Xianyun'])).toBe(7)
    expect(ticks(['Xianyun', 'HuTao'])).toBe(9)
  })

  /** Bennett's plunge as hits at these offsets */
  const plungeAt = (...offsets: number[]): KitModel => ({
    ...plunger,
    act(c) {
      for (const t of offsets)
        c.hit(t, {
          path: ['plunging', 'low'],
          tag: 'plunge',
          element: 'physical',
          applies: true,
          label: 'Low Plunge',
        })
      return { frames: 40 }
    },
  })
  const EXTRA = 'Starwicker (A4, 2nd trigger)'

  it('A4: a second trigger in one plunge spends another stack for another Starwicker hit, 0.32 s after the first', () => {
    const sim = play('Xianyun Q -> Bennett P W1', ['Xianyun', 'Bennett'], {
      kits: { Xianyun: kitModels.Xianyun, Bennett: plungeAt(0, 1) },
    })
    const [first] = hitFrames(sim, 'Starwicker')
    expect(hitFrames(sim, EXTRA)).toEqual([first + 19])
  })

  it('A4: the two triggers are counted from the first, not over the last 0.4 s', () => {
    const sim = play('Xianyun Q -> Bennett P W1', ['Xianyun', 'Bennett'], {
      kits: { Xianyun: kitModels.Xianyun, Bennett: plungeAt(0, 18, 26, 30) },
    })
    expect(
      sim.hits
        .filter((h) => h.characterKey === 'Bennett')
        .map((h) => h.states?.some((s) => s.path[1] === 'a4HasStacks'))
    ).toEqual([true, true, true, true])
    expect(hitFrames(sim, EXTRA)).toHaveLength(2)
  })

  it("A4: Xiao's Feathered Fight is the second trigger of its plunge, and no plunge of its own", () => {
    const run = (cons: number) => {
      const sim = play('Xianyun Q -> Xiao E E Q J LP W2', ['Xianyun', 'Xiao'], {
        cons: { Xiao: cons },
      })
      const plunge = sim.hits.find((h) => h.label === 'Low Plunge')!
      const from = (label: string) =>
        hitFrames(sim, label).map((t) => t - plunge.t)
      return {
        starwicker: from('Starwicker'),
        extra: from(EXTRA),
        a4: sim.hits
          .filter((h) => h.path[1] === 'featheredDmg')
          .map((h) => !!h.states?.some((s) => s.path[1] === 'a4HasStacks')),
      }
    }
    expect(run(0)).toEqual({ starwicker: [5], extra: [25], a4: [true] })
    // (C6's second and third land past the 0.4 s)
    expect(run(6)).toEqual({
      starwicker: [5],
      extra: [25],
      a4: [true, false, false],
    })
  })

  it('C1: a Driftcloud Wave gives one more Storm Pinion', () => {
    const stacks = (cons: number) =>
      windows(run('Xianyun E P W1', ['Xianyun'], { Xianyun: cons }), 'a1Stacks')
        .length
    expect(stacks(0)).toBe(1)
    expect(stacks(1)).toBe(2)
  })

  it('C4: a Driftcloud Wave gives Starwicker a stack back', () => {
    const starwickers = (cons: number) =>
      play(
        `Xianyun Q E P -> Bennett ${Array(10).fill('P').join(' ')} W1`,
        ['Xianyun', 'Bennett'],
        {
          cons: { Xianyun: cons },
          kits: { Xianyun: kitModels.Xianyun, Bennett: plunger },
        }
      ).hits.filter((h) => h.label === 'Starwicker').length
    expect(starwickers(0)).toBe(8)
    expect(starwickers(4)).toBe(9)
  })

  it('C6 Accord: Driftcloud Waves lower DEF by 30% for 16 s', () => {
    const sim = run('Xianyun E P W1', ['Xianyun', 'HuTao'], { Xianyun: 6 })
    const wave = sim.hits.find((h) => h.label.startsWith('Driftcloud'))!
    // (after the hit: game files, onAttackLanded)
    expect(windows(sim, 'c6DefRed')).toEqual([['on', wave.t + 1, wave.t + 961]])
    expect(
      windows(run('Xianyun E P W1', ['Xianyun'], { Xianyun: 6 }), 'c6DefRed')
    ).toEqual([])
  })

  it('Grand Accord: Starwicker hits shred the active member’s element’s RES for 4.5 s', () => {
    const sim = play(
      'HuTao E -> Xianyun Q -> Bennett P W1',
      ['HuTao', 'Xianyun', 'Bennett'],
      { kits: { ...kitModels, Bennett: plunger } }
    )
    const hit = sim.hits.find((h) => h.label === 'Starwicker')!
    expect(windows(sim, 'grandAccordRes')).toEqual([
      ['pyro', hit.t + 1, hit.t + 271],
    ])
  })
})

describe('Xianyun (kqmsim internal/characters/xianyun)', () => {
  const starwickers = (sim: ReturnType<typeof play>) =>
    sim.hits.filter((h) => h.label === 'Starwicker').map((h) => h.t)
  const a4 = (sim: ReturnType<typeof play>) =>
    sim.hits
      .filter((h) =>
        h.states?.some((s) => s.path[1] === 'a4HasStacks' && s.value === 'on')
      )
      .map((h) => h.t)

  it('one Adeptal Assistance stack per plunge: Kazuha’s A1 hit and his plunge fire one Starwicker, A4 on the first (burst.go lossIcd)', () => {
    const sim = play(
      'Bennett E -> Xianyun Q -> KaedeharaKazuha E P W1',
      ['Bennett', 'Xianyun', 'KaedeharaKazuha'],
      { cons: 0 }
    )
    const a1 = sim.hits.find((h) => h.path.join('.') === 'passive1.absorb')!
    expect(starwickers(sim)).toEqual([a1.t + 5])
    // (7.4 Enlightened A4: twice per 0.4 s, and its second spends a stack for another hit)
    expect(a4(sim)).toEqual(betaKits ? [a1.t, a1.t + 1] : [a1.t])
  })

  it('A4 once per character every 0.4 s, though plunge hits 4 frames apart each spend a stack (asc.go)', () => {
    const probe = (offsets: number[]): KitModel => ({
      characterKey: 'Bennett',
      element: 'pyro',
      source: 'test',
      act(c) {
        for (const t of offsets)
          c.hit(t, {
            path: ['plunging', 'low'],
            tag: 'plunge',
            element: 'physical',
            applies: true,
            label: 'Low Plunge',
          })
        return { frames: 40 }
      },
    })
    const run = (offsets: number[]) =>
      play('Xianyun Q -> Bennett P W1', ['Xianyun', 'Bennett'], {
        kits: { Xianyun: kitModels.Xianyun, Bennett: probe(offsets) },
      })
    const near = run([0, 10])
    const [t] = a4(near)
    expect(starwickers(near)).toEqual([t + 5, t + 15])
    expect(a4(near)).toEqual(betaKits ? [t, t + 10] : [t])
    expect(a4(run([0, 25]))).toEqual([t, t + 25])
  })

  it('C6: the 16 s without cooldown start at the Burst hit, 75 frames after the cast (burst.go, cons.go)', () => {
    const uses = (wait: number) =>
      play(`Xianyun Q W${wait}f E P W1`, ['Xianyun'], { cons: 6 })
        .skillUses!.filter((u) => u.characterKey === 'Xianyun')
        .map((u) => u.t)
    // the wait starts 99 frames in: E at 1029 is free, at 1036 (75 + 960 + 1) it is not
    expect(uses(930)).toEqual([])
    expect(uses(937)).toEqual([1036])
  })

  it('C4: Driftcloud Wave heals the party by the leaps used, once every 5 s; Ocean-Hued Clam takes it', () => {
    const heals = (cons: number) => {
      const sim = play('Xianyun Q E E P E P W1', ['Xianyun'], { cons })
      const wave = sim.hits.find((h) => h.label.startsWith('Driftcloud'))!
      return sim.hits
        .filter((h) => h.path[1] === 'constellation4')
        .map((h) => [h.t - wave.t, h.path.join('.')])
    }
    // (C6: no cooldown after the burst; the second wave is within 5 s)
    expect(heals(6)).toEqual([[0, '_heal.constellation4.heal2']])
    expect(heals(3)).toEqual([])
    const sim = play('Xianyun E E P W4', ['Xianyun', 'Bennett'], {
      cons: 4,
      gear: { Xianyun: { sets: { OceanHuedClam: 4 } } },
    })
    const foam = sim.hits.find((h) => h.label === 'Sea-Dyed Foam')
    expect(foam?.healing).toEqual([
      { path: ['constellation4', 'heal2'], count: 2 },
    ])
  })
})

describe('Venti’s Windsunder Arrows (with a second Hexerei member)', () => {
  /** His Normal Attack arrows: when each lands, and whether it is a Windsunder Arrow */
  const arrows = (text: string) => {
    const sim = play(text, ['Venti', 'Durin'])
    return hitsOf(sim, 'Venti')
      .filter((h) => h.path[0] === 'normal')
      .map((h) => [h.t, h.element] as const)
  }
  /** Wind's Grand Ode is over 93 + 480 frames after the cast; an arrow flies for 10 */
  const OVER = 573

  it('one let go before Wind’s Grand Ode is over lands as one', () => {
    const [first, second] = arrows('Venti Q W460f N1 W2')
    expect(first).toEqual([OVER + 7, 'anemo'])
    expect(second).toEqual([OVER + 17, 'physical'])
  })

  it('a string counts the time its own first arrows add', () => {
    const string = arrows('Venti Q W440f N5 W2')
    expect(string[0][0]).toBeLessThan(OVER)
    const later = string.filter(([t]) => t > OVER + 10)
    expect(later.length).toBeGreaterThan(1)
    expect(later.every(([, element]) => element === 'anemo')).toBe(true)
  })
})
