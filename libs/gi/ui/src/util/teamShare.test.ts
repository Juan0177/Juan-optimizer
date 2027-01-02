import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  isGuideTeam,
  sharedTeamData,
  shareTeamData,
  teamShareIdOf,
} from './teamShare'

afterEach(() => vi.unstubAllGlobals())
const answering = (answer: () => Response) => {
  const asked = vi.fn(async (_url: string, _init?: RequestInit) => answer())
  vi.stubGlobal('fetch', asked)
  return asked
}

describe('teamShareIdOf', () => {
  it('finds the id in a short link pasted whole', () => {
    for (const link of [
      'https://stellaroptimizer.com/t/Cuvkwe3',
      ' stellaroptimizer.com/t/Cuvkwe3/ ',
      'https://stellaroptimizer.com/#/t/Cuvkwe3',
      'http://localhost:4200/#/t/Cuvkwe3',
    ])
      expect(teamShareIdOf(link)).toBe('Cuvkwe3')
  })
  it('finds the team itself where the link has it', () => {
    expect(teamShareIdOf('https://x.test/#/t/z.a-B_9')).toBe('z.a-B_9')
  })
  it('takes nothing else for one', () => {
    for (const text of [
      'Cuvkwe3',
      'https://stellaroptimizer.com/t/',
      // (0, O, I and l are in no id)
      'https://stellaroptimizer.com/t/Cuvkwe0',
      'https://stellaroptimizer.com/t/Cuvkwe3?x=1 and more',
      'https://stellaroptimizer.com/#/teams/import?data=z.abc',
      '{"format":"GOOD"}',
    ])
      expect(teamShareIdOf(text)).toBeUndefined()
  })
})

describe('a guide’s team', () => {
  const id = 'hu-tao-yelan-xingqiu-zhongli'
  it('is told from a short link’s', () => {
    expect(isGuideTeam(id)).toBe(true)
    expect(isGuideTeam('Cuvkwe3')).toBe(false)
    expect(isGuideTeam('../x-y')).toBe(false)
    expect(teamShareIdOf(`https://stellaroptimizer.com/#/t/${id}`)).toBe(id)
  })
  it('is what its page’s data say, on this site', async () => {
    const asked = answering(() =>
      Response.json({ link: 'https://x/#/teams/import?data=z.abc' })
    )
    expect(await sharedTeamData(id)).toBe('z.abc')
    expect(asked.mock.calls[0][0]).toBe(`data/teams/${id}.json`)
    answering(() => new Response('', { status: 404 }))
    await expect(sharedTeamData(id)).rejects.toMatchObject({ why: 'gone' })
  })
  it('is as it is played in the fight its link names', async () => {
    const linkTo = (data: string) => ({
      link: `https://x/#/teams/import?data=${data}`,
    })
    const asked = answering(() =>
      Response.json({
        ...linkTo('z.usual'),
        fights: { 'stygian-casual': linkTo('z.casual') },
      })
    )
    const casual = `${id}-stygian-casual`
    expect(isGuideTeam(casual)).toBe(true)
    expect(await sharedTeamData(casual)).toBe('z.casual')
    expect(await sharedTeamData(`${id}-abyss-normal`)).toBe('z.usual')
    expect(await sharedTeamData(id)).toBe('z.usual')
    for (const [address] of asked.mock.calls)
      expect(address).toBe(`data/teams/${id}.json`)
  })
})

describe('the Worker', () => {
  it('keeps a team’s data and gives it back', async () => {
    const asked = answering(() =>
      Response.json({ id: 'a', url: 'https://x/t/a' })
    )
    expect(await shareTeamData('z.abc')).toBe('https://x/t/a')
    expect(asked.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      body: 'z.abc',
    })
    const fetched = answering(() => new Response('z.abc'))
    expect(await sharedTeamData('Cuvkwe3')).toBe('z.abc')
    expect(fetched.mock.calls[0][0]).toMatch(/\/api\/share\/Cuvkwe3$/)
  })
  it('says why it did not', async () => {
    for (const [status, why] of [
      [429, 'busy'],
      [404, 'gone'],
      [503, 'failed'],
    ] as const) {
      answering(() => new Response('', { status }))
      await expect(sharedTeamData('Cuvkwe3')).rejects.toMatchObject({ why })
    }
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')))
    await expect(shareTeamData('z.')).rejects.toMatchObject({ why: 'failed' })
  })
})
