import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { GearChange, GearCombo, RatedTeam } from '../gearCombos'
import { findCombos } from '../gearCombos'

const TEAM = ['Vesna', 'Faruzan', 'Anastasya'] as const
const HELD: Record<string, string> = {
  Vesna: 'sword',
  Faruzan: 'warbow',
  Anastasya: 'viper',
}
const TROUPE = 'GoldenTroupe' as ArtifactSetKey

const change = (
  ck: CharacterKey,
  weaponId: string,
  set?: ArtifactSetKey
): GearChange => ({ ck, weaponId, set })
const said = ({ ck, weaponId, set }: GearChange) =>
  [ck, weaponId, set].filter(Boolean).join(':')
const inOrder = (changes: readonly GearChange[]) => changes.map(said).join(' ')
const keyOf = (changes: readonly GearChange[]) =>
  changes.map(said).sort().join(' ')

/** A search over a team's gear: what each change is worth, and what the combinations come to */
async function combine({
  weapons,
  sets = {},
  tried = {},
  played = {},
  makesUpFor = () => false,
  looked = new Set(),
  earlier = [],
  known = [],
  most = 40,
  plays = 40,
  wanted = 100,
}: {
  weapons: Partial<Record<CharacterKey, Record<string, number>>>
  /** Other sets with the weapon the member has */
  sets?: Partial<Record<CharacterKey, Partial<Record<ArtifactSetKey, number>>>>
  /** The combinations' worth with the builds at hand (none: not possible) */
  tried?: Record<string, number>
  /** Played as picks: by the order of the picks, or by what they come to */
  played?: Record<string, number>
  makesUpFor?: (a: GearChange, b: GearChange) => boolean
  looked?: Set<string>
  earlier?: GearCombo[]
  known?: number[]
  most?: number
  plays?: number
  wanted?: number
}) {
  const log = { tried: [] as string[], played: [] as string[] }
  const rated = (worth: number | undefined) =>
    worth === undefined ? undefined : ({ worth, gear: {} } as RatedTeam)
  const combos = await findCombos({
    members: TEAM,
    swaps: [],
    changesOf: (ck) => [
      ...Object.entries(weapons[ck] ?? {}).map(([weaponId, worth]) => ({
        change: change(ck, weaponId),
        worth,
      })),
      ...Object.entries(sets[ck] ?? {}).map(([set, worth]) => ({
        change: change(ck, HELD[ck], set as ArtifactSetKey),
        worth,
      })),
    ],
    bothOf: (weapon, { set }) => ({ ...weapon, set }),
    freedFor: (ck, given) =>
      given.weaponId === HELD[given.ck] ? [] : [change(ck, HELD[given.ck])],
    makesUpFor,
    isOpen: (changes) => {
      const worn = { ...HELD }
      for (const { ck, weaponId } of changes) if (weaponId) worn[ck] = weaponId
      return new Set(Object.values(worn)).size === TEAM.length
    },
    keyOf,
    tryOn: async (changes) => {
      log.tried.push(keyOf(changes))
      return rated(tried[keyOf(changes)])
    },
    play: async (changes) => {
      log.played.push(inOrder(changes))
      return rated(played[inOrder(changes)] ?? played[keyOf(changes)])
    },
    looked,
    earlier,
    known,
    limits: { tried: most, played: plays, wanted },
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
      weapons: { Anastasya: { harp: 0.96 } },
      // (in the pieces the teammate had with its own weapon)
      tried: { [traded]: 0.97 },
      played: { [traded]: 0.997 },
    })
    expect(found).toEqual({ [traded]: 0.997 })
    // (the one who gives it up picks first)
    expect(played).toContain('Anastasya:harp Faruzan:viper')
  })

  it('changes a member’s weapon and its sets together', async () => {
    const both = keyOf([change('Vesna', 'blade', TROUPE)])
    const { found } = await combine({
      weapons: { Vesna: { blade: 0.99 } },
      sets: { Vesna: { GoldenTroupe: 0.98 } },
      tried: { [both]: 0.985 },
    })
    expect(found).toEqual({ [both]: 0.985 })
  })

  it('plays only those that fall short of their changes one by one, and keeps the better', async () => {
    const pair = (bow: string) =>
      keyOf([change('Vesna', 'blade'), change('Faruzan', bow)])
    const { found, played } = await combine({
      weapons: {
        Vesna: { blade: 0.99 },
        Faruzan: { recurve: 0.98, slingshot: 0.98 },
      },
      tried: { [pair('recurve')]: 0.9695, [pair('slingshot')]: 0.9 },
      played: { [pair('slingshot')]: 0.88 },
      // (neither is near the top: that is played in any case)
      known: [0.978],
      wanted: 1,
    })
    expect(found).toEqual({
      [pair('recurve')]: 0.9695,
      [pair('slingshot')]: 0.9,
    })
    expect(played).toContain('Vesna:blade Faruzan:slingshot')
    expect(played).not.toContain('Vesna:blade Faruzan:recurve')
    expect(played).not.toContain('Faruzan:recurve Vesna:blade')
  })

  it('plays those near the top whoever picks first, and the others in one order', async () => {
    const pair = [change('Vesna', 'blade'), change('Faruzan', 'recurve')]
    const weapons = { Vesna: { blade: 0.99 }, Faruzan: { recurve: 0.98 } }
    const played = {
      [inOrder(pair)]: 0.93,
      [inOrder([...pair].reverse())]: 0.968,
    }
    const near = await combine({ weapons, played })
    expect(near.found).toEqual({ [keyOf(pair)]: 0.968 })
    // (as good as its changes with the builds at hand: a pick may still do better)
    const tried = { [keyOf(pair)]: 0.969 }
    const better = { [inOrder([...pair].reverse())]: 0.975 }
    expect((await combine({ weapons, tried, played: better })).found).toEqual({
      [keyOf(pair)]: 0.975,
    })
    const far = await combine({
      weapons,
      played: { ...played, [inOrder([...pair].reverse())]: 0.93 },
      known: [0.978],
      wanted: 1,
    })
    expect(
      far.played.filter((order) => /blade/.test(order) && /recurve/.test(order))
    ).toHaveLength(1)
  })

  it('leaves those it had no plays for to the next search', async () => {
    const looked = new Set<string>()
    const weapons = { Vesna: { blade: 0.99 }, Faruzan: { recurve: 0.98 } }
    const first = await combine({ weapons, looked, plays: 0 })
    expect(first.tried.length).toBeGreaterThan(0)
    expect(looked.size).toBe(0)
    const pair = keyOf([change('Vesna', 'blade'), change('Faruzan', 'recurve')])
    const { found } = await combine({
      weapons,
      looked,
      played: { [pair]: 0.975 },
    })
    expect(found).toEqual({ [pair]: 0.975 })
    // (played and not possible: that is known)
    expect(looked.size).toBeGreaterThan(1)
  })

  it('lets a member take what another gives up right after that one, before anyone else picks', async () => {
    const { played } = await combine({
      weapons: { Vesna: { blade: 0.98 }, Anastasya: { harp: 0.99 } },
      // (found with the third member’s change first)
      tried: {
        [keyOf([change('Vesna', 'blade'), change('Anastasya', 'harp')])]: 0.99,
      },
      played: {
        'Vesna:blade Faruzan:sword': 0.97,
        'Vesna:blade Faruzan:sword Anastasya:harp': 0.96,
      },
    })
    const three = played.filter((order) =>
      ['Vesna:blade', 'Faruzan:sword', 'Anastasya:harp'].every((x) =>
        order.includes(x)
      )
    )
    expect(three).toEqual([
      'Vesna:blade Faruzan:sword Anastasya:harp',
      'Anastasya:harp Vesna:blade Faruzan:sword',
    ])
    // (a hand-over alone has one order)
    expect(played).toContain('Vesna:blade Faruzan:sword')
    expect(played).not.toContain('Faruzan:sword Vesna:blade')
  })

  it('does not try changes again that were not possible together, but for one that makes up for them', async () => {
    const weapons = {
      Vesna: { blade: 0.99 },
      Faruzan: { recurve: 0.99 },
      Anastasya: { harp: 0.98 },
    }
    const pair = [change('Vesna', 'blade'), change('Faruzan', 'recurve')]
    const three = keyOf([...pair, change('Anastasya', 'harp')])
    // (each of the other pairs is possible)
    const played = {
      [keyOf([pair[0], change('Anastasya', 'harp')])]: 0.97,
      [keyOf([pair[1], change('Anastasya', 'harp')])]: 0.97,
    }
    expect((await combine({ weapons, played })).tried).not.toContain(three)
    const makesUpFor = (a: GearChange, b: GearChange) =>
      [a, b].some(({ ck }) => ck === 'Anastasya')
    expect((await combine({ weapons, played, makesUpFor })).tried).toContain(
      three
    )
  })

  it('plays what an earlier search left near the top', async () => {
    const pair = [change('Vesna', 'blade'), change('Faruzan', 'recurve')]
    const earlier = [
      {
        changes: pair,
        worth: 0.96,
        gear: {} as GearCombo['gear'],
        unplayed: [[...pair].reverse()],
      },
    ]
    await combine({
      weapons: { Vesna: { blade: 0.99 }, Faruzan: { recurve: 0.98 } },
      played: { [keyOf(pair)]: 0.969 },
      looked: new Set([keyOf(pair)]),
      earlier,
    })
    expect(earlier[0]).toMatchObject({ worth: 0.969, unplayed: [] })
  })

  it('tries what a member gives up on a teammate first, however much that costs the member', async () => {
    const traded = keyOf([change('Vesna', 'blade'), change('Faruzan', 'sword')])
    const { tried, found } = await combine({
      weapons: { Vesna: { blade: 0.8 }, Anastasya: { harp: 0.99 } },
      tried: { [traded]: 0.985 },
      known: [1, 0.98],
      wanted: 2,
    })
    expect(tried).toContain(traded)
    expect(found).toMatchObject({ [traded]: 0.985 })
  })

  it('goes on from a good combination with the same members’ other changes', async () => {
    const pair = (bow: string) =>
      keyOf([change('Vesna', 'blade'), change('Faruzan', bow)])
    const { tried } = await combine({
      weapons: {
        Vesna: { blade: 0.93 },
        Faruzan: { recurve: 0.97, slingshot: 0.96 },
      },
      makesUpFor: (a, b) => [a, b].some((c) => c.weaponId === 'recurve'),
      // (much more than the two alone; with the other bow it should be one hundredth less)
      tried: { [pair('recurve')]: 0.98 },
      known: [1, 0.975, 0.97],
      wanted: 3,
    })
    expect(tried).toContain(pair('slingshot'))
  })

  it('tries each once, the most promising first, and no more than it may', async () => {
    const weapons = {
      Vesna: { blade: 0.9 },
      Faruzan: { recurve: 0.99, slingshot: 0.95 },
      Anastasya: { harp: 0.98 },
    }
    const all = await combine({ weapons })
    expect(new Set(all.tried).size).toBe(all.tried.length)
    const few = await combine({ weapons, most: 2, plays: 1 })
    expect(few.tried).toEqual(all.tried.slice(0, 2))
    expect(few.played).toHaveLength(1)
    // (what one gives up costs nothing yet: before two changes that each cost some)
    expect(few.tried[0]).toBe('Faruzan:recurve Vesna:warbow')
  })

  it('puts two changes first that make up for each other', async () => {
    const weapons = {
      Vesna: { blade: 0.96 },
      Faruzan: { recurve: 0.95 },
      Anastasya: { harp: 0.97 },
    }
    const pair = keyOf([change('Vesna', 'blade'), change('Faruzan', 'recurve')])
    const at = ({ tried }: { tried: string[] }) => tried.indexOf(pair)
    const usual = await combine({ weapons })
    const made = await combine({
      weapons,
      makesUpFor: (a, b) => [a.ck, b.ck].every((ck) => ck !== 'Anastasya'),
    })
    expect(at(made)).toBeLessThan(at(usual))
  })

  it('adds a third change to the pairs it finds', async () => {
    const pair = [change('Vesna', 'blade'), change('Faruzan', 'recurve')]
    const three = keyOf([...pair, change('Anastasya', 'harp')])
    const others = {
      [keyOf([pair[0], change('Anastasya', 'harp')])]: 0.96,
      [keyOf([pair[1], change('Anastasya', 'harp')])]: 0.95,
    }
    const { found } = await combine({
      weapons: {
        Vesna: { blade: 0.99 },
        Faruzan: { recurve: 0.98 },
        Anastasya: { harp: 0.97 },
      },
      tried: { ...others, [keyOf(pair)]: 0.97, [three]: 0.94 },
    })
    expect(found).toEqual({ ...others, [keyOf(pair)]: 0.97, [three]: 0.94 })
  })

  it('expects no more of three changes than two of them came to', async () => {
    const blade = change('Vesna', 'blade')
    const recurve = change('Faruzan', 'recurve')
    const harp = change('Anastasya', 'harp')
    const three = keyOf([blade, recurve, harp])
    const search = (worth: number) =>
      combine({
        weapons: {
          Vesna: { blade: 0.99 },
          Faruzan: { recurve: 0.98 },
          Anastasya: { harp: 0.99 },
        },
        // (the first and the last cost more together than one by one)
        tried: {
          [keyOf([blade, recurve])]: 0.97,
          [keyOf([recurve, harp])]: 0.97,
          [keyOf([blade, harp])]: worth,
        },
        played: { [keyOf([blade, harp])]: worth },
        known: [0.965],
        wanted: 4,
      })
    expect((await search(0.98)).tried).toContain(three)
    expect((await search(0.95)).tried).not.toContain(three)
  })

  it('tries the other changes of one kind in a good combination, not those of the other kind', async () => {
    const recurve = change('Faruzan', 'recurve')
    const { tried } = await combine({
      weapons: {
        Vesna: { blade: 0.93, dagger: 0.925 },
        Faruzan: { recurve: 0.97 },
      },
      sets: { Vesna: { GoldenTroupe: 0.925 } },
      makesUpFor: (a, b) => [a, b].some((c) => c.weaponId === 'blade'),
      tried: { [keyOf([change('Vesna', 'blade'), recurve])]: 0.99 },
      known: [0.98],
      wanted: 1,
    })
    expect(tried).toContain(keyOf([change('Vesna', 'dagger'), recurve]))
    expect(tried).not.toContain(
      keyOf([change('Vesna', 'sword', TROUPE), recurve])
    )
  })

  it('stops once the list is full of better teams than any left can be', async () => {
    const weapons = {
      Vesna: { blade: 0.9 },
      Faruzan: { recurve: 0.99 },
    }
    const pair = keyOf([change('Vesna', 'blade'), change('Faruzan', 'recurve')])
    const known = [1, 0.95, 0.94]
    // (0.89 at most, and what a combination may go beyond it)
    expect((await combine({ weapons, known, wanted: 3 })).tried).not.toContain(
      pair
    )
    expect((await combine({ weapons, known, wanted: 4 })).tried).toContain(pair)
  })

  it('goes on from an earlier search: nothing it looked at again, what it found taken further', async () => {
    const pair = [change('Vesna', 'blade'), change('Faruzan', 'recurve')]
    const three = keyOf([...pair, change('Anastasya', 'harp')])
    const looked = new Set([keyOf(pair)])
    const { tried } = await combine({
      weapons: {
        Vesna: { blade: 0.99 },
        Faruzan: { recurve: 0.98 },
        Anastasya: { harp: 0.97 },
      },
      tried: {
        [keyOf([pair[0], change('Anastasya', 'harp')])]: 0.96,
        [keyOf([pair[1], change('Anastasya', 'harp')])]: 0.95,
      },
      looked,
      earlier: [
        {
          changes: pair,
          worth: 0.97,
          gear: {} as GearCombo['gear'],
          unplayed: [],
        },
      ],
    })
    expect(tried).not.toContain(keyOf(pair))
    expect(tried).toContain(three)
    expect(looked).toContain(three)
  })
})
