import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { infoManager } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'

/**
 * `infoMut(node, { name })` files the name under the node's path, and every display of that path
 * takes it: a sheet naming a stat's own path renames that stat on every sheet. A player report:
 * Furina's Fanfare "DMG Bonus" read as Ganyu's "Frostflake Arrow Bloom DMG Bonus".
 */
describe('sheet names', () => {
  it('no sheet renames a stat for all of them', async () => {
    const { getCharSheet } = await import('./Characters')
    for (const key of allCharacterKeys) getCharSheet(key, 'F')
    await import('./Weapons')
    await import('./Artifacts')
    expect(
      Object.keys(infoManager).filter((path) => !/^path_\d+$/.test(path))
    ).toEqual([])
  })
})
