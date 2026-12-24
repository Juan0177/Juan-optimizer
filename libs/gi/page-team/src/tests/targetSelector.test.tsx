import { DataContext } from '@genshin-optimizer/gi/ui'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  TargetSelectorModal,
  type TargetSelectorModalProps,
} from '../CharacterDisplay/Tabs/TabOptimize/Components/TargetSelectorModal'
import { InApp, standInForBrowser } from './openTeam'
import { testTeam } from './testTeam'

beforeAll(standInForBrowser)
afterEach(cleanup)

/** The picker of a Hu Tao with a Crescent Pike */
function picker(props: Partial<TargetSelectorModalProps> = {}) {
  const team = testTeam([{ key: 'HuTao', weapon: 'CrescentPike' }])
  const { target: data, ...rest } = team.dataFor('HuTao').HuTao!
  const allFigures = vi.spyOn(data, 'getDisplay')
  const setTarget = vi.fn()
  const shown = (show: boolean) => (
    <InApp database={team.database}>
      <DataContext.Provider
        value={{ data, teamData: { HuTao: { target: data, ...rest } } }}
      >
        <TargetSelectorModal
          show={show}
          onClose={() => {}}
          setTarget={setTarget}
          showEmptyTargets
          {...props}
        />
      </DataContext.Provider>
    </InApp>
  )
  const { rerender } = render(shown(false))
  return { allFigures, setTarget, open: () => rerender(shown(true)) }
}

describe('the target picker', () => {
  it('works out the character’s figures only once it is open', () => {
    const { allFigures, open } = picker()
    expect(allFigures).not.toHaveBeenCalled()
    open()
    expect(allFigures).toHaveBeenCalled()
    screen.getByRole('dialog', { name: 'Select an optimization target' })
  })

  it('has the effects of the weapon the character holds, not of every other', () => {
    picker().open()
    screen.getByText('Crescent Pike')
    expect(screen.queryByText('Halberd')).toBeNull()
  })

  it('keeps the target of a weapon the character no longer holds', () => {
    picker({ selected: ['weapon:Halberd', 'dmg'] }).open()
    screen.getByText('Halberd')
  })
})
