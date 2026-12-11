import { teamRotationHitsAsync } from '@genshin-optimizer/engine/team'
import { describe, expect, it } from 'vitest'
import { fastTeams, setup, teams } from './playedTeams'
import { rotationHitsSuite } from './teamRotationHitsSuite'

rotationHitsSuite(fastTeams)

describe('the hits of every attack (teamRotationHits)', () => {
  it('stops when cancelled', async () => {
    const { database, teamId, weapons, played } = setup(teams[1])
    let asked = 0
    const hits = await teamRotationHitsAsync(
      [
        database,
        teamId,
        'F',
        { attacks: played(teams[1].members[0]), weapons },
      ],
      () => ++asked > 0
    )
    expect(hits).toBeUndefined()
  })
})
