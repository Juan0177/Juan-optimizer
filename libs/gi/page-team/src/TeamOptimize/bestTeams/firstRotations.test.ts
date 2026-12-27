import { parseRotation, templateProblems } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import {
  type FirstRotationStart,
  guideSite,
  guideUrl,
  startsFor,
  withoutBursts,
  withStart,
} from './firstRotations'
import starts from './firstRotations.json'

const namesOf = (members: readonly string[]) =>
  members.map((k) => ({ characterKey: k as CharacterKey, name: k }))

const all = starts as FirstRotationStart[]

describe('the first rotations of the guides', () => {
  it('are of known characters, once each', () => {
    const seen = new Set<string>()
    for (const { members, start, guide } of all) {
      expect(new Set(members).size).toBe(4)
      for (const k of members) expect(allCharacterKeys).toContain(k)
      expect(guide).toMatch(/^[a-z-]+$/)
      const id = `${[...members].sort().join()} ${start}`
      expect(seen.has(id)).toBe(false)
      seen.add(id)
    }
  })

  it.each([...new Set(all.map((s) => s.start))])('%s plays clean', (start) => {
    const { members } = all.find((s) => s.start === start)!
    expect(parseRotation(start, namesOf(members)).warnings).toEqual([])
    const other = members.find((k) => !start.includes(k))!
    const { problems } = templateProblems({
      members,
      text: `${other} N1`,
      opener: start,
    })
    expect(problems).toEqual([])
  })
})

describe('startsFor', () => {
  it('gives the team’s own first', () => {
    const [first] = startsFor(['Skirk', 'Escoffier', 'Furina', 'Shenhe'])
    expect(first).toMatchObject({
      start: 'Skirk tE N1',
      guide: 'skirk',
      exact: true,
    })
  })

  it('else another team’s, by who is in this one', () => {
    const found = startsFor(['Varesa', 'Chevreuse', 'Beidou', 'Aino'])
    expect(found.length).toBeGreaterThan(0)
    for (const { start, exact } of found) {
      expect(exact).toBe(false)
      expect(start).toMatch(/^Varesa /)
    }
    expect(new Set(found.map((s) => s.start)).size).toBe(found.length)
  })

  it('says whose guide it is, with its page', () => {
    const [danica] = startsFor(['Sandrone', 'YaeMiko', 'Odette', 'Danica'])
    expect(danica).toMatchObject({ start: 'Danica E', exact: true })
    expect(guideSite(danica!)).toBe('Prydwen')
    expect(guideUrl(danica!)).toBe(
      'https://www.prydwen.gg/genshin-impact/characters/anastasya'
    )
    expect(guideSite({ guide: 'skirk' })).toBe('KQM')
    expect(guideUrl({ guide: 'skirk' })).toBe(
      'https://keqingmains.com/q/skirk-quickguide/'
    )
  })

  it('none for who has none', () => {
    expect(startsFor(['Amber', 'Kaeya', 'Barbara', 'Noelle'])).toEqual([])
  })
})

describe('withoutBursts', () => {
  const names = namesOf(['Skirk', 'Furina', 'Qiqi', 'Escoffier'])
  const strip = (text: string) => withoutBursts(text, names)
  it('leaves the Bursts out, and who only had one', () => {
    expect(strip('Furina E D Q -> Escoffier Q -> Qiqi EQ N1 -> Furina')).toBe(
      'Furina E D -> Qiqi E N1 -> Furina'
    )
    expect(strip('Furina E Q? N1')).toBe('Furina E N1')
  })

  it('keeps Skirk’s in her Seven-Phase Flash', () => {
    expect(strip('Furina E Q -> Skirk tE Q N5')).toBe(
      'Furina E -> Skirk tE Q N5'
    )
    expect(strip('Skirk Q -> Furina E')).toBe('Furina E')
  })

  it('says nothing of one in a condition or with a fallback', () => {
    expect(strip('Furina E Q/N3')).toBeUndefined()
    expect(strip('Furina [Q N3]?')).toBeUndefined()
    expect(strip('{Furina Q? -> Qiqi E | Qiqi N1}')).toBeUndefined()
  })
})

describe('withStart', () => {
  const names = namesOf(['Skirk', 'Furina', 'Shenhe', 'Escoffier'])
  it('puts it before the loop, unless the loop begins so', () => {
    expect(withStart('Skirk tE N1', 'Furina E -> Skirk tE N5', names)).toBe(
      'Skirk tE N1 -> Furina E -> Skirk tE N5'
    )
    expect(withStart('Skirk tE N1', 'Skirk tE N5 -> Furina E', names)).toBe(
      undefined
    )
  })
})
