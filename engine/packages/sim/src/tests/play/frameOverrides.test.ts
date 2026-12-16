import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { actionFrameProfiles } from '../../frameProfiles'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'

const members: CharacterKey[] = ['Zibai', 'Linnea', 'Columbina', 'Illuga']
const rotation = parseRotation(
  'bina EQ -> illuga EQ -> linnea E -> Zibai E N1 E N4 W1 E N4 Q E N2 E -> bina',
  members.map((characterKey) => ({ characterKey, name: characterKey }))
)
const run = (frameOverrides?: Record<number, number>, swapFrames?: number) =>
  simulateRotation({
    rotation,
    members,
    constellations: { Zibai: 1, Columbina: 0, Linnea: 2, Illuga: 6 },
    elements: {
      Zibai: 'geo',
      Linnea: 'geo',
      Columbina: 'hydro',
      Illuga: 'geo',
    },
    frameOverrides,
    swapFrames,
  })

describe('edited rotation timing', () => {
  const base = run()
  // positions in the written rotation: bina E Q, illuga E Q, linnea E, Zibai E N1 E N4 W1 …
  const n1 = 6
  const wait = 9

  it('records each written action with its position and default frames', () => {
    const recorded = [...base.actions, ...(base.waits ?? [])]
      .filter((a) => a.index !== undefined)
      .sort((x, y) => x.index! - y.index!)
    // every written action once, in order (the kept loop)
    expect(recorded.map((a) => a.index)).toEqual(
      Array.from({ length: 16 }, (_, i) => i)
    )
    const w = base.waits!.find((a) => a.index === wait)!
    expect(w.frames).toBe(60)
    expect(w.defaultFrames).toBe(60)
  })

  it('uses an edited frame count and shifts what follows', () => {
    const edited = run({ [n1]: 60 })
    const before = base.actions.find((a) => a.index === n1)!
    const after = edited.actions.find((a) => a.index === n1)!
    expect(after.frames).toBe(60)
    expect(after.defaultFrames).toBe(before.frames)
    const nextBefore = base.actions.find((a) => a.index === n1 + 1)!
    const nextAfter = edited.actions.find((a) => a.index === n1 + 1)!
    expect(nextAfter.start - after.start).toBe(60)
    expect(nextBefore.start - before.start).toBe(before.frames)
  })

  it('lengthens the rotation by an edited wait', () => {
    // (at least: a cooldown or resource the next actions wait on can move with it)
    expect(run({ [wait]: 90 }).frames).toBeGreaterThanOrEqual(base.frames + 30)
  })

  it('applies the swap time to every swap', () => {
    const swaps = base.actions.filter(
      (a, i) => i > 0 && a.characterKey !== base.actions[i - 1].characterKey
    ).length
    expect(swaps).toBeGreaterThan(0)
    expect(run(undefined, 12).frames).toBe(base.frames)
    // (a few frames can vanish into a cooldown wait; a long swap cannot)
    expect(run(undefined, 120).frames).toBeGreaterThan(base.frames)
  })

  it('is unchanged when the edit equals the default', () => {
    const before = base.actions.find((a) => a.index === n1)!
    expect(run({ [n1]: before.frames }).frames).toBe(base.frames)
  })
})

describe('character frame data', () => {
  const base = run()
  const zibaiSkills = base.actions.filter(
    (a) => a.characterKey === 'Zibai' && a.text === 'E'
  ).length
  it('applies a character action edit everywhere it is used', () => {
    const sim = simulateRotation({
      rotation,
      members,
      constellations: { Zibai: 1, Columbina: 0, Linnea: 2, Illuga: 6 },
      elements: {
        Zibai: 'geo',
        Linnea: 'geo',
        Columbina: 'hydro',
        Illuga: 'geo',
      },
      frameData: { Zibai: { skill: { frames: 120, framesInto: {} } } },
    })
    const after = sim.actions.filter(
      (a) => a.characterKey === 'Zibai' && a.text === 'E'
    )
    expect(after.length).toBe(zibaiSkills)
    // every use of it got longer (each use shifts from its own default)
    const before = base.actions.filter(
      (a) => a.characterKey === 'Zibai' && a.text === 'E'
    )
    const sum = (l: typeof before) => l.reduce((n, a) => n + a.frames, 0)
    expect(sum(after)).toBeGreaterThan(sum(before))
    expect(sim.frames).toBeGreaterThan(base.frames)
  })
  it('uses an edited cancel into the next action', () => {
    const into = base.actionData!.Zibai!['skill']!.framesInto
    const sim = simulateRotation({
      rotation,
      members,
      constellations: { Zibai: 1, Columbina: 0, Linnea: 2, Illuga: 6 },
      elements: {
        Zibai: 'geo',
        Linnea: 'geo',
        Columbina: 'hydro',
        Illuga: 'geo',
      },
      frameData: {
        Zibai: {
          skill: {
            framesInto: Object.fromEntries(
              Object.keys({ ...into, normal: 0 }).map((k) => [k, 200])
            ),
          },
        },
      },
    })
    const skill = sim.actions.find(
      (a) => a.characterKey === 'Zibai' && a.text === 'E'
    )!
    expect(skill.frames).toBe(200)
    expect(sim.frames).toBeGreaterThan(base.frames)
  })
  it('puts ping in the swaps only: actions keep their own frames', () => {
    // (200 ms of ping: a 24-frame swap, as gcsim's ping × 2 × 60 / 1000)
    const sim = run(undefined, 24)
    expect(sim.swaps!.length).toBeGreaterThan(0)
    for (const swap of sim.swaps!) expect(swap.frames).toBe(24)
    const frames = (s: typeof sim) =>
      s.actions
        .filter((x) => x.index !== undefined)
        .sort((x, y) => x.index! - y.index!)
        .map((x) => x.frames)
    expect(frames(sim)).toEqual(frames(base))
    expect(sim.frames).toBeGreaterThan(base.frames)
  })
})

describe('frame inspector', () => {
  const team = (member: CharacterKey) => ({
    members: [member],
    constellations: {},
    elements: { [member]: kitModels[member]!.element },
  })
  const play = (
    member: CharacterKey,
    text: string,
    recordFrames = true,
    frameData = {}
  ) =>
    simulateRotation({
      ...team(member),
      rotation: parseRotation(`${member} ${text}`, [
        { characterKey: member, name: member },
      ]),
      repeats: 1,
      keep: 'all',
      recordFrames,
      frameData,
    })
  it('exposes Honor before writing it, including the 47a6bc7 dash and delayed spear hits', () => {
    const profiles = actionFrameProfiles(team('Anastasya'), 'Anastasya')
    expect(profiles.get('dash@honor')?.trace.frames).toBe(14)
    expect(profiles.get('dash')?.trace.frames).toBe(21)
    expect(profiles.get('skill@doom3')?.trace.frames).toBe(100)
    const spear = profiles.get('normal3@honor')!.trace
    expect(spear.framesInto.dash).toBe(64)
    expect(spear.normalStarts?.map((n) => n.offset)).toEqual([0, 16, 48])
    expect(
      spear.hits.filter((h) => h.pause === undefined).map((h) => h.at)
    ).toEqual([8, 22, 38, 62])
    expect(spear.pauses.map((p) => p.frames)).toEqual([2, 2, 2, 2])
    expect(spear.lastNormal?.into.dash).toBe(14)
  })
  it('keeps existing dash edits and allows an independent pause and dash in Honor', () => {
    const text = 'D hE Q N3 D E'
    const old = play('Anastasya', text, true, {
      Anastasya: { dash: { frames: 24 } },
    })
    expect(
      old.actions.filter((a) => a.text === 'D').map((a) => a.frames)
    ).toEqual([24, 24])
    const dash = old.actions.filter((a) => a.text === 'D')[1]
    expect(dash.frameKey).toBe('dash')
    expect(dash.trace?.key).toBe('dash@honor')
    const edited = play('Anastasya', text, false, {
      Anastasya: {
        dash: { frames: 24 },
        'dash@honor': { frames: 18 },
        'normal3@honor': { hitlag: { '2.0': 5 } },
      },
    })
    expect(
      edited.actions
        .filter((a) => a.text === 'D' || a.text === 'N3')
        .map((a) => a.frames)
    ).toEqual([24, 67, 18])
  })
  it('records actual windups and flight, and changes only arrival for a travel edit', () => {
    const profiles = actionFrameProfiles(team('Vodyanitsa'), 'Vodyanitsa')
    expect(
      [
        'charged',
        'charged@afterN',
        'charged@afterE',
        'charged@afterCA',
        'charged@afterQ',
      ].map((k) => profiles.get(k)?.trace.windups[0].frames)
    ).toEqual([15, 0, 17, 32, 15])
    const sim = play('Vodyanitsa', 'Q N1 W2', true, {
      Vodyanitsa: { normal1: { travel: 4 } },
    })
    expect(sim.actions[1].frameKey).toBe('normal1')
    expect(sim.actions[1].trace?.key).toBe('normal1@afterQ')
    expect(sim.actions[1].trace?.hits[0]).toMatchObject({ at: 19, travel: 4 })
    expect(sim.hits.find((h) => h.tag === 'normal')?.t).toBe(120)
    expect(sim.frames).toBe(play('Vodyanitsa', 'Q N1 W2').frames)
  })
  it('includes high, low, collision, charged variants and Man Chai', () => {
    expect(
      actionFrameProfiles(team('Xiao'), 'Xiao').get('plunge:high-collision')
        ?.action.collision
    ).toBe(1)
    expect(
      actionFrameProfiles(team('Sandrone'), 'Sandrone').has('charged:beams2')
    ).toBe(true)
    expect(
      play('Gaming', 'Q E P[man_chai_delay=40]').actions[2].trace?.manChai
    ).toBe(40)
  })
  it('distinguishes tap, hold and unassisted plunges and a jump after dash', () => {
    const profiles = actionFrameProfiles(
      team('KaedeharaKazuha'),
      'KaedeharaKazuha'
    )
    expect(
      ['plunge', 'plunge:afterE', 'plunge:afterhE'].map(
        (k) => profiles.get(k)?.trace.frames
      )
    ).toEqual([73, 55, 61])
    expect(profiles.get('jump:afterD')?.trace.frames).toBe(34)
    const sim = play('KaedeharaKazuha', 'E P W1', true, {
      KaedeharaKazuha: { plunge: { frames: 78 } },
    })
    expect(sim.actions[1].frames).toBe(66)
  })
  it('keeps Xianyun-assisted jumps and high plunges separate from unassisted actions', () => {
    const profiles = actionFrameProfiles(
      {
        members: ['Diluc', 'Xianyun'],
        constellations: {},
        elements: { Diluc: 'pyro', Xianyun: 'anemo' },
      },
      'Diluc'
    )
    expect(profiles.get('jump')?.trace.frames).toBe(28)
    expect(profiles.get('jump:assisted')?.trace.frames).toBe(60)
    expect(profiles.get('plunge:high-assisted')?.trace.frames).toBe(
      profiles.get('plunge:high')!.trace.frames + 4
    )
  })
  it('records skipped windup and scheduled projectile travel separately', () => {
    const sim = play('Furina', 'E W5 N1 CA')
    expect(sim.actions[0].trace?.hits.some((h) => h.travel === 20)).toBe(true)
    expect(sim.actions[2].trace?.windups).toEqual([{ at: 0, frames: -11 }])
    expect(sim.actions[2].frameKey).toBe('charged')
    expect(sim.actions[2].trace?.key).toBe('charged:afterN')
  })
  it('separates continuation and a walk reset without changing the original action key', () => {
    const sim = play('Anastasya', 'N3 N3 WK N3 D', true, {
      Anastasya: { normal3: { frames: 60 }, 'normal3:from4': { frames: 100 } },
    })
    const normals = sim.actions.filter((a) => a.frameKey === 'normal3')
    expect(normals.map((a) => a.trace?.key)).toEqual([
      'normal3',
      'normal3:from4',
      'normal3',
    ])
    expect(normals.map((a) => a.trace?.normalStarts?.[0].index)).toEqual([
      0, 3, 0,
    ])
  })
  it('leaves the full play unchanged across kits, including callbacks and hitlag', () => {
    for (const kit of Object.values(kitModels)) {
      if (!kit) continue
      const sample = (trace: boolean) => {
        const sim = play(kit.characterKey, 'E Q N3 D N3 CA W1 J P hE', trace)
        return {
          ...sim,
          actions: sim.actions.map(({ trace: _, ...action }) => action),
        }
      }
      expect(sample(true), kit.characterKey).toEqual(sample(false))
    }
  }, 30000)
})
