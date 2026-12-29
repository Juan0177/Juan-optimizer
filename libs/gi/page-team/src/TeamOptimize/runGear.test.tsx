// @vitest-environment jsdom

import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  type TeamOptResult,
  teamOptResultGear,
} from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import {
  ArtCharDatabase,
  initTeamOpt,
  type LoadoutDatum,
} from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import {
  equipTeamResult,
  restoreTeamBuilds,
  saveTeamResult,
  undoTeamEquip,
} from './apply'
import { captureRunGear } from './runGear'
import { useTeamOptRun } from './useTeamOptRun'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({ i18n: {} }),
}))

function openRun(database: ArtCharDatabase, teamId: string) {
  return renderHook(() => useTeamOptRun(teamId), {
    wrapper: ({ children }) => (
      <DatabaseContext.Provider
        value={{ database, databases: [database], setDatabase: vi.fn() }}
      >
        {children}
      </DatabaseContext.Provider>
    ),
  }).result
}

function setup(saved = false, borrowed = false) {
  const storage = new SandboxStorage({})
  const db = new ArtCharDatabase(1, storage)
  const teamCharId = db.teamChars.new('Fischl')
  const second = db.teamChars.new('Amber')
  const add = (location: '' | 'Fischl' | 'Amber' | 'Yoimiya' = '') =>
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
  const original = add(saved ? '' : 'Fischl')
  const incoming = add(borrowed ? 'Yoimiya' : '')
  const spare = add()
  const other = add('Amber')
  const replacement = add()
  const bow = () =>
    db.weapons.new({
      key: 'SkywardHarp',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: '',
      lock: false,
    })
  const weapon = bow()
  const buildId = saved
    ? db.builds.new({
        characterKey: 'Fischl',
        artifactIds: { flower: original },
        weaponId: bow(),
      })
    : undefined
  const teamId = db.teams.new({
    loadoutData: [
      { teamCharId, buildType: saved ? 'real' : 'equipped', buildId },
      { teamCharId: second, buildType: 'equipped' },
    ] as LoadoutDatum[],
  })
  const [member, teammate] = teamOptMembers(db, teamId)
  const evaluation = {
    total: 100,
    members: { Fischl: 50, Amber: 50 },
    attacks: {},
    unmet: {},
  }
  const gear = {
    builds: {
      Fischl: { ...member.artifactIds, flower: incoming },
      Amber: { ...teammate.artifactIds, flower: replacement },
    },
    weapons: { Fischl: weapon, Amber: teammate.weaponId },
    before: evaluation,
    after: evaluation,
    optimized: ['Fischl', 'Amber'],
    rounds: 1,
  } satisfies TeamOptResult
  const snapshot = captureRunGear(db, teamId)
  const gearKey = snapshot(gear)
  db.teamOptResults.setRun(teamId, {
    teamOpt: initTeamOpt(),
    savedAt: 1,
    seconds: 1,
    result: gear,
    gearKey,
  })
  const live = openRun(db, teamId)
  expect(live.current.state.type).toBe('done')
  expect(live.current.gearChanged).toBe(false)
  return {
    db,
    storage,
    teamId,
    gear,
    snapshot,
    gearKey,
    live,
    original,
    incoming,
    spare,
    other,
    replacement,
    add,
    weapon,
    bow,
    member,
    buildId,
  }
}

it.each([
  false,
  true,
])('keeps full and partial Equip and Undo fresh (saved build %s)', (saved) => {
  const {
    db,
    teamId,
    gear,
    live,
    original,
    incoming,
    other,
    replacement,
    weapon,
    member,
  } = setup(saved)
  const current = () => teamOptMembers(db, teamId)
  for (const all of [true, false]) {
    act(() =>
      equipTeamResult(
        db,
        teamId,
        gear,
        all ? undefined : { members: ['Fischl'] }
      )
    )
    expect(current()[0]).toMatchObject({
      artifactIds: { flower: incoming },
      weaponId: weapon,
    })
    expect(current()[1].artifactIds.flower).toBe(all ? replacement : other)
    expect(live.current.gearChanged).toBe(false)
    act(() => {
      expect(undoTeamEquip(db, teamId)).toBe(true)
    })
    expect(current()[0]).toMatchObject({
      artifactIds: { flower: original },
      weaponId: member.weaponId,
    })
    expect(live.current.gearChanged).toBe(false)
  }
})

it.each([
  false,
  true,
])('accepts Save and Restore with a new or updated build (update %s)', (update) => {
  const { db, teamId, live, gear, incoming, buildId, spare } = setup(update)
  act(() =>
    saveTeamResult(
      db,
      teamId,
      gear,
      'Saved',
      update ? { update: ['Fischl'] } : undefined
    )
  )
  const [member] = teamOptMembers(db, teamId)
  expect(member.loadoutDatum.buildType).toBe('real')
  if (update) expect(member.loadoutDatum.buildId).toBe(buildId)
  expect(member.artifactIds.flower).toBe(incoming)
  expect(live.current.gearChanged).toBe(false)
  act(() => {
    expect(restoreTeamBuilds(db, teamId)).toBe(true)
  })
  expect(live.current.gearChanged).toBe(false)
  if (buildId) {
    act(() => {
      db.builds.set(buildId, { artifactIds: { flower: spare } })
    })
    expect(live.current.gearChanged).toBe(true)
  }
})

it('allows Equip to return an outgoing piece to the original outside owner and Undo to reverse it', () => {
  const { db, teamId, gear, live, original, incoming } = setup(false, true)
  act(() => equipTeamResult(db, teamId, gear))
  expect(db.arts.get(original)?.location).toBe('Yoimiya')
  expect(live.current.gearChanged).toBe(false)
  act(() => {
    expect(undoTeamEquip(db, teamId)).toBe(true)
  })
  expect(db.arts.get(incoming)?.location).toBe('Yoimiya')
  expect(live.current.gearChanged).toBe(false)
})

it('checks every slot independently and rejects unrelated artifacts and weapons', () => {
  const { db, live, original, incoming, spare, bow, weapon } = setup()
  act(() => {
    db.arts.set(incoming, { location: 'Fischl' })
  })
  expect(live.current.gearChanged).toBe(false)
  act(() => {
    db.arts.set(spare, { location: 'Fischl' })
  })
  expect(live.current.gearChanged).toBe(true)
  act(() => {
    db.arts.set(original, { location: 'Fischl' })
  })
  expect(live.current.gearChanged).toBe(false)
  act(() => {
    db.weapons.set(bow(), { location: 'Fischl' })
  })
  expect(live.current.gearChanged).toBe(true)
  act(() => {
    db.weapons.set(weapon, { location: 'Fischl' })
  })
  expect(live.current.gearChanged).toBe(false)
})

it('checks both sides after Equip, ignoring unrelated edits and locks', () => {
  const {
    db,
    teamId,
    gear,
    snapshot,
    gearKey,
    live,
    original,
    incoming,
    spare,
    add,
  } = setup()
  act(() => {
    db.arts.set(spare, { level: 8 })
    db.arts.set(incoming, { lock: true })
    add()
  })
  expect(live.current.gearChanged).toBe(false)
  act(() => {
    db.arts.set(incoming, { level: 8 })
  })
  expect(live.current.gearChanged).toBe(true)
  expect(snapshot(gear)).toBe(gearKey)
  act(() => {
    db.arts.set(incoming, { level: 4 })
    equipTeamResult(db, teamId, gear)
  })
  expect(live.current.gearChanged).toBe(false)
  act(() => {
    db.arts.set(original, { substats: [{ key: 'def', value: 16 }] })
  })
  expect(live.current.gearChanged).toBe(true)
})

it('retains a result with a deleted piece through reload and flags it', () => {
  const { db, storage, live, incoming, teamId } = setup()
  act(() => {
    db.arts.remove(incoming)
  })
  expect(live.current.gearChanged).toBe(true)
  const restored = openRun(new ArtCharDatabase(1, storage), teamId)
  expect(restored.current.state.type).toBe('done')
  expect(restored.current.gearChanged).toBe(true)
})

it('takes a result piece that is in another slot now as gone', () => {
  const { db, storage, live, incoming, gear, teamId, snapshot } = setup()
  const sands = db.arts.new({
    setKey: 'Instructor',
    slotKey: 'sands',
    mainStatKey: 'atk_',
    location: '',
    level: 4,
    rarity: 4,
    lock: false,
    substats: [{ key: 'hp', value: 200 }],
  })
  const found = {
    ...gear,
    builds: { ...gear.builds, Fischl: { flower: incoming, sands } },
  }
  const pieces = () =>
    teamOptResultGear(db, teamId, found).arts.Fischl?.map(({ id }) => id)
  const saved = {
    ...db.teamOptResults.getRun(teamId)!,
    result: found,
    gearKey: snapshot(found),
  }
  expect(pieces()).toEqual([incoming, sands])
  act(() => {
    db.arts.set(incoming, { slotKey: 'sands', mainStatKey: 'atk_' })
  })
  expect(live.current.gearChanged).toBe(true)
  expect(pieces()).toEqual([sands])

  // (a run saved with its gear stays, flagged; an older one goes, as with a deleted piece)
  const reopen = (gearKey?: string) => {
    db.teamOptResults.setRun(teamId, { ...saved, gearKey })
    return openRun(new ArtCharDatabase(1, storage), teamId).current
  }
  const restored = reopen(saved.gearKey)
  expect(restored.state.type).toBe('done')
  expect(restored.gearChanged).toBe(true)
  expect(reopen().state.type).toBe('idle')
})

it('flags result pieces moved outside the team and clears on return', () => {
  const { db, live, incoming, weapon } = setup()
  act(() => {
    db.arts.set(incoming, { location: 'Yoimiya' })
  })
  expect(live.current.gearChanged).toBe(true)
  act(() => {
    db.arts.set(incoming, { location: '' })
  })
  expect(live.current.gearChanged).toBe(false)
  act(() => {
    db.weapons.set(weapon, { location: 'Yoimiya' })
  })
  expect(live.current.gearChanged).toBe(true)
  act(() => {
    db.weapons.set(weapon, { location: 'Fischl' })
  })
  expect(live.current.gearChanged).toBe(false)
})

it('tracks edits to both weapons even after a swap', () => {
  const { db, live, weapon, member } = setup()
  act(() => {
    db.weapons.set(weapon, { refinement: 2 })
  })
  expect(live.current.gearChanged).toBe(true)
  act(() => {
    db.weapons.set(weapon, { refinement: 1, location: 'Fischl' })
  })
  expect(live.current.gearChanged).toBe(false)
  act(() => {
    db.weapons.set(member.weaponId, { level: 5 })
  })
  expect(live.current.gearChanged).toBe(true)
})
