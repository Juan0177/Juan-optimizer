import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../parse'
import { simulateRotation } from '../simulate'

const members: CharacterKey[] = ['Sandrone']
const run = (text: string) =>
  simulateRotation({
    rotation: parseRotation(text, [
      { characterKey: 'Sandrone', name: 'Sandrone' },
    ]),
    members,
    constellations: { Sandrone: 0 },
    elements: { Sandrone: 'cryo' },
    repeats: 1,
    keep: 'all',
  })

describe('Sandrone Power Overdrive', () => {
  it('fires every 24 frames after a full Decoding charge, until Decoding Power is under 50', () => {
    // (Power Overdrive begins 19 frames after Decoding Power is full: the 3rd beam's charge
    // fills it, so the next charge waits for it)
    const sim = run('Sandrone CA W4 CA W5')
    const shots = sim.hits.filter((h) => h.label === 'Power Overdrive')
    expect(sim.warnings).toEqual([])
    expect(shots.length).toBeGreaterThan(5)
    expect(shots[1].t - shots[0].t).toBe(24)
    // Decoding Power decays from 100 to under 50 in about 10 s on field
    expect(shots.at(-1)!.t - shots[0].t).toBeLessThanOrEqual(600)
  })
  it('is not available before Decoding Power reaches its maximum', () => {
    const sim = run('Sandrone CA W5')
    expect(sim.hits.filter((h) => h.label === 'Power Overdrive')).toHaveLength(
      0
    )
  })
})

describe('Sandrone Decoding charges (gcsim b107b5d)', () => {
  it('releases each charge after 3 beams: CA E Q CA E CA E keeps gcsim’s timeline', () => {
    const sim = run('Sandrone CA E Q CA E CA E')
    expect(sim.warnings).toEqual([])
    // gcsim: charge@1 skill@225 burst@231 charge@359 skill@558 charge@604 skill@803
    expect(sim.actions.map((a) => a.start)).toEqual([
      0, 224, 230, 358, 557, 603, 802,
    ])
    expect(
      sim.hits.filter((h) => h.label.startsWith('Condensed Beam'))
    ).toHaveLength(9)
    expect(sim.hits.filter((h) => h.label === 'Sweeping Fire')).toHaveLength(27)
  })
  it('repairs Fagio while she hovers: a Skill cancelled at once leaves Decoding Power', () => {
    // E Q cancels the Skill at 6 frames: 70 + 10 repaired. The Burst's 128 frames of decay
    // (25 every 30 on field) bring a full Fagio from 100 to under 21.2: the next charge fires 3.
    const sim = run('Sandrone CA E Q CA')
    expect(
      sim.hits.filter((h) => h.label.startsWith('Condensed Beam'))
    ).toHaveLength(6)
  })
  it('normal attacks into a charge take their whole animation (53, 46, 87 frames)', () => {
    // gcsim: attack@1 charge@64 (53 + 10 hitlag)
    const sim = run('Sandrone N1 CA')
    expect(sim.actions[1].start - sim.actions[0].start).toBe(63)
  })
})

describe('Sandrone charges with a number of beams (CA[beams=N], gcsim charge[beams=N])', () => {
  const parse = (text: string, who: CharacterKey[] = ['Sandrone']) =>
    parseRotation(
      text,
      who.map((characterKey) => ({ characterKey, name: characterKey }))
    )
  it('reads the beams of a Charged Attack, for Sandrone only', () => {
    const own = parse('Sandrone CA[beams=2] C[beams = 1] CA')
    expect(own.warnings).toEqual([])
    expect(own.steps[0].actions.map((a) => a.beams)).toEqual([2, 1, undefined])
    const other = parse('Odette CA[beams=2]', ['Odette'])
    expect(other.steps[0].actions[0].beams).toBeUndefined()
    expect(other.warnings[0]).toContain('only Sandrone')
    expect(parse('Sandrone CA[beams=7]').warnings[0]).toContain('1 to 6 beams')
  })
  it('notes the CA[beams=N] syntax when a rotation writes a plain CA', () => {
    const syntax = (text: string) =>
      [...run(text).notes].find((n) => n.includes('"CA[beams='))
    expect(syntax('Sandrone CA E')).toContain('after 3 condensed beams')
    expect(syntax('Sandrone CA E')).toContain('(1 to 3, up to 6 from C1)')
    expect(syntax('Sandrone CA[beams=2] E')).toBeUndefined()
    const c1 = simulateRotation({
      rotation: parseRotation('Sandrone CA E', [
        { characterKey: 'Sandrone', name: 'Sandrone' },
      ]),
      members,
      constellations: { Sandrone: 1 },
      elements: { Sandrone: 'cryo' },
      repeats: 1,
      keep: 'all',
    })
    expect([...c1.notes].find((n) => n.includes('CA[beams=6]'))).toContain(
      'Sandrone (C1+)'
    )
  })
  it('warns when a Charged Attack fires no condensed beams (a second one in a row at C0)', () => {
    const none = (text: string) =>
      run(text).warnings.filter((w) => w.includes('fired no condensed beams'))
    expect(none('Sandrone CA CA E')).toEqual([
      'Sandrone: "CA" fired no condensed beams: Fagio\'s Decoding Power was too high for any.',
    ])
    expect(none('Sandrone CA E CA E')).toEqual([])
  })
  it('releases the charge after that many beams', () => {
    // gcsim: charge[beams=2]@1 skill@165, charge[beams=1]@1 skill@105
    const two = run('Sandrone CA[beams=2] E')
    expect(two.actions[1].start - two.actions[0].start).toBe(164)
    expect(
      two.hits.filter((h) => h.label.startsWith('Condensed Beam'))
    ).toHaveLength(2)
    const one = run('Sandrone CA[beams=1] E')
    expect(one.actions[1].start - one.actions[0].start).toBe(104)
  })
  it('fires 6 beams at most from C1, 3 before, and says when it fired fewer', () => {
    const c1 = simulateRotation({
      rotation: parseRotation('Sandrone CA[beams=4] E', [
        { characterKey: 'Sandrone', name: 'Sandrone' },
      ]),
      members,
      constellations: { Sandrone: 1 },
      elements: { Sandrone: 'cryo' },
      repeats: 1,
      keep: 'all',
    })
    // gcsim (C1): charge[beams=4]@1 skill@285
    expect(c1.actions[1].start - c1.actions[0].start).toBe(284)
    const c0 = run('Sandrone CA[beams=4] E')
    expect(
      c0.hits.filter((h) => h.label.startsWith('Condensed Beam'))
    ).toHaveLength(3)
    expect([...c0.notes].some((n) => n.includes('3 beams at most'))).toBe(true)
  })
})

describe('Sandrone charge windup (gcsim b107b5d)', () => {
  // gcsim adds 25 frames of windup when she starts a charge from Idle, a dash, a jump or a swap;
  // after a cancel (her last animation still going) there is none
  const lengthOfCharge = (text: string) => {
    const sim = run(text)
    const charge = [...sim.actions].reverse().find((a) => a.text === 'CA')!
    return sim.actions.find((a) => a.start > charge.start)!.start - charge.start
  }
  it('starts from Idle after a wait that outlasts her last animation', () => {
    // gcsim: skill; wait(120); charge -> 224; skill; charge -> 199
    expect(lengthOfCharge('Sandrone E W2 CA E')).toBe(224)
    expect(lengthOfCharge('Sandrone E CA E')).toBe(199)
    // a wait inside the Skill's animation: the charge still cancels it
    expect(lengthOfCharge('Sandrone E W10f CA E')).toBe(199)
  })
  it('counts the normal attack’s whole animation and hitlag before Idle', () => {
    // gcsim: attack; charge -> 199; attack; wait(60); charge -> 224
    expect(lengthOfCharge('Sandrone N1 CA E')).toBe(199)
    expect(lengthOfCharge('Sandrone N1 W1 CA E')).toBe(224)
    expect(lengthOfCharge('Sandrone Q CA E')).toBe(199)
    expect(lengthOfCharge('Sandrone Q W1 CA E')).toBe(224)
  })
})
