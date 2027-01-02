import { describe, expect, it } from 'vitest'
import type { TeamInput } from '../catalog'
import { agentTools } from '../catalog'
import { named, testAgent } from './testAgent'

interface Member {
  character: string
  needs: number | string
  burstCost: number
  burstEveryNthRotation?: number
  energyPerRotation: Record<string, number>
}
interface OfTeam {
  members: Member[]
  withFavonius?: { on: string[]; needs: Record<string, number> }[]
  rotation: string
  rotationSeconds: number
  assumptions: string[]
}
interface ByTeam {
  teams: {
    name?: string
    members: string[]
    needs: Record<string, number | string>
    withFavonius?: { on: string[]; needs: Record<string, number> }
    rotation: string
  }[]
  moreTeams?: number
}

const { agent } = testAgent()
const ask = async <Answer = OfTeam>(input: object) => {
  const { data, text } = await agent.call(
    'energy_recharge',
    agentTools.energy_recharge.input.parse(input)
  )
  return { ...(data as unknown as Answer), text }
}
const needsOf = ({ members }: Pick<OfTeam, 'members'>) =>
  Object.fromEntries(members.map(({ character, needs }) => [character, needs]))

const NATIONAL = named('Raiden', 'Xingqiu', 'Bennett', 'Xiangling')
const ROTATION =
  'Raiden E -> Xingqiu E Q N1 -> Bennett Q N1 E -> Xiangling Q E -> Raiden Q N4C N4C -> Bennett E'
/** A build that needs no search, on a weapon that gives no Energy or on this one */
const worn = (
  character: string,
  weapon: string,
  constellation = 6
): TeamInput['members'][number] => ({
  character,
  constellation,
  weapon: { name: weapon },
  artifacts: { sets: { 'Emblem of Severed Fate': 4 } },
  stats: { hp: 20_000, atk: 2000, def: 800, critRate_: 50, critDMG_: 120 },
})

describe('the Energy Recharge a team needs', () => {
  it('is what simulate_team says for the same weapons', async () => {
    const team = {
      members: [
        worn('Raiden', 'The Catch', 0),
        worn('Xingqiu', "Lion's Roar"),
        worn('Bennett', 'Aquila Favonia'),
        worn('Xiangling', 'Kitain Cross Spear'),
      ],
      rotation: ROTATION,
    }
    const { data } = await agent.call('simulate_team', team)
    const simulated = (data as { members: { energyRecharge: object }[] })
      .members
    const { members, rotation } = await ask(team)
    expect(rotation).toBe(ROTATION)
    expect(members.map(({ needs }) => needs)).toEqual(
      simulated.map(
        ({ energyRecharge }) => (energyRecharge as { needs: number }).needs
      )
    )
    expect(
      Math.max(...members.map(({ needs }) => Number(needs)))
    ).toBeGreaterThan(150)
  })

  it('is told with where it comes from, and what Favonius weapons save', async () => {
    const alone = await ask({ members: NATIONAL, rotation: ROTATION })
    const before = needsOf(alone)
    for (const { burstCost, energyPerRotation: from, needs } of alone.members) {
      const particles =
        from['ownParticles']! + from['teamParticles']! + from['enemies']!
      const share = (burstCost - from['notFromParticles']!) / particles
      // (what is needed is told by each Burst: never less than on average)
      expect(Number(needs)).toBeGreaterThan(100 * share - 2)
    }
    const [best, ...others] = alone.withFavonius!
    expect(best!.on).toHaveLength(2)
    expect(others.every(({ on }) => on.length === 1)).toBe(true)
    expect(best!.needs['Xiangling']).toBeLessThan(before['Xiangling'] as number)

    const { on, needs } = others[0]!
    const held = await ask({
      members: NATIONAL.map((member) =>
        on[0]!.startsWith(member.character)
          ? { ...member, weapon: { name: FAVONIUS[member.character]! } }
          : member
      ),
      rotation: ROTATION,
    })
    expect(needsOf(held)).toMatchObject(needs)
    expect(held.assumptions.join()).toContain('50% CRIT Rate')
  })

  it('goes by the constellations, with and without a weapon', async () => {
    const xingqiuAt = async (constellation: number, weapon?: string) => {
      const { members } = await ask({
        members: NATIONAL.map((member) =>
          member.character === 'Xingqiu'
            ? {
                ...member,
                constellation,
                ...(weapon && { weapon: { name: weapon } }),
              }
            : member
        ),
        rotation: ROTATION,
      })
      return members[1]!
    }
    const [c0, c6, armed] = await Promise.all([
      xingqiuAt(0),
      xingqiuAt(6),
      xingqiuAt(6, "Lion's Roar"),
    ])
    // (his sixth gives Energy back while his Burst lasts)
    expect(c6.energyPerRotation['notFromParticles']).toBeGreaterThan(
      c0.energyPerRotation['notFromParticles']! + 5
    )
    expect(Number(c6.needs)).toBeLessThan(Number(c0.needs) - 10)
    expect(armed).toEqual(c6)
  })

  it('goes by how often a Favonius weapon’s holder CRITs', async () => {
    const xianglingAt = async (critRate: number) => {
      const { members } = await ask({
        members: NATIONAL.map((member) =>
          member.character === 'Bennett'
            ? { ...member, weapon: { name: 'Favonius Sword' }, critRate }
            : member
        ),
        rotation: ROTATION,
      })
      return Number(members[3]!.needs)
    }
    const [never, half, always] = await Promise.all(
      [0, 50, 100].map(xianglingAt)
    )
    expect(half).toBeLessThan(never!)
    expect(always).toBeLessThan(half!)
  })

  it('goes by who plays, as simulate_team does', async () => {
    const asPro = {
      members: NATIONAL.map(({ character }) =>
        worn(character, UNARMED[character]!, character === 'Raiden' ? 0 : 6)
      ),
    }
    const { rotation } = await ask(asPro)
    const played = await Promise.all(
      (['pro', 'normal', 'casual'] as const).map(async (playerSkill) => {
        const team = { ...asPro, rotation, fight: { playerSkill } }
        const { data } = await agent.call('simulate_team', team)
        const simulated = data as unknown as {
          rotationSeconds: number
          members: { energyRecharge: { needs: number } }[]
        }
        const { members, rotationSeconds } = await ask(team)
        expect(rotationSeconds).toBeCloseTo(simulated.rotationSeconds, 0)
        expect(members.map(({ needs }) => needs)).toEqual(
          simulated.members.map(({ energyRecharge }) => energyRecharge.needs)
        )
        return rotationSeconds
      })
    )
    const [pro, normal, casual] = played
    expect(normal).toBeGreaterThan(pro! + 1)
    expect(casual).toBeGreaterThan(normal! + 0.5)
  })

  it('is met by what the Traveler’s story adds too, as the character screen has it', async () => {
    const has = async (build: object) => {
      const { data } = await agent.call('simulate_team', {
        members: [
          {
            ...worn('Traveler (Cryo)', "Lion's Roar"),
            artifacts: {
              sets: { "Gladiator's Finale": 4 },
              sands: 'atk_',
              goblet: 'cryo_dmg_',
              circlet: 'critRate_',
              substats: { enerRech_: 22 },
            },
            stats: undefined,
            ...build,
          },
        ],
        rotation: 'Traveler E N1 Q',
      })
      const { members } = data as {
        members: { energyRecharge: { has: number } }[]
      }
      return members[0]!.energyRecharge.has
    }
    expect(await has({})).toBe(142)
    expect(await has({ stats: { enerRech_: 150 } })).toBe(150)
  })

  it('is more without particles from enemies, and says who has no Burst', async () => {
    const [abyss, stygian] = await Promise.all(
      ['abyss', 'stygian'].map((mode) =>
        ask({
          members: NATIONAL,
          rotation: ROTATION.replace('Bennett Q N1 E', 'Bennett E'),
          fight: { mode },
        })
      )
    )
    expect(needsOf(stygian!)['Xiangling']).toBeGreaterThan(
      needsOf(abyss!)['Xiangling'] as number
    )
    expect(needsOf(abyss!)['Bennett']).toBe('no Burst in this rotation')
    expect(abyss!.text).toContain('Bennett: no Burst in this rotation')
  })
})

describe('the Energy Recharge a character needs', () => {
  it('is told for each team they are known in, the same as for that team', async () => {
    const { teams, text } = await ask<ByTeam>({ members: named('Raiden') })
    expect(teams.length).toBeGreaterThan(2)
    const national = teams.find(({ name }) => name === 'Raiden National')!
    expect(text).toContain('Raiden National: ')
    const whole = await ask({ members: named(...national.members) })
    expect(whole.rotation).toBe(national.rotation)
    expect(national.needs).toEqual({
      'Raiden Shogun': needsOf(whole)['Raiden Shogun'],
    })
    expect(national.withFavonius!.on).toHaveLength(2)
  })

  it('is told for those together, on the weapons they were given', async () => {
    const { teams } = await ask<ByTeam>({
      members: [
        { character: 'Xiangling', weapon: { name: 'The Catch' } },
        { character: 'Bennett' },
      ],
    })
    for (const { members, needs, withFavonius } of teams) {
      expect(members).toEqual(expect.arrayContaining(['Xiangling', 'Bennett']))
      expect(Object.keys(needs)).toEqual(['Xiangling', 'Bennett'])
      expect(withFavonius?.on ?? []).not.toContain('Xiangling')
    }
  })

  it('goes by the rotation where one is given, however few play it', async () => {
    const { members } = await ask({
      members: named('Raiden'),
      rotation: 'Raiden E Q N4C N4C',
    })
    expect(members).toHaveLength(1)
  })
})

const UNARMED: Record<string, string> = {
  Raiden: 'The Catch',
  Xingqiu: "Lion's Roar",
  Bennett: 'Aquila Favonia',
  Xiangling: 'Kitain Cross Spear',
}
const FAVONIUS: Record<string, string> = {
  Raiden: 'Favonius Lance',
  Xingqiu: 'Favonius Sword',
  Bennett: 'Favonius Sword',
  Xiangling: 'Favonius Lance',
}
