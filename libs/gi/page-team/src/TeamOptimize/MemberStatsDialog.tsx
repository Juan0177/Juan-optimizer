import { arrowKey } from '@genshin-optimizer/common/ui'
import { clamp, getUnitStr } from '@genshin-optimizer/common/util'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { memberCharacter } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { KeyMap } from '@genshin-optimizer/gi/keymap'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import {
  ArtifactCardPico,
  ArtifactSetName,
  BENTO_EASE,
  CharacterName,
  MemberArt,
  statName,
  TILE,
  WeaponName,
} from '@genshin-optimizer/gi/ui'
import {
  artFigureText,
  getMainStatDisplayStr,
} from '@genshin-optimizer/gi/util'
import CloseIcon from '@mui/icons-material/Close'
import {
  alpha,
  Box,
  ButtonBase,
  Dialog,
  IconButton,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import type { ReactNode } from 'react'
import { memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MemberGear } from './attackGroups'
import type { TeamBuff } from './buffs'
import { formatRateShort, formatShare, mainStatCaption } from './format'
import { MemberAvatar } from './MemberAvatar'
import {
  ConsBadge,
  erPillSx,
  LevelBadge,
  memberLevel,
  TagText,
} from './memberBadges'
import type { ResultDetailsData } from './ResultDetails'
import { MemberDamagePanel, MemberDetails } from './ResultDetails'
import { TcBuildGear } from './TcBuildGear'
import {
  focusSx,
  hairline,
  numSx,
  pieceCaptionSx,
  quickSx,
  Segmented,
  smallLabelSx,
} from './ui'
import { WeaponThumb } from './WeaponThumb'

type Tab = 'stats' | 'damage'
type MemberAt = { level: number; constellation: number }

/**
 * A member's stats and damage with the result, in a modal over the tiles: its art and figures at
 * the top, the team's members to switch between (← → too), then its build with each piece's
 * stats beside its final stats, or its attacks' damage
 */
export function MemberStatsDialog({
  characterKey,
  members,
  onChange,
  onClose,
  result,
  details,
  teamOpt,
  rotationTime,
  compare,
  teamData,
  buffs,
  onField,
  gear,
  buildOf,
  characterOf,
  damage = true,
}: {
  /** Whose stats are shown; none: closed */
  characterKey: CharacterKey | undefined
  /** The members in the tiles' order */
  members: readonly TeamOptMember[]
  onChange: (characterKey: CharacterKey) => void
  onClose: () => void
  result: TeamOptResult
  details: ResultDetailsData | undefined
  teamOpt: TeamOpt
  rotationTime?: number
  compare: boolean
  teamData: TeamData | undefined
  buffs: readonly TeamBuff[]
  onField: CharacterKey | undefined
  gear?: MemberGear
  /** A member's build, as another tab has it (KQM's): instead of the result's pieces */
  buildOf?: (member: TeamOptMember) => ReactNode
  /** The level and constellation its stats are at, where they aren't the member's own (KQM's) */
  characterOf?: (member: TeamOptMember) => MemberAt
  /** Its Damage tab (off: the stats alone, where the attacks' damage is shown elsewhere) */
  damage?: boolean
}) {
  const { t } = useTranslation('page_team')
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('sm'))
  const titleId = useId()
  const [tab, setTab] = useState<Tab>('stats')
  // (kept while it fades out: the modal does not empty as it closes)
  const last = useRef(characterKey)
  if (characterKey) last.current = characterKey
  const shown = characterKey ?? last.current
  const index = members.findIndex((m) => m.characterKey === shown)
  const member = members[index]
  // (another member: its stats slide in from the side it is on)
  const lastIndex = useRef(index)
  const slide = Math.sign(index - lastIndex.current)
  const slideName = slide > 0 ? 'Next' : slide < 0 ? 'Prev' : ''
  useEffect(() => {
    lastIndex.current = index
  }, [index])

  useEffect(() => {
    if (!characterKey || members.length < 2) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      const target = e.target as HTMLElement | null
      if (
        target?.closest('input, textarea, [role="slider"], [role="radiogroup"]')
      )
        return
      const step = arrowKey(e) === 'ArrowRight' ? 1 : -1
      const next = (index + step + members.length) % members.length
      onChange(members[next].characterKey)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [characterKey, index, members, onChange])

  if (!member) return null
  const ck = member.characterKey
  return (
    <Dialog
      open={!!characterKey}
      onClose={onClose}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="md"
      transitionDuration={{ enter: 180, exit: 120 }}
      // (it opens on its stats again: the tab goes back once it has faded out)
      TransitionProps={{ onExited: () => setTab('stats') }}
      PaperProps={{
        sx: {
          '@keyframes memberStatsIn': {
            from: { opacity: 0, transform: 'translateY(12px) scale(.975)' },
            to: { opacity: 1, transform: 'none' },
          },
          animation: `memberStatsIn .26s ${BENTO_EASE}`,
          bgcolor: TILE,
          backgroundImage: 'none',
          borderRadius: '16px',
          outline: `1px solid ${alpha(giTokens.parchment, 0.09)}`,
          boxShadow: '0 40px 80px -24px rgba(0, 0, 0, .85)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          ...(phone && {
            m: 1,
            width: 'calc(100% - 16px)',
            maxHeight: 'calc(100% - 16px)',
          }),
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        },
      }}
    >
      <Header
        member={member}
        result={result}
        details={details}
        rotationTime={rotationTime}
        at={characterOf?.(member)}
        titleId={titleId}
        onClose={onClose}
      />
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 1.5,
          px: { xs: 2, sm: 3 },
          py: 1.25,
          borderBottom: hairline,
        }}
      >
        {members.length > 1 && (
          <Box
            role="tablist"
            aria-label={t('teamOpt.result.statsMembers', 'Members')}
            sx={{ display: 'flex', gap: 0.75 }}
          >
            {members.map((m) => (
              <MemberSwitch
                key={m.characterKey}
                characterKey={m.characterKey}
                selected={m.characterKey === ck}
                onClick={() => onChange(m.characterKey)}
              />
            ))}
          </Box>
        )}
        <Box sx={{ ml: 'auto', display: damage ? undefined : 'none' }}>
          <Segmented<Tab>
            size="small"
            value={tab}
            onChange={setTab}
            aria-label={t('teamOpt.result.statsView', 'Show')}
            options={[
              { value: 'stats', label: t('teamOpt.result.statsTab', 'Stats') },
              {
                value: 'damage',
                label: t('teamOpt.result.damageTab', 'Damage'),
              },
            ]}
          />
        </Box>
      </Box>
      <Box
        sx={{
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          px: { xs: 2, sm: 3 },
          py: { xs: 2, sm: 2.5 },
        }}
      >
        {/* (keyed: a member or tab switched to fades in) */}
        <Box
          key={`${ck}:${tab}`}
          sx={{
            // (one name per direction: keyframes of one name are one global rule)
            [`@keyframes memberStatsBody${slideName}`]: {
              from: {
                opacity: 0,
                transform: slide
                  ? `translateX(${slide * 18}px)`
                  : 'translateY(4px)',
              },
              to: { opacity: 1, transform: 'none' },
            },
            animation: `memberStatsBody${slideName} ${slide ? '.26s' : '.2s'} ${BENTO_EASE}`,
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        >
          {tab === 'stats' || !damage ? (
            <Box
              sx={{
                display: 'grid',
                gap: { xs: 3, md: 4 },
                gridTemplateColumns: {
                  xs: 'minmax(0, 1fr)',
                  md: 'minmax(0, 1.05fr) minmax(0, 1fr)',
                },
                alignItems: 'start',
              }}
            >
              {buildOf ? (
                buildOf(member)
              ) : (
                <Build member={member} result={result} />
              )}
              <MemberDetails
                characterKey={ck}
                details={details}
                compare={compare}
              />
            </Box>
          ) : (
            <MemberDamagePanel
              characterKey={ck}
              details={details}
              result={result}
              teamOpt={teamOpt}
              rotationTime={rotationTime}
              compare={compare}
              teamData={teamData}
              buffs={buffs}
              onField={onField ?? ck}
              gear={gear}
            />
          )}
        </Box>
      </Box>
    </Dialog>
  )
}

/** The modal's top: the member's art, name, level, constellation and ER, its damage and share */
function Header({
  member,
  result,
  details,
  rotationTime,
  at,
  titleId,
  onClose,
}: {
  member: TeamOptMember
  result: TeamOptResult
  details: ResultDetailsData | undefined
  rotationTime?: number
  at?: MemberAt
  titleId: string
  onClose: () => void
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { characterKey, isTc } = member
  const { level, constellation } = at ?? {
    level: memberLevel(database, member)?.level,
    constellation: memberCharacter(database, member)?.constellation,
  }
  const er = details?.after[characterKey]?.find(([k]) => k === 'enerRech_')?.[1]
  const damage = result.after.members[characterKey] ?? 0
  const share = result.after.total > 0 ? damage / result.after.total : 0
  const fade = `linear-gradient(90deg, ${TILE} 0%, ${alpha(TILE, 0.9)} 34%, ${alpha(TILE, 0.2)} 68%, ${alpha(TILE, 0.05)} 100%), linear-gradient(180deg, transparent 55%, ${TILE} 100%)`
  return (
    <Box
      sx={{
        position: 'relative',
        flexShrink: 0,
        minHeight: { xs: 132, sm: 156 },
        containerType: 'inline-size',
        overflow: 'hidden',
      }}
    >
      <MemberArt
        characterKey={characterKey}
        zoom={1.15}
        anchorX={0.74}
        anchorY={0.42}
        sizes="(max-width: 700px) 420px, 1040px"
      />
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: fade,
        }}
      />
      <IconButton
        aria-label={t('teamOpt.result.closeStats', 'Close')}
        onClick={onClose}
        size="small"
        sx={{
          position: 'absolute',
          top: 12,
          right: 12,
          zIndex: 1,
          color: 'text.primary',
          bgcolor: alpha(TILE, 0.6),
          backdropFilter: 'blur(6px)',
          ...quickSx,
          '&:hover': { bgcolor: alpha(TILE, 0.85) },
        }}
      >
        <CloseIcon fontSize="small" />
      </IconButton>
      <Box
        sx={{
          position: 'relative',
          px: { xs: 2, sm: 3 },
          pt: { xs: 2, sm: 2.75 },
          pb: 2,
          maxWidth: '62%',
          '@container (max-width: 480px)': { maxWidth: '78%' },
        }}
      >
        <Typography component="span" sx={smallLabelSx}>
          {t('teamOpt.result.statsTitle', 'Stats')}
        </Typography>
        <Typography
          id={titleId}
          component="h2"
          noWrap
          sx={{
            mt: 0.5,
            fontSize: { xs: 22, sm: 26 },
            fontWeight: 700,
            letterSpacing: '-0.02em',
            lineHeight: 1.15,
          }}
        >
          <CharacterName characterKey={characterKey} gender={gender} />
        </Typography>
        <Box
          sx={{
            mt: 0.75,
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 0.625,
          }}
        >
          {level !== undefined && (
            <LevelBadge
              level={level}
              prefix={t('teamOpt.result.levelShort', 'Lv.')}
            />
          )}
          {constellation !== undefined && <ConsBadge value={constellation} />}
          {er && (
            <Box component="span" sx={(theme) => erPillSx(theme, 'met')}>
              <StatIcon statKey="enerRech_" />
              ER {(er.value * 100).toFixed(1)}%
            </Box>
          )}
          {isTc && <TagText>{t('teamOpt.result.tcShort', 'TC')}</TagText>}
        </Box>
        <Box
          sx={{
            mt: 1.25,
            display: 'flex',
            alignItems: 'baseline',
            gap: 0.75,
            ...numSx,
          }}
        >
          <Typography
            component="span"
            sx={{
              fontSize: { xs: 26, sm: 30 },
              fontWeight: 700,
              letterSpacing: '-0.03em',
              lineHeight: 1,
            }}
          >
            {formatRateShort(damage, rotationTime)}
          </Typography>
          <Typography
            component="span"
            sx={{ fontSize: 12.5, fontWeight: 600, color: 'text.secondary' }}
          >
            {rotationTime
              ? t('teamOpt.result.dpsUnit', 'DPS')
              : t('teamOpt.result.own', 'own damage')}{' '}
            · {formatShare(share)}
          </Typography>
        </Box>
      </Box>
    </Box>
  )
}

/** A member to switch the modal to: its avatar, ringed when shown */
function MemberSwitch({
  characterKey,
  selected,
  onClick,
}: {
  characterKey: CharacterKey
  selected: boolean
  onClick: () => void
}) {
  const { gender } = useDBMeta()
  return (
    <ButtonBase
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      sx={{
        borderRadius: '50%',
        p: '3px',
        boxShadow: `inset 0 0 0 1.5px ${alpha(giTokens.parchment, selected ? 0.75 : 0)}`,
        opacity: selected ? 1 : 0.62,
        transition: `opacity .15s, box-shadow .15s, transform .2s ${BENTO_EASE}`,
        '&:hover': { opacity: 1 },
        '&:active': { transform: 'scale(.94)' },
        ...focusSx,
        '@media (prefers-reduced-motion: reduce)': {
          transition: 'none',
          '&:active': { transform: 'none' },
        },
      }}
    >
      <Box component="span" sx={visuallyHidden}>
        <CharacterName characterKey={characterKey} gender={gender} />
      </Box>
      <MemberAvatar characterKey={characterKey} size={30} />
    </ButtonBase>
  )
}

/** Its build: each piece with its stats, then its weapon and sets (a theorycraft build as it is) */
function Build({
  member,
  result,
}: {
  member: TeamOptMember
  result: TeamOptResult
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { characterKey, isTc, loadoutDatum } = member
  const build = result.builds[characterKey]
  const weaponId = result.weapons?.[characterKey]
  const weapon = weaponId ? database.weapons.get(weaponId) : undefined
  const tcBuild =
    !build && isTc ? database.buildTcs.get(loadoutDatum.buildTcId) : undefined
  const sets = useMemo(() => {
    const count: Partial<Record<ArtifactSetKey, number>> = {}
    for (const id of Object.values(build ?? {})) {
      const setKey = id ? database.arts.get(id)?.setKey : undefined
      if (setKey) count[setKey] = (count[setKey] ?? 0) + 1
    }
    return Object.entries(count)
      .filter(([, n]) => n >= 2)
      .sort(([, a], [, b]) => b - a) as [ArtifactSetKey, number][]
  }, [build, database])
  return (
    <Box
      component="section"
      aria-label={t('teamOpt.result.statsBuild', 'Build')}
      sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}
    >
      {tcBuild ? (
        <TcBuildGear buildTc={tcBuild} />
      ) : (
        build && (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
              gap: 0.75,
            }}
          >
            {allArtifactSlotKeys.map((slotKey) => {
              const id = build[slotKey]
              const artifact = id ? database.arts.get(id) : undefined
              return (
                <Box
                  key={slotKey}
                  sx={{
                    minWidth: 0,
                    borderRadius: 1.5,
                    overflow: 'hidden',
                    border: hairline,
                    bgcolor: alpha(giTokens.parchment, 0.025),
                  }}
                >
                  <ArtifactCardPico
                    artifactObj={artifact}
                    slotKey={slotKey}
                    hideMaxLevel
                    hideMainStat
                  />
                  {artifact && (
                    <Typography noWrap sx={pieceCaptionSx}>
                      {mainStatCaption(artifact.mainStatKey, t)}
                    </Typography>
                  )}
                  {id && <ArtifactStats artifactId={id} />}
                </Box>
              )
            })}
          </Box>
        )
      )}
      {!tcBuild && (weapon || !!sets.length) && (
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: 3,
            rowGap: 1,
          }}
        >
          {weapon && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <WeaponThumb
                weapon={weapon}
                highlight={false}
                size={40}
                showRefinement={false}
              />
              <Box sx={{ minWidth: 0 }}>
                <Typography noWrap sx={{ fontSize: 13.5, fontWeight: 600 }}>
                  <WeaponName weaponKey={weapon.key} />
                </Typography>
                <Typography
                  sx={{ fontSize: 12, color: 'text.secondary', ...numSx }}
                >
                  {t('teamOpt.weapons.levelRef', {
                    defaultValue: 'Lv. {{level}} · R{{refinement}}',
                    level: weapon.level,
                    refinement: weapon.refinement,
                  })}
                </Typography>
              </Box>
            </Box>
          )}
          {!!sets.length && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
              {sets.map(([setKey, n]) => (
                <Typography key={setKey} sx={{ fontSize: 13 }}>
                  <Box component="span" sx={{ fontWeight: 700, mr: 0.75 }}>
                    {n}×
                  </Box>
                  <ArtifactSetName setKey={setKey} />
                </Typography>
              ))}
            </Box>
          )}
        </Box>
      )}
    </Box>
  )
}

/**
 * Under an artifact's icon: its main stat, then its substats (in their roll colors), icons left
 * and values right so the five tiles read as one table. A line's stat is named on hover.
 */
const ArtifactStats = memo(function ArtifactStats({
  artifactId,
}: {
  artifactId: string
}) {
  const database = useDatabase()
  const art = database.arts.get(artifactId)
  if (!art) return null
  const { mainStatKey, rarity, level, substats, unactivatedSubstats } = art
  const mainVariant = KeyMap.getVariant(mainStatKey)
  return (
    <Box
      sx={{
        // (sized to the tile: narrow on a phone)
        containerType: 'inline-size',
        px: 0.625,
        pt: 0.75,
        pb: 0.875,
        display: 'flex',
        flexDirection: 'column',
        gap: '3px',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <StatLine
        statKey={mainStatKey}
        value={getMainStatDisplayStr(mainStatKey, rarity, level)}
        color={mainVariant ? `${mainVariant}.main` : 'text.primary'}
        main
      />
      <Box sx={{ height: '1px', bgcolor: 'divider', my: '2px' }} />
      {substats.map(
        ({ key, value, rolls }) =>
          !!(key && value) && (
            <StatLine
              key={key}
              statKey={key}
              value={`${artFigureText(value, getUnitStr(key))}${getUnitStr(key)}`}
              color={`roll${clamp(rolls.length, 1, 6)}.main`}
            />
          )
      )}
      {unactivatedSubstats?.map(
        ({ key, value }) =>
          !!(key && value) && (
            <StatLine
              key={key}
              statKey={key}
              value={`${artFigureText(value, getUnitStr(key))}${getUnitStr(key)}`}
              color="text.disabled"
            />
          )
      )}
    </Box>
  )
})

/**
 * A stat line of an artifact tile, styled as in the artifact's tooltip: icon and value in the
 * line's color (bold, "+" on substats). A narrow tile gets smaller type. Named in a hover title.
 */
function StatLine({
  statKey,
  value,
  color,
  main = false,
}: {
  statKey: MainStatKey | SubstatKey
  value: string
  color: string
  main?: boolean
}) {
  return (
    <Box
      title={statName(statKey)}
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '4px',
        minWidth: 0,
        color,
        // the tooltip's sizes (16 / 13 px) where the tile has room; smaller to fit a narrow tile
        fontSize: main
          ? 'clamp(10px, calc((100cqi - 4px) / 5), 1rem)'
          : 'clamp(10px, calc((100cqi - 4px) / 5.4), 0.8125rem)',
        fontWeight: 700,
        lineHeight: main ? 1.3 : 1.4,
        whiteSpace: 'nowrap',
        letterSpacing: 0,
        '& svg': { fontSize: '1.1em', flexShrink: 0 },
        '@container (max-width: 56px)': { '& .plus': { display: 'none' } },
      }}
    >
      <StatIcon statKey={statKey} />
      <span>
        {!main && <span className="plus">+</span>}
        {value}
      </span>
    </Box>
  )
}
