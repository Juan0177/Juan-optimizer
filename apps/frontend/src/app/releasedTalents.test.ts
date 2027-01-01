import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  keepLive,
  readBetaContent,
  releasedOnlyPlugin,
} from '../../vite-plugin-released.mjs'

const root = join(__dirname, '../../../..')
const beta = readBetaContent(join(root, 'apps/frontend/beta-content.json'))
type Texts = Record<string, { skillParams?: Record<string, string> }>
const textsOf = (key: string): Texts =>
  JSON.parse(
    readFileSync(
      join(
        root,
        `libs/gi/dm-localization/assets/locales/en/char_${key}_gen.json`
      ),
      'utf8'
    )
  )
const liveTextsOf = (key: string) => {
  const texts = textsOf(key)
  keepLive(key, texts, beta)
  return texts
}
const ofBeta = new RegExp(
  [...beta.characters, ...beta.leakNames, ...(beta.otherNames ?? [])].join('|')
)

describe('the talents of a character whom a beta changes, on the released site', () => {
  it.each(beta.kitUpdates ?? [])('say nothing of it for %s', (key) => {
    expect(JSON.stringify(textsOf(key))).toMatch(ofBeta)
    expect(JSON.stringify(liveTextsOf(key))).not.toMatch(ofBeta)
  })

  it.each(
    Object.entries(beta.kitRows ?? {})
  )('have only the live lines in the tables of %s', (key, added) => {
    const [all, live] = [textsOf(key), liveTextsOf(key)]
    for (const [talent, { skillParams = {} }] of Object.entries(all)) {
      const isAdded = (row: string) => added[talent]?.includes(Number(row))
      expect(live[talent]?.skillParams ?? {}).toEqual(
        Object.fromEntries(
          Object.entries(skillParams).filter(([row]) => !isAdded(row))
        )
      )
      for (const row of added[talent] ?? [])
        expect(Object.keys(skillParams)).toContain(`${row}`)
    }
  })

  it('stay as they are for everyone else', () => {
    expect(liveTextsOf('Xiangling')).toEqual(textsOf('Xiangling'))
  })
})

it('has none of the teams and rotations a beta adds and changes', () => {
  const { transform } = releasedOnlyPlugin(beta) as unknown as {
    transform: (code: string, id: string) => { code: string } | null
  }
  const file = join(root, 'libs/gi/agent/src/foundTeamsBeta.json')
  expect(transform(readFileSync(file, 'utf8'), file)?.code).toBe('{}')
})
