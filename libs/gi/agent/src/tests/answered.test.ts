import { agentTools, givenInput } from '../catalog'
import { createAnsweredTeams } from '../threads'

const { simulate_team, optimize_artifacts, compare_bursts, stat_sensitivity } =
  agentTools
const members = [{ character: 'Raiden' }]
const whole = {
  members: [{ character: 'Raiden Shogun', weapon: { name: 'The Catch' } }],
  rotation: 'Raiden Shogun E Q',
  fight: { mode: 'stygian' },
}
const answer = { data: { dps: 1, team: whole }, text: '1 DPS', link: 'a link' }

describe('teams an agent goes on from', () => {
  it('are named in place of written again', () => {
    expect(Object.keys(givenInput(compare_bursts).shape)).toEqual([
      'team',
      'who',
      'seconds',
    ])
    expect(givenInput(simulate_team)).toBe(simulate_team.input)
  })

  it('come as they were asked for, with the rotation that was played', () => {
    const teams = createAnsweredTeams()
    const fight = { mode: 'stygian' }
    expect(teams.add(answer, simulate_team, { members, fight })).toBe('team-1')
    const input = teams.inputOf(compare_bursts, {
      team: ' Team-1',
      seconds: 20,
    })
    expect(input).toEqual({
      members,
      fight,
      rotation: whole.rotation,
      seconds: 20,
    })
    expect(compare_bursts.input.safeParse(input).success).toBe(true)
    // (…and an answer of such a tool can be gone on from too)
    teams.add(answer, compare_bursts, input)
    expect(teams.inputOf(compare_bursts, { team: 'team-2' })).toEqual({
      members,
      fight,
      rotation: whole.rotation,
    })
  })

  it('are the very ones played, for what looks at them', () => {
    const teams = createAnsweredTeams()
    teams.add(answer, simulate_team, { members })
    const input = teams.inputOf(stat_sensitivity, {
      team: 'team-1',
      who: ['Raiden'],
    })
    expect(input).toEqual({ ...whole, who: ['Raiden'] })
    expect(stat_sensitivity.input.safeParse(input).success).toBe(true)
  })

  it('have the artifacts found for them, where those are the player’s', () => {
    const teams = createAnsweredTeams()
    teams.add(answer, optimize_artifacts, { members, limits: [] })
    expect(teams.inputOf(compare_bursts, { team: 'team-1' })).toEqual(whole)
  })

  it('leave other tools as they are, and are told when missing', () => {
    const teams = createAnsweredTeams()
    expect(teams.inputOf(simulate_team, { members })).toEqual({ members })
    expect(() => teams.inputOf(compare_bursts, {})).toThrow('"team" is missing')
    expect(() => teams.get('team-1')).toThrow('Simulate a team first')
    teams.add(answer, simulate_team, { members })
    expect(() => teams.get('team-7')).toThrow('There are: team-1.')
  })
})
