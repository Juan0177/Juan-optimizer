/** The substats whose extra roll is valued */
import type {
  SensitivityLevel,
  SensitivityTalent,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  evaluateTeamNodes,
  MAX_TALENT_LEVEL,
  sensitivitySubstats,
} from '@genshin-optimizer/engine/optimizers/team'
import type {
  CharacterOverride,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import {
  teamOptMembers,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  GenderKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { constant, optimize, precompute, sum } from '@genshin-optimizer/gi/wr'
import { kqmValues } from './kqmArtifacts'
import { kqmTeamOverrides } from './kqmTeam'
import type { KqmBuild, KqmResult } from './kqmTypes'

/**
 * `teamSensitivity` for a KQM result (`runTeamOpt`: the settings it was run with): the rotation as
 * KQM played it, read with its builds, constellations, talents, switches and enemy
 * (`kqmTeamOverrides`), never the members' own. A roll is one more KQM Standard roll on the
 * member's KQM build (its 4★ pieces' scale included); talents and levels change KQM's.
 */
export function kqmTeamSensitivity(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  runTeamOpt: TeamOpt,
  result: Pick<KqmResult, 'builds' | 'constellations' | 'played'>
) {
  const members = teamOptMembers(database, teamId)
  const overrides = kqmTeamOverrides(database, teamId, runTeamOpt, result)
  const attacks = result.played?.attacks ?? runTeamOpt.attacks
  const evaluate = (
    changes: {
      characters?: Partial<Record<CharacterKey, CharacterOverride>>
    } = {}
  ) => {
    const nodes = teamRotationNodes(database, teamId, gender, {
      ...overrides,
      arts: overrides.arts ?? {},
      characters: { ...overrides.characters, ...changes.characters },
      attacks,
      onField: runTeamOpt.onField,
    })
    return nodes
      ? evaluateTeamNodes(database, teamId, attacks, nodes).total
      : undefined
  }
  const base = evaluate()
  const compiled = new Map<
    CharacterKey,
    ((values: Record<string, number>) => number) | undefined
  >()
  /** The team's damage at `characterKey`'s artifact stats (its `dyn` problem, folded once) */
  const damageOf = (characterKey: CharacterKey) => {
    if (!compiled.has(characterKey)) {
      const nodes = teamRotationNodes(database, teamId, gender, {
        ...overrides,
        arts: overrides.arts ?? {},
        dyn: characterKey,
        attacks,
        onField: runTeamOpt.onField,
      })
      const [objective] = nodes
        ? optimize(
            [
              nodes.terms.length
                ? sum(...nodes.terms.map((t) => t.node))
                : constant(0),
            ],
            {},
            ({ path: [p] }) => p !== 'dyn'
          )
        : []
      const compute =
        objective && precompute([objective], {}, (r) => r.path[1], 1)
      compiled.set(
        characterKey,
        compute && ((values) => compute([{ values }] as never)[0])
      )
    }
    return compiled.get(characterKey)
  }
  return {
    base,
    members,
    /**
     * The rotation's damage with one more KQM roll of each substat (`keys`) on `member`'s build:
     * the team's damage as a function of the member's artifact stats, compiled once a member, read
     * at each build's stats (`kqmValues`, what its artifacts are made of)
     */
    substats(
      member: TeamOptMember,
      keys: readonly SubstatKey[] = sensitivitySubstats
    ): Partial<Record<SubstatKey, number>> {
      const { characterKey } = member
      const build = result.builds[characterKey]
      const at = build && damageOf(characterKey)
      if (!build || !at) return {}
      return Object.fromEntries(
        keys.map((key) => [
          key,
          at(
            kqmValues({
              ...build,
              rolls: { ...build.rolls, [key]: (build.rolls[key] ?? 0) + 1 },
            })
          ),
        ])
      )
    },
    /**
     * The rotation's damage with `member`'s KQM build as given (its main stats or rolls changed),
     * read as `substats` reads it
     */
    build(member: TeamOptMember, build: KqmBuild): number | undefined {
      return damageOf(member.characterKey)?.(kqmValues(build))
    },
    /** The level of `member`'s KQM talent the rows change */
    talentLevel(
      member: TeamOptMember,
      talent: SensitivityTalent
    ): number | undefined {
      const character = overrides.characters?.[member.characterKey]
      return character && (character.talent?.[talent] ?? MAX_TALENT_LEVEL)
    },
    /**
     * The rotation's damage with `member` changed: one more level of a KQM talent (undefined at its
     * highest), the talent one level lower when it is at its highest (`talentBelow`: what its last
     * level adds; undefined otherwise), or a level above KQM's 90 (undefined at or below it)
     */
    character(
      member: TeamOptMember,
      change:
        | { talent: SensitivityTalent }
        | { talentBelow: SensitivityTalent }
        | { level: SensitivityLevel }
    ): number | undefined {
      const character = overrides.characters?.[member.characterKey]
      if (!character) return undefined
      if ('talent' in change || 'talentBelow' in change) {
        const talent = 'talent' in change ? change.talent : change.talentBelow
        const now = character.talent?.[talent] ?? MAX_TALENT_LEVEL
        const to = 'talent' in change ? now + 1 : now - 1
        if (
          'talent' in change
            ? now >= MAX_TALENT_LEVEL
            : now < MAX_TALENT_LEVEL || to < 1 || !character.talent
        )
          return undefined
        return evaluate({
          characters: {
            [member.characterKey]: {
              ...character,
              talent: { ...character.talent, [talent]: to },
            },
          },
        })
      }
      if (change.level <= (character.level ?? 90)) return undefined
      return evaluate({
        characters: {
          [member.characterKey]: { ...character, level: change.level },
        },
      })
    },
  }
}
