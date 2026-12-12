import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  ArtCharDatabase,
  defaultTeamOptKqm,
  initTeamOpt,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { tabStartHp } from '../../teamEnemy'

describe('starting HP', () => {
  it('is the tab’s enemy’s fight setting, as shares of Max HP: the team’s, or on the KQM tab its own', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    const teamId = database.teams.new({
      fightSettings: { startHp: { HuTao: 40 } },
      teamOpt: {
        ...initTeamOpt(),
        kqm: {
          ...defaultTeamOptKqm,
          enemy: {
            enemyOverride: {},
            fightSettings: { startHp: { HuTao: 25, Xingqiu: 80 } },
          },
        },
      },
    })
    expect(tabStartHp(database, teamId)).toEqual({ HuTao: 0.4 })
    expect(tabStartHp(database, teamId, true)).toEqual({
      HuTao: 0.25,
      Xingqiu: 0.8,
    })
    const plain = database.teams.new({})
    expect(tabStartHp(database, plain)).toBeUndefined()
    expect(tabStartHp(database, plain, true)).toBeUndefined()
  })
})
