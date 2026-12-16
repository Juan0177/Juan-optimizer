// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import { act, renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import { captureRunGear, useRunGearKey } from './runGear'

function setup() {
  const db = new ArtCharDatabase(1, new SandboxStorage({}))
  const teamCharId = db.teamChars.new('Fischl')
  const teamId = db.teams.new({
    loadoutData: [{ teamCharId, buildType: 'equipped' }] as LoadoutDatum[],
  })
  const add = (location: '' | 'Fischl' = '') =>
    db.arts.new({
      setKey: 'Instructor',
      slotKey: 'flower',
      mainStatKey: 'hp',
      location,
      level: 4,
      rarity: 4,
      lock: false,
      substats: [{ key: 'atk', value: 14 }],
    })
  const original = add('Fischl')
  const incoming = add()
  const spare = add()
  const weapon = db.weapons.new({
    key: 'SkywardHarp',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: '',
    lock: false,
  })
  const member = teamOptMembers(db, teamId)[0]
  const gear = {
    builds: { Fischl: { ...member.artifactIds, flower: incoming } },
    weapons: { Fischl: weapon },
  }
  const snapshot = captureRunGear(db, teamId)
  const live = renderHook(() => useRunGearKey(db, teamId, gear))
  expect(live.result.current).toBe(snapshot(gear))
  return {
    db,
    teamId,
    teamCharId,
    gear,
    snapshot,
    live,
    original,
    incoming,
    spare,
    add,
    weapon,
    member,
  }
}

it('checks the pieces worn and selected when the run started, ignoring unrelated edits', () => {
  const { db, gear, snapshot, live, original, incoming, spare, add } = setup()
  const before = live.result.current
  act(() => {
    db.arts.set(spare, { level: 8 })
    db.arts.set(incoming, { lock: true })
    add()
  })
  expect(live.result.current).toBe(before)
  act(() => {
    db.arts.set(incoming, { level: 8 })
  })
  expect(live.result.current).not.toBe(before)
  expect(snapshot(gear)).toBe(before)
  act(() => {
    db.arts.set(incoming, { level: 4 })
  })
  expect(live.result.current).toBe(before)
  act(() => {
    db.arts.set(original, { substats: [{ key: 'def', value: 16 }] })
  })
  expect(live.result.current).not.toBe(before)
})

it('notices transfers, saved loadouts and missing pieces', () => {
  const { db, teamId, teamCharId, live, incoming, spare } = setup()
  const before = live.result.current
  act(() => {
    db.arts.set(incoming, { location: 'Amber' })
  })
  expect(live.result.current).not.toBe(before)
  act(() => {
    db.arts.set(incoming, { location: '' })
  })
  expect(live.result.current).toBe(before)
  const buildId = db.builds.new({
    characterKey: 'Fischl',
    artifactIds: { flower: spare },
  })
  act(() => {
    db.teams.setLoadoutDatum(teamId, teamCharId, { buildType: 'real', buildId })
  })
  const saved = live.result.current
  expect(saved).not.toBe(before)
  act(() => {
    db.arts.set(spare, { level: 8 })
  })
  expect(live.result.current).not.toBe(saved)
  const upgraded = live.result.current
  act(() => {
    db.arts.remove(incoming)
  })
  expect(live.result.current).not.toBe(upgraded)
})

it('tracks weapons on both sides of the comparison', () => {
  const { db, live, weapon, member } = setup()
  const before = live.result.current
  act(() => {
    db.weapons.set(weapon, { refinement: 2 })
  })
  const refined = live.result.current
  expect(refined).not.toBe(before)
  act(() => {
    db.weapons.set(member.weaponId, { level: 5 })
  })
  expect(live.result.current).not.toBe(refined)
})
