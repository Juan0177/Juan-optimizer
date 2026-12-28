import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { GearChange, RatedTeam } from '../gearCombos'
import { findCombos } from '../gearCombos'

const TEAM = ['Vesna', 'Faruzan', 'Anastasya'] as const
const HELD: Record<string, string> = {
  Vesna: 'sword',
  Faruzan: 'warbow',
  Anastasya: 'viper',
}

const change = (ck: CharacterKey, weaponId: string): GearChange => ({
  ck,
  weaponId,
})
const keyOf = (changes: readonly GearChange[]) =>
  changes
    .map(({ ck, weaponId }) => `${ck}:${weaponId}`)
    .sort()
    .join(' ')

/** A search over a team's weapons: what each is worth, and what the combinations come to */
async function combine({
  worths,
  tried = {},
  played = {},
  makesUpFor = () => false,
  most = 10,
  plays = 10,
}: {
  worths: Partial<Record<CharacterKey, Record<string, number>>>
  /** The combinations' worth with the builds at hand, and played (none: not possible) */
  tried?: Record<string, number>
  played?: Record<string, number>
  makesUpFor?: (a: GearChange, b: GearChange) => boolean
  most?: number
  plays?: number
}) {
  const log = { tried: [] as string[], played: [] as string[] }
  const rated = (worth: number | undefined) =>
    worth === undefined ? undefined : ({ worth, gear: {} } as RatedTeam)
  const combos = await findCombos({
    members: TEAM,
    swaps: [],
    changesOf: (ck) =>
      Object.entries(worths[ck] ?? {}).map(([weaponId, worth]) => ({
        change: change(ck, weaponId),
        worth,
      })),
    freedFor: (ck, given) => [change(ck, HELD[given.ck])],
    makesUpFor,
    isOpen: (changes) => {
      const weapons = { ...HELD }
      for (const { ck, weaponId } of changes) weapons[ck] = weaponId
      return new Set(Object.values(weapons)).size === TEAM.length
    },
    keyOf,
    tryOn: async (changes) => {
      log.tried.push(keyOf(changes))
      return rated(tried[keyOf(changes)])
    },
    play: async (changes) => {
      log.played.push(
        changes.map(({ ck, weaponId }) => `${ck}:${weaponId}`).join(' ')
      )
      return rated(played[keyOf(changes)])
    },
    pairs: { tried: most, played: plays },
    triples: { tried: most, played: plays },
  })
  return {
    ...log,
    found: Object.fromEntries(
      combos.map(({ changes, worth }) => [keyOf(changes), worth])
    ),
  }
}

describe('combinations of members’ changes', () => {
  it('offers a teammate what a member gives up, in the build it would have with it', async () => {
    const traded = keyOf([
      change('Anastasya', 'harp'),
      change('Faruzan', 'viper'),
    ])
    const { found, played } = await combine({
      worths: { Anastasya: { harp: 0.96 } },
      // (in the pieces the teammate had with its own weapon)
      tried: { [traded]: 0.97 },
      played: { [traded]: 0.997 },
    })
    expect(found).toEqual({ [traded]: 0.997 })
    // (the one who gives it up picks first)
    expect(played).toContain('Anastasya:harp Faruzan:viper')
  })

  it('plays only those that fall short of their changes one by one, and keeps the better', async () => {
    const worths = {
      Vesna: { blade: 0.99 },
      Faruzan: { recurve: 0.98, slingshot: 0.97 },
    }
    const pair = (bow: string) =>
      keyOf([change('Vesna', 'blade'), change('Faruzan', bow)])
    const { found, played } = await combine({
      worths,
      tried: { [pair('recurve')]: 0.9695, [pair('slingshot')]: 0.9 },
      played: { [pair('slingshot')]: 0.88 },
    })
    expect(found).toEqual({
      [pair('recurve')]: 0.9695,
      [pair('slingshot')]: 0.9,
    })
    expect(played).toContain('Vesna:blade Faruzan:slingshot')
    expect(played).not.toContain('Vesna:blade Faruzan:recurve')
    expect(played).not.toContain('Faruzan:recurve Vesna:blade')
  })

  it('tries each once, the most promising first, and no more than it may', async () => {
    const worths = {
      Vesna: { blade: 0.9 },
      Faruzan: { recurve: 0.99, slingshot: 0.95 },
      Anastasya: { harp: 0.98 },
    }
    const all = await combine({ worths })
    expect(new Set(all.tried).size).toBe(all.tried.length)
    const few = await combine({ worths, most: 2, plays: 1 })
    expect(few.tried).toEqual(all.tried.slice(0, 2))
    expect(few.played).toHaveLength(1)
    // (what one gives up costs nothing yet: before two changes that each cost some)
    expect(few.tried[0]).toBe('Faruzan:recurve Vesna:warbow')
  })

  it('puts two changes first that make up for each other', async () => {
    const worths = {
      Vesna: { blade: 0.96 },
      Faruzan: { recurve: 0.95 },
      Anastasya: { harp: 0.97 },
    }
    const pair = keyOf([change('Vesna', 'blade'), change('Faruzan', 'recurve')])
    const at = ({ tried }: { tried: string[] }) => tried.indexOf(pair)
    const usual = await combine({ worths, most: 40 })
    const made = await combine({
      worths,
      most: 40,
      makesUpFor: (a, b) => [a.ck, b.ck].every((ck) => ck !== 'Anastasya'),
    })
    expect(at(made)).toBeLessThan(at(usual))
  })

  it('adds a third change to the pairs it knows', async () => {
    const worths = {
      Vesna: { blade: 0.99 },
      Faruzan: { recurve: 0.98 },
      Anastasya: { harp: 0.97 },
    }
    const pair = [change('Vesna', 'blade'), change('Faruzan', 'recurve')]
    const three = keyOf([...pair, change('Anastasya', 'harp')])
    const { found } = await combine({
      worths,
      tried: { [keyOf(pair)]: 0.97, [three]: 0.94 },
    })
    expect(found).toEqual({ [keyOf(pair)]: 0.97, [three]: 0.94 })
  })
})
