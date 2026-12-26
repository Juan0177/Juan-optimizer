import type { TeamOptShortfall } from '@genshin-optimizer/engine/optimizers/team'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RequirementsUnmet, SetRulesUnmet } from './RunUnmet'

vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDBMeta: () => ({ gender: 'F' }),
}))
vi.mock('@genshin-optimizer/gi/ui', () => ({
  CharacterName: ({ characterKey }: { characterKey: string }) => (
    <>{characterKey}</>
  ),
}))
vi.mock('./TeamOptResults', () => ({
  Shortfalls: ({
    shortfalls,
    optimized,
  }: {
    shortfalls: TeamOptShortfall[]
    optimized: boolean
  }) => (
    <span>
      {shortfalls
        .map(
          ({ value, min }) =>
            `ER ${+(value * 100).toFixed(1)}%, needs ${+(min * 100).toFixed(1)}%`
        )
        .join('; ')}
      {optimized ? '' : ' (kept)'}
    </span>
  ),
}))
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTranslation: () => ({
    t: (
      key: string,
      options?: string | { defaultValue?: string; [k: string]: unknown }
    ) => {
      if (key.startsWith('charNames_gen:')) return key.split(':')[1]
      if (typeof options === 'string') return options
      let out = options?.defaultValue ?? key
      for (const [k, v] of Object.entries(options ?? {}))
        if (k !== 'defaultValue') out = out.replaceAll(`{{${k}}}`, String(v))
      return out
    },
  }),
}))

afterEach(cleanup)

const er = (value: number, min: number): TeamOptShortfall[] => [
  { path: ['basic', 'enerRech_'], value, min },
]

// (audit: a set error named only the member with set rules, the kept teammates below their own
// automatic minimums left out)
describe('a failed run names the kept members below their own minimums', () => {
  it('on their own, where only they fall short', () => {
    const { container } = render(
      <RequirementsUnmet
        shortfalls={{}}
        kept={{ Mona: er(1.7, 2.62) }}
        teamData={undefined}
        automaticEr
      />
    )
    expect(container.textContent).toMatch(
      /^Mona keeps its build, below its own minimums:ER 170%, needs 262% \(kept\)Automatic ER works out/
    )
  })

  it('beside a member’s set rules', () => {
    render(
      <SetRulesUnmet
        characterKeys={['Xilonen']}
        kept={{ KaedeharaKazuha: er(1.85, 1.86) }}
        teamData={undefined}
      />
    )
    expect(
      screen.getByText(/No team build fits the allowed sets of/).textContent
    ).toContain('Xilonen')
    expect(
      screen.getByText(
        /KaedeharaKazuha keeps its build, below its own minimums/
      ).textContent
    ).toContain('ER 185%, needs 186% (kept)')
  })

  it('beside the minimums the search missed', () => {
    render(
      <RequirementsUnmet
        shortfalls={{ Xilonen: er(2.227, 2.288) }}
        kept={{ Furina: er(1.5, 2.463) }}
        teamData={undefined}
        automaticEr
      />
    )
    expect(screen.getByText(/ER 222.7%, needs 228.8%$/)).toBeTruthy()
    expect(
      screen.getByText(/Furina keeps its build, below its own minimums/)
        .textContent
    ).toContain('ER 150%, needs 246.3% (kept)')
  })

  it('names no kept member when none is below', () => {
    render(
      <RequirementsUnmet
        shortfalls={{ Xilonen: er(2.227, 2.288) }}
        teamData={undefined}
        automaticEr={false}
      />
    )
    expect(screen.queryByText(/keeps its build/)).toBeNull()
  })
})
