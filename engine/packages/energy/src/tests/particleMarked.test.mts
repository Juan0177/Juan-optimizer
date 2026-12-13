import { PARTICLE_MARKED } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'

declare global {
  interface ImportMeta {
    glob(
      pattern: string,
      options: { query: '?raw'; import: 'default'; eager: true }
    ): Record<string, string>
  }
}

const kits = import.meta.glob('../../../sim/src/kits/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
})

describe('kits that mark their particle drops', () => {
  it('are all counted by their markers alone (none in a window: no particles)', () => {
    const marking = Object.entries(kits)
      .filter(
        ([path, source]) =>
          !path.endsWith('/common.ts') && source.includes('particleMarker(')
      )
      .map(
        ([path]) => path.split('/').pop()!.replace(/\.ts$/, '') as CharacterKey
      )
    expect(marking.length).toBeGreaterThan(1)
    expect(marking.filter((k) => !PARTICLE_MARKED.has(k))).toEqual([])
  })
})
