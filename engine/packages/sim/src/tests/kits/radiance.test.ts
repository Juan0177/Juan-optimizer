/** The radiance a kit's hits land in: what the member's own pages show its Stellar damage by. */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { SimHit } from '../../types'
import { play } from '../kit'

type Radiance = 'conduct' | 'swirl' | undefined

const KITS = {
  Sandrone: {
    path: 'Sandrone.a0StellarRadianceSc',
    text: 'Sandrone N3 E CA Q E CA E W5',
    values: { conduct: 'on', swirl: 'ss' },
  },
  Odette: {
    path: 'Odette.a0StellarRadiance',
    text: 'Odette N3 E E Q W15',
    values: { conduct: 'sc', swirl: 'ss' },
  },
} as const
type Member = keyof typeof KITS

const saidBy = (hit: SimHit, path: string) =>
  hit.states?.filter((s) => s.path.join('.') === path).map((s) => s.value)

function hitsIn(
  member: Member,
  radianceAt: (t: number) => Radiance,
  constellation: number
) {
  const members: CharacterKey[] = [member, 'Mitya']
  return play(KITS[member].text, members, {
    cons: { [member]: constellation },
    reactions: { onHit() {}, radianceAt },
  }).hits.filter((h) => h.characterKey === member && !h.path[0].startsWith('_'))
}

describe.each(
  (['Sandrone', 'Odette'] as const).flatMap((member) =>
    [0, 6].map((constellation) => [member, constellation] as const)
  )
)('%s at C%i', (member, constellation) => {
  const { path, values } = KITS[member]

  it.each([
    'conduct',
    'swirl',
  ] as const)('says %s on each of its hits in it, once', (radiance) => {
    const hits = hitsIn(member, () => radiance, constellation)
    const ordinary = hits.filter((h) => !h.tag.startsWith('directStellar'))
    expect(ordinary.length).toBeGreaterThan(3)
    expect(hits.length).toBeGreaterThan(ordinary.length)
    for (const hit of hits)
      expect(saidBy(hit, path)).toEqual([values[radiance]])
  })

  it('says none of it outside, and changes with it', () => {
    const outside = hitsIn(member, () => undefined, constellation)
    // (the Coda's last hit is Stellar-Conduct outside too)
    for (const hit of outside.filter((h) => !h.tag.startsWith('directStellar')))
      expect(saidBy(hit, path)?.filter(Boolean) ?? []).toEqual([])

    const [first] = outside
    const last = outside[outside.length - 1]
    const middle = (first.t + last.t) / 2
    const half = hitsIn(
      member,
      (t) => (t < middle ? 'conduct' : undefined),
      constellation
    ).filter((h) => !h.tag.startsWith('directStellar'))
    const on = half.filter((h) => saidBy(h, path)?.some(Boolean))
    expect(on.length).toBeGreaterThan(0)
    expect(on.length).toBeLessThan(half.length)
    expect(on.every((h) => h.t < middle)).toBe(true)
  })
})
