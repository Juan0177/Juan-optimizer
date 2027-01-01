import { describe, expect, it } from 'vitest'
import { testAgent } from './testAgent'
import { WHOLE_NATIONAL } from './wholeNational'

interface Attack {
  character: string
  attack: string
  element: string
  reaction?: string
  hits: number
  averageHit: number
  withoutCrit?: number
  withCrit?: number
  damagePerRotation: number
  sharePercent: number
  sharedBy?: { character: string; percent: number }[]
}
interface Listed {
  dps: number
  dpsBefore?: number
  rotationSeconds: number
  damagePerRotation: number
  attacks: Attack[]
  everyHit?: { seconds: number; character: string; averageDamage: number }[]
}

const { agent } = testAgent()
const list = async (input: object = {}) =>
  (await agent.call('list_attacks', { ...WHOLE_NATIONAL, ...input }))
    .data as unknown as Listed
const simulate = async (team: object = WHOLE_NATIONAL) =>
  (await agent.call('simulate_team', team)).data as {
    dps: number
    damagePerRotation: number
    members: { character: string; damagePerRotation: number }[]
  }
const sum = (values: number[]) => values.reduce((all, one) => all + one, 0)
/** Equal but for what rounding each part does */
const near = (value: number, to: number, share = 0.0005) =>
  expect(Math.abs(value / to - 1)).toBeLessThan(share)

describe('the attacks of a team', () => {
  it('make up all of its damage, and of each member', async () => {
    const played = await simulate()
    const { attacks, damagePerRotation } = await list()
    expect(damagePerRotation).toBe(played.damagePerRotation)
    for (const { character, damagePerRotation: own } of played.members)
      near(
        sum(
          attacks
            .filter((one) => one.character === character)
            .map((one) => one.damagePerRotation)
        ),
        own
      )
    near(sum(attacks.map(({ sharePercent }) => sharePercent)), 100, 0.01)
    const pyronado = attacks.find(
      ({ attack, reaction }) => attack === 'Pyronado' && reaction === 'vaporize'
    )!
    expect(pyronado).toMatchObject({ character: 'Xiangling', element: 'pyro' })
    expect(pyronado.withoutCrit!).toBeLessThan(pyronado.averageHit)
    expect(pyronado.withCrit!).toBeGreaterThan(pyronado.averageHit)
  })

  it('come one by one, as they land', async () => {
    const { everyHit, damagePerRotation, rotationSeconds } = await list({
      everyHit: true,
    })
    const times = everyHit!.map(({ seconds }) => seconds)
    expect(times).toEqual([...times].sort((a, b) => a - b))
    expect(Math.max(...times)).toBeLessThanOrEqual(rotationSeconds + 0.05)
    near(
      sum(everyHit!.map(({ averageDamage }) => averageDamage)),
      damagePerRotation,
      0.05
    )
    const raiden = await list({ who: ['Raiden'], everyHit: true })
    expect(new Set(raiden.attacks.map(({ character }) => character))).toEqual(
      new Set(['Raiden Shogun'])
    )
    expect(raiden.everyHit).toEqual(
      everyHit!.filter(({ character }) => character === 'Raiden Shogun')
    )
  })

  it('can be changed, to see what that does', async () => {
    const { attacks, dps, rotationSeconds } = await list()
    const all = attacks.filter(({ attack }) => attack === 'Raincutter')
    const [burst] = all.length
      ? all
      : attacks.filter(({ character }) => character === 'Xingqiu')
    const { character, attack } = burst!
    const same = attacks.filter(
      (one) => one.character === character && one.attack === attack
    )
    const without = await list({ change: [{ character, attack, hits: 0 }] })
    expect(without.dpsBefore).toBe(dps)
    near(
      dps - without.dps,
      sum(same.map(({ damagePerRotation }) => damagePerRotation)) /
        rotationSeconds,
      0.002
    )
    expect(without.attacks.some((one) => one.attack === attack)).toBe(false)
    const crit = await list({
      change: [{ character, attack, crits: 'always' }],
    })
    near(
      crit.dps - dps,
      sum(same.map((one) => one.hits * (one.withCrit! - one.averageHit))) /
        rotationSeconds,
      0.002
    )
    await expect(
      list({ change: [{ character: 'Raiden', attack: 'Kick', hits: 1 }] })
    ).rejects.toThrow('Raiden Shogun has no attack "Kick" in this rotation: "')
  })
})

describe('a reaction that several members share', () => {
  const team = {
    members: ['Flins', 'Ineffa', 'Aino', 'Sucrose'].map((character) => ({
      character,
    })),
    rotation: 'Ineffa E Q -> Aino E Q -> Sucrose E -> Flins E N3 N3 Q N3',
  }
  it('counts for each of them by their stats', async () => {
    const { members, damagePerRotation } = await simulate(team)
    const { attacks } = await list(team)
    const shared = attacks.filter((one) => one.sharedBy)
    expect(shared.length).toBeGreaterThan(0)
    const own = new Map<string, number>()
    for (const { character, damagePerRotation: dealt, sharedBy } of attacks)
      for (const { character: from, percent } of sharedBy ?? [
        { character, percent: 100 },
      ])
        own.set(from, (own.get(from) ?? 0) + (dealt * percent) / 100)
    for (const { character, damagePerRotation: dealt } of members)
      near(own.get(character)!, dealt, 0.005)
    near(
      sum(members.map((one) => one.damagePerRotation)),
      damagePerRotation,
      0.001
    )
  })
})

describe('what more of a stat does', () => {
  it('is what a team with that much more of it does', async () => {
    const { data } = await agent.call('stat_sensitivity', {
      ...WHOLE_NATIONAL,
      who: ['Xiangling'],
    })
    const { dps, members, averageRoll } = data as unknown as {
      dps: number
      members: {
        character: string
        substats: { stat: string; gainPercent: number }[]
        talents: { talent: string; levels: string; gainPercent: number }[]
        levels: { level: number; gainPercent: number }[]
      }[]
      averageRoll: Record<string, number>
    }
    const before = await simulate()
    expect(dps).toBe(before.dps)
    expect(members.map(({ character }) => character)).toEqual(['Xiangling'])
    const [{ substats, talents, levels }] = members as [(typeof members)[0]]
    const gains = substats.map(({ gainPercent }) => gainPercent)
    expect(gains).toEqual([...gains].sort((a, b) => b - a))
    const xianglingWith = (change: (own: never) => object) => ({
      ...WHOLE_NATIONAL,
      members: WHOLE_NATIONAL.members.map((member) =>
        member.character === 'Xiangling'
          ? { ...member, ...change(member as never) }
          : member
      ),
    })
    const gainOf = async (team: object, from = before.dps) =>
      ((await simulate(team)).dps / from - 1) * 100
    for (const stat of ['critDMG_', 'eleMas'] as const) {
      const found = substats.find((one) => one.stat === stat)!
      const { artifacts } = WHOLE_NATIONAL.members[3]!
      const own = artifacts.substats as Record<string, number>
      const more = await gainOf(
        xianglingWith(() => ({
          artifacts: {
            ...artifacts,
            substats: { ...own, [stat]: own[stat]! + averageRoll[stat]! },
          },
        }))
      )
      expect(Math.abs(found.gainPercent - more), stat).toBeLessThan(0.02)
    }
    expect(talents.map(({ talent }) => talent)).toEqual([
      'auto',
      'skill',
      'burst',
    ])
    const lower = await simulate(
      xianglingWith(() => ({ talents: { auto: 10, skill: 10, burst: 9 } }))
    )
    const burst = talents.find(({ talent }) => talent === 'burst')!
    expect(burst.levels).toBe('9 to 10')
    expect(
      Math.abs(burst.gainPercent - (before.dps / lower.dps - 1) * 100)
    ).toBeLessThan(0.02)
    expect(levels.map(({ level }) => level)).toEqual([95, 100])
    const higher = await gainOf(xianglingWith(() => ({ level: 100 })))
    expect(Math.abs(levels[1]!.gainPercent - higher)).toBeLessThan(0.02)
  })

  it('is of members only', async () => {
    await expect(
      agent.call('stat_sensitivity', { ...WHOLE_NATIONAL, who: ['Furina'] })
    ).rejects.toThrow('Furina is not in the team')
  })
})

describe('how long an enemy lasts', () => {
  const fight = async (enemy: object) =>
    (await agent.call('simulate_team', { ...WHOLE_NATIONAL, enemy })) as {
      data: { dps: number; enemyFight?: { secondsToDefeat: number } }
      text: string
    }

  it('is said where it has HP', async () => {
    const { data, text } = await fight({ hp: 5_000_000 })
    const { secondsToDefeat } = data.enemyFight!
    expect(Math.abs(secondsToDefeat - 5_000_000 / data.dps)).toBeLessThan(10)
    expect(text).toContain(`defeated in about ${secondsToDefeat} s`)
    expect((await fight({})).data).not.toHaveProperty('enemyFight')
  })

  it('counts for bonuses that need its HP low', async () => {
    const withGravestone = (enemy: object) =>
      agent.call('simulate_team', {
        members: [
          {
            character: 'Diluc',
            weapon: { name: "Wolf's Gravestone" },
            artifacts: {
              sets: { 'Crimson Witch of Flames': 4 },
              sands: 'atk_',
              goblet: 'pyro_dmg_',
              circlet: 'critRate_',
              substats: { critRate_: 20, critDMG_: 40 },
            },
          },
        ],
        rotation: 'Diluc E N1 E N1 E Q 4[N4 D]',
        enemy,
      })
    const { dps: always } = (await withGravestone({})).data as { dps: number }
    const { dps: ofFight } = (await withGravestone({ hp: 3_000_000 })).data as {
      dps: number
    }
    expect(ofFight).toBeGreaterThan(always)
  })
})
