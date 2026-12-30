import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { EnkaShowcase } from '@genshin-optimizer/gi/good'
import { enkaToGood } from '@genshin-optimizer/gi/good'
import type { AgentInput } from '../catalog'
import type { AgentAnswer } from '../catalog/types'
import { AgentError } from '../catalog/types'
import type { AgentCall } from '../context'
import { isEmptyInventory, wornBy, wornOrError } from '../inventory'
import type { AgentNames } from '../names'

const UID = /^[1-9]\d{8,9}$/

const REFUSED: Record<string, string> = {
  wrong_uid: 'No player has this UID.',
  not_found: 'No player has this UID.',
  profile_unavailable:
    'This player has not made their profile public: in game, Profile > Edit Profile > Character Showcase, "Show Character Details".',
  maintenance:
    'enka.network is down for a game update. Try again later, or use a GOOD file.',
  busy: 'Too many UIDs were asked for just now. Try again in a minute.',
}

async function showcaseOf(uid: string, siteUrl: string): Promise<EnkaShowcase> {
  const response = await fetch(new URL(`/api/enka/${uid}`, siteUrl), {
    signal: AbortSignal.timeout(30_000),
  }).catch(() => undefined)
  if (!response)
    throw new AgentError(
      'The showcase could not be read: no connection. A GOOD file works offline.'
    )
  const answer = (await response.json().catch(() => ({}))) as EnkaShowcase & {
    error?: string
  }
  if (response.ok && !answer.error) return answer
  throw new AgentError(
    REFUSED[answer.error ?? ''] ??
      'enka.network did not answer. Try again in a minute, or use a GOOD file.'
  )
}

function goodOf(text: string) {
  let good: unknown
  try {
    good = JSON.parse(text)
  } catch {
    throw new AgentError(
      'This is not a GOOD file: it is not JSON. Scanners such as Inventory Kamera and Irminsul export one as "GOOD".'
    )
  }
  const { format, artifacts, characters, weapons } = (good ?? {}) as Record<
    string,
    unknown
  >
  if (
    typeof format !== 'string' ||
    !/good/i.test(format) ||
    ![artifacts, characters, weapons].some(Array.isArray)
  )
    throw new AgentError(
      'This JSON is not in the GOOD format ("format": "GOOD" with artifacts, characters or weapons).'
    )
  return good as Parameters<ArtCharDatabase['importGOOD']>[0]
}

export async function loadInventory(
  { uid, file, good }: AgentInput<'load_inventory'>,
  { host, names }: AgentCall
): Promise<AgentAnswer> {
  const given = [uid, file, good].filter((value) => value !== undefined)
  if (given.length !== 1)
    throw new AgentError(
      'Give one of uid, file or good. Ask the player for their UID or a GOOD file from a scanner.'
    )
  const { database } = host
  const skipped: string[] = []
  if (uid !== undefined) {
    if (!UID.test(uid.trim())) throw new AgentError('A UID has 9 or 10 digits.')
    const showcase = await showcaseOf(uid.trim(), host.siteUrl)
    const found = enkaToGood(showcase)
    if (!found.characters.length)
      throw new AgentError(
        'This player shows no characters, or hides their details: in game, Profile > Edit Profile > Character Showcase.'
      )
    if (found.skipped.length)
      skipped.push(
        `${found.skipped.length} shown item${found.skipped.length > 1 ? 's' : ''} this version does not know.`
      )
    // (what is loaded already stays: a showcase has only a few characters)
    database.importGOOD(
      found.good as Parameters<ArtCharDatabase['importGOOD']>[0],
      true,
      true,
      false
    )
    if (found.gender) database.dbMeta.set({ gender: found.gender })
  } else {
    if (file !== undefined && !host.readFile)
      throw new AgentError(
        'Files cannot be read here: send the text as "good".'
      )
    const text =
      file !== undefined
        ? await host.readFile!(file).catch((error: Error) => {
            throw new AgentError(`The file could not be read: ${error.message}`)
          })
        : good!
    database.importGOOD(goodOf(text), false, false, false)
  }
  const counts = {
    characters: database.chars.keys.length,
    weapons: database.weapons.keys.length,
    artifacts: database.arts.keys.length,
  }
  return {
    data: {
      loaded: counts,
      characters: database.chars.keys.map(names.characterName),
      ...(skipped.length && { skipped }),
      hasAllArtifacts: uid === undefined,
    },
    text: [
      `Loaded: ${counts.characters} characters, ${counts.weapons} weapons, ${counts.artifacts} artifacts.`,
      `Characters: ${database.chars.keys.map(names.characterName).join(', ')}.`,
      ...skipped,
      uid === undefined
        ? 'Kept for this session only. optimize_artifacts can search these artifacts; "equipped": true plays a member as the player has it.'
        : 'Kept for this session only. A UID brings only what is on show: "equipped": true plays a member as the player has it, but the best of all their artifacts needs a GOOD file.',
    ].join('\n'),
  }
}

const artifactLine = (artifact: ICachedArtifact, names: AgentNames) => ({
  slot: artifact.slotKey,
  set: names.setName(artifact.setKey),
  rarity: artifact.rarity,
  level: artifact.level,
  mainStat: artifact.mainStatKey,
  substats: Object.fromEntries(
    artifact.substats.flatMap(({ key, value }) =>
      key && value ? [[key, value]] : []
    )
  ),
})

function characterLine(
  database: ArtCharDatabase,
  key: CharacterKey,
  names: AgentNames
) {
  const { character, weapon, artifacts } = wornBy(database, key)!
  const sets: Record<string, number> = {}
  for (const artifact of Object.values(artifacts)) {
    const name = names.setName(artifact.setKey)
    sets[name] = (sets[name] ?? 0) + 1
  }
  const { auto, skill, burst } = character.talent
  return {
    character: names.characterName(key),
    level: character.level,
    constellation: character.constellation,
    talents: { auto, skill, burst },
    ...(weapon && {
      weapon: {
        name: names.weaponName(weapon.key),
        refinement: weapon.refinement,
        level: weapon.level,
      },
    }),
    sets,
    artifactsWorn: Object.keys(artifacts).length,
  }
}

type CharacterLine = ReturnType<typeof characterLine>

const written = ({
  character,
  level,
  constellation,
  talents,
  weapon,
  sets,
}: CharacterLine) =>
  `${character} C${constellation} Lv. ${level}, talents ${talents.auto}/${talents.skill}/${talents.burst}${weapon ? `, ${weapon.name} R${weapon.refinement} Lv. ${weapon.level}` : ''}, ${
    Object.entries(sets)
      .map(([name, count]) => `${count} ${name}`)
      .join(' + ') || 'no artifacts'
  }`

export function listInventory(
  { character }: AgentInput<'list_inventory'>,
  { host: { database }, names }: AgentCall
): AgentAnswer {
  if (character !== undefined) {
    const key = names.character(character)
    const { artifacts } = wornOrError(database, key, names)
    const line = characterLine(database, key, names)
    const worn = allArtifactSlotKeys.flatMap((slot) =>
      artifacts[slot] ? [artifactLine(artifacts[slot], names)] : []
    )
    return {
      data: { ...line, artifacts: worn },
      text: [
        `${written(line)}.`,
        ...worn.map(
          ({ slot, set, rarity, level, mainStat, substats }) =>
            `- ${slot}: ${set} ${rarity}★ +${level}, ${mainStat}; ${Object.entries(
              substats
            )
              .map(([key, value]) => `${key} ${value}`)
              .join(', ')}`
        ),
      ].join('\n'),
    }
  }
  if (isEmptyInventory(database))
    throw new AgentError(
      'No characters are loaded yet. Call load_inventory with the player’s UID or GOOD file first.'
    )
  const characters = database.chars.keys.map((key) =>
    characterLine(database, key, names)
  )
  const artifacts = database.arts.keys.length
  const weapons = database.weapons.keys.length
  return {
    data: { characters, artifacts, weapons },
    text: [
      `${characters.length} characters, ${weapons} weapons, ${artifacts} artifacts:`,
      ...characters.map((line) => `- ${written(line)}`),
    ].join('\n'),
  }
}
