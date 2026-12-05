import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../parse'
import { simulateRotation } from '../simulate'

function run(
  text: string,
  members: CharacterKey[],
  cons: Partial<Record<CharacterKey, number>> = {}
) {
  return simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    constellations: cons,
    repeats: 1,
    keep: 'all',
  })
}

describe('Vesna constellations', () => {
  it('C1: four max-level Windborne Swords, the first one free', () => {
    const sim = run('Vesna E E E Q E E N6 E N6 E W1', ['Vesna'], { Vesna: 1 })
    expect(
      sim.hits.filter(
        (h) => h.label === 'Windborne Blade Lv. 3 Spirit Blade Final'
      )
    ).toHaveLength(4)
    expect(sim.notes.some((n) => n.includes('Waited'))).toBe(false)
  })

  it('C1: the free first Lv. 3 needs no Sword Essence', () => {
    const sim = run('Vesna E E E E W1', ['Vesna'], { Vesna: 1 })
    expect(
      sim.hits.filter(
        (h) => h.label === 'Windborne Blade Lv. 3 Spirit Blade Final'
      )
    ).toHaveLength(1)
    expect(sim.notes.some((n) => n.includes('Waited'))).toBe(false)
  })

  it('C1: the last max-level use’s Spirit Blades still count as in Armed for Action', () => {
    const sim = run('Vesna E E E Q E E N6 E N6 E W1', ['Vesna'], { Vesna: 1 })
    const blades = sim.hits.filter((h) =>
      h.label.startsWith('Windborne Blade Lv. 3 Spirit Blade')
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
    const blade = sim.hits.find((h) => h.label === 'Windborne Blade Lv. 1')!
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
      expect.stringContaining('requires a Normal Attack'),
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
    const full = run('Vesna E N1 CA E N1 CA E E Q N1 CA E N1 CA E -> Mona E', [
      'Vesna',
      'Mona',
    ])
    expect(
      full.hits.filter(
        (h) => h.label === 'Windborne Blade Lv. 3 Spirit Blade Final'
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

  it('Armed for Action gives 2, Normal and Charged Attacks points, a Windborne Blade spends one, the mode’s end loses them', () => {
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
    expect(sim.buffWindows.some((w) => w.path.includes('Sword Essence'))).toBe(
      false
    )
  })
})
