import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { PlayerSkill } from '../../playerSkill'
import { latenessRanges } from '../../playerSkill'
import type { SimulationResult } from '../../simulationTypes'
import type { KitModel } from '../../types'
import type { PlayOptions } from '../kit'
import { play } from '../kit'

/** Every action 10 frames; a pressed Skill has a 100-frame cooldown */
const tenFrames = (
  characterKey: CharacterKey,
  more: Partial<KitModel> = {}
): KitModel => ({
  characterKey,
  element: 'geo',
  source: 'test',
  init: () => ({}),
  act: (_c, _s, action) => ({
    frames: 10,
    ...(action.kind === 'skill' &&
      !action.hold && { cooldown: { key: 'skill', frames: 100 } }),
  }),
  ...more,
})
const members: CharacterKey[] = ['Xilonen', 'Neuvillette', 'Ganyu']
const kits = Object.fromEntries(members.map((k) => [k, tenFrames(k)]))
const at = (
  playerSkill: PlayerSkill | undefined,
  text: string,
  options: PlayOptions = {}
) => play(text, members, { kits, playerSkill, ...options })

/** How late each action was pressed, and why */
const presses = (sim: SimulationResult) =>
  sim.actions.map((a) => [a.late ?? 0, a.press])
const lates = (...args: Parameters<typeof at>) =>
  at(...args).actions.map((a) => a.late ?? 0)
/** How late a shot charged for `charge` frames is let go of */
const letGoOf = (skill: PlayerSkill, charge: number) =>
  at(skill, 'Ganyu CA', {
    kits: { Ganyu: tenFrames('Ganyu', { chargeLetGo: () => charge }) },
  }).actions[0].held

describe('player skill', () => {
  it('Pro plays every input on its earliest frame, as without the setting', () => {
    const text = 'Xilonen N1 D Q -> Neuvillette N1 N1'
    const pro = at('pro', text)
    expect(pro).toEqual(at(undefined, text))
    expect(pro.actions.map((a) => a.start)).toEqual([0, 10, 20, 42, 52])
    expect(pro.actions.some((a) => a.late)).toBe(false)
    expect(pro.swaps?.some((w) => w.late)).toBe(false)
  })

  it('presses each input as late as its button is hard to press there', () => {
    const sim = at('normal', 'Xilonen N1 D Q -> Neuvillette N1 N1')
    expect(presses(sim)).toEqual([
      [0, undefined],
      [4, 'timed'],
      [3, 'tapped'],
      [4, 'arriving'],
      [0, undefined],
    ])
    expect(sim.swaps).toMatchObject([{ start: 43, late: 6, press: 'tapped' }])
    expect(sim.actions.map((a) => a.start)).toEqual([0, 14, 27, 59, 69])
  })

  it('attacks after an attack, a Skill or a dash of their own come at once', () => {
    for (const skill of ['normal', 'casual'] as const)
      expect(lates(skill, 'Xilonen N1 N1 CA N1 CA')).toEqual([0, 0, 0, 0, 0])
    expect(presses(at('casual', 'Xilonen E N1'))[1]).toEqual([0, undefined])
    expect(presses(at('casual', 'Xilonen D N1'))[1]).toEqual([0, undefined])
  })

  it('waits for the hit of a Normal Attack that the next button would cut off', () => {
    for (const button of ['E', 'Q', 'D', 'J']) {
      expect(presses(at('normal', `Xilonen N1 ${button}`))[1]).toEqual([
        4,
        'timed',
      ])
      expect(presses(at('casual', `Xilonen N1 ${button}`))[1]).toEqual([
        10,
        'timed',
      ])
    }
    // (the hand is on its way to the party buttons since the attack: 16 frames of it, 10 gone)
    const swap = (skill: PlayerSkill) =>
      at(skill, 'Xilonen N1 -> Neuvillette N1').swaps?.[0]
    expect(swap('normal')).toMatchObject({ late: 6, press: 'timed' })
    expect(swap('casual')).toMatchObject({ late: 10, press: 'timed' })
  })

  it('taps what the game takes only once the action before is over', () => {
    for (const text of ['D Q', 'E Q', 'Q E', 'Q N1', 'J N1', 'CA E', 'CA Q']) {
      expect(presses(at('normal', `Xilonen ${text}`))[1]).toEqual([3, 'tapped'])
      expect(presses(at('casual', `Xilonen ${text}`))[1]).toEqual([4, 'tapped'])
    }
    // (on cooldown: from the frame it is ready)
    expect(at('normal', 'Xilonen E E').actions[1]).toMatchObject({
      start: 103,
      late: 3,
      press: 'tapped',
    })
  })

  it('a Charged Attack is cut off by a dash, and by a swap where that comes as early', () => {
    expect(presses(at('normal', 'Xilonen CA D'))[1]).toEqual([4, 'timed'])
    const swapAfter = (swap: number) =>
      at('casual', 'Xilonen CA -> Neuvillette N1', {
        kits: {
          ...kits,
          Xilonen: tenFrames('Xilonen', {
            act: () => ({ frames: 40, framesInto: { dash: 30, swap } }),
          }),
        },
      }).swaps?.[0]
    expect(swapAfter(30)).toMatchObject({ late: 10, press: 'timed' })
    expect(swapAfter(35)).toMatchObject({ late: 4, press: 'tapped' })
  })

  it('weaves two buttons later than it presses one after the other', () => {
    expect(lates('normal', 'Xilonen N1 D N1 D N1')).toEqual([0, 4, 0, 5, 0])
    expect(lates('casual', 'Xilonen N1 D N1 D N1')).toEqual([0, 10, 0, 15, 0])
    expect(presses(at('casual', 'Xilonen N1 J P'))[2]).toEqual([15, 'weaved'])
    expect(presses(at('casual', 'Xilonen J P'))[1]).toEqual([10, 'timed'])
  })

  it('times a written wait by the clock, a longer one less exactly; a walk not at all', () => {
    const last = (text: string, skill: PlayerSkill = 'normal') =>
      presses(at(skill, text)).at(-1)
    expect(last('Xilonen N1 W1 E')).toEqual([6, 'timed'])
    expect(last('Xilonen N1 W2 E')).toEqual([8, 'timed'])
    expect(last('Xilonen N1 W9 E')).toEqual([8, 'timed'])
    expect(last('Xilonen N1 W9 E', 'casual')).toEqual([10, 'timed'])
    expect(last('Xilonen N1 WK60f E')).toEqual([3, 'tapped'])
  })

  it('a swap is ping: the hand gets to the next button meanwhile', () => {
    const first = (swapFrames: number, skill: PlayerSkill = 'normal') =>
      presses(at(skill, 'Xilonen N1 -> Neuvillette N1', { swapFrames })).at(-1)
    expect(first(4)).toEqual([12, 'arriving'])
    expect(first(12)).toEqual([4, 'arriving'])
    expect(first(12, 'casual')).toEqual([6, 'arriving'])
    expect(first(30)).toEqual([3, 'tapped'])
  })

  it('a swap before its cooldown is over is tapped while the game’s runs out before ours', () => {
    const second = (skill: PlayerSkill, swapFrames: number) =>
      at(skill, 'Xilonen N1 -> Neuvillette N1 -> Xilonen N1', { swapFrames })
        .swaps?.[1]
    // (in at 28, so the next swap from 88)
    expect(second('normal', 12)).toMatchObject({ start: 88, cooldown: 46 })
    expect(second('normal', 12)?.late).toBeUndefined()
    expect(second('normal', 5)).toMatchObject({ late: 2, press: 'tapped' })
    expect(second('casual', 5)).toMatchObject({ late: 3, press: 'tapped' })
  })

  it('a step with the player’s own frames has the next press on time', () => {
    const sim = at('casual', 'Xilonen N1 D N1 D', {
      frameOverrides: { 0: 12 },
    })
    expect(sim.actions.map((a) => a.start)).toEqual([0, 12, 22, 47])
    expect(
      lates('casual', 'Xilonen N1 D', { frameOverrides: { 0: 12 } })
    ).toEqual([0, 0])
  })
})

describe('the lateness of each kind of press, to read', () => {
  it('is what the presses of a rotation come out at', () => {
    for (const skill of ['normal', 'casual'] as const) {
      const ranges = latenessRanges(skill, 12)
      const late = (text: string, i = -1) => lates(skill, text).at(i)
      expect(ranges).toEqual({
        kept: [late('Xilonen N1 CA'), late('Xilonen E N1')],
        tapped: [late('Xilonen E Q'), late('Xilonen D E')],
        arriving: Array(2).fill(late('Xilonen N1 -> Neuvillette E')),
        timed: [late('Xilonen N1 E'), late('Xilonen N1 W2 E')],
        weaved: [late('Xilonen D N1 D'), ranges.weaved[1]],
        letGo: [letGoOf(skill, 0), letGoOf(skill, 999)],
        held: [late('Xilonen hE'), letGoOf(skill, 999)],
      })
      expect(ranges.weaved[1] - ranges.weaved[0]).toBe(
        ranges.timed[1] - ranges.timed[0]
      )
    }
  })

  it('goes with the ping: a quick swap has the hand arrive later', () => {
    expect(latenessRanges('normal', 4).arriving).toEqual([12, 12])
    expect(latenessRanges('normal', 30).arriving).toEqual([3, 3])
  })
})

describe('a button held and let go of', () => {
  const heldOf = (sim: SimulationResult) =>
    sim.actions.map((a) => [a.late ?? 0, a.held ?? 0])

  it('a bow’s shot is let go of once it is charged, and the next one is not buffered', () => {
    expect(heldOf(at('normal', 'Ganyu CA CA'))).toEqual([
      [11, 11],
      [14, 11],
    ])
    expect(heldOf(at('casual', 'Ganyu CA CA'))).toEqual([
      [16, 16],
      [20, 16],
    ])
    // (it has gone off: nothing to cut off any more)
    expect(presses(at('casual', 'Ganyu CA D'))[1]).toEqual([4, 'tapped'])
  })

  it('so is a charge the kit says is let go of; any other plays by itself', () => {
    const letGo = {
      kits: {
        ...kits,
        Neuvillette: tenFrames('Neuvillette', { chargeLetGo: () => 80 }),
      },
    }
    // (its wait began with the button going down, in the Normal Attack)
    expect(heldOf(at('normal', 'Neuvillette N1 CA D', letGo))).toEqual([
      [0, 0],
      [10, 10],
      [5, 0],
    ])
    expect(heldOf(at('normal', 'Neuvillette N1 CA'))[1]).toEqual([0, 0])
    expect(heldOf(at('casual', 'Xilonen N1 CA'))[1]).toEqual([0, 0])
  })

  it.each([
    [20, 5, 8],
    [86, 11, 16],
    [103, 13, 19],
    [209, 15, 22],
  ])('a longer charge is let go of later: %i frames', (charge, normal, casual) => {
    expect(letGoOf('normal', charge)).toBe(normal)
    expect(letGoOf('casual', charge)).toBe(casual)
  })

  it.each([
    ['Ganyu CA', 13],
    ['Tighnari CA', 15],
    ['Tighnari E CA', 5],
    ['Lyney CA', 13],
    ['Fischl CA', 11],
    ['KujouSara E CA', 6],
    ['Faruzan E CA', 6],
    ['Sethos CA', 5],
    ['Tartaglia CA', 11],
    ['Tartaglia E CA', 0],
    ['Neuvillette CA', 15],
    ['Neuvillette E CA', 5],
    ['Chasca CA', 11],
    ['Chasca E CA[bullets=4]', 9],
    ['Chasca E CA', 0],
    ['Mavuika Q CF', 6],
    ['Sandrone CA', 0],
    ['Yanfei CA', 0],
  ] as [string, number][])('%s is let go of %i frames late', (text, held) => {
    const [member] = text.split(' ') as [CharacterKey]
    const sim = play(text, [member], { playerSkill: 'normal' })
    expect(sim.actions.at(-1)?.held ?? 0).toBe(held)
  })

  it('so is a held Skill, where letting go sets it off', () => {
    const letGo = {
      kits: {
        ...kits,
        Xilonen: tenFrames('Xilonen', { skillLetGo: () => 80 }),
      },
    }
    expect(heldOf(at('normal', 'Xilonen hE', letGo))).toEqual([[10, 10]])
    expect(heldOf(at('casual', 'Xilonen N1 hE', letGo))[1]).toEqual([25, 15])
    expect(heldOf(at('casual', 'Xilonen N1 E', letGo))[1]).toEqual([10, 0])
    // (one that goes off by itself leaves time to let go)
    expect(heldOf(at('casual', 'Xilonen hE N1'))).toEqual([
      [0, 0],
      [0, 0],
    ])
  })

  it.each([
    ['Chevreuse hE', 5, 8],
    ['Nahida hE', 5, 8],
    ['Navia hE', 5, 8],
    ['Beidou hE[stacks=1]', 6, 9],
    ['Beidou hE', 12, 18],
    ['Candace hE', 9, 14],
    ['Alyosha hE', 12, 18],
    ['Kirara hE[short]', 5, 8],
    ['Kirara hE', 0, 0],
    ['Kinich hE', 0, 0],
    ['Anastasya hE', 0, 0],
    ['Mitya hE', 0, 0],
    ['Zhongli hE', 0, 0],
    ['Mitya E', 0, 0],
    ['Navia E', 0, 0],
  ] as [
    string,
    number,
    number,
  ][])('%s is let go of %i frames late at Normal, %i at Casual', (text, ...held) => {
    const [member] = text.split(' ') as [CharacterKey]
    expect(
      (['normal', 'casual'] as const).map(
        (playerSkill) =>
          play(text, [member], { playerSkill }).actions.at(-1)?.held ?? 0
      )
    ).toEqual(held)
  })

  it('every Skill that can be held is let go of, or known to go off by itself', () => {
    const played = (key: CharacterKey, text: string) => {
      const { frames, hits } = play(`${key} ${text}`, [key])
      return JSON.stringify([frames, hits.map((h) => [h.t, h.path])])
    }
    const byItself = allCharacterKeys.filter(
      (key) =>
        played(key, 'E') !== played(key, 'hE') &&
        !play(`${key} hE`, [key], { playerSkill: 'normal' }).actions[0].held
    )
    expect(byItself).toEqual([
      'Anastasya',
      'Diona',
      'Eula',
      'KaedeharaKazuha',
      'Kirara',
      'Lisa',
      'Mavuika',
      'Mitya',
      'Mona',
      'Razor',
      'Shenhe',
      'ShikanoinHeizou',
      'Venti',
      'Zhongli',
      'TravelerAnemo',
      'TravelerHydro',
      'TravelerPyro',
    ])
  })

  it('not where the frames are the player’s own', () => {
    expect(
      heldOf(at('normal', 'Ganyu CA CA', { frameOverrides: { 0: 100 } }))
    ).toEqual([
      [0, 0],
      [11, 11],
    ])
  })
})

describe('a late press', () => {
  const chained = (sim: SimulationResult, text: string) =>
    sim.actions.filter((a) => a.text === text).map((a) => a.frames)

  it.each([
    ['Sandrone Q CA E', 'Sandrone'],
    ['Chasca E 2[CA] Q', 'Chasca'],
    ['Mitya Q CA E', 'Mitya'],
    ['Nicole E CA E', 'Nicole'],
    ['Vodyanitsa E CA Q', 'Vodyanitsa'],
    ['Mona Q CA E', 'Mona'],
    ['YumemizukiMizuki N1 CA Q', 'YumemizukiMizuki'],
  ] as const)('goes on from the action before it as one in time does: %s', (text, member) => {
    const frames = (playerSkill: PlayerSkill) =>
      chained(play(text, [member], { playerSkill }), 'CA')
    expect(frames('pro').length).toBeGreaterThan(0)
    expect(frames('normal')).toEqual(frames('pro'))
    expect(frames('casual')).toEqual(frames('pro'))
  })

  it('Raiden’s Charged Attacks after her Normal Attacks come by themselves, dashes don’t', () => {
    const combo = (text: string) =>
      play(`RaidenShogun Q ${text}`, ['RaidenShogun'], {
        playerSkill: 'casual',
      })
        .actions.slice(2)
        .map((a) => a.late ?? 0)
    expect(combo('N4 CA N4 CA N2 CA')).toEqual([0, 0, 0, 0, 0])
    expect(combo('N4 D N4 D N4')).toEqual([10, 0, 15, 0])
  })
})

/**
 * KQM's Hu Tao guide (keqingmains.com/hu-tao) has the frames each combo leaves over in Paramita
 * Papilio, in all. Normal gets in what it calls a consistent goal, Casual the average player's.
 */
describe('Hu Tao’s combos in Paramita Papilio', () => {
  const inStance = (text: string, options: PlayOptions) => {
    const sim = play(text, ['HuTao'], { cons: 1, ...options })
    return (
      !sim.leftOut &&
      sim.actions
        .filter((a) => a.text === 'CA')
        .every((a) => a.variant?.mode === 'Paramita Papilio')
    )
  }
  /** Frames every cancel can come late with all of them in the stance */
  const leewayOf = (text: string) => {
    const cancelled = play(text, ['HuTao'], { cons: 1 })
      .actions.filter((a) => a.text === 'CA')
      .slice(0, -1)
    const fits = (late: number) =>
      inStance(text, {
        frameOverrides: Object.fromEntries(
          cancelled.map((a) => [a.index, a.frames + late])
        ),
      })
    let late = 0
    while (fits(late + 1)) late++
    return late
  }

  it.each([
    ['N2', 'D', 10, { over: 59, casual: false }],
    ['N2', 'D', 9, { over: 108, casual: false }],
    ['N2', 'D', 8, { over: 157, casual: true }],
    ['N2', 'J', 8, { over: 73, casual: false }],
    ['N2', 'J', 7, { over: 134, casual: true }],
    ['N1', 'J', 9, { over: 81, casual: false }],
    ['N1', 'J', 8, { over: 134, casual: true }],
  ] as const)('%sC%s, %i of them', (combo, cancel, count, { over, casual }) => {
    const text = `HuTao E ${`${combo} CA ${cancel} `.repeat(count - 1)}${combo} CA`
    expect(leewayOf(text)).toBe(Math.floor(over / (count - 1)))
    expect(inStance(text, { playerSkill: 'normal' })).toBe(true)
    expect(inStance(text, { playerSkill: 'casual' })).toBe(casual)
  })
})
