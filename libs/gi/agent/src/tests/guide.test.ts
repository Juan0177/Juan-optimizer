import { actionVariants, parseRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { beforeAll, describe, expect, it } from 'vitest'
import type { AgentNames } from '../names'
import { loadNames } from '../names'
import { ownNotation, rotationExamples } from '../tools/guide'
import { englishText } from './englishText'
import { testAgent } from './testAgent'

let names: AgentNames
beforeAll(async () => {
  names = await loadNames(englishText)
})
const { agent } = testAgent()

/** The members a rotation names, as a team has them */
const membersOf = (rotation: string) =>
  rotation.split('->').map((step) => {
    const [first = '', second = ''] = step.trim().split(' ')
    const written = first === 'Hu' ? `${first} ${second}` : first
    const characterKey = names.character(written)
    return { characterKey, name: names.characterName(characterKey) }
  })

describe('the rotation guide', () => {
  it.each(rotationExamples)('is right about %s', (rotation) => {
    const { steps, warnings } = parseRotation(rotation, membersOf(rotation))
    expect(warnings).toEqual([])
    expect(steps.every(({ actions }) => actions.length)).toBe(true)
  })

  it('shows every example, and only taps as E', async () => {
    const { text } = await agent.call('get_guide', { topic: 'rotation' })
    for (const example of rotationExamples) expect(text).toContain(example)
    expect(text).not.toMatch(/\btE\b/)
  })

  it.each(
    Object.entries(ownNotation).flatMap(([key, own]) =>
      Object.keys(own).map((written) => [key as CharacterKey, written] as const)
    )
  )('is right about %s %s', (characterKey, written) => {
    const read = (text: string) =>
      parseRotation(`Main ${text}`, [{ characterKey, name: 'Main' }])
    expect(read(written).warnings).toEqual([])
    // (it says something: without what is in brackets it reads otherwise)
    const plain = written.replace(/\[[a-z_]+(=[\d.]+)?\]/g, '')
    if (plain !== written)
      expect(read(written).steps).not.toEqual(read(plain).steps)
  })

  it('knows every character the simulator has own words for', () => {
    expect(
      allCharacterKeys.filter(
        (key) => actionVariants(key, 6).length && !ownNotation[key]
      )
    ).toEqual([])
  })

  it('tells who can hold a Skill, and what only these characters have', async () => {
    const { text } = await agent.call('get_guide', {
      topic: 'rotation',
      characters: ['Beidou', 'Raiden', 'Kazuha'],
    })
    expect(text).toContain('Beidou hE[stacks=1]: held for one stack')
    expect(text).toMatch(/Skills that can be held \(hE\): Beidou, .*Kazuha$/)
    const none = await agent.call('get_guide', {
      topic: 'rotation',
      characters: ['Raiden'],
    })
    expect(none.text).toMatch(/None of their Skills can be held\.$/)
  })
})
