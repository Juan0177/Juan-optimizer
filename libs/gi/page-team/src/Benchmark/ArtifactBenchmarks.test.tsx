import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import type { GearRatingContextObj, RatedGear } from '@genshin-optimizer/gi/ui'
import { GearRatingContext } from '@genshin-optimizer/gi/ui'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { text } from '../tests/onPage'
import { InApp } from '../tests/openTeam'
import { testTeam } from '../tests/testTeam'
import { ArtifactBenchmarks } from './ArtifactBenchmarks'
import { ratingBy } from './rating'

afterEach(cleanup)

const mains = {
  flower: 'hp',
  plume: 'atk',
  sands: 'atk_',
  goblet: 'atk_',
  circlet: 'critRate_',
} as const
/** Five pieces with `rolls` average rolls of CRIT DMG */
const gear = (rolls: number): RatedGear => ({
  slots: Object.fromEntries(
    Object.entries(mains).map(([slotKey, mainStatKey]) => [
      slotKey,
      { mainStatKey, rarity: 5 },
    ])
  ),
  stats: { critDMG_: rolls * 6.62 },
})
const counting = (
  keys: SubstatKey[],
  by: GearRatingContextObj['by'] = 'team'
) => ratingBy({ keys, limits: {}, by })

function panel(
  context: GearRatingContextObj | null | undefined,
  of: RatedGear = gear(27)
) {
  const { container } = render(
    <InApp database={testTeam([]).database}>
      <GearRatingContext.Provider value={context}>
        <ArtifactBenchmarks gear={of} />
      </GearRatingContext.Provider>
    </InApp>
  )
  return text(container)
}

describe('artifact benchmarks', () => {
  it('names the tier reached, the way to the next and each standard', () => {
    const shown = panel(counting(['critRate_', 'critDMG_', 'atk_']))
    expect(shown).toMatch(/Casual27\.0 useful rolls\d+\.\d to Good/)
    expect(shown).toContain('KQM Standard')
    expect(shown.match(/%/g)?.length).toBeGreaterThanOrEqual(5)
  })

  it('has nothing for a member there is nothing to rate for', () => {
    expect(panel(null)).toBe('')
  })

  it('says why there is no rating', () => {
    expect(panel(counting([]))).toContain('changes the rotation’s damage')
    expect(panel(counting(['critDMG_']), { slots: {}, stats: {} })).toContain(
      'Equip artifacts'
    )
    expect(panel(undefined)).not.toContain('useful')
  })
})
