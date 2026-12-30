import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
// biome-ignore lint/style/noRestrictedImports: no script of the site
import { lazy, Suspense } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  MinErField,
  OptimizeTabLimits,
  otherWeaponCounts,
  RequirementsButton,
  WeaponCandidates,
} from './RunDialog'
import { RequirementTag } from './TeamOptSettings'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (
      key: string,
      fallback?: string | { defaultValue?: string; [k: string]: unknown },
      options?: Record<string, unknown>
    ) => {
      let out =
        typeof fallback === 'string'
          ? fallback
          : String(
              (fallback?.['count'] === 1 && fallback?.['defaultValue_one']) ||
                (fallback?.defaultValue ??
                  fallback?.['defaultValue_other'] ??
                  key)
            )
      for (const [k, v] of Object.entries(
        typeof fallback === 'string' ? (options ?? {}) : (fallback ?? {})
      ))
        if (!k.startsWith('defaultValue'))
          out = out.replaceAll(`{{${k}}}`, String(v))
      return out
    },
  }),
}))

it('keeps the run window up while a constraint’s name loads its translation', async () => {
  let finish!: () => void
  const loading = new Promise<void>((resolve) => {
    finish = resolve
  })
  // (a talent's stat: its name is in the character's own namespace, not loaded on this page)
  const TalentStat = lazy(async () => {
    await loading
    return { default: () => <>Passive DMG Bonus</> }
  })
  render(
    <Suspense fallback={<p>Loading team</p>}>
      <h1>Optimize gear</h1>
      <RequirementsButton
        characterName="Furina"
        minimums={[
          {
            key: '["passive2","member_dmg_"]:0',
            kind: 'stat',
            name: <TalentStat />,
            text: '≥ 28%',
          },
        ]}
        onClick={() => {}}
      />
    </Suspense>
  )

  fireEvent.mouseOver(
    screen.getByRole('button', { name: 'Constraints for Furina' })
  )
  const tooltip = await screen.findByRole('tooltip')
  expect(screen.getByRole('heading', { name: 'Optimize gear' })).toBeTruthy()
  expect(screen.queryByText('Loading team')).toBeNull()

  await act(async () => finish())
  expect(within(tooltip).getByText(/Passive DMG Bonus/)).toBeTruthy()
})

afterEach(cleanup)

it('says an Automatic Min ER assumes no Sacrificial Skill resets, with the time the rotation plays in with them, only when the two differ', async () => {
  const minEr = (sacrificialTimes?: { seconds: number; withResets: number }) =>
    render(
      <MinErField
        characterName="Faruzan"
        optConfigId="optConfig_0"
        statFilters={{}}
        calculated={194.6}
        sacrificialTimes={sacrificialTimes}
      />
    )
  const tip = async () => {
    fireEvent.mouseOver(
      screen.getByLabelText('Faruzan minimum ER (%)', { selector: 'span' })
    )
    return (await screen.findByRole('tooltip')).textContent
  }
  minEr({ seconds: 29, withResets: 19.1 })
  expect(await tip()).toContain(
    'ER assumes no Sacrificial Skill resets: a 29.0 s rotation (it plays in 19.1 s with them).'
  )
  cleanup()
  minEr()
  expect(await tip()).not.toContain('Sacrificial')
  cleanup()
  minEr({ seconds: 29, withResets: 29 })
  expect(await tip()).not.toContain('Sacrificial')
})

it('counts the weapons a member may get besides its own, and says it keeps its own when there are none', () => {
  const { rerender } = render(<WeaponCandidates count={0} />)
  expect(screen.getByText('Keeps its own weapon: no other to try')).toBeTruthy()
  rerender(<WeaponCandidates count={1} />)
  expect(screen.getByText('1 other weapon to try')).toBeTruthy()
  rerender(<WeaponCandidates count={3} />)
  expect(screen.getByText('3 other weapons to try')).toBeTruthy()
})

it('counts only the weapons a run may give a member besides the one it holds (audit: 0/0 weapons, “1 weapon candidates”)', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const weapon = (key: WeaponKey, level: number, location = '') =>
    database.weapons.new({
      key,
      level,
      ascension: level >= 80 ? 6 : 0,
      refinement: 1,
      location: location as never,
      lock: false,
    })
  const own = weapon('DullBlade', 1, charKeyToLocCharKey('Furina'))
  const furina = {
    characterKey: 'Furina',
    location: charKeyToLocCharKey('Furina'),
    weaponId: own,
  } as unknown as TeamOptMember
  const teamOpt = { ...initTeamOpt(), optimizeWeapons: true }
  const counts = () =>
    otherWeaponCounts(
      database,
      [furina],
      [furina],
      teamOpt,
      new Set([furina.location])
    )
  // (a starter weapon is hidden by default: nothing else to try)
  weapon('SilverSword', 1)
  expect(counts()).toEqual({ Furina: 0 })
  weapon('PrimordialJadeCutter', 90)
  expect(counts()).toEqual({ Furina: 1 })
  expect(
    otherWeaponCounts(
      database,
      [furina],
      [furina],
      { ...teamOpt, optimizeWeapons: false },
      new Set()
    )
  ).toEqual({})
})

it('draws a member’s sets and set effects as buttons named for that member, keeping the count (audit: the count was the only editor)', async () => {
  const onClick = vi.fn()
  render(
    <>
      <RequirementTag
        req={
          {
            key: 'sets',
            kind: 'sets',
            allowed4: 7,
            total: 61,
            allowed: Array.from({ length: 7 }, (_, i) => [`Set${i}`, [2, 4]]),
            excluded: Array.from({ length: 54 }, (_, i) => [
              `Other${i}`,
              [2, 4],
            ]),
          } as never
        }
        characterName="Xilonen"
        onClick={onClick}
      />
      <RequirementTag
        req={{
          key: 'effects',
          kind: 'effects',
          sets: ['Instructor'],
        }}
        characterName="Xilonen"
        onClick={onClick}
      />
    </>
  )
  const sets = screen.getByRole('button', {
    name: 'Edit sets for Xilonen: 7 of 61 allowed',
  })
  expect(sets.textContent).toContain('7/61 sets')
  expect(sets.getAttribute('aria-haspopup')).toBe('dialog')
  fireEvent.click(sets)
  expect(onClick).toHaveBeenCalledTimes(1)
  const effects = screen.getByRole('button', {
    name: 'Set effects for Xilonen: 1 by hand',
  })
  expect(effects.getAttribute('aria-haspopup')).toBe('dialog')
  // (hovered, the list of sets describes it: the name stays)
  fireEvent.mouseOver(sets)
  await screen.findByRole('tooltip')
  expect(
    screen.getByRole('button', {
      name: 'Edit sets for Xilonen: 7 of 61 allowed',
    })
  ).toBe(sets)
})

describe('a member’s limits from its Optimize tab (audit: “I didn’t set that”)', () => {
  const ER = JSON.stringify(['basic', 'enerRech_'])
  const HEALING = JSON.stringify(['total', 'heal_'])
  const setUp = (manualEr: boolean) => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const optConfigId = database.optConfigs.new({
      artSetExclusion: { GladiatorsFinale: [2, 4] },
      mainStatKeys: { sands: ['def_'], goblet: ['def_'], circlet: [] },
      statFilters: {
        [ER]: [{ value: 229, disabled: false }],
        [HEALING]: [{ value: 20, disabled: false }],
      },
    })
    render(
      <DatabaseContext.Provider
        value={{ database, databases: [database], setDatabase: vi.fn() }}
      >
        <OptimizeTabLimits
          characterName="Xilonen"
          optConfigId={optConfigId}
          manualEr={manualEr}
        />
      </DatabaseContext.Provider>
    )
    return { database, optConfigId }
  }

  it('says they come from the member’s Optimize tab, naming which, and clears them', () => {
    const { database, optConfigId } = setUp(true)
    expect(
      screen.getByText(
        'From Xilonen’s Optimize tab: sets, main stats, Min ER, constraints'
      )
    ).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: 'Clear Xilonen’s limits' })
    )
    const cleared = database.optConfigs.get(optConfigId)!
    expect(Object.values(cleared.artSetExclusion).flat()).toEqual([])
    expect(cleared.mainStatKeys.sands.length).toBeGreaterThan(1)
    expect(cleared.statFilters).toEqual({})
    expect(screen.queryByText(/Optimize tab/)).toBeNull()
  })

  it('leaves out an Automatic team’s manual Min ER, and keeps it on Clear', () => {
    const { database, optConfigId } = setUp(false)
    expect(
      screen.getByText(
        'From Xilonen’s Optimize tab: sets, main stats, constraints'
      )
    ).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: 'Clear Xilonen’s limits' })
    )
    expect(database.optConfigs.get(optConfigId)!.statFilters).toEqual({
      [ER]: [{ value: 229, disabled: false }],
    })
  })
})
