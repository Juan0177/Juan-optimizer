// @vitest-environment node
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readBetaContent } from '../vite-plugin-released.mts'
import { ALIASES, characterPath, loadCharacters } from './characters.mts'
import { slugify } from './shell.mts'

const beta = readBetaContent(resolve(__dirname, '../beta-content.json'))
const characters = loadCharacters({
  siteUrl: 'https://example.org/',
  siteName: 'Stellar Optimizer',
  beta,
})

describe("the characters' pages", () => {
  it("have the characters' names as their addresses, each its own", () => {
    for (const character of characters)
      if (!ALIASES[character.key])
        expect(characterPath(character)).toBe(`${slugify(character.name)}/`)
    expect(new Set(characters.map(characterPath)).size).toBe(characters.length)
  })
})
