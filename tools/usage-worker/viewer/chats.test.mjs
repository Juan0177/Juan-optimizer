import { expect, it } from 'vitest'
import { chatNumbers, readChats } from './chats.mjs'

const at = (time) => Date.parse(`2027-01-02T${time}:00Z`)
const row = (app, tool, times, more = {}) => ({
  ...{ at: at('00:00'), app, tool, ending: 'done', times },
  ...more,
})
const DAY = 86_400_000

it('counts the answers of the days asked for, by app and by tool', () => {
  const days = [
    row('Claude', 'get_team_dps', 5),
    row('Claude', 'get_team_dps', 2, { ending: 'asked' }),
    row('Gemini', 'get_dps_ranking', 4, { at: at('00:00') - DAY }),
    row('Gemini', 'get_dps_ranking', 1, { ending: 'broke' }),
    row('ChatGPT', 'get_team_dps', 50, { at: at('00:00') - 9 * DAY }),
  ]
  const columns = [{ day: '2027-01-01' }, { day: '2027-01-02' }]
  const all = chatNumbers({ days, minutes: [] }, { days: 2 }, columns)
  expect(all).toMatchObject({ answers: 12, failed: 3, broke: 1 })
  expect(all.apps).toEqual([
    { name: 'Claude', visits: 7 },
    { name: 'Gemini', visits: 5 },
  ])
  expect(all.tools[0]).toEqual({ name: "A team's DPS", visits: 7 })
  expect(all.days.map(({ answers }) => answers)).toEqual([4, 8])
})

it('counts the last hours by their minutes', () => {
  const minutes = [
    row('Claude', 'get_team_dps', 1, { at: at('09:55') }),
    row('Claude', 'get_team_dps', 2, { at: at('10:05') }),
    row('Claude', 'get_team_dps', 4, { at: at('10:20') }),
  ]
  const columns = [{ at: at('10:00') }, { at: at('10:15') }]
  const all = chatNumbers({ days: [], minutes }, { hours: 0.5 }, columns)
  expect(all.answers).toBe(6)
  expect(all.days.map(({ answers }) => answers)).toEqual([2, 4])
})

it('reads the numbers that come as text', async () => {
  const asked = []
  const { days, minutes } = await readChats(async (sql) => {
    asked.push(sql)
    return [{ at: '1798848000', app: 'Claude', times: '3' }]
  })
  expect(asked).toHaveLength(2)
  expect(days).toEqual([{ at: 1_798_848_000_000, app: 'Claude', times: 3 }])
  expect(minutes).toEqual(days)
})
