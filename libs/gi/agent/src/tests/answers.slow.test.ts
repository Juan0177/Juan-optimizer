import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { decodeTeamLink } from '@genshin-optimizer/gi/team-link'
import { describe, expect, it } from 'vitest'
import type { AgentProgress, TeamInput } from '../catalog'
import { knownRotation } from '../knownTeams'
import { loadNames } from '../names'
import { standardBuilds } from '../standardBuilds'
import { askedTeam } from '../team'
import { englishText } from './englishText'
import { named, testAgent } from './testAgent'

interface Answer {
  dps: number
  members: {
    character: string
    sharePercent: number
    energyRecharge: { has?: number; needs?: number | string }
    damageBySource: { source: string }[]
  }[]
  team: TeamInput
  assumptions: string[]
  warnings: string[]
}
interface Ranked {
  teamDps: number
  percentOfBest: number
  weapon: string
  sets: string
  from?: string
}

const { agent } = testAgent()
const simulate = async (team: object) =>
  (await agent.call('simulate_team', team)).data as unknown as Answer

const NATIONAL = named('Raiden', 'Xingqiu', 'Bennett', 'Xiangling')

describe('what to pull next', () => {
  it('ranks constellations and weapons, each with the DPS its team does', async () => {
    const { data, text } = await agent.call('rank_upgrades', {
      members: NATIONAL,
      pulls: 1,
    })
    const { dps, byPulls, team } = data as unknown as {
      dps: number
      byPulls: { pulls: number; best: { pull: string[]; dps: number }[] }[]
      team: TeamInput
    }
    expect(byPulls.map(({ pulls }) => pulls)).toEqual([1])
    const pulled = byPulls[0]!.best.map(({ pull }) => pull.join())
    expect(pulled.sort()).toEqual([
      'Engulfing Lightning R1 (Raiden Shogun)',
      'Raiden Shogun C1',
    ])
    expect(text).toContain('Best with 1 pull:')
    const c1 = byPulls[0]!.best.find(({ pull }) => pull[0]!.endsWith('C1'))!
    const { dps: simulated } = await simulate({
      ...team,
      members: NATIONAL.map((member, i) =>
        i ? member : { ...member, constellation: 1 }
      ),
    })
    expect(c1.dps).toBeGreaterThan(dps)
    expect(Math.abs(c1.dps / simulated - 1)).toBeLessThan(0.005)
  }, 90_000)

  it('counts only who is asked for, and says when nothing is left', async () => {
    await expect(
      agent.call('rank_upgrades', { members: NATIONAL, pullFor: ['Bennett'] })
    ).rejects.toThrow('There is nothing to pull for')
    await expect(
      agent.call('rank_upgrades', { members: NATIONAL, pullFor: ['Furina'] })
    ).rejects.toThrow('Furina is not in the team')
  }, 60_000)
})

describe('how often to use Bursts', () => {
  const STARVED = {
    members: named('Hu Tao', 'Yelan', 'Xingqiu', 'Zhongli'),
    rotation:
      'Zhongli hE Q -> Xingqiu E Q N1 -> Yelan E Q N1 -> Hu Tao E 5[N2 CA D] Q',
    fight: { mode: 'stygian' },
  }

  it('tells the ways apart, and its rotations do what it says', async () => {
    const { data, text } = await agent.call('compare_bursts', {
      ...STARVED,
      who: ['Hu Tao'],
      seconds: 60,
    })
    const { dps, team, ways } = data as unknown as {
      dps: number
      team: TeamInput
      ways: {
        changes: { character: string; burst: string }[]
        dps: number
        rotation: string
        isAtLeast?: true
      }[]
    }
    expect(ways.map(({ changes }) => changes[0]?.burst)).toContain(
      'every 2nd rotation'
    )
    for (const { changes } of ways)
      for (const { character } of changes) expect(character).toBe('Hu Tao')
    expect(ways[0]!.dps).toBe(dps)
    expect(dps).toBeGreaterThan(ways.find((w) => !w.changes.length)!.dps * 1.1)
    expect(text).toContain('Best use of Bursts: Hu Tao')
    expect((await simulate(team)).dps).toBe(dps)
    const second = ways.find((w) => w.changes[0]?.burst.includes('2nd'))!
    expect(second.rotation).toContain('Q[every=2]')
    const { dps: own } = await simulate({
      ...STARVED,
      rotation: second.rotation,
    })
    expect(own).toBeGreaterThan(second.dps * (second.isAtLeast ? 0.995 : 0.999))
  }, 110_000)

  it('says when somebody asked for has none', async () => {
    await expect(
      agent.call('compare_bursts', {
        ...STARVED,
        rotation: 'Zhongli hE -> Xingqiu E Q N1 -> Yelan E Q -> Hu Tao E N2 CA',
        who: ['Hu Tao'],
      })
    ).rejects.toThrow('Hu Tao uses no Burst')
    await expect(
      agent.call('compare_bursts', {
        ...STARVED,
        rotation: 'Zhongli hE -> Hu Tao E N2 CA',
      })
    ).rejects.toThrow('Nobody uses their Burst')
  }, 60_000)
})

describe('an answer to four names', () => {
  it('is whole: builds, rotation, Energy, and what was assumed', async () => {
    const steps: AgentProgress[] = []
    const { data, link } = await agent.call(
      'simulate_team',
      { members: NATIONAL },
      { onProgress: (step) => steps.push(step), agentName: 'Claude Code' }
    )
    const { dps, members, team, assumptions, warnings } =
      data as unknown as Answer
    expect(dps).toBeGreaterThan(60_000)
    // (a known rotation may wait half a second for a Skill: nothing else is wrong with it)
    expect(
      warnings.filter((text) => !/^Each rotation waits 0/.test(text))
    ).toEqual([])
    expect(assumptions.join('\n')).toMatch(
      /rotation[\s\S]*KQM-standard[\s\S]*Raiden Shogun C0[\s\S]*talents 10/i
    )
    expect(members.reduce((sum, m) => sum + m.sharePercent, 0)).toBeCloseTo(
      100,
      0
    )
    for (const { character, energyRecharge } of members)
      expect(energyRecharge.has, character).toBeGreaterThanOrEqual(
        Number(energyRecharge.needs ?? 0) - 0.05
      )
    expect(steps.map(({ progress }) => progress)).toEqual(
      steps.map(({ progress }) => progress).sort((a, b) => a - b)
    )
    expect(link).toMatch(/^https:\/\/stellaroptimizer\.com\//)
    expect(
      decodeTeamLink(new URLSearchParams(link!.split('?')[1]).get('data')!)
    ).toMatchObject({ source: { name: 'Claude Code' } })

    // sent back as it came, it is the same team; with one thing changed, only that differs
    expect((await simulate(team)).dps).toBe(dps)
    const c2 = structuredClone(team)
    c2.members[0]!.constellation = 2
    const changed = await simulate(c2)
    expect(changed.dps).toBeGreaterThan(dps)
    expect(changed.team).toEqual(c2)
  })

  it('keeps what was given, and finds a rotation where none is known', async () => {
    const { team, assumptions, dps } = await simulate({
      members: [
        {
          character: 'Clorinde',
          weapon: { name: 'Black Sword', refinement: 3 },
          artifacts: { sands: 'atk_' },
        },
        ...named('Fischl', 'Kazuha', 'Bennett'),
      ],
    })
    expect(dps).toBeGreaterThan(20_000)
    const [clorinde] = team.members
    expect(clorinde!.weapon).toEqual({ name: 'The Black Sword', refinement: 3 })
    expect(clorinde!.artifacts!.sands).toBe('atk_')
    expect(assumptions[0]).toMatch(/rotation/i)
  })
})

describe('the DPS of an answer', () => {
  // (states a run counts must not get lost on the way: a quest done, what gear does)
  it.each<CharacterKey[]>([
    ['Varesa', 'Chevreuse', 'Durin', 'Nicole'],
    ['Cyno', 'Fischl', 'Zhongli', 'Nahida'],
    ['Freminet', 'Furina', 'Shenhe', 'Escoffier'],
  ])('is what %s, %s, %s and %s did as their builds were found', async (...keys) => {
    const names = await loadNames(englishText)
    const asked = askedTeam({ members: named(...keys) }, names, () => {
      throw new Error('nobody is equipped here')
    })
    const { text: rotation, opener } = knownRotation(asked.members)!
    const run = await standardBuilds({ ...asked, rotation, opener }, names, {
      gender: 'F',
    })
    const { after, played } = run!.result
    const { dps, members } = await simulate({ members: named(...keys) })
    expect(dps).toBe(Math.round(after.total / played!.rotationTime!))
    // (each source by a name, not by the key it has in the kits)
    for (const { source } of members.flatMap((m) => m.damageBySource))
      expect(source).toMatch(/^\p{Lu}/u)
  })
})

describe('a ranking', () => {
  it('has the best first, and keeps what is given', async () => {
    const { data } = await agent.call('rank_builds', {
      members: [
        { character: 'Raiden', artifacts: { sets: { Emblem: 4 } } },
        ...NATIONAL.slice(1),
      ],
      rankFor: 'Raiden',
      top: 8,
    })
    const { weapons, teamDps } = data as unknown as {
      weapons: Ranked[]
      teamDps: number
    }
    expect(weapons).toHaveLength(8)
    expect(weapons[0]).toMatchObject({ percentOfBest: 100, teamDps })
    const shares = weapons.map(({ percentOfBest }) => percentOfBest)
    expect(shares).toEqual([...shares].sort((a, b) => b - a))
    for (const { sets, from } of weapons) {
      expect(sets).toBe('4 Emblem of Severed Fate')
      expect(from).toBeTruthy()
    }
  })

  it('ranks everything for a member whose build is given in full, as in an answer’s team', async () => {
    const { team } = await simulate({ members: NATIONAL })
    const { data } = await agent.call('rank_builds', {
      ...team,
      rankFor: 'Raiden',
      top: 3,
    })
    const { weapons, artifactSets, assumptions } = data as unknown as {
      weapons: Ranked[]
      artifactSets: Ranked[]
      assumptions: string[]
    }
    expect(weapons).toHaveLength(3)
    expect(artifactSets).toHaveLength(3)
    expect(assumptions.join('\n')).toMatch(/Raiden Shogun's own .* left out/)
  })
})

describe('a rotation search', () => {
  interface Searched extends Answer {
    rotation: string
    rotationsTried: number
    startedFrom?: { dps: number; source?: { name: string } }
    gainPercent?: number
    otherRotations: { dps: number; rotation: string }[]
  }
  const search = async (input: object) => {
    const { data, text } = await agent.call('search_rotations', {
      seconds: 10,
      ...input,
    })
    return { ...(data as unknown as Searched), text }
  }

  it('starts from the known rotation, and answers with what simulate_team gives for the best', async () => {
    const { team, dps, startedFrom, gainPercent, rotationsTried, ...found } =
      await search({ members: NATIONAL })
    const known = await simulate({ members: NATIONAL })
    expect(startedFrom).toMatchObject({
      dps: known.dps,
      source: { name: expect.stringMatching(/KQM|Stellar Optimizer/) },
    })
    expect(dps).toBeGreaterThanOrEqual(known.dps)
    expect(gainPercent).toBeCloseTo((dps / known.dps - 1) * 100, 1)
    expect(rotationsTried).toBeGreaterThan(1)
    // (a slow or busy computer: more time is worth asking for)
    expect(found.text.includes('"seconds": 40 may find a better one')).toBe(
      rotationsTried < 1000
    )
    expect(team.rotation).toBe(found.rotation)
    expect((await simulate(team)).dps).toBe(dps)
    for (const other of found.otherRotations)
      expect(other.dps).toBeLessThanOrEqual(dps)
  }, 60_000)

  it('changes only what it may of a rotation, against the enemy given', async () => {
    const rotation =
      'Raiden E -> Xingqiu E Q N1 -> Bennett Q E -> Xiangling Q E -> Raiden Q N4C N4C'
    const found = await search({
      members: NATIONAL,
      rotation,
      onlyChange: ['attacks'],
      fight: { mode: 'stygian' },
    })
    // (who comes when, for which Skills and Bursts)
    const plan = (text: string) =>
      text
        .split(' -> ')
        .map((step) => step.match(/^\w+|\b[a-z]*[EQ]\b/g)?.join(' '))
    expect(plan(found.rotation)).toEqual(plan(rotation))
    expect(found.text).toContain('Stygian Onslaught')
    expect((await simulate(found.team)).dps).toBe(found.dps)
    await expect(
      search({
        members: NATIONAL,
        rotation,
        onlyChange: ['order'],
        mainDps: 'Bennett',
      })
    ).rejects.toThrow('give one with Bennett as its main DPS')
  }, 60_000)

  it('finds rotations that use the Bursts as asked for', async () => {
    const found = await search({
      members: NATIONAL,
      bursts: { Xingqiu: 'other', Bennett: 'every' },
    })
    const bursts = (rotation: string, name: string) =>
      rotation
        .split(' -> ')
        .filter((step) => step.startsWith(name))
        .flatMap((step) => step.match(/Q\S*/g) ?? [])
    for (const { rotation } of [found, ...found.otherRotations]) {
      expect(bursts(rotation, 'Xingqiu')).toEqual([expect.stringMatching(/\?/)])
      expect(bursts(rotation, 'Bennett').join()).toMatch(/^Q(,Q)*$/)
    }
    await expect(
      search({ members: NATIONAL, bursts: { Furina: 'every' } })
    ).rejects.toThrow('"bursts" names Furina, who is not in the team.')
    await expect(
      search({
        members: NATIONAL,
        rotation:
          'Raiden E -> Xingqiu E Q N1 -> Bennett Q E -> Xiangling Q E -> Raiden Q N4C N4C',
        onlyChange: ['attacks'],
        bursts: { Xingqiu: 'other' },
      })
    ).rejects.toThrow('"bursts" is for new rotations')
  }, 60_000)

  it('keeps builds given in full, and says when another main DPS leaves the rotation out', async () => {
    const { team } = await simulate({ members: NATIONAL })
    const found = await search({ ...team, mainDps: 'Xiangling' })
    expect(found.team.members).toEqual(team.members)
    if (!found.startedFrom)
      expect(found.assumptions.join('\n')).toMatch(
        /started without the rotation given: Raiden Shogun is its main DPS/
      )
    await expect(
      search({ members: NATIONAL, mainDps: 'Furina' })
    ).rejects.toThrow('Furina is not in the team.')
  }, 60_000)
})

it('stops when it is told to', async () => {
  const from = performance.now()
  await expect(
    agent.call(
      'rank_builds',
      { members: NATIONAL, rankFor: 'Raiden' },
      { isCancelled: () => performance.now() - from > 500 }
    )
  ).rejects.toThrow()
  expect(performance.now() - from).toBeLessThan(6000)
})
