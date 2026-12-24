import { useBoolState } from '@genshin-optimizer/common/react-util'
import {
  CardColumns,
  CardHeaderCustom,
  CardThemed,
  SqBadge,
} from '@genshin-optimizer/common/ui'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import type { CalcResult } from '@genshin-optimizer/gi/uidata'
import type { DisplaySub } from '@genshin-optimizer/gi/wr'
import { Box, Button, Divider, ListItem, Typography } from '@mui/material'
import type { ComponentProps, FC } from 'react'
import { memo, useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { DataContext, OptTargetContext } from '../../context'
import { getDisplayHeader, getDisplaySections } from '../../util'
import {
  denseFieldsSx,
  FieldDisplayList,
  NodeFieldDisplay,
} from '../sheet/FieldDisplay'

type EditorModalProps = {
  open: boolean
  onClose: () => void
}
/**
 * Memoized: it only depends on its props and `DataContext`, and re-rendering all the
 * stat rows is expensive (e.g. build cards re-render when their buttons toggle).
 */
export const StatDisplayComponent = memo(function StatDisplayComponent({
  columns = { xs: 1, sm: 2, md: 3, xl: 4 },
  changedOnly = false,
  BonusStatEditor,
  CustomMTargetEditor,
}: {
  columns?: ComponentProps<typeof CardColumns>['columns']
  /** Only what differs from the compared build */
  changedOnly?: boolean
  BonusStatEditor?: FC<EditorModalProps>
  CustomMTargetEditor?: FC<EditorModalProps>
}) {
  const { t } = useTranslation('ui')
  const { data, compareData } = useContext(DataContext)
  const dataDisplaySections = useMemo(() => getDisplaySections(data), [data])
  const compareDataDisplaySections = useMemo(
    () => compareData && getDisplaySections(compareData),
    [compareData]
  )
  const sections = useMemo(
    () =>
      dataDisplaySections.filter(
        ([key, ns]) =>
          (BonusStatEditor && key === 'bonusStats') ||
          (CustomMTargetEditor && key === 'custom') ||
          Object.values(ns).some((n) => !n.isEmpty)
      ),
    [dataDisplaySections, BonusStatEditor, CustomMTargetEditor]
  )
  const compareSections = useMemo(
    () =>
      compareDataDisplaySections?.filter(([, ns]) =>
        Object.values(ns).some((n) => !n.isEmpty)
      ),
    [compareDataDisplaySections]
  )
  const sectionKeys = useMemo(() => {
    const sectionKeys = sections.map(([key]) => key)
    if (compareSections && compareSections.length >= sectionKeys.length)
      for (const [key] of compareSections)
        if (!sectionKeys.includes(key)) sectionKeys.push(key)
    if (!changedOnly) return sectionKeys
    const of = (all: typeof sections | undefined, key: string) =>
      all?.find(([k]) => k === key)?.[1]
    return sectionKeys.filter(
      (key) => !!changedKeys(of(sections, key), of(compareSections, key)).length
    )
  }, [sections, compareSections, changedOnly])
  if (changedOnly && !sectionKeys.length)
    return (
      <Typography sx={{ fontSize: 13.5, color: 'text.secondary' }}>
        {t('statsUnchanged', 'No stat changes')}
      </Typography>
    )
  return (
    <Box sx={denseFieldsSx}>
      <CardColumns columns={columns}>
        {sectionKeys.map((key) => (
          <Section
            key={key}
            displayNs={sections.find(([k]) => k === key)?.[1]}
            compareDisplayNs={compareSections?.find(([k]) => k === key)?.[1]}
            sectionKey={key}
            changedOnly={changedOnly}
            Editor={
              key === 'bonusStats'
                ? BonusStatEditor
                : key === 'custom'
                  ? CustomMTargetEditor
                  : undefined
            }
          />
        ))}
      </CardColumns>
    </Box>
  )
})

const keysOf = (...all: (DisplaySub<CalcResult> | undefined)[]) => [
  ...new Set(all.flatMap((ns) => Object.keys(ns ?? {}))),
]
const changedKeys = (
  now?: DisplaySub<CalcResult>,
  before?: DisplaySub<CalcResult>
) =>
  keysOf(now, before).filter(
    (key) =>
      Math.abs((now?.[key]?.value ?? 0) - (before?.[key]?.value ?? 0)) > 0.0001
  )

function Section({
  displayNs,
  compareDisplayNs,
  sectionKey,
  changedOnly,
  Editor,
}: {
  displayNs?: DisplaySub<CalcResult>
  compareDisplayNs?: DisplaySub<CalcResult>
  sectionKey: string
  changedOnly: boolean
  Editor?: FC<EditorModalProps>
}) {
  const { t } = useTranslation('common')
  const [show, onShow, onHide] = useBoolState() // for editor modals
  const { target: optimizationTarget } = useContext(OptTargetContext)
  const { data, compareData } = useContext(DataContext)
  const database = useDatabase()
  const header = useMemo(
    () =>
      getDisplayHeader(data, sectionKey, database) ??
      (compareData && getDisplayHeader(compareData, sectionKey, database)),
    [database, data, compareData, sectionKey]
  )
  const keys = useMemo(
    () => (changedOnly ? changedKeys : keysOf)(displayNs, compareDisplayNs),
    [compareDisplayNs, displayNs, changedOnly]
  )

  if (!header) return null
  if (!keys.length && sectionKey !== 'custom') return null
  // Don't show character section unless there is a comparasion, a bandaid fix for the FIXME below.
  if (sectionKey === 'character' && !compareData) return null

  const { title, icon, action } = header
  const fields = keys.map((key) => (
    <NodeFieldDisplay
      key={key}
      calcRes={displayNs?.[key]}
      compareCalcRes={compareDisplayNs?.[key]}
      component={ListItem}
      emphasize={
        JSON.stringify(optimizationTarget) === JSON.stringify([sectionKey, key])
      }
      showZero={
        (sectionKey === 'basic' && key === 'eleMas') ||
        (sectionKey === 'basic' && key.endsWith('dmg_')) ||
        (sectionKey === 'basic' && key === 'heal_')
      }
    />
  ))
  // do not render empty sections
  // FIXME: there doesn't seem to be a "safe" way to determine if a section is empty without introducing issues in rendering
  // if (fields.every((t) => t.type(t.props) === null)) return null
  return (
    <CardThemed>
      {Editor && <Editor open={show} onClose={onHide} />}
      <CardHeaderCustom
        compact
        avatar={icon}
        title={title}
        action={
          Editor ? (
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              onClick={onShow}
            >
              {t('edit')}
            </Button>
          ) : (
            action && <SqBadge>{action}</SqBadge>
          )
        }
      />
      <Divider />
      <FieldDisplayList sx={{ m: 0 }}>{fields}</FieldDisplayList>
    </CardThemed>
  )
}
