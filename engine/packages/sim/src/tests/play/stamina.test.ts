/**
 * The party's Stamina: what Charged Attacks and dashes take, how it recovers and what waits for it.
 * Costs, start checks and reductions are the game files' (AvatarTalents, AvatarAbilities); the
 * recovery and when a dash is paid are gcsim's (pkg/core/player, template/character/stam.go).
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { gcsimRotation } from '../../gcsimRotation'
import { kitModels } from '../../kits'
import { rotationWaits } from '../../rotationWaits'
import { gcsimFieldRead } from '../../simConditions'
import { STAMINA_MAX } from '../../stamina'
import { defineKit, type KitModel, type RotationCalculation } from '../../types'
import { names, type PlayOptions, play } from '../kit'

interface StaminaOptions extends PlayOptions {
  /** The Stamina the fight starts with */
  from?: number
}

/** A play with the party's Stamina at each of its frames, and what took from it */
function track(
  text: string,
  members: CharacterKey[],
  { from = STAMINA_MAX, ...options }: StaminaOptions = {}
) {
  const pool: number[] = []
  const kits = { ...kitModels, ...options.kits }
  const [first] = members
  const kit = kits[first]!
  const tracked: KitModel = {
    ...kit,
    onStart(ctx, state) {
      kit.onStart?.(ctx, state)
      if (from < STAMINA_MAX) ctx.stamina.spend(STAMINA_MAX - from)
      for (let t = 0; t < 1800; t++)
        ctx.at(t, (at) => {
          pool[t] = at.stamina.value
        })
    },
  }
  const sim = play(text, members, {
    ...options,
    kits: { ...kits, [first]: tracked },
  })
  const uses = pool.flatMap((v, t) =>
    pool[t + 1] < v - 1e-9 ? [{ t, amount: v - pool[t + 1] }] : []
  )
  return {
    pool,
    sim,
    uses,
    amounts: uses.map((u) => Math.round(u.amount * 100) / 100),
    startOf: (action: string, nth = 0) =>
      sim.actions.filter((a) => a.text === action)[nth].start,
    waits: (sim.stallSpans ?? []).filter((w) => w.stamina),
  }
}

describe('what a Charged Attack takes', () => {
  it.each<[CharacterKey, number]>([
    ['Bennett', 20],
    ['Xiangling', 25],
    ['Barbara', 50],
    // (40 a second, for half a second)
    ['Beidou', 20],
    ['Diluc', 10],
    ['Fischl', 0],
    ['Keqing', 25],
    ['ShikanoinHeizou', 25],
    ['Kinich', 50],
    ['Mavuika', 50],
    ['Varka', 50],
    ['Skirk', 20],
    ['Neuvillette', 0],
    ['Sandrone', 0],
  ])('%s: %d', (member, cost) => {
    const { amounts, uses, startOf } = track(`${member} N1 CA W1`, [member])
    expect(amounts).toEqual(cost ? [cost] : [])
    if (cost) expect(uses[0].t).toBe(startOf('CA'))
  })

  it('Noelle: 40 a second of her spin, 20% less at C2', () => {
    const spin = (cons: number) =>
      track('Noelle N1 CA W1', ['Noelle'], { cons }).amounts[0]
    expect(spin(0)).toBeCloseTo((40 * 23) / 60, 1)
    expect(spin(2)).toBeCloseTo((32 * 23) / 60, 1)
  })

  const lohenAlly = defineKit({
    characterKey: 'Fischl',
    element: 'electro',
    source: 'test',
    init: () => ({ fired: false }),
    act: () => ({ frames: 1 }),
    onPartyAction(ctx, s, actor, action) {
      if (actor !== 'Lohen' || action.kind !== 'skill' || s.fired) return
      s.fired = true
      ctx.hit(1, {
        characterKey: 'Fischl',
        path: ['skill', 'ozDmg'],
        tag: 'skill',
        element: 'physical',
        label: 'Damage probe',
      })
    },
  })
  const calculate: RotationCalculation = (_member, path) =>
    path.join('.') === 'base.atk' ? 100 : path[1] === 'hp' ? 20000 : 9
  calculate.damage = () => [{ damage: 3000, probability: 1 }]

  it.each<[string, CharacterKey[], string, number[], StaminaOptions?]>([
    ['Klee: free with a spark', ['Klee'], 'Klee E N2 CA N1 CA W1', [50]],
    [
      'Ningguang: free with a jade',
      ['Ningguang'],
      'Ningguang CA N1 CA W1',
      [50],
    ],
    [
      'Itto: a Saichimonji Slash',
      ['AratakiItto'],
      'AratakiItto N1 CA W1',
      [20],
    ],
    [
      'Itto: free with Superstrength',
      ['AratakiItto'],
      'AratakiItto E CA W1',
      [],
    ],
    ['Raiden', ['RaidenShogun'], 'RaidenShogun N1 CA W1', [25]],
    ['Raiden in her Burst', ['RaidenShogun'], 'RaidenShogun Q N1 CA W1', [20]],
    ['Tartaglia: an aimed shot', ['Tartaglia'], 'Tartaglia N1 CA W1', []],
    ['Tartaglia: melee', ['Tartaglia'], 'Tartaglia E N1 CA W1', [20]],
    ['Hu Tao in Paramita', ['HuTao'], 'HuTao E N1 CA W1', [25]],
    [
      'Hu Tao C1: free in Paramita only',
      ['HuTao'],
      'HuTao N1 CA E N1 CA W1',
      [25],
      { cons: 1 },
    ],
    ['Yanfei: 15% less a seal', ['Yanfei'], 'Yanfei N3 CA W1', [35]],
    [
      'Yanfei C1: 25% less a seal',
      ['Yanfei'],
      'Yanfei N3 CA W1',
      [25],
      { cons: 1 },
    ],
    ['Varesa: free after her Skill', ['Varesa'], 'Varesa E CA N1 CA W1', [50]],
    ['Mitya', ['Mitya', 'Kaeya'], 'Mitya E N1 CA W1', [50]],
    [
      'Mitya: Detection Core: Overload',
      ['Mitya', 'Kaeya'],
      'Mitya hE N1 CA W1',
      [],
    ],
    ['Columbina', ['Columbina'], 'Columbina N1 CA W1', [50]],
    [
      'Columbina: free with Verdant Dew',
      ['Columbina', 'Lauma', 'Xingqiu', 'Nahida'],
      'Nahida E N1 -> Xingqiu E Q -> Columbina N3 CA W1',
      [],
    ],
    ['Nefer, then in Shadow Dance', ['Nefer'], 'Nefer N1 CA E CA W1', [50, 25]],
    [
      'Nefer: her Phantasm Performance is free',
      ['Nefer', 'Lauma', 'Xingqiu', 'Bennett'],
      'Xingqiu E Q -> Lauma E -> Nefer CA E N1 CA W1',
      [50],
      { cons: { Xingqiu: 6 } },
    ],
    [
      'Varka: Azure Devour',
      ['Varka', 'Venti', 'Bennett'],
      'Varka E N5 CA N1 W1',
      [],
      { reactions: { onHit() {} } },
    ],
    [
      'Wriothesley: free as a Rebuke, below 60% HP',
      ['Wriothesley'],
      'Wriothesley CA W1 CA W1',
      [50],
      { calculate, startHp: { Wriothesley: 0.5 } },
    ],
    [
      'Wriothesley, his HP unknown: never short of it',
      ['Wriothesley'],
      'Wriothesley CA W1 CA W1',
      [],
    ],
    [
      'Lohen in Masterstroke',
      ['Lohen', 'Fischl'],
      'Fischl E -> Lohen E N4 CA W1',
      [10],
      {
        calculate,
        kits: { Lohen: kitModels.Lohen, Fischl: lohenAlly },
      },
    ],
  ])('%s', (_name, members, text, expected, options) => {
    expect(track(text, members, options).amounts).toEqual(expected)
  })
})

describe('what a dash takes', () => {
  it('18, at its end', () => {
    const { amounts, startOf, uses } = track('Bennett N1 D W1', ['Bennett'])
    expect(amounts).toEqual([18])
    expect(uses[0].t).toBe(startOf('D') + 19)
  })

  it.each<[string, CharacterKey, string, number[]]>([
    ['Ayaka: 10', 'KamisatoAyaka', 'KamisatoAyaka N1 D W1', [10]],
    ['Mona: 10', 'Mona', 'Mona N1 D W1', [10]],
    ['Ifa, on Nightsoul', 'Ifa', 'Ifa E CA D W1', []],
    ['Wanderer, on his Kuugoryoku', 'Wanderer', 'Wanderer E CA D W1', []],
    ['Mavuika, on her bike', 'Mavuika', 'Mavuika hE N1 CA D W1', []],
    ['Chasca, on her Soulsniper', 'Chasca', 'Chasca E D CA W1', []],
    ['Mualani, surfing', 'Mualani', 'Mualani E D W1', []],
    ['Xilonen, on Nightsoul', 'Xilonen', 'Xilonen E D W1', []],
    ['Iansan, on Nightsoul', 'Iansan', 'Iansan E D W1', []],
  ])('%s', (_name, member, text, expected) => {
    expect(track(text, [member]).amounts).toEqual(expected)
  })
})

describe('reductions', () => {
  it('Anemo Resonance: 15% off both, with four members', () => {
    const text = 'Bennett N1 CA D W1'
    const three: CharacterKey[] = ['Bennett', 'Sucrose', 'Venti']
    expect(track(text, three).amounts).toEqual([20, 18])
    expect(track(text, [...three, 'Fischl']).amounts).toEqual([17, 15.3])
  })

  it('a passive for the party’s dashes adds to it, once however many have one', () => {
    const team: CharacterKey[] = ['Bennett', 'Sucrose', 'KaedeharaKazuha']
    const text = 'Bennett N1 CA D W1'
    expect(track(text, team).amounts).toEqual([20, 14.4])
    expect(track(text, [...team, 'Fischl']).amounts).toEqual([17, 11.7])
    expect(track(text, [...team, 'Kaeya']).amounts).toEqual([17, 11.7])
  })

  it('Barbara’s Melody Loop and Diona’s shield: 12% and 10% off, for the member on the field', () => {
    const { amounts } = track('Barbara E -> Bennett N1 CA D W1', [
      'Bennett',
      'Barbara',
    ])
    expect(amounts).toEqual([17.6, 15.84])
    expect(
      track('Diona E W0.5 -> Bennett N1 CA D W1', ['Bennett', 'Diona']).amounts
    ).toEqual([18, 16.2])
  })

  it('Wine and Song and Sturdy Bone: their wielder’s dashes only', () => {
    const sucrose = (refinement: number) =>
      track('Sucrose N1 CA D -> Bennett N1 D W1', ['Sucrose', 'Bennett'], {
        gear: { Sucrose: { weapon: 'WineAndSong', refinement } },
      }).amounts
    expect(sucrose(1)).toEqual([50, 15.48, 18])
    expect(sucrose(5)).toEqual([50, 14.04, 18])
    expect(
      track('Bennett N1 CA D -> Sucrose N1 D W1', ['Bennett', 'Sucrose'], {
        gear: { Bennett: { weapon: 'SturdyBone', refinement: 1 } },
      }).amounts
    ).toEqual([20, 15.3, 18])
  })
})

describe('recovery', () => {
  it('25 a second from 1.5 s after the last use, up to 240', () => {
    const { pool, startOf } = track('Bennett N1 CA W5', ['Bennett'])
    const paid = startOf('CA')
    expect(pool[paid]).toBe(STAMINA_MAX)
    expect(pool[paid + 1]).toBe(220)
    expect(pool[paid + 90]).toBe(220)
    expect(pool[paid + 90 + 24]).toBeCloseTo(230)
    expect(pool[paid + 90 + 48]).toBeCloseTo(STAMINA_MAX)
    expect(pool[paid + 90 + 60]).toBe(STAMINA_MAX)
  })

  it('the party shares it: a swap neither refills it nor restarts its recovery', () => {
    const { pool, startOf } = track('Xiangling N1 CA -> Bennett W4', [
      'Xiangling',
      'Bennett',
    ])
    const paid = startOf('CA')
    expect(pool[paid + 90]).toBe(215)
    expect(pool[paid + 90 + 60]).toBeCloseTo(STAMINA_MAX)
  })

  it('a free Charged Attack does not hold it up', () => {
    const { pool, uses } = track('HuTao CA E 6[N1 CA] W1', ['HuTao'], {
      cons: 1,
    })
    expect(uses).toHaveLength(1)
    expect(pool[uses[0].t + 150]).toBeCloseTo(STAMINA_MAX)
  })

  it('Ayaka’s dash gives 10 back as it applies Cryo; Yaoyao’s radishes 15 every 5 s at C1', () => {
    const ayaka = track('KamisatoAyaka N1 CA D W1', ['KamisatoAyaka'])
    const dash = ayaka.startOf('D')
    expect(ayaka.pool[dash + 20]).toBe(210)
    expect(ayaka.pool[dash + 21]).toBe(220)
    const back = (cons: number) => {
      // (a radish heals within 2 m of where it bursts)
      const { pool } = track('Yaoyao E W9', ['Yaoyao'], {
        cons,
        from: 0,
        target: { radius: 2, distance: 1 },
      })
      return pool.flatMap((v, t) => (pool[t + 1] - v > 1 ? [t] : []))
    }
    expect(back(0)).toEqual([])
    const [first, second] = back(1)
    expect(second - first).toBeGreaterThanOrEqual(300)
    expect(second - first).toBeLessThan(420)
  })

  it('Xilonen’s Skill gives 5, or up to 15, and nothing recovers during her blessing', () => {
    const skill = (from: number) => {
      const { pool, startOf } = track('Xilonen W0.1 E W3', ['Xilonen'], {
        from,
      })
      const t = startOf('E')
      return [pool[t + 1], pool[t + 150]]
    }
    expect(skill(200)).toEqual([205, 205])
    expect(skill(2)).toEqual([15, 15])
  })

  it('Lauma’s deer takes 25 a second (C1: 15) and leaves when there is none', () => {
    const drains = (cons: number) =>
      track('Lauma N1 CA W1', ['Lauma'], { cons }).amounts
    expect(new Set(drains(0))).toEqual(new Set([2.5]))
    expect(new Set(drains(1))).toEqual(new Set([1.5]))
    const { pool } = track('Lauma N1 CA W3', ['Lauma'], { from: 20 })
    expect(Math.min(...pool)).toBe(0)
    expect(pool.at(-1)).toBeGreaterThan(100)
  })
})

describe('waiting for it', () => {
  it('an action starts on the first frame there is enough, and says why it waited', () => {
    const { pool, sim, waits } = track('Xiangling 12[N1 CA] W1', ['Xiangling'])
    expect(waits.length).toBeGreaterThan(0)
    for (const w of waits) {
      expect(w.label).toBe('Xiangling CA')
      const start = w.t + w.frames
      expect(pool[start]).toBeGreaterThanOrEqual(23)
      expect(pool[start - 1]).toBeLessThan(23)
    }
    expect(sim.notes.join(' ')).toMatch(
      /Waited \d\.\d s for Xiangling's CA \(not enough Stamina\)\./
    )
    expect(sim.stalls?.['Xiangling CA']).toBe(
      waits.reduce((n, w) => n + w.frames, 0)
    )
    expect(sim.warnings).toEqual([])
  })

  // Each one's check before it starts: its cost less its Flexible_Stamina, where it uses one
  it.each<[CharacterKey, number]>([
    ['Bennett', 18],
    ['Barbara', 48],
    ['Keqing', 23],
    ['ShikanoinHeizou', 23],
    ['AratakiItto', 18],
    ['Kinich', 48],
    ['Mavuika', 48],
    ['Varka', 48],
    ['Charlotte', 50],
    ['Klee', 50],
    ['Mualani', 50],
    ['SangonomiyaKokomi', 50],
    ['Skirk', 20],
    ['YumemizukiMizuki', 50],
    ['Columbina', 45],
    ['Mitya', 45],
    ['Nahida', 45],
    ['Wanderer', 45],
    ['Xianyun', 45],
    ['Nefer', 16.15],
  ])('%s’s Charged Attack starts on %d', (member, needs) => {
    const from = (stamina: number) =>
      track(`${member} CA W1`, [member], { from: stamina }).waits
    expect(from(needs)).toEqual([])
    expect(from(needs - 0.5)).toEqual([
      { label: `${member} CA`, t: 0, frames: 92, stamina: true },
    ])
  })

  it.each<CharacterKey>([
    'Beidou',
    'Chongyun',
    'Dehya',
    'Diluc',
    'Dori',
    'Eula',
    'Freminet',
    'Gaming',
    'Kaveh',
    'Navia',
    'Noelle',
    'Razor',
    'Sayu',
  ])('%s’s spin starts on any Stamina', (member) => {
    expect(
      track(`${member} N1 CA N1 CA W1`, [member], { from: 0 }).waits
    ).toEqual([])
  })

  it('a dash needs all it takes', () => {
    const from = (stamina: number) =>
      track('Bennett D W1', ['Bennett'], { from: stamina }).waits
    expect(from(18)).toEqual([])
    expect(from(17.5)).toMatchObject([{ label: 'Bennett D', frames: 92 }])
  })

  it('an attack that takes none never waits', () => {
    for (const text of ['HuTao E N1 CA N1 CA W1', 'HuTao N1 E Q J P W1'])
      expect(track(text, ['HuTao'], { cons: 1, from: 0 }).waits).toEqual([])
  })

  it('a cooldown that ends later is the reason instead', () => {
    const { sim, waits } = track('Bennett E CA E W1', ['Bennett'], {
      from: 100,
    })
    expect(waits).toEqual([])
    expect(sim.stallSpans?.map((w) => w.label)).toEqual(['Bennett E'])
  })

  it('is still marked in the rotations kept of a longer play', () => {
    const { sim } = track('Xiangling 8[N1 CA]', ['Xiangling'], {
      repeats: 4,
      keep: 'last2',
    })
    expect(sim.stallSpans?.length).toBeGreaterThan(0)
    expect(sim.stallSpans?.every((w) => w.stamina)).toBe(true)
  })

  it('waits for nothing before a Charged Attack its kit leaves out', () => {
    const waits = (text: string) => rotationWaits(play(text, ['Xiangling']), 1)
    expect(waits('Xiangling 10[N1 CA] CA N1')).toEqual([])
    expect(waits('Xiangling 11[N1 CA] N1')).toEqual([
      { label: 'Xiangling CA', seconds: expect.any(Number), stamina: true },
    ])
  })

  it('the list of waits says which are for it, by what each waited for longest', () => {
    // (Barbara needs 48: 1.5 s until it recovers, then 20 frames; her Skill 32 s)
    const { sim } = track('Barbara CA E E W1', ['Barbara'], { from: 40 })
    const [skill, charged] = rotationWaits(sim, 2)
    expect(skill.label).toBe('Barbara E')
    expect(skill.stamina).toBeUndefined()
    expect(charged).toEqual({
      label: 'Barbara CA',
      seconds: 110 / 60 / 2,
      stamina: true,
    })
    const both = (stamina: number, cooldown: number) =>
      rotationWaits(
        {
          ...sim,
          stalls: { 'Barbara CA': stamina + cooldown },
          stallSpans: [
            { label: 'Barbara CA', t: 0, frames: stamina, stamina: true },
            { label: 'Barbara CA', t: 200, frames: cooldown },
          ],
        },
        1
      )[0].stamina
    expect(both(60, 40)).toBe(true)
    expect(both(40, 60)).toBeUndefined()
  })
})

describe('conditions on it', () => {
  const played = (condition: string, from: number) =>
    track(
      `Xiangling N1 -> {if ${condition}: Xiangling CA | Xiangling N2} -> Xiangling W1`,
      ['Xiangling'],
      { from }
    ).sim.actions.map((a) => a.text)[1]

  it('".stam" is the party’s Stamina', () => {
    expect(gcsimFieldRead(['stam'], ['Xiangling'], kitModels)).toBe(true)
    expect(played('.stam > 100', 120)).toBe('CA')
    expect(played('.stam > 100', 80)).toBe('N2')
    expect(
      gcsimRotation(
        'while 1 { if .stam > 100 { xiangling attack, charge; } else { xiangling attack; } }',
        names(['Xiangling'])
      ).rotation
    ).toContain('{if .stam > 100:')
  })

  it('".charge.ready" and ".dash.ready" ask whether there is enough', () => {
    expect(played('.xiangling.charge.ready', 30)).toBe('CA')
    expect(played('.xiangling.charge.ready', 5)).toBe('N2')
    expect(played('.xiangling.dash.ready', 30)).toBe('CA')
    expect(played('.xiangling.dash.ready', 5)).toBe('N2')
  })
})
