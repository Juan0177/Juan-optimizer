/**
 * gcsim's other names for characters: each to our character, the table keyed by the character
 * (one per line), so the released-only build can drop an unreleased character's line: an alias
 * keyed line ("tsaritsa: 'Anastasya'") kept a beta name in that build
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { GCSIM_NAMES } from '../../gcsimNames'

describe("gcsim's names for characters", () => {
  it('each to our character (Aether and Lumine to the Traveler of that element)', () => {
    expect(GCSIM_NAMES['tsaritsa']).toBe('Anastasya')
    expect(GCSIM_NAMES['xl']).toBe('Xiangling')
    expect(GCSIM_NAMES['luminegeo']).toBe('TravelerGeo')
    for (const key of Object.values(GCSIM_NAMES))
      expect(allCharacterKeys).toContain(key)
  })

  it('kept by character, one line each: no line names a character it is not keyed by', () => {
    const source = readFileSync(join(__dirname, '../../gcsimNames.ts'), 'utf8')
    const keys = new Set<string>(allCharacterKeys)
    for (const line of source.split('\n')) {
      const named = [...line.matchAll(/'(\w+)'/g)]
        .map((m) => m[1])
        .filter((w) => keys.has(w))
      if (!named.length) continue
      const key = /^\s*(\w+):/.exec(line)?.[1]
      for (const name of named)
        expect({ line, key }).toEqual({ line, key: name })
    }
  })
})
