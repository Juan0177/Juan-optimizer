import type { AgentAnswer } from '@genshin-optimizer/gi/agent/catalog'
import { teamAnswerOf } from './result'

const data = {
  dps: 1010,
  rotationSeconds: 20,
  damagePerRotation: 20200,
  members: [
    { character: 'Hu Tao', dps: 808, sharePercent: 80 },
    { character: 'Yelan', dps: 202, sharePercent: 20 },
  ],
  warnings: [],
}
const answer: AgentAnswer = { data, text: '' }

describe('the DPS the calculator shows', () => {
  it('is the KQM run’s, as on the team’s page and in the app', () => {
    const kqm = {
      dps: 1000,
      rotationSeconds: 20.1,
      damagePerRotation: 20100,
      members: [
        { dps: 790, damagePerRotation: 15879, sharePercent: 79 },
        { dps: 210, damagePerRotation: 4221, sharePercent: 21 },
      ],
    }
    expect(teamAnswerOf({ ...answer, kqm })).toMatchObject({
      dps: 1000,
      rotationSeconds: 20.1,
      members: [
        { character: 'Hu Tao', dps: 790, sharePercent: 79 },
        { character: 'Yelan', dps: 210, sharePercent: 21 },
      ],
    })
  })

  it('is of the builds as played where they are given', () => {
    expect(teamAnswerOf(answer)).toEqual(data)
  })
})
