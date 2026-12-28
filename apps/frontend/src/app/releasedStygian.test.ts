import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  type BetaContent,
  readBetaContent,
  releasedOnlyPlugin,
} from '../../vite-plugin-released.mjs'

const root = join(__dirname, '../../../..')
const content = readBetaContent(join(root, 'apps/frontend/beta-content.json'))
const beta: BetaContent = {
  ...content,
  stygianSeasons: [5269015],
  stygianBosses: [1015061, 1015062],
}
const released = (file: string) => {
  const path = join(root, file)
  const code = readFileSync(path, 'utf8')
  const plugin = releasedOnlyPlugin(beta) as unknown as {
    transform: (code: string, id: string) => { code: string } | null
  }
  return plugin.transform(code, path)?.code ?? code
}

describe('a beta Stygian Onslaught season on the released site', () => {
  it('leaves no season, boss or freeze entry of it in the season data', () => {
    const file = 'engine/packages/fight/src/stygianSeasons.gen.json'
    const before = JSON.parse(readFileSync(join(root, file), 'utf8'))
    const after = JSON.parse(released(file))
    expect(after.seasons).toEqual(
      before.seasons.filter((s: { id: number }) => s.id !== 5269015)
    )
    expect(after.freezeImmune).toEqual(
      before.freezeImmune.filter((id: number) => id < 1015061)
    )
  })

  it.each([
    'engine/packages/fight/src/stygianBosses.ts',
    'engine/packages/fight/src/stygianFights.ts',
    'libs/gi/assets/src/stygian/index.ts',
    'libs/gi/page-team/src/Enemy/bossPlaySettings.tsx',
  ])('leaves none of its bosses in %s', (file) => {
    expect(released(file)).not.toMatch(/101506[12]/)
  })

  it('keeps every other boss', () => {
    for (const file of [
      'engine/packages/fight/src/stygianBosses.ts',
      'libs/gi/assets/src/stygian/index.ts',
    ])
      expect(released(file)).toContain('1014061')
  })
})
