import {
  betaKits,
  type RotationTemplate,
  rotationTemplateKinds,
  rotationTemplates,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { settingOf } from './fight'
import foundTeams from './foundTeams.json'
import foundTeamsBeta from './foundTeamsBeta.json'
import otherRotations from './otherRotations.json'
import otherRotationsBeta from './otherRotationsBeta.json'
import type { AskedTeam } from './team'

const KINDS = {
  ...rotationTemplateKinds,
  bloom: 'Bloom',
  burgeon: 'Burgeon',
  electroCharged: 'Electro-Charged',
  hyperbloom: 'Hyperbloom',
  monoGeo: 'Mono Geo',
  stellarSwirl: 'Stellar Swirl',
  swirl: 'Swirl',
}

/** The teams that go by a name of their own */
export const teamNames: Readonly<Record<string, readonly CharacterKey[]>> = {
  'Raiden National': ['RaidenShogun', 'Xingqiu', 'Xiangling', 'Bennett'],
  'National Team': ['Xiangling', 'Xingqiu', 'Bennett', 'Chongyun'],
  'Sucrose National': ['Xiangling', 'Xingqiu', 'Bennett', 'Sucrose'],
  'Kazuha National': ['Xiangling', 'Xingqiu', 'Bennett', 'KaedeharaKazuha'],
  'Childe International': [
    'Tartaglia',
    'Xiangling',
    'Bennett',
    'KaedeharaKazuha',
  ],
  'Raiden Hypercarry': [
    'RaidenShogun',
    'KaedeharaKazuha',
    'KujouSara',
    'Bennett',
  ],
  'Hu Tao Double Hydro': ['HuTao', 'Xingqiu', 'Yelan', 'Zhongli'],
  Morgana: ['Ganyu', 'Venti', 'Mona', 'Diona'],
  'Mono Hydro': ['SangonomiyaKokomi', 'Furina', 'Yelan', 'KaedeharaKazuha'],
  Sukokomon: ['SangonomiyaKokomi', 'Sucrose', 'Xiangling', 'Fischl'],
  Taser: ['Beidou', 'Fischl', 'Xingqiu', 'Sucrose'],
}

/** Whom to find a rotation around, for tools/seo-builds/rotations.mjs, and what it found */
type FoundTeam = Pick<
  RotationTemplate,
  'members' | 'text' | 'opener' | 'seconds'
> & { kind: keyof typeof KINDS; around?: CharacterKey[] }

export interface KnownTeam
  extends Pick<
    RotationTemplate,
    'characterKey' | 'members' | 'text' | 'opener' | 'seconds'
  > {
  name?: string
  /** What it is built around, e.g. "Vaporize" */
  kind: string
  source: { name: string; url?: string }
}

const idOf = (members: readonly CharacterKey[]) => [...members].sort().join()
const names = new Map(
  Object.entries(teamNames).map(([name, members]) => [idOf(members), name])
)

const OUR_SEARCH = { name: 'Stellar Optimizer search' }

const knownTeam = (
  team: Omit<KnownTeam, 'kind' | 'name'> & Pick<FoundTeam, 'kind'>
): KnownTeam => ({
  characterKey: team.characterKey,
  members: team.members,
  name: names.get(idOf(team.members)),
  kind: KINDS[team.kind],
  text: team.text,
  opener: team.opener,
  seconds: team.seconds,
  source: team.source,
})
const ofGuides = rotationTemplates.map(knownTeam)
type FoundTeams = Record<string, Record<string, FoundTeam>>
/**
 * Teams no guide has, and those where ours does more than the guide's. In the beta, a team both
 * files have is played as the beta's says.
 */
const ours = [
  ...new Map(
    [foundTeams as FoundTeams, betaKits ? (foundTeamsBeta as FoundTeams) : {}]
      .flatMap(Object.entries<FoundTeams[string]>)
      .flatMap(([main, teams]) =>
        Object.values(teams)
          // (one without is still to be searched)
          .filter(({ text }) => text)
          .map((team) =>
            knownTeam({
              ...team,
              characterKey: main as CharacterKey,
              source: OUR_SEARCH,
            })
          )
      )
      .map((team) => [`${team.characterKey} ${idOf(team.members)}`, team])
  ).values(),
]

export const knownTeams: readonly KnownTeam[] = [...ofGuides, ...ours]

/** The one each team is played with: ours, else that of the first guide */
const played = new Map(
  [...[...ofGuides].reverse(), ...ours].map((team) => [
    idOf(team.members),
    team,
  ])
)

/** The known teams all of these play in, each once: those built around one of them first */
export const knownTeamsWith = (keys: readonly CharacterKey[]) =>
  [...played.values()]
    .filter(({ members }) => keys.every((key) => members.includes(key)))
    .sort(
      (a, b) =>
        Number(keys.includes(b.characterKey)) -
        Number(keys.includes(a.characterKey))
    )

/** A rotation from this constellation of the main DPS on; without a text, the team's own again */
type RotationFrom = { from: number } & Partial<
  Pick<KnownTeam, 'text' | 'opener'>
>
/**
 * What tools/seo-builds/teams.mjs found: rotations that do more than a known team's own with a
 * constellation of its main DPS, and on the weapon they would wish for
 */
interface OtherRotations {
  free?: RotationFrom[]
  weapon?: WeaponKey
  withWeapon?: RotationFrom[]
}
/** In another fight (`settingOf`): the team's own rotation there, where it is another, and its others */
type InFight = Partial<Pick<KnownTeam, 'text' | 'opener'>> & OtherRotations
type InEveryFight = OtherRotations & { inFights?: Record<string, InFight> }
const others = new Map(
  Object.entries<InEveryFight>({
    ...(otherRotations as Record<string, InEveryFight>),
    ...(betaKits && (otherRotationsBeta as Record<string, InEveryFight>)),
  }).map(([members, rotations]) => [
    idOf(members.split('-') as CharacterKey[]),
    rotations,
  ])
)

type Rotation = Pick<KnownTeam, 'text' | 'opener' | 'source'>

/** The known rotation for exactly these members, as it suits their main DPS and the fight */
export function knownRotation(team: AskedTeam): Rotation | undefined {
  const { members } = team
  const id = idOf(members.map(({ characterKey }) => characterKey))
  const known = played.get(id)
  if (!known) return undefined
  const { constellation, build } = members.find(
    ({ characterKey }) => characterKey === known.characterKey
  )!
  const other = others.get(id)
  const inFight = other?.inFights?.[settingOf(team)]
  const { free, weapon, withWeapon } = inFight ?? other ?? {}
  const suited = (weapon && build.weapon?.key === weapon ? withWeapon : free)
    ?.filter(({ from }) => from <= constellation)
    .at(-1)
  const { text, opener } = suited?.text ? suited : (inFight ?? {})
  if (!text) return known
  const { source = OUR_SEARCH } =
    ofGuides.find((team) => team.text === text) ?? {}
  return { text, opener, source }
}
