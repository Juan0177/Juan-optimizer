// juanlab: the three teams of Stygian Onslaught, a team's time as Team optimize shows it once saved,
// and as a run against the boss itself gives it
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { afterAll, describe, expect, it } from 'vitest'
import { neutralEnemy } from './season'
import { bossSeconds, rowFightTeam } from './teamFight'
import type { Gear } from './testFights'
import {
  AYAKA,
  AYAKA_MEMBERS,
  AYAKA_TEXT,
  against,
  DILUC,
  gap,
  HU_TAO,
  HU_TAO_TEAM,
  IKTOMISAURUS,
  IMMUNE,
  KAZUHA,
  MOONGECKO,
  PLAIN,
  releaseRuns,
  shownSeconds,
  teamCase,
  times,
  YELAN,
} from './testFights'

afterAll(releaseRuns)

describe('the time Team optimize shows for the team once saved', () => {
  it('a team with no bonus on the enemy’s HP: the same with and without them', async () => {
    const { database, estimate } = HU_TAO_TEAM
    const ran = await estimate(against(PLAIN))
    const [seconds] = await times(ran, [PLAIN])
    const saved = await shownSeconds(database, ran.row, PLAIN)
    expect(gap(seconds, saved.shown)).toBeLessThan(0.005)
    expect(await times(ran, [PLAIN], { hpBonuses: true })).toEqual([seconds])
  })

  const DILUC_TEAM = teamCase(
    ['Diluc', 'Escoffier', 'Citlali', 'Bennett'],
    'Escoffier E -> Bennett E D Q N1 -> Citlali E Q -> Diluc E E N4 E N2 Q -> Bennett E -> Diluc E N1 E N1 E -> Escoffier',
    { Diluc: DILUC }
  )

  it('Diluc’s C1 and Wolf’s Gravestone: for their part of the fight', async () => {
    const { database, estimate } = DILUC_TEAM
    const ran = await estimate(against(PLAIN))
    const [without] = await times(ran, [PLAIN])
    const [seconds] = await times(ran, [PLAIN], { hpBonuses: true })
    const saved = await shownSeconds(database, ran.row, PLAIN)
    expect(gap(without, saved.plain)).toBeLessThan(0.005)
    expect(gap(seconds, saved.shown)).toBeLessThan(0.005)
    expect(gap(without, seconds)).toBeGreaterThan(0.02)
  })

  it('the Moongecko: in its cocoon and after it', async () => {
    const { database, estimate } = DILUC_TEAM
    const ran = await estimate(against(MOONGECKO))
    const [seconds] = await times(ran, [MOONGECKO], { hpBonuses: true })
    const saved = await shownSeconds(database, ran.row, MOONGECKO)
    expect(gap(seconds, saved.shown)).toBeLessThan(0.005)
    // (its cocoon's damage is asked for, or there is no time)
    const fight = await rowFightTeam({ ...ran, cocoon: true })
    const [plain] = await times(ran, [MOONGECKO])
    expect(bossSeconds(fight!, MOONGECKO, 'fearless')).toBe(plain)
    const without = await rowFightTeam(ran)
    expect(bossSeconds(without!, MOONGECKO, 'fearless')).toBeUndefined()
  })

  it('from a run against the neutral enemy: at the boss’s RES, with the bonuses on its HP', async () => {
    // (Cryo 110%, and a shred up for part of the rotation; Brave Heart: over 50% of its HP)
    const { database, estimate } = teamCase(AYAKA_MEMBERS, AYAKA_TEXT, {
      KamisatoAyaka: { ...AYAKA, set: 'BraveHeart', rarity: 4 },
      KaedeharaKazuha: KAZUHA,
    })
    const ran = await estimate(neutralEnemy('fearless', false))
    const [without] = await times(ran, [IKTOMISAURUS])
    const [seconds] = await times(ran, [IKTOMISAURUS], { hpBonuses: true })
    const saved = await shownSeconds(database, ran.row, IKTOMISAURUS)
    expect(gap(without, saved.plain)).toBeLessThan(0.005)
    expect(gap(seconds, saved.shown)).toBeLessThan(0.005)
    expect(gap(without, seconds)).toBeGreaterThan(0.02)
  })
})

/** Kazuha's Viridescent Venerer: a shred that is up for part of the rotation */
describe('a boss of another RES than the run’s enemy', () => {
  it.each([
    {
      name: 'Hu Tao, 70%',
      boss: IKTOMISAURUS,
      members: ['HuTao', 'Yelan', 'Xingqiu', 'KaedeharaKazuha'],
      text: 'Yelan E Q -> Xingqiu E Q -> KaedeharaKazuha E Q -> HuTao E 8[N2 CA]',
      gears: { HuTao: HU_TAO, Yelan: YELAN, KaedeharaKazuha: KAZUHA },
    },
    {
      name: 'Ayaka, Cryo 110%',
      boss: IKTOMISAURUS,
      members: AYAKA_MEMBERS,
      text: AYAKA_TEXT,
      gears: { KamisatoAyaka: AYAKA, KaedeharaKazuha: KAZUHA },
    },
    {
      // (its other phases have a RES of their own: moved from its, not from the run's enemy's)
      name: 'Ayaka, Cryo -30%, more in other phases',
      boss: IMMUNE[0]!,
      members: AYAKA_MEMBERS,
      text: AYAKA_TEXT,
      gears: {
        KamisatoAyaka: { ...AYAKA, constellation: 6, refinement: 5 },
        KaedeharaKazuha: KAZUHA,
      },
    },
  ] satisfies {
    name: string
    boss: StygianBoss
    members: CharacterKey[]
    text: string
    gears: Partial<Record<CharacterKey, Gear>>
  }[])('$name: timed as a run against it is', async ({
    boss,
    members,
    text,
    gears,
  }) => {
    const { estimate } = teamCase(members, text, gears)
    const neutral = await estimate(neutralEnemy('fearless', boss.freezeImmune))
    const [seconds] = await times(neutral, [boss])
    const [run] = await times(await estimate(against(boss)), [boss])
    expect(gap(seconds, run)).toBeLessThan(0.01)
  })
})
