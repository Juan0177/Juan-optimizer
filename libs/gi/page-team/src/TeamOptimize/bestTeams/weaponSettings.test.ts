// juanlab: find the best teams, tests of the weapon settings of new TC builds
import { kqmExcludedWeapons } from '@genshin-optimizer/engine/optimizers/kqm'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it } from 'vitest'
import { readPrefs, sourceModeOf, writePrefs } from './prefs'
import type { WeaponSettings } from './weaponSettings'
import {
  readWeaponSettings,
  weaponSettingsKey,
  weaponSettingsOf,
  weaponsOfType,
  withWeaponSettings,
} from './weaponSettings'

const chosen: WeaponSettings = {
  excludedWeapons: ['StaffOfHoma', 'DragonsBane'],
  weaponList: 2,
  refinements: { FavoniusLance: 3 },
  refinementBp: 5,
}
beforeEach(() => localStorage.clear())

describe('the weapon settings', () => {
  it('are KQM’s defaults until changed, and only they change its settings', () => {
    const same = withWeaponSettings(defaultTeamOptKqm, {})
    expect([...kqmExcludedWeapons(same)].sort()).toEqual(
      [...kqmExcludedWeapons(defaultTeamOptKqm)].sort()
    )
    const tab = { ...defaultTeamOptKqm, standard: 'top' as const }
    const next = withWeaponSettings(tab, chosen)
    expect(next.standard).toBe('top')
    expect(weaponSettingsOf(next)).toMatchObject(chosen)
    // (back to the defaults: nothing of the choice stays)
    expect(
      weaponSettingsKey(weaponSettingsOf(withWeaponSettings(next, {})))
    ).toBe(weaponSettingsKey())
  })

  it('give every weapon of a type at its refinement', () => {
    const lances = weaponsOfType(
      'polearm',
      withWeaponSettings(defaultTeamOptKqm, chosen)
    )
    const at = (key: string) => lances.find((w) => w.key === key)?.refinement
    expect(at('FavoniusLance')).toBe(3)
    expect(at('StaffOfHoma')).toBe(1)
    expect(at('Deathmatch')).toBe(5)
    expect(at('FavoniusSword')).toBeUndefined()
  })

  it('have the same key however they were made', () => {
    expect(weaponSettingsKey(weaponSettingsOf(defaultTeamOptKqm))).toBe(
      weaponSettingsKey()
    )
    expect(
      weaponSettingsKey({
        ...chosen,
        excludedWeapons: ['DragonsBane', 'StaffOfHoma'],
      })
    ).toBe(weaponSettingsKey(chosen))
    expect(weaponSettingsKey(chosen)).not.toBe(weaponSettingsKey())
  })

  it('are read back from the browser, without what is not valid', () => {
    expect(readWeaponSettings(undefined)).toBeUndefined()
    expect(readWeaponSettings('x')).toBeUndefined()
    expect(
      readWeaponSettings({
        excludedWeapons: ['StaffOfHoma', 'Nothing'],
        refinements: { FavoniusLance: 9, DragonsBane: 2 },
        refinement4: 0,
        refinement5: 2,
      })
    ).toMatchObject({
      excludedWeapons: ['StaffOfHoma'],
      refinements: { DragonsBane: 2 },
      refinement5: 2,
    })
  })

  it('are kept with the mode and the switch', () => {
    const prefs = {
      ...readPrefs(),
      mode: 'mine' as const,
      fill: true,
      weapons: chosen,
    }
    writePrefs(prefs)
    const read = readPrefs()
    expect(read).toMatchObject({ mode: 'mine', fill: true })
    expect(weaponSettingsKey(read.weapons)).toBe(weaponSettingsKey(chosen))
    expect(sourceModeOf(read)).toBe('fill')
    // (the switch is of that mode alone)
    expect(sourceModeOf({ ...read, mode: 'tc' })).toBe('tc')
    expect(sourceModeOf({ ...read, fill: undefined })).toBe('mine')
    localStorage.setItem('juanlabBestTeams', '{"mode":"x","fill":1}')
    expect(sourceModeOf(readPrefs())).toBe('mixed')
  })
})
