import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { Team } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded'
import { Box, Link, Typography } from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildAtLevels, type LevelsOf, levelsChoice } from './buildLevels'
import { formatDamage, formatGain } from './format'
import { LevelsPair } from './LevelsPair'
import { MemberAvatar } from './MemberAvatar'
import { insetSx, memberName, numSx, Segmented, type } from './ui'

/**
 * Above the rotation, for a team that came from elsewhere: its source's DPS to compare with, and
 * whose levels its builds are played at (the ones they came with, or the characters'), for all of
 * them or one by one. The levels show for builds made here too, once their character has moved on.
 */
export function ImportStrip({
  members,
  source,
  dps,
  disabled = false,
}: {
  members: readonly TeamOptMember[]
  source: Team['importedFrom']
  /** The DPS the page shows for the team */
  dps: number | undefined
  disabled?: boolean
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  useDataManagerValues(database.buildTcs)
  useDataManagerValues(database.chars)
  const [unmatched, setUnmatched] = useState<CharacterKey[]>([])

  const choices = members.flatMap(({ characterKey, isTc, loadoutDatum }) => {
    if (!isTc) return []
    const { buildTcId } = loadoutDatum
    const build = database.buildTcs.get(buildTcId)
    const character = database.chars.get(characterKey)
    // (a character the player does not have has no levels of its own)
    const isMissing =
      source?.added?.includes(characterKey) &&
      !Object.values(character?.equippedArtifacts ?? {}).some(Boolean)
    const choice = isMissing ? undefined : levelsChoice(build, character)
    return build && choice ? [{ characterKey, buildTcId, build, choice }] : []
  })
  if (!source?.referenceDps && !choices.length) return null

  const playAt = (at: LevelsOf, only?: CharacterKey) =>
    setUnmatched(
      choices.flatMap(({ characterKey, buildTcId, build, choice }) => {
        if (choice.at === at || (only && characterKey !== only)) return []
        const next = buildAtLevels(database, build, at)
        if (!next) return [characterKey]
        database.buildTcs.set(buildTcId, next)
        return []
      })
    )
  const [first, ...others] = choices.map(({ choice }) => choice.at)
  const names = {
    build: choices.every(({ build }) => build.origin === 'import')
      ? t('levels.imported', 'Imported')
      : t('levels.builds', 'Build’s'),
    character: t('levels.mine', 'Mine'),
  }
  const label = t('levels.of', 'Levels')
  const rows = choices.map(({ characterKey, choice }) => (
    <Box
      key={characterKey}
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 1,
        rowGap: 0.5,
        minWidth: 0,
        width: { xs: '100%', sm: 'auto' },
      }}
    >
      <MemberAvatar characterKey={characterKey} size={26} />
      <Typography
        noWrap
        sx={{
          fontSize: 13,
          fontWeight: 600,
          minWidth: 0,
          mr: { xs: 'auto', sm: 0.25 },
        }}
      >
        <CharacterName characterKey={characterKey} gender={gender} />
      </Typography>
      <LevelsPair
        choice={choice}
        label={memberName(t, characterKey, gender)}
        names={names}
        hideNames={choices.length > 1}
        disabled={disabled}
        onChange={(at) => playAt(at, characterKey)}
      />
      {unmatched.includes(characterKey) && (
        <Typography
          role="status"
          variant="caption"
          sx={{ color: 'warning.main' }}
        >
          {t(
            'levels.unmatched',
            'The entered stats don’t fit these levels: enter them again'
          )}
        </Typography>
      )}
    </Box>
  ))
  return (
    <Box sx={{ ...insetSx, px: 1.5, py: 1, display: 'grid', rowGap: 1 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          columnGap: 3,
          rowGap: 1,
          minHeight: 32,
        }}
      >
        {!!source?.referenceDps && <Reference source={source} dps={dps} />}
        {!!choices.length && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              columnGap: 1.25,
              rowGap: 0.75,
              width: { xs: '100%', sm: 'auto' },
            }}
          >
            <Box
              sx={{
                ...type.label,
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
              }}
            >
              {label}
              <InfoTooltipInline
                title={t(
                  'levels.ofInfo',
                  'The level, constellation and talents each build is played at: the ones it came with, or your own character’s.'
                )}
              />
            </Box>
            {choices.length > 1 ? (
              <Segmented
                size="small"
                aria-label={label}
                value={others.every((at) => at === first) ? first : undefined}
                onChange={(at) => playAt(at)}
                options={(['build', 'character'] as const).map((side) => ({
                  value: side,
                  label: names[side],
                  disabled,
                }))}
              />
            ) : (
              rows
            )}
          </Box>
        )}
      </Box>
      {choices.length > 1 && (
        <Box
          sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 3, rowGap: 1 }}
        >
          {rows}
        </Box>
      )}
    </Box>
  )
}

/** The source's own figures, and how far the team here is from them */
function Reference({
  source,
  dps,
}: {
  source: NonNullable<Team['importedFrom']>
  dps: number | undefined
}) {
  const { t } = useTranslation('page_team')
  const {
    name,
    url,
    referenceDps = 0,
    referenceDamage,
    referenceRotationSeconds,
    referenceNote,
  } = source
  const title = name
    ? t('teamLink.referenceOf', '{{source}} reference', { source: name })
    : t('teamLink.referenceUnnamed', 'Source reference')
  const facts = [
    referenceDamage &&
      `${formatDamage(referenceDamage)} ${t('teamOpt.header.dmgShort', 'DMG')}`,
    referenceRotationSeconds &&
      `${referenceRotationSeconds.toLocaleString(undefined, { maximumFractionDigits: 2 })} s`,
  ].filter(Boolean)
  const gain = dps ? dps / referenceDps - 1 : undefined
  return (
    <Box
      sx={{
        ...type.label,
        ...numSx,
        display: 'flex',
        alignItems: 'baseline',
        flexWrap: 'wrap',
        columnGap: 1.25,
        rowGap: 0.25,
        minWidth: 0,
      }}
    >
      {url ? (
        <Link
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          color="inherit"
          underline="hover"
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.375 }}
        >
          {title}
          <OpenInNewRoundedIcon sx={{ fontSize: 13, opacity: 0.7 }} />
        </Link>
      ) : (
        <span>{title}</span>
      )}
      <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
        <Box
          component="span"
          sx={{ fontSize: 15.5, fontWeight: 650, color: 'text.primary' }}
        >
          {Math.round(referenceDps).toLocaleString()}
        </Box>{' '}
        {t('teamOpt.result.dpsUnit', 'DPS')}
      </Box>
      {!!facts.length && (
        <Box
          component="span"
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.625 }}
        >
          {facts.join(' · ')}
          {referenceNote && <InfoTooltipInline title={referenceNote} />}
        </Box>
      )}
      {gain !== undefined && Number.isFinite(gain) && (
        <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
          {t('teamLink.here', 'This team')}{' '}
          <Box
            component="span"
            sx={{
              fontWeight: 650,
              color: gain > 0 ? giTokens.signal : 'text.primary',
            }}
          >
            {formatGain(gain)}
          </Box>
        </Box>
      )}
    </Box>
  )
}
