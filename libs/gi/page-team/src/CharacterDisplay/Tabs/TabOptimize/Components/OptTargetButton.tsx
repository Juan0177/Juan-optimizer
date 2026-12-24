import {
  TeamCharacterContext,
  useDatabase,
  useOptConfig,
} from '@genshin-optimizer/gi/db-ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import type { ButtonProps } from '@mui/material'
import { useContext } from 'react'
import OptimizationTargetSelector from './OptimizationTargetSelector'

/** The open character's optimization target, to choose */
export function OptTargetButton({
  cta,
  noFigure,
  disabled,
  sx,
}: {
  /** The main action until there is one */
  cta?: boolean
  /** A rotation target without its figure */
  noFigure?: boolean
  disabled?: boolean
  sx?: ButtonProps['sx']
}) {
  const database = useDatabase()
  const {
    teamChar: { optConfigId },
  } = useContext(TeamCharacterContext)
  const target = useOptConfig(optConfigId)?.optimizationTarget
  return (
    <OptimizationTargetSelector
      optimizationTarget={target}
      setTarget={(optimizationTarget) =>
        database.optConfigs.set(optConfigId, { optimizationTarget })
      }
      disabled={disabled}
      noFigure={noFigure}
      buttonProps={{
        sx: [cta && !target && giCtaSx, ...(Array.isArray(sx) ? sx : [sx])],
      }}
      targetSelectorModalProps={{
        excludeSections: ['character', 'bonusStats', 'teamBuff'],
        rotationTargets: true,
      }}
    />
  )
}
