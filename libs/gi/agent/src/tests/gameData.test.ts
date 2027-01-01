import { describe, expect, it } from 'vitest'
import { allItems } from '../gameData'
import { loadNames } from '../names'
import { englishText } from './englishText'
import { testAgent } from './testAgent'

const { agent } = testAgent()

const search = async (input: object) => {
  const { data } = await agent.call('search_game_data', input)
  return data as { total: number; results: { name: string }[] }
}

/** What a text must not hold: markup, a value left unfilled, a number that is none */
const BROKEN = /\{\{|\}\}|<\/?[a-z]+>|undefined|NaN|\[object|\\n|\?%/

describe('game data', () => {
  it('finds by name, effect and kind', async () => {
    expect((await search({ query: 'homa' })).results[0]).toMatchObject({
      name: 'Staff of Homa',
      kind: 'weapon',
      rarity: 5,
    })
    const sets = await search({ query: 'burst dmg', kind: 'artifact set' })
    expect(sets.results.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['Noblesse Oblige', 'Emblem of Severed Fate'])
    )
    const pyro = await search({ kind: 'character', element: 'pyro' })
    expect(pyro.results.map(({ name }) => name)).toContain('Traveler (Pyro)')
    expect((await search({ query: 'no such thing' })).total).toBe(0)
  })

  it('answers with exact numbers', async () => {
    const homa = await agent.call('get_game_data', {
      name: 'Homa',
      refinement: 5,
    })
    expect(homa.text).toContain('atk 608, critDMG_ 66.2')
    expect(homa.text).toContain('HP increased by 40%')
    expect(homa.text).toContain('5★ polearm, limited banner')
    const steel = await agent.call('get_game_data', { name: 'Cool Steel' })
    expect(steel.text).toContain('3★ sword, common')
    const furina = await agent.call('get_game_data', { name: 'Furina' })
    expect(furina.text).toContain('hp 15307')
    expect(furina.text).toContain(
      'Signature weapon: Splendor of Tranquil Waters'
    )
    expect(furina.text).toContain('Gentilhomme Usher DMG: 10.73% Max HP')
    const lower = await agent.call('get_game_data', {
      name: 'Furina',
      talentLevel: 1,
    })
    expect(lower.text).toContain('Gentilhomme Usher DMG: 5.96% Max HP')
  })

  it('has a clean page for every character, weapon and set', async () => {
    const items = await allItems(await loadNames(englishText), englishText)
    expect(items.length).toBeGreaterThan(350)
    for (const { name, kind } of items) {
      const { text } = await agent.call('get_game_data', { name, kind })
      expect(text, name).not.toMatch(BROKEN)
      expect(text.length, name).toBeGreaterThan(30)
    }
  })

  // the game's tables count parameters that are always 0, which our stats leave out
  it('reads the numbers of a talent from the right place', async () => {
    const numbersOf = async (name: string, talent: string) => {
      const { data } = await agent.call('get_game_data', {
        name,
        kind: 'character',
      })
      const { talents } = data as {
        talents: { talent: string; numbers: Record<string, string> }[]
      }
      return talents.find((t) => t.talent === talent)!.numbers
    }
    expect(await numbersOf('Ayaka', 'auto')).toMatchObject({
      '4-Hit DMG': '44.8%×3',
      '5-Hit DMG': '154.5%',
      'Charged Attack Stamina Cost': '20',
      'Low/High Plunge DMG': '253%/316%',
    })
    expect(await numbersOf('Mona', 'burst')).toMatchObject({
      'DMG Bonus': '60%',
      'Energy Cost': '60',
    })
    expect(await numbersOf('Clorinde', 'auto')).toMatchObject({
      '5-Hit DMG': '177.9%',
      'Charged Attack Stamina Cost': '20',
    })
  })

  it('has a likely number in every line of every talent', async () => {
    const items = await allItems(await loadNames(englishText), englishText)
    const odd: string[] = []
    for (const { name, kind } of items.filter((i) => i.kind === 'character')) {
      const { data } = await agent.call('get_game_data', { name, kind })
      const { talents } = data as {
        talents: { talent: string; numbers: Record<string, string> }[]
      }
      for (const { talent, numbers } of talents)
        for (const [line, number] of Object.entries(numbers)) {
          const value = Number.parseFloat(number)
          const isLikely = /Stamina Cost$/.test(line)
            ? value >= 5 && value <= 60
            : /^CD$/.test(line)
              ? value >= 1 && value <= 60
              : /^Energy Cost$/.test(line)
                ? value >= 20 && value <= 90
                : !/^\d+(?:\.\d+)?%/.test(number) || value < 1950
          if (!isLikely) odd.push(`${name}, ${talent}: ${line} ${number}`)
        }
    }
    expect(odd).toEqual([])
  })

  it('names the closest ones when there is none', async () => {
    await expect(
      agent.call('get_game_data', { name: 'Raidn', kind: 'character' })
    ).rejects.toThrow(/No character is called "Raidn".*Raiden Shogun/)
  })
})
