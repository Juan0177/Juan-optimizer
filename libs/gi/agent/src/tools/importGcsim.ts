import type { RotationMember } from '@genshin-optimizer/engine/sim'
import {
  DEFAULT_SWAP_FRAMES,
  gcsimFound,
  gcsimRotation,
  swapFramesToPing,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { ascensionMaxLevel } from '@genshin-optimizer/gi/consts'
import type {
  GcsimEnemy,
  GcsimMember,
  GcsimTeam,
} from '@genshin-optimizer/gi/team-play'
import {
  fetchGcsimConfig,
  gcsimLinkOf,
  readGcsimTeam,
} from '@genshin-optimizer/gi/team-play'
import type { AgentInput } from '../catalog'
import type { MemberInput, TeamInput } from '../catalog/inputs'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import type { AgentNames } from '../names'
import { rotationNames, twoDecimals } from '../team'
import { simulateTeam } from './simulateTeam'

const REFUSED: Record<string, string> = {
  not_found: 'There is no sim at this link.',
  busy: 'Too many sims were asked for: try again in a minute, or give the "config" text.',
}

async function configOf({ config, link }: AgentInput<'import_gcsim'>) {
  const found = gcsimLinkOf(link ?? config ?? '')
  if (link && !found)
    throw new AgentError(
      'The link is not to a sim: gcsim.app/sh/…, sim.kqm.gg/sh/… or db.kqm.gg/db/… are. The "config" text works too.'
    )
  if (!found) {
    if (config?.trim()) return config
    throw new AgentError('Give the "config" text or a "link" to a sim.')
  }
  const read = await fetchGcsimConfig(found)
  if ('config' in read) return read.config
  throw new AgentError(
    REFUSED[read.error] ??
      `${found.host} did not answer. Give the "config" text instead.`
  )
}

const USUAL_ENEMY = { level: 100, resistance: 10 }

const rounded = <Values extends Partial<Record<string, number>>>(
  values: Values
) =>
  Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) =>
      value ? [[key, twoDecimals(value)]] : []
    )
  ) as Values

const ascensionOf = (maxLevel: number) => {
  const ascension = (ascensionMaxLevel as readonly number[]).indexOf(maxLevel)
  return ascension < 0 ? {} : { ascension }
}

function memberOf(
  {
    level,
    maxLevel,
    constellation,
    talent,
    weapon,
    sets,
    mains,
    fourStar,
    substats,
  }: GcsimMember,
  key: CharacterKey,
  names: AgentNames
): MemberInput {
  return {
    character: names.characterName(key),
    ...(constellation !== undefined && { constellation }),
    ...(level && { level }),
    ...(maxLevel && maxLevel <= 90 && ascensionOf(maxLevel)),
    ...(talent && { talents: talent }),
    ...(weapon && {
      weapon: {
        name: weapon.name,
        refinement: weapon.refinement,
        level: weapon.level,
        ...ascensionOf(weapon.maxLevel),
      },
    }),
    artifacts: {
      sets,
      ...((mains ?? {}) as object),
      ...(mains && { substats: rounded(substats) }),
      ...(fourStar.length && {
        pieces: Object.fromEntries(
          fourStar.map((slot) => [slot, { rarity: 4, level: 16 }])
        ),
      }),
    },
  }
}

/** What is said of the enemy, where it is another than an agent's is by default */
function enemyOf({
  level,
  resistances,
  hp,
  freezeImmune,
}: GcsimEnemy): TeamInput['enemy'] {
  const others = Object.entries(rounded(resistances)).filter(
    ([, value]) => value !== USUAL_ENEMY.resistance
  )
  return {
    ...(level &&
      level !== USUAL_ENEMY.level && { level: Math.min(200, level) }),
    ...(others.length && { resistances: Object.fromEntries(others) }),
    ...(hp && { hp }),
    ...(freezeImmune && { freezeImmune }),
  }
}

/** How the fight starts and is played, where the config says so */
function fightOf(
  { members, swapFrames = DEFAULT_SWAP_FRAMES }: GcsimTeam,
  keys: readonly CharacterKey[],
  names: AgentNames
): TeamInput['fight'] {
  const startingHp = members.flatMap(({ startHp }, i) =>
    startHp && startHp < 100 ? [[names.characterName(keys[i]!), startHp]] : []
  )
  return {
    ...(swapFrames !== DEFAULT_SWAP_FRAMES && {
      ping: swapFramesToPing(swapFrames),
    }),
    ...(members.some(({ startsEmpty }) => startsEmpty) && {
      startingEnergy: 'empty' as const,
    }),
    ...(startingHp.length && { startingHp: Object.fromEntries(startingHp) }),
  }
}

/** A gcsim config's team, played here with its builds and its rotation */
export async function importGcsim(
  input: AgentInput<'import_gcsim'>,
  call: AgentCall
): Promise<AgentAnswer> {
  const { names } = call
  const config = await configOf(input)
  const read = readGcsimTeam(config)
  if (!read.members.length)
    throw new AgentError(
      'No team is in this config: gcsim has a line like "raiden char lvl=90/90 cons=0 talent=9,9,9;" for each character.'
    )
  if (read.members.length > 4)
    throw new AgentError(`The config has ${read.members.length} characters.`)
  const keys = read.members.map(({ name }) => {
    const { character } = gcsimFound(
      name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''),
      undefined
    )
    return character ?? names.character(name)
  })
  const written: RotationMember[] = rotationNames(
    { members: keys.map((characterKey) => ({ characterKey })) },
    names
  )
  const { rotation, opener, notes } = gcsimRotation(config, written)
  const unread = read.members.flatMap(({ mains }, i) =>
    mains ? [] : [names.characterName(keys[i]!)]
  )
  const { data, text, ...answer } = await simulateTeam(
    {
      members: read.members.map((member, i) =>
        memberOf(member, keys[i]!, names)
      ),
      ...(rotation && { rotation }),
      ...(opener && { opener }),
      enemy: enemyOf(read.enemy ?? { resistances: {} }),
      fight: fightOf(read, keys, names),
    },
    call
  )
  const readDifferently = [
    ...(unread.length
      ? [
          `The stats of ${unread.join(', ')} are not those of five artifacts: standard main stats and substats were taken.`,
        ]
      : []),
    ...(read.enemies > 1
      ? [`One of its ${read.enemies} enemies is fought here.`]
      : []),
    ...(rotation ? [] : ['It has no actions: a known rotation was taken.']),
    ...notes.map(({ line, text }) => (line ? `Line ${line}: ${text}` : text)),
  ]
  return {
    ...answer,
    data: { ...data, readDifferently },
    text: [
      text,
      ...(readDifferently.length
        ? [
            `Read differently from gcsim, so its DPS can be another: ${readDifferently.join(' ')}`,
          ]
        : []),
    ].join('\n'),
  }
}
