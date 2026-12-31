import { holdsSkill } from '@genshin-optimizer/engine/optimizers/rotation'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { AgentInput } from '../catalog'
import type { AgentAnswer } from '../catalog/types'
import type { AgentCall } from '../context'
import type { AgentNames } from '../names'

/** Each example is played in a test: what the guide says is what the simulator reads */
export const rotationExamples = [
  'Raiden E -> Xingqiu E Q N1 -> Bennett Q E -> Xiangling Q E -> Raiden Q N4C N4C N4C',
  'Hu Tao E 6[N2 CA D] -> Yelan E Q N1',
  'Neuvillette E CA CA CA Q -> Furina E Q',
  'Zhongli hE -> Navia E Q? N3',
  'Kazuha hE HP -> Bennett E W0.5 Q',
  'Xiangling Q/N3 E -> Bennett E! E',
]

const rotationGuide = `A rotation is ONE loop: it repeats until its damage is steady, and DPS is counted over that. Write it as steps "Name actions", joined by "->".

Examples:
${rotationExamples.map((example) => `  ${example}`).join('\n')}

Names: as players write them ("Raiden", "Hu Tao", "PMC"), any of the team's members, as often as needed. Each new name is a swap.

Actions:
  E        Elemental Skill, tapped. hE: held
  Q        Elemental Burst
  N3       three Normal Attacks (N1 to N20; past the string's end it starts again)
  CA or C  Charged Attack. N3C: three Normal Attacks, then a Charged Attack
           CA[weakspot]: an aimed shot that hits a weak point
  P        Plunging Attack. HP: high plunge. LP: low plunge
  D        dash    J  jump    WK  walk
  W0.5     wait 0.5 s. W30f: wait 30 frames (60 per second)

Around actions:
  Q?       only when it is ready, never waited for (E?, Q?, D?)
  Q?1      waited for up to 1 s, else left out (E?30f: up to 30 frames)
  Q/N3     the Burst when it is ready, else N3
  Q[every=2]  only in every 2nd loop (2 to 6; any action). Q[every=2]/N3: N3 in the others
  E!       a second Skill, when a Sacrificial weapon resets it
  3[N3C D] three times over. 3(N3C D) is the same

How it is played:
  - A Skill or Burst that is not ready is waited for, and the answer says how long. Waits over 0.5 s mean the loop is too short: add attacks, or reorder.
  - Every written Burst is played each loop. How much Energy Recharge that takes is in the answer ("needs"); a member below it would be late in game. Mark it "Q?" to play it only every second loop.
  - Buffs, off-field hits and reactions follow from the order: supports first, main DPS last, and a member's cooldowns set how long a loop can be (usually 15 to 25 s).
  - "opener" is the first loop, only when it differs.`

const methodGuide = `What the numbers are:
  - The rotation is played hit by hit, frame by frame: cooldowns, animation lengths, Energy particles, which hits react with which aura, how long each buff lasts and whom it reaches. Damage comes from the game's own formulas and talent values.
  - DPS is the average with crits averaged, over a loop once it is steady, divided by the loop's length.
  - The enemy: one, standing still, level 100 with 10% resistance to everything unless given. Every attack in reach hits. In fights with several enemies, area attacks do more than shown.
  - Spiral Abyss is the default. For Stygian Onslaught give "fight": {"mode": "stygian"}, or a boss in "enemy": no Energy particles come from it and Bursts start empty, so everyone needs more Energy Recharge.
  - KQM-standard artifacts (what a missing build gets): 5★ level 20 pieces, 2 rolls of each substat and 20 more placed where they help most, after everyone's Energy needs are met. A well-invested account does about the same.
  - Default constellations: C0 for limited 5★ characters, C2 for standard 5★, C6 for 4★ and the Traveler. Weapons 5★ R1, others R5. Give the player's own when known.

How sure it is:
  - The same team always gives the same number. Between two builds or teams, a difference under about 2% is a tie.
  - Rotations matter most: a team with a rotation made here can do better with another one, and search_rotations looks for it. Every input is as early as the game takes it, with 100 ms of ping: "playerSkill" and "ping" in "fight" play it as a person does.
  - Other calculators give other numbers for the same team when their rotation, enemy, Energy or artifact standard differs. Compare numbers from one tool with each other.`

const statsGuide = `Percent stats end in "_" and are written as the game shows them (46.6 for 46.6%).

  hp, atk, def            flat HP, ATK, DEF
  hp_, atk_, def_         HP%, ATK%, DEF%
  eleMas                  Elemental Mastery
  enerRech_               Energy Recharge
  critRate_, critDMG_     CRIT Rate, CRIT DMG
  heal_                   Healing Bonus
  pyro_dmg_, hydro_dmg_, electro_dmg_, cryo_dmg_, anemo_dmg_, geo_dmg_, dendro_dmg_, physical_dmg_
                          Elemental and Physical DMG Bonus

Only in "buffs" (food, blessings, a member's effect that is not counted), beside those above:
  all_dmg_, normal_dmg_, charged_dmg_, plunging_dmg_, skill_dmg_, burst_dmg_
                          DMG Bonus of all or one kind of attacks. Also _critRate_, _critDMG_
                          (skill_critRate_) and _dmgInc (burst_dmgInc: flat DMG added)
  vaporize_dmg_, melt_dmg_, swirl_dmg_, hyperbloom_dmg_, lunarcharged_dmg_ ...
                          a reaction's DMG Bonus
  pyro_enemyRes_ ...      the enemy's resistance: -20 is 20% shred
  enemyDefRed_, enemyDefIgn_, atkSPD_, incHeal_

A member's build can be given three ways:
  1. artifacts: sets, main stats (sands, goblet, circlet) and "substats", the totals over all five pieces without main stats.
  2. stats: the totals on the character screen (Attributes > Details, outside of fights), with the weapon and sets given too. In "stats", hp, atk and def are the full totals.
  3. "equipped": true: the levels and gear the player's own one has.
Anything left out is found and said in "assumptions".`

/** What only some characters' actions are written with. Each is played in a test */
export const ownNotation: Partial<
  Record<CharacterKey, Record<string, string>>
> = {
  Alhaitham: { 'hE LP[short]': 'the short low plunge after his held Skill' },
  Arlecchino: {
    'CA[cancel] D':
      'the Charged Attack cancelled before it hits, its Blood-Debt Directives absorbed all the same',
  },
  Beidou: { 'hE[stacks=1]': 'held for one stack (hE: two, the most)' },
  Chasca: { 'CA[bullets=4]': 'fired after four bullets (CA: six, the most)' },
  Fischl: {
    'E[recast]': 'calls the Oz already out back to her (E: a new one)',
  },
  Gaming: {
    'E P[man_chai_delay=40]':
      'Man Chai is back 40 frames after the plunge hits (E P: 92)',
  },
  Ganyu: { 'CA[ground]': 'shot at the ground, so only its bloom hits' },
  Iansan: {
    'N3[movement=4]':
      'whoever is on the field moves 4 m with it, for her Kinetic Energy Scale (6 m an action when not written)',
  },
  Kirara: { 'hE[short]': 'held only briefly' },
  Mavuika: {
    C3F: 'three spins, then the finisher',
    'C2 D': 'two spins, then a dash',
  },
  Mitya: {
    'CA[beacons=2] D':
      'a dash once two Gradient Beacons are spent (CA: all of them, then the finishing strike)',
  },
  Sandrone: { 'CA[beams=2]': 'two beams (CA: three; up to six from C1)' },
  Tartaglia: { 'WK E': 'his Skill out of a walk' },
  TravelerHydro: {
    'D[pickup=2]': 'the dash picks up two Sourcewater Droplets (D: none)',
  },
  Wanderer: { 'D?/CA': 'a dash only with Descent, else a Charged Attack' },
  Xiao: {
    'E E Q 12[J HP[collision]]':
      'every plunge needs its jump; [collision] adds the hit on the way down',
  },
  YumemizukiMizuki: {
    'E W0.8 OUT0.8':
      'out of her clouds’ range for 0.8 s, which holds the next cloud back',
  },
}

/** The notation these characters have beyond everyone's */
function notationOf(characters: readonly CharacterKey[], names: AgentNames) {
  const own = characters.flatMap((key) =>
    Object.entries(ownNotation[key] ?? {}).map(
      ([written, meaning]) =>
        `  ${names.characterName(key)} ${written}: ${meaning}`
    )
  )
  const holding = characters.filter(holdsSkill).map(names.characterName)
  return [
    ...(own.length ? ['Only for these characters:', ...own] : []),
    ...(holding.length
      ? [`Skills that can be held (hE): ${holding.join(', ')}`]
      : ['None of their Skills can be held.']),
  ].join('\n')
}

export function getGuide(
  { topic, characters = [] }: AgentInput<'get_guide'>,
  { names }: AgentCall
): AgentAnswer {
  const guides = {
    rotation: characters.length
      ? `${rotationGuide}\n\n${notationOf(characters.map(names.character), names)}`
      : rotationGuide,
    method: methodGuide,
    stats: statsGuide,
  }
  return { data: { topic, guide: guides[topic] }, text: guides[topic] }
}
