export { CALCULATOR_PATH } from './paths'

/** A member as a link names them: in the words players use */
export interface AskedMember {
  character: string
  constellation?: number
  weapon?: string
  refinement?: number
}

const MOST_MEMBERS = 4
const CONSTELLATION = /\bC([0-6])\b/i
const REFINEMENT = /\bR([1-5])\b/i
/** What ends the character's name: whatever is behind it names the weapon */
const AFTER_NAME = /\s*(?:\bC[0-6]\b|\bR[1-5]\b|\bwith\b|[/()@:+]+)\s*/i

const numberIn = (text: string, sign: RegExp) => {
  const [, digit] = text.match(sign) ?? []
  return digit === undefined ? undefined : Number(digit)
}

function readMember(written: string): AskedMember | undefined {
  const text = written
    .replace(/\((anemo|geo|electro|dendro|hydro|pyro|cryo)\)/i, '$1')
    .replace(/\b(C[0-6])(?=R[1-5]\b)/i, '$1 ')
  const [character, ...rest] = text.split(AFTER_NAME)
  if (!character?.trim()) return undefined
  const weapon = rest.join(' ').replace(/\s+/g, ' ').trim()
  const constellation = numberIn(text, CONSTELLATION)
  const refinement = numberIn(text, REFINEMENT)
  return {
    character: character.trim(),
    ...(constellation !== undefined && { constellation }),
    ...(weapon && { weapon, ...(refinement && { refinement }) }),
  }
}

/** "Hu Tao C1 / Staff of Homa R1, Xingqiu, Yelan, Zhongli", or as close to it as people and AIs write */
export const readTeam = (text: string): AskedMember[] =>
  text
    .split(/[,;|\n]+/)
    .flatMap((part) => readMember(part) ?? [])
    .slice(0, MOST_MEMBERS)

const writeMember = ({
  character,
  constellation,
  weapon,
  refinement,
}: AskedMember) =>
  [
    character,
    constellation !== undefined && `C${constellation}`,
    weapon && `/ ${weapon}`,
    weapon && refinement && `R${refinement}`,
  ]
    .filter(Boolean)
    .join(' ')

/** A link that imports a team (libs/gi/team-link) as one that opens a copy of it, with its results */
export const copyLinkOf = (link: string) =>
  link.replace('#/teams/import?data=', '#/t/')

/** Readable in an address: only what one cannot have is escaped */
const escaped = (text: string) =>
  encodeURIComponent(text)
    .replace(/%20/g, '+')
    .replace(/%2C/g, ',')
    .replace(/%2F/g, '/')
    .replace(/'/g, '%27')

export interface Rotation {
  rotation?: string
  /** What the first rotation is played as, where it differs */
  opener?: string
}

/** The address of a team, as `readTeam` reads it */
export const teamQuery = (
  members: readonly AskedMember[],
  { rotation, opener }: Rotation = {}
) =>
  [
    `?team=${escaped(members.map(writeMember).join(','))}`,
    rotation && `rotation=${escaped(rotation)}`,
    opener && `opener=${escaped(opener)}`,
  ]
    .filter(Boolean)
    .join('&')
