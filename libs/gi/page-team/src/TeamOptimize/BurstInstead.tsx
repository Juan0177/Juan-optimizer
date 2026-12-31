import {
  burstStandIns,
  cleanAlternative,
  validateInsteadAction,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import type { BurstRow } from '@genshin-optimizer/gi/rotation-search'
import { giTokens } from '@genshin-optimizer/gi/theme'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  InputBase,
  Popover,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { mono } from './RotationInline'
import { focusSx, hairline, quickSx, tokens, type } from './ui'

/** What a member plays in its Burst's place in the rotations without it, and the way to change it */
export function BurstInstead({
  row,
  text,
  names,
  best,
  disabled,
  onChange,
}: {
  row: BurstRow
  /** The rotation, for the attack strings it has */
  text: string
  names: readonly RotationMember[]
  /** What was found to play best there, where that was tried */
  best?: string
  disabled?: boolean
  onChange: (instead: string) => void
}) {
  const { t } = useTranslation('page_team')
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const { instead, member } = row
  const nothing = t('teamOpt.bursts.nothing', 'nothing')
  return (
    <>
      <ButtonBase
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        aria-label={t('teamOpt.bursts.insteadLabel', {
          defaultValue: 'In place of {{name}}’s Burst: {{actions}}',
          name: member.name,
          actions: instead || nothing,
        })}
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{
          ...quickSx,
          ...focusSx,
          // (its text lines up with the name above: the room beside it is its own)
          maxWidth: 'calc(100% + 8px)',
          minHeight: 22,
          px: 0.5,
          mx: -0.5,
          borderRadius: 0.75,
          fontSize: 12,
          lineHeight: 1.3,
          color: 'text.secondary',
          '&:hover, &[aria-expanded="true"]': {
            color: 'text.primary',
            bgcolor: alpha(giTokens.parchment, 0.05),
          },
        }}
      >
        <Box
          component="span"
          sx={{
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {t('teamOpt.bursts.instead', 'Instead:')}{' '}
          <Box
            component="span"
            sx={instead ? { fontFamily: mono, fontSize: 11.5 } : undefined}
          >
            {instead || nothing}
          </Box>
        </Box>
        <ArrowDropDownIcon sx={{ fontSize: 16, mr: -0.5, flexShrink: 0 }} />
      </ButtonBase>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transitionDuration={{ enter: 160, exit: 110 }}
        PaperProps={{
          role: 'dialog',
          'aria-label': t('teamOpt.bursts.insteadTitle', {
            defaultValue: 'In place of {{name}}’s Burst',
            name: member.name,
          }),
          sx: {
            width: 264,
            maxWidth: 'calc(100vw - 24px)',
            mt: 0.5,
            bgcolor: tokens.raised,
            backgroundImage: 'none',
            border: hairline,
            borderRadius: 1,
          },
        }}
      >
        <InsteadList
          row={row}
          text={text}
          names={names}
          best={best}
          onPick={(next) => {
            setAnchor(null)
            if (next !== instead) onChange(next)
          }}
        />
      </Popover>
    </>
  )
}

function InsteadList({
  row: { instead, member },
  text,
  names,
  best,
  onPick,
}: {
  row: BurstRow
  text: string
  names: readonly RotationMember[]
  best?: string
  onPick: (instead: string) => void
}) {
  const { t } = useTranslation('page_team')
  const { characterKey, name } = member
  const options = useMemo(() => {
    const written = cleanAlternative(member.instead)
    return [
      ...new Set([
        written,
        '',
        ...burstStandIns(text, names, characterKey),
        instead,
      ]),
    ]
  }, [text, names, characterKey, member.instead, instead])
  const [own, setOwn] = useState('')
  const next = cleanAlternative(own)
  const { error } = validateInsteadAction(characterKey, name, next)
  const noteOf = (option: string) =>
    option && option === cleanAlternative(member.instead)
      ? t('teamOpt.bursts.asWritten', 'as written')
      : best !== undefined && option === best
        ? t('teamOpt.bursts.playsBest', 'plays best')
        : undefined
  return (
    <>
      <Box
        sx={{
          ...type.label,
          px: 1.5,
          pt: 1.25,
          pb: 0.5,
        }}
      >
        {t('teamOpt.bursts.insteadTitle', {
          defaultValue: 'In place of {{name}}’s Burst',
          name,
        })}
      </Box>
      <Box
        role="radiogroup"
        aria-label={t('teamOpt.bursts.insteadTitle', {
          defaultValue: 'In place of {{name}}’s Burst',
          name,
        })}
        sx={{ px: 0.5, pb: 0.5 }}
      >
        {options.map((option) => (
          <InsteadOption
            key={option}
            isPicked={option === instead}
            note={noteOf(option)}
            onClick={() => onPick(option)}
          >
            {option ? (
              <Box component="span" sx={{ fontFamily: mono, fontSize: 13 }}>
                {option}
              </Box>
            ) : (
              t('teamOpt.bursts.nothingTitle', 'Nothing')
            )}
          </InsteadOption>
        ))}
      </Box>
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (next && !error) onPick(next)
        }}
        sx={{
          p: 1,
          borderTop: hairline,
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          gap: 0.75,
        }}
      >
        <InputBase
          value={own}
          onChange={(e) => setOwn(e.target.value)}
          placeholder={t(
            'teamOpt.bursts.ownActions',
            'Other actions, e.g. N2 D'
          )}
          inputProps={{
            'aria-label': t(
              'teamOpt.bursts.ownActionsLabel',
              'Other actions to play'
            ),
            'aria-invalid': !!error,
          }}
          sx={{
            height: 32,
            px: 1,
            fontSize: 13,
            borderRadius: tokens.radius.control,
            bgcolor: alpha(giTokens.parchment, 0.03),
            boxShadow: `inset 0 0 0 1px ${tokens.hairlineStrong}`,
            '& input': { fontFamily: next ? mono : undefined },
            '&.Mui-focused': {
              boxShadow: `inset 0 0 0 1px ${tokens.gold}`,
            },
          }}
        />
        <Button
          type="submit"
          size="small"
          color="inherit"
          variant="outlined"
          disabled={!next || !!error}
          sx={{ minWidth: 52, borderColor: tokens.hairlineStrong }}
        >
          {t('teamOpt.bursts.set', 'Set')}
        </Button>
        {!!next && !!error && (
          <Box
            role="alert"
            sx={{ gridColumn: '1 / -1', fontSize: 12, color: 'error.light' }}
          >
            {error}
          </Box>
        )}
      </Box>
    </>
  )
}

function InsteadOption({
  isPicked,
  note,
  onClick,
  children,
}: {
  isPicked: boolean
  note?: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <ButtonBase
      role="radio"
      aria-checked={isPicked}
      onClick={onClick}
      sx={{
        ...quickSx,
        ...focusSx,
        width: '100%',
        minHeight: 34,
        px: 1,
        gap: 1,
        justifyContent: 'flex-start',
        borderRadius: 0.75,
        fontSize: 13.5,
        textAlign: 'left',
        '&:hover': { bgcolor: alpha(giTokens.parchment, 0.06) },
      }}
    >
      <CheckRoundedIcon
        aria-hidden
        sx={{
          fontSize: 16,
          color: tokens.gold,
          visibility: isPicked ? 'visible' : 'hidden',
        }}
      />
      <Box component="span" sx={{ flexGrow: 1, minWidth: 0 }}>
        {children}
      </Box>
      {note && (
        <Box component="span" sx={{ ...type.label, fontSize: 12 }}>
          {note}
        </Box>
      )}
    </ButtonBase>
  )
}
