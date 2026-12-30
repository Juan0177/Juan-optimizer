import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  appliedStygianPreset,
  type StygianPhaseKey,
  stygianEnemy,
  stygianPresetKey,
} from '@genshin-optimizer/engine/fight'
import type { Team } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  defaultTeamOptKqm,
  initTeamOpt,
} from '@genshin-optimizer/gi/db'
import { keepMainPhases } from './useMainPhaseEnemies'

const WAVEBINDER = 1013061
const LAVA_DRAGON = 1001062
const EDITED = 1_700_000_000_000

const at = (id: number, phase: StygianPhaseKey) => ({
  enemyOverride: stygianEnemy(id, phase, 105),
  enemyPreset: stygianPresetKey(id, phase),
})
const database = () => new ArtCharDatabase(1, new SandboxStorage())
const reopened = (db: ArtCharDatabase) => new ArtCharDatabase(1, db.storage)
/** The check of a team loads the bosses first */
const checked = () => new Promise((done) => setTimeout(done))
const phaseOf = (enemy: Parameters<typeof appliedStygianPreset>[0]) =>
  appliedStygianPreset(enemy)?.phase.key

describe('teams saved with a boss at another of its phases', () => {
  it('go to its main phase, no edit of theirs', async () => {
    const db = database()
    const id = db.teams.new({ ...at(WAVEBINDER, 'shielded'), lastEdit: EDITED })
    const other = db.teams.new({
      ...at(LAVA_DRAGON, 'molten'),
      lastEdit: EDITED,
    })
    const custom = db.teams.new({ lastEdit: EDITED })
    const before = db.teams.get(custom)
    keepMainPhases(db)
    await checked()
    const team = db.teams.get(id)!
    expect(phaseOf(team)).toBe('regular')
    expect(team.enemyOverride.enemyLevel).toBe(105)
    expect(team.lastEdit).toBe(EDITED)
    expect(phaseOf(db.teams.get(other)!)).toBe('molten')
    expect(db.teams.get(custom)).toBe(before)
  })

  const withOwnBoss = (db: ArtCharDatabase) =>
    db.teams.new({
      ...at(WAVEBINDER, 'regular'),
      teamOpt: {
        ...initTeamOpt(),
        kqm: {
          ...structuredClone(defaultTeamOptKqm),
          enemy: {
            ...at(WAVEBINDER, 'shielded'),
            fightSettings: { fullEnergy: true },
          },
        },
      },
    } as Partial<Team>)

  it.each([
    ['as the app has it', (db: ArtCharDatabase) => db],
    ['opened from its text', reopened],
  ])("take the KQM tab's own boss along: a team %s", async (_, opened) => {
    const first = database()
    const id = withOwnBoss(first)
    expect(phaseOf(first.teams.get(id)!.teamOpt!.kqm!.enemy!)).toBe('shielded')
    const db = opened(first)
    keepMainPhases(db)
    await checked()
    const own = db.teams.get(id)!.teamOpt!.kqm!.enemy!
    expect(phaseOf(own)).toBe('regular')
    expect(own.fightSettings).toEqual({ fullEnergy: true })
  })

  it('keep their settings unread where those name no boss', async () => {
    const first = database()
    const teamOpt = {
      ...initTeamOpt(),
      kqm: structuredClone(defaultTeamOptKqm),
    }
    for (const enemy of [{}, at(LAVA_DRAGON, 'molten')])
      first.teams.new({ ...enemy, teamOpt } as Partial<Team>)
    const db = reopened(first)
    const read = vi.spyOn(JSON, 'parse')
    keepMainPhases(db)
    await checked()
    expect(read).not.toHaveBeenCalled()
    expect(db.teams.values.map((team) => !!team.teamOpt)).toEqual([true, true])
    expect(read).toHaveBeenCalledTimes(2)
    read.mockRestore()
  })

  it('go there when they come in later, until it stops', async () => {
    const db = database()
    const stop = keepMainPhases(db)
    const imported = db.teams.new(at(WAVEBINDER, 'shielded'))
    await checked()
    expect(phaseOf(db.teams.get(imported)!)).toBe('regular')
    db.teams.set(imported, at(WAVEBINDER, 'shielded'))
    await checked()
    expect(phaseOf(db.teams.get(imported)!)).toBe('regular')
    db.teams.remove(imported)
    await checked()
    expect(db.teams.get(imported)).toBeUndefined()
    stop()
    const later = db.teams.new(at(WAVEBINDER, 'shielded'))
    await checked()
    expect(phaseOf(db.teams.get(later)!)).toBe('shielded')
  })
})
