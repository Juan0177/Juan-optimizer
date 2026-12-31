import {
  characterCalled,
  charactersWith,
  plain,
  wordsOf,
} from '../../../apps/frontend/seo/characterNames'
import type {
  FactsIndex,
  KnownCharacter,
  MemberFacts,
  Ranking,
  TeamFacts,
  TeamLine,
  TeamReply,
} from '../../../apps/frontend/seo/facts'
import type {
  AskedMember,
  Rotation,
} from '../../../apps/frontend/seo/teamQuery'
import {
  CALCULATOR_PATH,
  teamQuery,
} from '../../../apps/frontend/seo/teamQuery'
import {
  ENEMY,
  fmtInt,
  list,
  pct,
  setsText,
  stat,
} from '../../../apps/frontend/seo/words'
import type { Site } from './site'

const MOST_CLOSE_TEAMS = 3

/** Something the chat can put right */
export class QuestionError extends Error {}

/** Whom names mean, or the question back when that is not clear */
export function charactersCalled(
  names: readonly string[],
  { characters, game }: FactsIndex
): KnownCharacter[] {
  return names.map((name) => {
    const character = characterCalled(name, characters)
    if (character) return character
    const close = charactersWith(name, characters).map((c) => c.name)
    throw new QuestionError(
      close.length
        ? `"${name}" can be ${list(close)}: ask with one of these names.`
        : `Nobody in Genshin Impact ${game} is called "${name}" here. Ask with the character's English name.`
    )
  })
}

export const lineOf = ({ name, members, dps, page }: TeamLine, site: Site) =>
  `${name} (${members.join(', ')}): ${fmtInt(dps)} DPS, ${site.url}/${page}`

const isSameWeapon = (
  { weapon: name, refinement }: AskedMember,
  own: MemberFacts['weapon']
) =>
  !name ||
  (plain(own.name).includes(plain(name)) &&
    (!refinement || refinement === own.refinement))

/** The numbers of the site are for exactly what was asked */
const isAsCalculated = (asked: AskedMember, own: MemberFacts) =>
  (asked.constellation ?? own.constellation) === own.constellation &&
  isSameWeapon(asked, own.weapon)

function memberText({
  character,
  constellation,
  dps,
  sharePercent,
  energyRecharge: { has, needs },
  weapon,
  sets,
  sands,
  goblet,
  circlet,
}: MemberFacts) {
  const energy =
    needs > 100 ? `${pct(has)}, needs ${pct(needs)}` : `${pct(has)}, needs none`
  return `- ${character} C${constellation}: ${fmtInt(dps)} DPS (${pct(sharePercent)}). ${weapon.name} R${weapon.refinement}, ${setsText(sets)}, ${[sands, goblet, circlet].map(stat).join(' / ')}. Energy Recharge ${energy}.`
}

const teamText = (team: TeamFacts, { calculatedOn }: FactsIndex, site: Site) =>
  [
    `${team.name} does ${fmtInt(team.dps)} DPS: ${fmtInt(team.damagePerRotation)} damage in a rotation of ${team.rotationSeconds} s, against ${ENEMY}.`,
    ...team.members.map(memberText),
    `Rotation, from ${team.source.name}: ${team.rotation}`,
    team.opener && `The first time: ${team.opener}`,
    ...team.notes,
    `5★ +20 artifacts with standard (KQM) substats, level 90, talents 10, no weapons from limited banners. Calculated by Stellar Optimizer for version ${team.game} on ${calculatedOn}.`,
    `Page with weapon and artifact rankings: ${site.url}/${team.page}`,
  ]
    .filter(Boolean)
    .join('\n')

/**
 * The team's DPS where only its main DPS has another constellation, or their best weapon from a
 * limited banner: these are calculated ahead too
 */
function upgradeText(
  asked: readonly AskedMember[],
  team: TeamFacts,
  { characters }: Ranking
) {
  const ranked = characters.find(({ teamPage }) => teamPage === team.page)
  const others = asked.filter(({ character }) => character !== ranked?.name)
  const main = asked.find(({ character }) => character === ranked?.name)
  const own = (name: string) => team.members.find((m) => m.character === name)
  if (!ranked || !main) return undefined
  if (!others.every((member) => isAsCalculated(member, own(member.character)!)))
    return undefined
  const { constellation: at = own(main.character)!.constellation } = main
  const { free, weapon, withWeapon, rotations = [] } = ranked
  const inRotation = (on: 'free' | 'withWeapon') => {
    const other = rotations.find((each) => each[on]?.includes(at))
    return other ? `, in another rotation: ${other.rotation}` : '.'
  }
  if (isSameWeapon(main, own(main.character)!.weapon))
    return `With ${ranked.name} at C${at} this team does ${fmtInt(free[at]!)} DPS${inRotation('free')}`
  if (weapon && withWeapon && isSameWeapon(main, weapon))
    return `With ${ranked.name} at C${at} on ${weapon.name} R${weapon.refinement} this team does ${fmtInt(withWeapon[at]!)} DPS${inRotation('withWeapon')}`
  return undefined
}

function closeTeams(asked: readonly AskedMember[], { teams }: FactsIndex) {
  const shared = ({ members }: TeamLine) =>
    asked.filter(({ character }) => members.includes(character)).length
  const least = Math.max(1, asked.length - 2)
  return teams
    .filter((team) => shared(team) >= least)
    .sort((a, b) => shared(b) - shared(a))
    .slice(0, MOST_CLOSE_TEAMS)
}

/** The teams a name can mean, most DPS first */
function teamsCalled(name: string, { teams }: FactsIndex) {
  const words = wordsOf(name).filter((word) => word && word !== 'team')
  const found = teams.filter((team) => {
    const own = wordsOf(team.name)
    return words.every((word) => own.includes(word))
  })
  if (!words.length || !found.length)
    throw new QuestionError(
      `None of the calculated teams is called "${name}". Ask with its members.`
    )
  const exact = found.filter((team) => plain(team.name) === words.join(''))
  return exact.length ? exact : found
}

function membersCalled(members: readonly AskedMember[], index: FactsIndex) {
  const called = charactersCalled(
    members.map(({ character }) => character),
    index
  )
  if (new Set(called).size < called.length)
    throw new QuestionError('A team has each character only once.')
  return members.map((member, i) => ({ ...member, character: called[i]!.name }))
}

export interface TeamQuestion extends Rotation {
  /** What players call it, in place of its members */
  team?: string
  members?: AskedMember[]
}

/** A team's DPS in words, and what the card in the chat shows it from */
export async function teamDps(
  { team: name, members, rotation, opener }: TeamQuestion,
  site: Site,
  hasCard: boolean
): Promise<{ text: string; reply: TeamReply }> {
  const index = await site.index()
  if (!members && !name)
    throw new QuestionError("Ask with the team's members, or with its name.")
  if (opener && !rotation)
    throw new QuestionError(
      'Give the loop that follows the opener too, in "rotation".'
    )
  const [called, ...sameName] = members ? [] : teamsCalled(name!, index)
  const asked: AskedMember[] = members
    ? membersCalled(members, index)
    : called!.members.map((character) => ({ character }))
  const names = asked.map(({ character }) => character)

  const line = index.teams.find(
    (team) =>
      team.members.length === names.length &&
      names.every((name) => team.members.includes(name))
  )
  const team = line && (await site.team(line.page))
  const isReady =
    !rotation &&
    team?.members.every((own) =>
      isAsCalculated(asked.find((m) => m.character === own.character)!, own)
    )
  if (team && isReady)
    return {
      text: [
        teamText(team, index, site),
        ...sameName.map((other) => `Also called so: ${lineOf(other, site)}`),
      ].join('\n'),
      reply: { members: asked, page: team.page },
    }

  const upgrade =
    team && !rotation && upgradeText(asked, team, await site.ranking())
  const close = closeTeams(asked, index)
  const calculator = `${site.url}/${CALCULATOR_PATH}${teamQuery(asked, { rotation, opener })}`
  const text = [
    upgrade ||
      'There is no ready-made number for exactly this team: its DPS is not known yet.',
    hasCard &&
      "Where the chat shows this answer's card, the card is calculating the team now on the player's device, with builds and shares. That takes 10 to 30 seconds, and the result comes with the player's next message.",
    `This page calculates it in the player's browser: ${calculator}`,
    close.length &&
      `Close teams with ready-made numbers (usual constellations, no weapons from limited banners):\n${close.map((each) => `- ${lineOf(each, site)}`).join('\n')}`,
  ]
  return {
    text: text.filter(Boolean).join('\n'),
    reply: {
      members: asked,
      ...(rotation && { rotation }),
      ...(opener && { opener }),
    },
  }
}
