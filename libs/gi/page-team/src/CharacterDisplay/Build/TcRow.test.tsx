// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TcRow } from './TcRow'

// juanlab: il pulsante gc-web della build TC (prima in BuildTc, ora nella riga TcRow di Stellar)
const mocks = vi.hoisted(() => {
  const buildTc = {
    name: 'Furina TC',
    description: '',
    characterKey: 'Furina',
    weapon: { key: 'SplendorOfTranquilWaters', level: 90, refinement: 1 },
    artifact: {
      slots: {},
      substats: { type: 'max', stats: {}, rarity: 5 },
      sets: { GoldenTroupe: 4 },
    },
  }
  return {
    buildTc,
    gcweb: [] as Record<string, unknown>[],
    // (every write the row could make: none is expected from the gc-web button)
    writes: vi.fn(),
  }
})

vi.mock('@genshin-optimizer/gi/db-ui', async () => {
  const { createContext } = await import('react')
  return {
    TeamCharacterContext: createContext({
      teamId: 'team',
      teamCharId: 'teamChar',
      teamChar: { key: 'Furina' },
    }),
    useBuildTc: () => mocks.buildTc,
    useDatabase: () => ({
      teams: { setLoadoutDatum: mocks.writes },
      buildTcs: {
        remove: mocks.writes,
        new: mocks.writes,
        set: mocks.writes,
        get: () => undefined,
        forCharacter: () => [],
      },
    }),
    useDBMeta: () => ({ gender: 'F' }),
  }
})
vi.mock('@genshin-optimizer/gi/ui', () => ({
  genInputFromTc: (build: object) => ({ fromTc: build }),
  GcwebBuildButton: ({
    input,
    ...props
  }: { input: () => unknown } & Record<string, unknown>) => (
    <button
      type="button"
      onClick={() => mocks.gcweb.push({ ...props, input: input() })}
    >
      Artifacts for gc-web
    </button>
  ),
  GearRatingLine: () => null,
  showUndoToast: () => {},
  useBuildDelete: () => ({ request: () => {}, dialog: null }),
}))
vi.mock('@genshin-optimizer/engine/optimizers/team', () => ({
  tcBareGear: () => ({}),
}))
vi.mock('../../Benchmark/GearRatingProvider', () => ({
  GearRatingProvider: ({ children }: { children: ReactNode }) => (
    <>{children}</>
  ),
}))
vi.mock('../../Benchmark/rating', () => ({ tcGear: () => undefined }))
vi.mock('./TcGear', () => ({ TcGear: () => null }))
vi.mock('./BuildRow', () => ({
  BuildRow: ({
    children,
    actions,
  }: {
    children: ReactNode
    actions?: ReactNode
  }) => (
    <div>
      {children}
      <footer>{actions}</footer>
    </div>
  ),
  NameEditor: () => null,
  RowAction: ({ label }: { label: string }) => (
    <button type="button">{label}</button>
  ),
}))
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}))

afterEach(cleanup)

describe('TcRow', () => {
  it('offers the TC build’s 5 artifacts for gc-web, writing nothing', () => {
    render(
      <TcRow
        buildTcId="tc1"
        kind="tc"
        facts={[]}
        active={false}
        onUse={() => {}}
      />
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Artifacts for gc-web' })
    )
    expect(mocks.gcweb).toEqual([
      {
        compact: true,
        characterKey: 'Furina',
        gender: 'F',
        name: 'Furina TC',
        input: { fromTc: mocks.buildTc },
      },
    ])
    expect(mocks.writes).not.toHaveBeenCalled()
  })
})
