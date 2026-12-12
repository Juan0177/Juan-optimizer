import { TALENT_LEVEL_KITS } from '@genshin-optimizer/engine/sim'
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

const kits = import.meta.glob('../../../../sim/src/kits/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
})

describe('kits whose simulation reads a talent level', () => {
  it('are all replayed for C3 and C5 (their levels change how they play)', () => {
    const reading = Object.entries(kits)
      .filter(
        ([path, source]) =>
          !path.endsWith('/common.ts') && /(skill|burst|auto)Index/.test(source)
      )
      .map(
        ([path]) => path.split('/').pop()!.replace(/\.ts$/, '') as CharacterKey
      )
    expect(reading.length).toBeGreaterThan(1)
    expect(reading.filter((k) => !TALENT_LEVEL_KITS.has(k))).toEqual([])
  })
})
