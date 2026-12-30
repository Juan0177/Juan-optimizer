import {
  climbThread,
  kqmRotationSearchSetup,
  likelyMain,
  likelyRotations,
  rotationScorer,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationTemplate } from '@genshin-optimizer/engine/sim'
import { rotationTemplates } from '@genshin-optimizer/engine/sim'
import { parseFrameData, parseTiming } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { AgentNames } from './names'
import { standardBuilds } from './standardBuilds'
import type { AskedTeam, RotationSource, WholeTeam } from './team'
import { keysOf, rotationNames } from './team'

/** The rotation of a guide for exactly these members */
export const curatedRotation = (keys: readonly CharacterKey[]) =>
  rotationTemplates.find(
    ({ members }) =>
      members.length === keys.length && members.every((m) => keys.includes(m))
  )

/** Where a known rotation is from: a guide, else our own search */
export const knownRotationSource = ({
  source: { name, url },
}: RotationTemplate): RotationSource & { name: string } => ({
  kind: 'curated',
  // ("Community calcs (beta)": from before the character was out)
  name: name.replace(/ \(beta\)$/, ''),
  ...(url && { url }),
})

/** What a player should know of a rotation they did not give */
export const rotationNote = ({ kind, name, url }: RotationSource) =>
  kind === 'curated'
    ? `Rotation from ${name}${url ? ` (${url})` : ''}.`
    : 'Rotation generated for this team: a better one may exist (search_rotations looks for it).'

/** How many of the likeliest rotations are played */
const TRIED = 24
/** What each percent of Energy Recharge the builds lack may cost, a share of the DPS */
const SHORT_COSTS = 0.002

/**
 * A rotation for a team that came without one: a guide's, else the best of those a rotation search
 * would start from, played with quick builds
 */
export async function withRotation(
  team: AskedTeam,
  names: AgentNames,
  options: { gender: GenderKey; isCancelled?: () => boolean }
): Promise<{ team: WholeTeam; source?: RotationSource }> {
  if (team.rotation) return { team: { ...team, rotation: team.rotation } }
  const keys = keysOf(team)
  const curated = curatedRotation(keys)
  if (curated)
    return {
      team: {
        ...team,
        rotation: curated.text,
        ...(curated.opener && { opener: curated.opener }),
      },
      source: knownRotationSource(curated),
    }
  const members = rotationNames(team, names)
  const likely = await likelyRotations(
    climbThread(),
    { members, main: likelyMain('', members) },
    TRIED
  )
  const [first] = likely
  if (!first) throw new Error('No rotation could be made for this team.')
  const source: RotationSource = { kind: 'generated' }
  const start = { ...team, rotation: first }
  if (likely.length < 2) return { team: start, source }
  const run = await standardBuilds(start, names, { ...options, isQuick: true })
  if (!run) return { team: start, source }
  const { result, database, teamId, teamOpt } = run
  const score = rotationScorer(
    database,
    kqmRotationSearchSetup(
      database,
      teamId,
      options.gender,
      members,
      teamOpt,
      result,
      {
        opener: '',
        timing: parseTiming(null),
        frameData: parseFrameData(null),
      }
    )
  )
  const worth = (text: string) => {
    const played = score(text, { likely: true })
    if (!played || played.leftOut?.length) return 0
    const short = keys.reduce(
      (sum, key) =>
        sum +
        Math.max(
          0,
          Math.min(200, played.er[key] ?? 100) -
            (result.energyRecharge[key]?.value ?? 100)
        ),
      0
    )
    return played.dps * Math.max(0, 1 - SHORT_COSTS * short)
  }
  let best = { text: first, dps: 0 }
  for (const text of likely) {
    if (options.isCancelled?.()) break
    const dps = worth(text)
    if (dps > best.dps) best = { text, dps }
  }
  return { team: { ...team, rotation: best.text }, source }
}
