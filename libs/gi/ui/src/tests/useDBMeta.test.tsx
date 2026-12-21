// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase, initialWeapon } from '@genshin-optimizer/gi/db'
import { DatabaseContext, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

afterEach(cleanup)

/** Every save stamps the database's lastEdit: pages reading its other settings stay put */
describe('useDBMeta', () => {
  const setup = () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    let renders = 0
    function Gender() {
      renders++
      return <span>{useDBMeta().gender}</span>
    }
    render(
      <DatabaseContext.Provider
        value={{ databases: [database], database, setDatabase: () => {} }}
      >
        <Gender />
      </DatabaseContext.Provider>
    )
    return { database, renders: () => renders }
  }

  it('does not redraw when a save only stamps lastEdit', () => {
    const { database, renders } = setup()
    const before = renders()
    const lastEdit = database.dbMeta.get().lastEdit
    act(() => {
      database.weapons.new(initialWeapon('Akuoumaru'))
    })
    expect(database.dbMeta.get().lastEdit).not.toBe(lastEdit)
    expect(renders()).toBe(before)
  })

  it('redraws when a setting changes', () => {
    const { database, renders } = setup()
    const before = renders()
    act(() => {
      database.dbMeta.set({ gender: 'M' })
    })
    expect(renders()).toBe(before + 1)
    expect(screen.getByText('M')).toBeTruthy()
  })
})
