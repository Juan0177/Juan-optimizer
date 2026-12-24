import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptSavedRun,
} from '@genshin-optimizer/gi/db'
import { runPlayedRotationKey } from './rotationStore'
import { damageInputsKey, sameRunSettings } from './useTeamOpt'

type Run = Pick<TeamOptSavedRun, 'inputsKey' | 'rotationKey' | 'teamOpt'>

/** Whether the members' levels, talents or switches are others than `run` was found with */
export function runInputsChanged(
  database: ArtCharDatabase,
  teamId: string,
  run: Run,
  inputsKey = damageInputsKey(database, teamId)
) {
  return (
    !!run.inputsKey &&
    run.inputsKey !== inputsKey &&
    // (kept with every switch before the rotation kept the buffs it times)
    (!!run.teamOpt.rotationBuffs ||
      run.inputsKey !== damageInputsKey(database, teamId, true))
  )
}

/** Whether the rotation or the settings (`teamOpt`) are others than `run` was found with */
export function runSettingsChanged(
  database: ArtCharDatabase,
  teamId: string,
  run: Run,
  teamOpt: TeamOpt
) {
  return !sameRunSettings(
    run.teamOpt,
    teamOpt,
    !!run.rotationKey &&
      run.rotationKey === runPlayedRotationKey(database, teamId, false)
  )
}
