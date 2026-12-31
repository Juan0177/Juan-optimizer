/**
 * Skill uses as a play records them (`skillUses`): the Energy counts a use's particles from them,
 * for every kit that does not mark its own (`PARTICLE_MARKED`).
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { PARTICLE_MARKED } from '../../particleSources'
import { play } from '../kit'

describe('Skill uses', () => {
  it('are recorded at every constellation, a charge left or not', () => {
    const uses = (key: CharacterKey, cons: number) =>
      play(`${key} E`, [key], { cons }).skillUses?.length ?? 0
    const lost = (Object.keys(kitModels) as CharacterKey[])
      .filter((key) => !PARTICLE_MARKED.has(key))
      .flatMap((key) =>
        [1, 2, 4, 6]
          .filter((cons) => uses(key, cons) < uses(key, 0))
          .map((cons) => `${key} C${cons}`)
      )
    expect(lost).toEqual([])
  })
})
