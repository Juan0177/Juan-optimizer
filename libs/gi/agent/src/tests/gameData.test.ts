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
const BROKEN = /\{\{|\}\}|<\/?[a-z]+>|undefined|NaN|\[object|\\n/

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

  it('names the closest ones when there is none', async () => {
    await expect(
      agent.call('get_game_data', { name: 'Raidn', kind: 'character' })
    ).rejects.toThrow(/No character is called "Raidn".*Raiden Shogun/)
  })
})
