import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { CardThemed, CodeBlock, ImgIcon } from '@genshin-optimizer/common/ui'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { CharacterName, CharIconSide } from '@genshin-optimizer/gi/ui'
import ContentPasteIcon from '@mui/icons-material/ContentPaste'
import {
  Box,
  Button,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Link,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material'
import { useEffect, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import type { BuildOption } from '../BuildSwitcher'
import {
  activeOption,
  buildKindLabel,
  memberBuildOptions,
} from '../BuildSwitcher'
import gcsimIcon from '../CharacterDisplay/Tabs/TabTheorycraft/gcsim.png'
import { firstExportOption, gcsimBuildOf, gcsimTeamText } from './gcsimConfig'

/**
 * The team's members (or `teamCharIds` alone) as a gcsim config: each on the build it uses, or
 * another of its builds picked here
 */
export function GcsimDialog({
  open,
  onClose,
  teamId,
  teamCharIds,
}: {
  open: boolean
  onClose: () => void
  teamId: string
  teamCharIds?: string[]
}) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      {open && (
        <GcsimContent
          onClose={onClose}
          teamId={teamId}
          teamCharIds={teamCharIds}
        />
      )}
    </Dialog>
  )
}

function GcsimContent({
  onClose,
  teamId,
  teamCharIds,
}: {
  onClose: () => void
  teamId: string
  teamCharIds?: string[]
}) {
  const { t } = useTranslation(['page_team', 'page_character'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const team = useTeam(teamId)
  const builds = useDataManagerValues(database.builds)
  const buildTcs = useDataManagerValues(database.buildTcs)
  const only = teamCharIds?.join(',')
  const members = useMemo(
    () =>
      (team?.loadoutData ?? []).flatMap((datum) => {
        if (!datum || (only && !only.split(',').includes(datum.teamCharId)))
          return []
        const options = memberBuildOptions(database, teamId, datum.teamCharId)
        return options ? [{ datum, options }] : []
      }),
    [database, teamId, team, only, builds, buildTcs]
  )
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  const chosen = members.map(({ datum, options }) => {
    const all = [options.equipped, ...options.saved, ...options.tc]
    const option =
      all.find((o) => o.key === picked[datum.teamCharId]) ??
      firstExportOption(all)
    return {
      datum,
      characterKey: options.characterKey,
      options: all,
      option,
      onDirectStats: activeOption(options).kind === 'directStats',
    }
  })
  const text = gcsimTeamText(
    chosen.flatMap(({ datum, option }) => {
      const build = gcsimBuildOf(database, { ...datum, ...option.datum })
      return build ? [build] : []
    }),
    team?.fightSettings?.startHp
  )
  const label = (option: BuildOption) =>
    option.kind === 'equipped'
      ? buildKindLabel(t, 'equipped')
      : option.name || buildKindLabel(t, option.kind)

  const copy = () =>
    navigator.clipboard
      .writeText(text)
      .then(() => setCopied(true))
      .catch(console.error)

  return (
    <>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <ImgIcon src={gcsimIcon} />
        {t('gcsim.title', 'Export to gcsim')}
      </DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2 }}>
        <Typography variant="body2" color="text.secondary">
          <Trans t={t} i18nKey="gcsim.info">
            Paste these lines into a{' '}
            <Link href="https://gcsim.app/" target="_blank" rel="noreferrer">
              gcsim
            </Link>{' '}
            config. Each member is on the build it uses here; pick another of
            its builds to export that one.
          </Trans>
        </Typography>
        <Box sx={{ display: 'grid', gap: 1.25 }}>
          {chosen.map(
            ({ datum, characterKey, options, option, onDirectStats }) => (
              <Box
                key={datum.teamCharId}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.25,
                  flexWrap: 'wrap',
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    minWidth: 140,
                  }}
                >
                  <CharIconSide characterKey={characterKey} />
                  <CharacterName characterKey={characterKey} gender={gender} />
                </Box>
                <TextField
                  select
                  size="small"
                  value={option.key}
                  onChange={(e) =>
                    setPicked((p) => ({
                      ...p,
                      [datum.teamCharId]: e.target.value,
                    }))
                  }
                  sx={{ flex: '1 1 220px', minWidth: 0 }}
                  helperText={
                    onDirectStats &&
                    t(
                      'gcsim.onDirectStats',
                      'This team uses its Direct stats build: stat totals, no gear to export'
                    )
                  }
                  inputProps={{
                    'aria-label': t('gcsim.buildFor', 'Build to export'),
                  }}
                >
                  {options.map((o) => (
                    <MenuItem
                      key={o.key}
                      value={o.key}
                      disabled={o.kind === 'directStats'}
                    >
                      {label(o)}
                      {o.kind === 'directStats' &&
                        ` · ${t('gcsim.noGear', 'stat totals, no gear to export')}`}
                    </MenuItem>
                  ))}
                </TextField>
              </Box>
            )
          )}
        </Box>
        <CardThemed>
          <CardContent sx={{ px: { xs: 0, sm: 2 } }}>
            <CodeBlock text={text} />
          </CardContent>
        </CardThemed>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('gcsim.close', 'Close')}</Button>
        <Button
          variant="contained"
          color="info"
          onClick={copy}
          disabled={!text}
          startIcon={<ContentPasteIcon />}
        >
          {copied ? t('gcsim.copied', 'Copied') : t('gcsim.copy', 'Copy')}
        </Button>
      </DialogActions>
    </>
  )
}
