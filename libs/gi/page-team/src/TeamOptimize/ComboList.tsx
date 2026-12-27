import { Fold } from '@genshin-optimizer/common/ui'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { rotationTemplateKinds } from '@genshin-optimizer/engine/sim'
import { characterAsset } from '@genshin-optimizer/gi/assets'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import {
  alpha,
  Box,
  ButtonBase,
  Checkbox,
  Chip,
  IconButton,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import { memo, useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ComboRotationPreview, VersionCombo } from './kqmVersionCombos'
import { memberNamesOf } from './memberNames'
import { OptionPill } from './OptionPill'
import { RotationFields } from './RotationFields'
import { templateText } from './rotationText'
import {
  focusSx,
  hairline,
  insetSx,
  memberName,
  rowHoverSx,
  tokens,
  type,
} from './ui'
import { RotationLines, VersionFaces, VersionRoster } from './VersionFaces'
import { versionChanges } from './versionRows'

/** A rotation picked or written by hand for one of the teams */
export interface ComboEdit {
  text: string
  opener: string
  /** The template it is, or the original's swapped: not written by hand */
  from?: string
}

/** The rotation a team is made with, by hand or as it comes */
export const comboRotation = (auto: ComboRotationPreview, edit?: ComboEdit) =>
  edit ?? {
    text: auto.text,
    opener: auto.opener,
    from: auto.source === 'template' ? auto.template?.id : 'own',
  }

const Badge = ({ children }: { children: string }) => (
  <Box
    component="span"
    sx={{
      ...type.label,
      fontSize: 11,
      px: 0.75,
      py: '1px',
      borderRadius: tokens.radius.pill,
      border: `1px solid ${alpha(giTokens.gold, 0.4)}`,
      color: giTokens.goldLight,
      flexShrink: 0,
    }}
  >
    {children}
  </Box>
)

/** Its rotation to pick or write: the original's, a template's, or by hand */
function ComboRotationEditor({
  auto,
  edit,
  names,
  disabled,
  onEdit,
}: {
  auto: ComboRotationPreview
  edit?: ComboEdit
  names: RotationMember[]
  disabled: boolean
  onEdit: (edit: ComboEdit) => void
}) {
  const { t } = useTranslation('page_team')
  const rotation = comboRotation(auto, edit)
  const choice = (
    from: string,
    label: string,
    source: string,
    made: { text: string; opener: string }
  ) => {
    const isOn = rotation.from === from
    return (
      <Tooltip key={from} arrow describeChild title={source}>
        <Chip
          size="small"
          label={label}
          variant={isOn ? 'filled' : 'outlined'}
          color={isOn ? 'primary' : 'default'}
          disabled={disabled}
          onClick={() => onEdit({ ...made, from })}
        />
      </Tooltip>
    )
  }
  return (
    <Box sx={{ px: 1.5, pb: 1.5, pt: 1, borderTop: hairline }}>
      {auto.exactTemplates.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 1 }}>
          {auto.swapped.text.trim() &&
            choice(
              'own',
              t('teamOpt.versions.fromTeam', 'This team’s'),
              '',
              auto.swapped
            )}
          {auto.exactTemplates.map((tm) =>
            choice(
              tm.id,
              t('teamOpt.versions.template', {
                defaultValue: 'Template: {{kind}}',
                kind: t(
                  `teamOpt.templates.kind.${tm.kind}`,
                  rotationTemplateKinds[tm.kind]
                ),
              }),
              tm.source.name,
              {
                text: templateText(tm.text, names),
                opener: tm.opener ? templateText(tm.opener, names) : '',
              }
            )
          )}
        </Box>
      )}
      <RotationFields
        names={names}
        value={rotation}
        disabled={disabled}
        onChange={onEdit}
      />
    </Box>
  )
}

interface ComboLineProps {
  combo: VersionCombo
  isOn: boolean
  isOpen: boolean
  rootMembers: readonly CharacterKey[]
  rootKqm?: TeamOptKqm
  /** Its rotation as it comes; absent: it is looked for */
  auto?: ComboRotationPreview
  edit?: ComboEdit
  showRotation: boolean
  /** Who its search has on the field; absent: the original's main DPS */
  main?: CharacterKey
  disabled: boolean
  onToggle: (key: string) => void
  onOpen: (key: string) => void
  onEdit: (key: string, edit?: ComboEdit) => void
  onMain: (setKey: string, main: CharacterKey) => void
}

const ComboLine = memo(function ComboLine({
  combo,
  isOn,
  isOpen,
  rootMembers,
  rootKqm,
  auto,
  edit,
  showRotation,
  main,
  disabled,
  onToggle,
  onOpen,
  onEdit,
  onMain,
}: ComboLineProps) {
  const { t, i18n } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const theme = useTheme()
  const isPhone = useMediaQuery(theme.breakpoints.down('sm'))
  const { key, setKey, members } = combo
  const names = memberNamesOf(
    members.map((characterKey) => ({ characterKey })),
    i18n,
    gender
  )
  const rotation = auto && comboRotation(auto, edit)
  const editLabel = t(
    'page_team:teamOpt.versions.editRotation',
    'Edit its rotation'
  )
  return (
    <Box
      sx={{
        '& + &': { borderTop: hairline },
        opacity: isOn ? 1 : 0.5,
        ...rowHoverSx,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: { xs: 0.5, sm: 1.25 },
          px: { xs: 0.75, sm: 1.25 },
          py: 0.75,
        }}
      >
        <Checkbox
          size="small"
          disabled={disabled}
          checked={isOn}
          onChange={() => onToggle(key)}
          inputProps={{ 'aria-label': names.map((n) => n.name).join(', ') }}
          sx={{ p: 0.5 }}
        />
        <ButtonBase
          disabled={disabled}
          tabIndex={auto ? undefined : -1}
          onClick={() => (auto ? onOpen(key) : onToggle(key))}
          sx={{
            ...focusSx,
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            gap: { xs: 1, sm: 1.5 },
            textAlign: 'left',
            borderRadius: 1,
            py: 0.25,
          }}
        >
          <Box sx={{ display: 'flex', gap: 0.625, flexShrink: 0 }}>
            <VersionFaces
              row={combo}
              rootMembers={rootMembers}
              rootKqm={rootKqm}
              size={isPhone ? 34 : 36}
            />
          </Box>
          <Typography
            sx={{
              flex: 1,
              minWidth: 0,
              fontSize: 13.5,
              lineHeight: 1.35,
              overflow: 'hidden',
              display: '-webkit-box',
              WebkitBoxOrient: 'vertical',
              WebkitLineClamp: { xs: 2, sm: 1 },
            }}
          >
            {isPhone ? (
              versionChanges(combo, rootMembers, { i18n, gender }).join(' · ')
            ) : (
              <VersionRoster row={combo} rootMembers={rootMembers} />
            )}
          </Typography>
          {rotation && rotation.from !== 'own' && (
            <Badge>
              {rotation.from
                ? t('page_team:teamOpt.versions.badgeTemplate', 'Template')
                : t('page_team:teamOpt.versions.badgeEdited', 'Edited')}
            </Badge>
          )}
        </ButtonBase>
        {main && !auto && (
          <OptionPill
            small
            label={t('page_team:teamOpt.search.mainDps', 'Main DPS')}
            heading={t('page_team:teamOpt.search.mainDps', 'Main DPS')}
            value={main}
            options={members.map((k) => ({
              value: k,
              label: memberName(t, k, gender),
              icon: characterAsset(k, 'icon', gender),
            }))}
            own={false}
            disabled={disabled}
            onChange={(k) => onMain(setKey, k as CharacterKey)}
          />
        )}
        {auto && (
          <>
            {edit && (
              <Tooltip
                arrow
                title={t(
                  'page_team:teamOpt.versions.resetRotation',
                  'Undo edits'
                )}
              >
                <IconButton
                  size="small"
                  disabled={disabled}
                  onClick={() => onEdit(key, undefined)}
                  aria-label={t(
                    'page_team:teamOpt.versions.resetRotation',
                    'Undo edits'
                  )}
                  sx={{ color: 'text.secondary' }}
                >
                  <ReplayRoundedIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            )}
            <Tooltip arrow title={editLabel}>
              <IconButton
                size="small"
                disabled={disabled}
                onClick={() => onOpen(key)}
                aria-label={editLabel}
                aria-expanded={isOpen}
                sx={{ color: isOpen ? 'primary.main' : 'text.secondary' }}
              >
                <EditOutlinedIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          </>
        )}
      </Box>
      {showRotation && !isOpen && rotation?.text.trim() && (
        <Box sx={{ pl: { xs: 1.5, sm: 6 }, pr: 1.5, pb: 1 }}>
          <RotationLines
            text={rotation.text}
            opener={rotation.opener}
            names={names}
          />
        </Box>
      )}
      <Fold in={isOpen && !!auto} unmountOnExit>
        {auto && (
          <ComboRotationEditor
            auto={auto}
            edit={edit}
            names={names}
            disabled={disabled}
            onEdit={(next) => onEdit(key, next)}
          />
        )}
      </Fold>
    </Box>
  )
})

/** The variants the characters make: those ticked are made */
export function ComboList({
  combos,
  isOn,
  autoOf,
  edits,
  mainOf,
  ...props
}: {
  combos: readonly VersionCombo[]
  isOn: (key: string) => boolean
  /** A team's rotation as it comes; absent: rotations are looked for */
  autoOf?: (combo: VersionCombo) => ComboRotationPreview
  edits: Readonly<Record<string, ComboEdit>>
  mainOf: (combo: VersionCombo) => CharacterKey | undefined
} & Pick<
  ComboLineProps,
  | 'rootMembers'
  | 'rootKqm'
  | 'showRotation'
  | 'disabled'
  | 'onToggle'
  | 'onEdit'
  | 'onMain'
>) {
  const [open, setOpen] = useState<string>()
  const toggleOpen = useCallback(
    (key: string) => setOpen((now) => (now === key ? undefined : key)),
    []
  )
  return (
    <Box sx={{ ...insetSx, overflow: 'hidden' }}>
      {combos.map((combo) => (
        <ComboLine
          key={combo.key}
          combo={combo}
          isOn={isOn(combo.key)}
          isOpen={open === combo.key}
          auto={autoOf?.(combo)}
          edit={edits[combo.key]}
          main={mainOf(combo)}
          onOpen={toggleOpen}
          {...props}
        />
      ))}
    </Box>
  )
}
