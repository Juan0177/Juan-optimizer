import {
  type RotationTemplate,
  rotationTemplateKinds,
  rotationTemplates,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import foundTeams from './foundTeams.json'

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

/** The teams of guides, then those our own search has a rotation for */
export const knownTeams: readonly KnownTeam[] = [
  ...rotationTemplates,
  ...Object.entries(
    foundTeams as Record<string, Record<string, FoundTeam>>
  ).flatMap(([main, teams]) =>
    Object.values(teams)
      // (one without is still to be searched)
      .filter(({ text }) => text)
      .map((team) => ({
        ...team,
        characterKey: main as CharacterKey,
        source: { name: 'Stellar Optimizer search' },
      }))
  ),
].map((team) => ({
  characterKey: team.characterKey,
  members: team.members,
  name: names.get(idOf(team.members)),
  kind: KINDS[team.kind],
  text: team.text,
  opener: team.opener,
  seconds: team.seconds,
  source: team.source,
}))
