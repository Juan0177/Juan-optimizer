import { teamRotationScope } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import {
  DataContext,
  fieldColor,
  getDisplayHeader,
  resolveInfo,
} from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { RotationTargetDisplay } from '../../../RotationTarget'
import { TargetLine } from './TargetLine'

export default function OptimizationTargetDisplay({
  optimizationTarget,
  defaultText,
  noFigure,
}: {
  optimizationTarget?: string[]
  defaultText?: string
  /** A rotation target without its figure */
  noFigure?: boolean
}) {
  const { t } = useTranslation('page_character_optimize')

  const { data } = useContext(DataContext)
  const database = useDatabase()
  const displayHeader = useMemo(
    () =>
      optimizationTarget &&
      getDisplayHeader(data, optimizationTarget[0], database),
    [data, optimizationTarget, database]
  )

  if (!defaultText) defaultText = t('targetSelector.selectOptTarget')

  const { title, icon, action } = displayHeader ?? {}
  const node = optimizationTarget && data.getDisplayAt(optimizationTarget)

  const invalidTarget = !optimizationTarget || !displayHeader || !node

  const rotationScope = teamRotationScope(optimizationTarget)
  if (rotationScope)
    return <RotationTargetDisplay scope={rotationScope} noFigure={noFigure} />
  if (invalidTarget)
    return (
      <Box
        component="strong"
        sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}
      >
        {defaultText}
      </Box>
    )

  const { name, textSuffix, icon: nodeIcon } = resolveInfo(node.info)
  return (
    <TargetLine
      icon={icon ?? nodeIcon}
      color={fieldColor(node)}
      from={
        optimizationTarget[0] !== 'basic' && (
          <>
            {title}
            {action && <> · {action}</>}
          </>
        )
      }
    >
      {name}
      {textSuffix && <> {textSuffix}</>}
    </TargetLine>
  )
}
