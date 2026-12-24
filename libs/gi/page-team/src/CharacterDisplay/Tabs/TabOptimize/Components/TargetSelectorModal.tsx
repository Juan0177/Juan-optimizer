import {
  CardColumns,
  CardThemed,
  ModalWrapper,
  SqBadge,
} from '@genshin-optimizer/common/ui'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import {
  DataContext,
  getDisplayHeader,
  getDisplaySections,
  NodeFieldDisplayText,
  resolveInfo,
} from '@genshin-optimizer/gi/ui'
import type { CalcResult } from '@genshin-optimizer/gi/uidata'
import type { DisplaySub } from '@genshin-optimizer/gi/wr'
import { input } from '@genshin-optimizer/gi/wr'
import CloseIcon from '@mui/icons-material/Close'
import { Box, IconButton, MenuItem, MenuList, Typography } from '@mui/material'
import { useContext, useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { hairline, selectedSx, tokens, type } from '../../../../TeamOptimize/ui'
import { RotationTargetChoices } from '../../../RotationTarget'

export interface TargetSelectorModalProps {
  show: boolean
  onClose: () => void
  /** What is picked; an optimization target by default */
  title?: string
  setTarget: (target: string[], multi?: number) => void
  showEmptyTargets?: boolean
  flatOnly?: boolean
  excludeSections?: string[]
  excludeHeal?: boolean
  /** Offer the team's rotation too (the member's own optimization target) */
  rotationTargets?: boolean
  /** The target now, shown as chosen */
  selected?: string[]
}
export function TargetSelectorModal({
  show,
  ...props
}: TargetSelectorModalProps) {
  const titleId = useId()
  return (
    <ModalWrapper open={show} onClose={props.onClose} aria-labelledby={titleId}>
      <TargetSelector titleId={titleId} {...props} />
    </ModalWrapper>
  )
}

/** (the window's contents: every figure is worked out for them, so only while it is open) */
function TargetSelector({
  titleId,
  onClose,
  title,
  setTarget,
  showEmptyTargets = false,
  flatOnly = false,
  excludeSections = [],
  excludeHeal = false,
  rotationTargets = false,
  selected,
}: Omit<TargetSelectorModalProps, 'show'> & { titleId: string }) {
  const { data } = useContext(DataContext)
  const { t } = useTranslation(['page_character_optimize', 'ui'])

  const sections = useMemo(() => {
    // (the other weapons' effects are never more than 0; an old target of one stays)
    const weapons = [
      `weapon:${data.get(input.weapon.key).value}`,
      selected?.[0],
    ]
    return (
      getDisplaySections(data)
        .filter(
          ([key]) =>
            !excludeSections.includes(key) &&
            (!key.startsWith('weapon:') || weapons.includes(key))
        )
        .map(
          ([key, sectionObj]) =>
            [
              key,
              Object.fromEntries(
                Object.entries(sectionObj).filter(([_sectionKey, node]) => {
                  const { name, unit, variant } = resolveInfo(node.info)

                  // (a figure for another page to read, e.g. the Moonsign's)
                  if (!name) return false

                  if (flatOnly && unit === '%') return false

                  if (excludeHeal && variant === 'heal') return false

                  if (!showEmptyTargets && node.isEmpty && key !== 'basic')
                    return false

                  return true
                })
              ) as DisplaySub<CalcResult>,
            ] as [string, DisplaySub<CalcResult>]
        )
        // Determine if a section has all empty entries
        .filter(([_key, sectionObj]) => Object.keys(sectionObj).length)
    )
  }, [data, excludeSections, flatOnly, showEmptyTargets, excludeHeal, selected])

  return (
    <CardThemed>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: tokens.pad,
          py: 1.25,
        }}
      >
        <Typography
          id={titleId}
          component="h2"
          sx={{ ...type.section, mr: 'auto' }}
        >
          {title ?? t('targetSelector.selectOptTarget')}
        </Typography>
        <IconButton onClick={onClose} aria-label={t('ui:close')}>
          <CloseIcon />
        </IconButton>
      </Box>
      <Box sx={{ px: tokens.pad, pb: tokens.pad }}>
        {rotationTargets && (
          <Box sx={{ mb: 1 }}>
            <RotationTargetChoices selected={selected} onSelect={setTarget} />
          </Box>
        )}
        <CardColumns columns={{ xs: 1, sm: 2, md: 3 }}>
          {sections.map(([key, nodes]) => (
            <SelectorSection
              key={key}
              nodes={nodes}
              sectionKey={key}
              selected={selected}
              setTarget={setTarget}
            />
          ))}
        </CardColumns>
      </Box>
    </CardThemed>
  )
}

function SelectorSection({
  nodes,
  sectionKey,
  selected,
  setTarget,
}: {
  nodes: DisplaySub<CalcResult>
  sectionKey: string
  selected: readonly string[] | undefined
  setTarget: (target: string[], multi?: number) => void
}) {
  const { data } = useContext(DataContext)
  const database = useDatabase()
  const header = useMemo(
    () => getDisplayHeader(data, sectionKey, database),
    [data, sectionKey, database]
  )
  return (
    <Box
      component="section"
      sx={{ border: hairline, borderRadius: tokens.radius.inset }}
    >
      {header && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            minHeight: 42,
            px: 1.25,
            py: 0.75,
            borderBottom: hairline,
          }}
        >
          {header.icon}
          <Typography
            component="h3"
            sx={{
              flex: 1,
              minWidth: 0,
              fontSize: 13.5,
              fontWeight: 650,
              lineHeight: '18px',
            }}
          >
            {header.title}
          </Typography>
          {header.action && (
            <SqBadge sx={{ fontSize: 11.5, flexShrink: 0 }}>
              {header.action}
            </SqBadge>
          )}
        </Box>
      )}
      <MenuList dense sx={{ py: 0.5 }}>
        {Object.entries(nodes).map(([key, node]) => {
          const current =
            selected?.length === 2 &&
            selected[0] === sectionKey &&
            selected[1] === key
          return (
            <MenuItem
              key={key}
              selected={current}
              onClick={() => setTarget([sectionKey, key], node.info.multi)}
              sx={(theme) => ({
                minHeight: 30,
                px: 1.25,
                py: 0.375,
                whiteSpace: 'normal',
                '& .MuiTypography-root': { fontSize: 13.5, lineHeight: '20px' },
                ...(current && selectedSx(theme)),
              })}
            >
              <NodeFieldDisplayText node={node} />
            </MenuItem>
          )
        })}
      </MenuList>
    </Box>
  )
}
