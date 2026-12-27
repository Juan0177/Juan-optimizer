// juanlab: the first rotations of KQM's and Prydwen's guides for the writer's team, in a menu beside the templates
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import FirstPageRoundedIcon from '@mui/icons-material/FirstPageRounded'
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded'
import {
  alpha,
  Button,
  FormControlLabel,
  Menu,
  MenuItem,
  Switch,
  Typography,
} from '@mui/material'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { characterName } from './bestTeams/characterName'
import {
  guideSite,
  startsFor,
  withoutBursts,
  withStart,
} from './bestTeams/firstRotations'
import { templateText } from './rotationText'
import { type } from './ui'

/** First rotations for the loop as it is written; none: nothing to offer */
export function firstRotationChoices(
  text: string,
  names: readonly RotationMember[],
  /** From no Energy: without the Bursts */
  empty: boolean
) {
  const members = names.map((n) => n.characterKey)
  const loop = empty ? withoutBursts(text, names) : text.trim()
  if (!loop) return []
  const starts = startsFor(members).flatMap((from) => {
    const written = templateText(from.start, [...names])
    const start = empty ? withoutBursts(written, names) : written
    const opener = start && withStart(start, loop, names)
    return opener ? [{ start, opener, from }] : []
  })
  return empty
    ? [{ start: undefined, opener: loop, from: undefined }, ...starts]
    : starts
}

export function FirstRotationsButton({
  text,
  names,
  startsEmpty,
  onPick,
}: {
  /** The loop */
  text: string
  names: readonly RotationMember[]
  /** The tab's fight starts with no Energy */
  startsEmpty: boolean
  onPick: (opener: string) => void
}) {
  const { t } = useTranslation(['juanlab', 'charNames_gen'])
  const { gender } = useDBMeta()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [chosen, setEmpty] = useState<boolean>()
  const empty = chosen ?? startsEmpty
  const choices = useMemo(
    () => (anchor ? firstRotationChoices(text, names, empty) : []),
    [anchor, text, names, empty]
  )
  if (!text.trim()) return null
  const nameOf = (k: CharacterKey) => characterName(t, k, gender)
  return (
    <>
      <Button
        size="small"
        color="inherit"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(e.currentTarget)}
        startIcon={<FirstPageRoundedIcon />}
        endIcon={<KeyboardArrowDownRoundedIcon />}
      >
        {t('firstRotations.button')}
      </Button>
      <Menu
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: 380, maxWidth: '92vw' } } }}
      >
        <Typography component="li" sx={{ ...type.label, px: 2, pt: 0.75 }}>
          {t('firstRotations.info')}
        </Typography>
        <li>
          <FormControlLabel
            sx={{ mx: 1, my: 0.5 }}
            control={
              <Switch
                size="small"
                checked={empty}
                onChange={(e) => setEmpty(e.target.checked)}
              />
            }
            label={
              <Typography sx={{ fontSize: 13 }}>
                {t('firstRotations.empty')}
              </Typography>
            }
          />
        </li>
        {choices.map(({ start, opener, from }) => (
          <MenuItem
            key={opener}
            onClick={() => {
              setAnchor(null)
              onPick(opener)
            }}
            sx={{
              display: 'block',
              whiteSpace: 'normal',
              '&:hover': { bgcolor: alpha('#ffffff', 0.04) },
            }}
          >
            <Typography sx={{ fontSize: 13.5, fontWeight: 600 }}>
              {start
                ? t('firstRotations.start', { start })
                : t('firstRotations.loop')}
            </Typography>
            {from && (
              <Typography sx={type.label}>
                {from.exact
                  ? t('firstRotations.exact', { site: guideSite(from) })
                  : t('firstRotations.from', {
                      site: guideSite(from),
                      team: from.members.map(nameOf).join(', '),
                    })}
              </Typography>
            )}
          </MenuItem>
        ))}
        {!choices.length && (
          <Typography component="li" sx={{ ...type.label, px: 2, pb: 1 }}>
            {t(empty ? 'firstRotations.conditions' : 'firstRotations.none')}
          </Typography>
        )}
      </Menu>
    </>
  )
}
