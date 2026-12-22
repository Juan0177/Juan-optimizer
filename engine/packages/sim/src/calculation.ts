import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'

export interface DamageOutcome {
  damage: number
  probability: number
}

/** What a play asks of the damage calculation while it runs */
export type RotationCalculation = ((
  characterKey: CharacterKey,
  path: string[],
  states: NonNullable<TeamOptAttack['states']>,
  onField: CharacterKey
) => number | undefined) & {
  /**
   * The same, with the states as they are asked for: those of the sheets a value depends on (few,
   * once it was read), or all of them. Working out the states is most of what a read costs.
   */
  read?: (
    characterKey: CharacterKey,
    path: string[],
    statesOf: (
      sheets?: ReadonlySet<string>
    ) => NonNullable<TeamOptAttack['states']>,
    onField: CharacterKey
  ) => number | undefined
  damage?: (
    characterKey: CharacterKey,
    attack: TeamOptAttack
  ) => DamageOutcome[] | undefined
}
