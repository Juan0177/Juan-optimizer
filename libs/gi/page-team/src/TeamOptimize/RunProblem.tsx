import type {
  TeamOptPoolCauses,
  TeamOptPoolChange,
  TeamOptPoolReason,
} from '@genshin-optimizer/engine/optimizers/team'
import { withPoolChange } from '@genshin-optimizer/engine/optimizers/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { RunFailure } from '@genshin-optimizer/gi/rotation-search'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { Alert, Box, Button, Typography } from '@mui/material'
import type { MutableRefObject, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  changeName,
  characterName,
  failureAdvice,
  failureTitle,
  withNames,
} from './failureText'
import { RequirementsUnmet, SetRulesUnmet } from './RunUnmet'
import { listOf, SlotsUnfilled, slotName } from './SlotsUnfilled'
import { numSx } from './ui'
import type { SetTeamOpt } from './useTeamOpt'

/** The artifacts a run's settings leave out, by reason */
function LeftOut({
  pool,
  teamOpt,
}: {
  pool: TeamOptPoolCauses
  teamOpt: TeamOpt
}) {
  const { t, i18n } = useTranslation('page_team')
  const { levelLow, levelHigh } = teamOpt
  const reasonName = (reason: TeamOptPoolReason) =>
    ({
      worn: t('teamOpt.problem.byWearer', 'worn by others'),
      level: t('teamOpt.problem.byLevel', 'level'),
      mainStat: t('teamOpt.problem.byMainStat', 'main stat'),
      excluded: t('teamOpt.problem.byExclusion', 'excluded'),
    })[reason]
  const reasons = [
    pool.worn &&
      t('teamOpt.problem.worn', {
        defaultValue: '{{count}} worn by characters outside the team',
        count: pool.worn,
      }),
    pool.level &&
      (levelHigh < 20
        ? t('teamOpt.problem.levels', {
            defaultValue: '{{count}} not at +{{low}} to +{{high}}',
            count: pool.level,
            low: levelLow,
            high: levelHigh,
          })
        : t('teamOpt.problem.level', {
            defaultValue: '{{count}} below +{{level}}',
            count: pool.level,
            level: levelLow,
          })),
    pool.mainStat &&
      t('teamOpt.problem.mainStat', {
        defaultValue: '{{count}} with a main stat not ticked',
        count: pool.mainStat,
      }),
    pool.excluded &&
      t('teamOpt.problem.excluded', {
        defaultValue: '{{count}} excluded',
        count: pool.excluded,
      }),
    pool.several &&
      t('teamOpt.problem.severalFor', {
        defaultValue: '{{count}} for more than one reason ({{reasons}})',
        count: pool.several,
        reasons: (pool.severalFor ?? []).map(reasonName).join(', '),
      }),
  ].filter((reason): reason is string => !!reason)
  if (!reasons.length) return null
  return (
    <Box sx={numSx}>
      {t('teamOpt.problem.leftOut', {
        defaultValue: 'Artifacts left out: {{reasons}}.',
        reasons: listOf(reasons, i18n?.language),
      })}
    </Box>
  )
}

/** What to do where no change of the inventory settings is enough */
function NoWayOut({ pool }: { pool: TeamOptPoolCauses }) {
  const { t, i18n } = useTranslation('page_team')
  const missing = Object.entries(pool.missing ?? {}) as [
    ArtifactSlotKey,
    number,
  ][]
  if (!missing.length) return null
  return (
    <Box>
      {t('teamOpt.problem.missing', {
        defaultValue:
          'With every other character’s artifacts and every level allowed, the team still lacks: {{pieces}}.',
        pieces: listOf(
          missing.map(([slotKey, n]) =>
            n > 1 ? `${slotName(slotKey, t)} ×${n}` : slotName(slotKey, t)
          ),
          i18n?.language
        ),
      })}{' '}
      {pool.mainStat || pool.excluded
        ? t(
            'teamOpt.problem.missingTick',
            'Tick more main stats on the members’ Optimize tabs, use excluded artifacts again, or add artifacts.'
          )
        : t(
            'teamOpt.problem.missingAdd',
            'Add artifacts to your inventory, or keep the builds of members who don’t need new ones.'
          )}
    </Box>
  )
}

const isApplied = (
  teamOpt: TeamOpt,
  { everyone, levelLow }: TeamOptPoolChange
) =>
  (!everyone ||
    (teamOpt.useOtherChars && !teamOpt.excludedLocations?.length)) &&
  (levelLow === undefined || teamOpt.levelLow === levelLow)

/**
 * Why a run or a search has no result, in the player's words: what stopped it, with the figures of
 * their own inventory, and the ways out as buttons that change the setting and go again.
 */
export function RunProblem({
  failure,
  teamData,
  teamOpt,
  setTeamOpt,
  automaticEr,
  allowedSets,
  teamId,
  startedHere,
  onRetry,
  onClose,
}: {
  failure: RunFailure
  teamData: TeamData | undefined
  /** The tab's settings now */
  teamOpt: TeamOpt
  setTeamOpt: SetTeamOpt
  /** The Energy Recharge minimums come from the ER calculator */
  automaticEr: boolean
  /** The 4-piece sets a member may wear, if its set rules leave few */
  allowedSets?: (characterKey: CharacterKey) => ReactNode
  /** The team, to link to its members' Optimize tabs */
  teamId?: string
  /** Set by a run started in this visit: what stopped it is then brought into view */
  startedHere?: MutableRefObject<unknown>
  /** Goes again, with the settings as they are then */
  onRetry?: () => void
  onClose?: () => void
}) {
  // (names that are still loading don't put a spinner in the page's place)
  const { t } = useTranslation(
    ['page_team', 'charNames_gen', 'weaponNames_gen'],
    { useSuspense: false }
  )
  const { gender } = useDBMeta()
  const pool = 'pool' in failure ? failure.pool : undefined
  // (it goes again once the tab has the change)
  const [change, setChange] = useState<TeamOptPoolChange>()
  const again = useRef(onRetry)
  again.current = onRetry
  const isReady = !!change && isApplied(teamOpt, change)
  useEffect(() => {
    if (!isReady) return
    setChange(undefined)
    again.current?.()
  }, [isReady])
  const alert = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!startedHere?.current) return
    startedHere.current = undefined
    alert.current?.scrollIntoView?.({
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
      block: 'center',
    })
  }, [startedHere, failure])
  const isBroken = failure.type === 'broken'
  const advice = failureAdvice(failure, t)
  const button = (text: string, onClick: () => void) => (
    <Button
      key={text}
      size="small"
      variant="outlined"
      color="inherit"
      onClick={onClick}
    >
      {text}
    </Button>
  )
  // (the members whose own settings are the reason: the sets they may wear, a minimum typed in,
  // the main stats ticked)
  const own = (
    failure.type === 'sets'
      ? failure.characterKeys
      : failure.type === 'requirements'
        ? Object.entries(failure.shortfalls).flatMap(([ck, missed]) =>
            missed?.some(
              ({ path }) => !automaticEr || path.at(-1) !== 'enerRech_'
            )
              ? [ck as CharacterKey]
              : []
          )
        : failure.type === 'slots' && pool?.mainStat
          ? Object.entries(failure.slots).flatMap(([ck, empty]) =>
              empty?.some((s) => s.mainStatKeys) ? [ck as CharacterKey] : []
            )
          : []
  ).map((ck) => ({
    ck,
    name: characterName(ck, t, gender),
  }))
  const retry =
    onRetry && button(t('teamOpt.problem.retry', 'Try again'), onRetry)
  return (
    <Alert
      ref={alert}
      severity={isBroken ? 'error' : 'warning'}
      onClose={onClose}
      sx={{ '& .MuiAlert-message': { minWidth: 0, flexGrow: 1 } }}
    >
      <Box sx={{ display: 'grid', gap: 0.75, justifyItems: 'start' }}>
        <Typography sx={{ fontSize: 14, fontWeight: 650 }}>
          {failureTitle(failure, t)}
        </Typography>
        {failure.type === 'slots' && (
          <Box>
            <SlotsUnfilled
              slots={failure.slots}
              crowded={failure.pool?.crowded}
            />
          </Box>
        )}
        {failure.type === 'sets' && (
          <Box>
            <SetRulesUnmet
              characterKeys={failure.characterKeys}
              kept={failure.kept}
              teamData={teamData}
              allowedSets={allowedSets}
            />
          </Box>
        )}
        {failure.type === 'requirements' && (
          <Box>
            <RequirementsUnmet
              shortfalls={failure.shortfalls}
              kept={failure.kept}
              teamData={teamData}
              automaticEr={automaticEr}
            />
          </Box>
        )}
        {failure.type === 'settings' && (
          <Box>{withNames(failure.message, t, gender)}</Box>
        )}
        {advice && <Box>{advice}</Box>}
        {pool && <LeftOut pool={pool} teamOpt={teamOpt} />}
        {pool && !pool.waysOut.length && <NoWayOut pool={pool} />}
        {!!pool?.waysOut.length && onRetry && (
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 1,
              mt: 0.25,
            }}
          >
            <span>{t('teamOpt.problem.againWith', 'Search again with')}</span>
            {pool.waysOut.map((way) =>
              button(changeName(way, t), () => {
                setTeamOpt((o) => withPoolChange(o, way))
                setChange(way)
              })
            )}
          </Box>
        )}
        {!!own.length && teamId && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 0.25 }}>
            {own.map(({ ck, name }) => (
              <Button
                key={ck}
                size="small"
                variant="outlined"
                color="inherit"
                href={`#/teams/${teamId}/${ck}/optimize`}
              >
                {t('teamOpt.problem.openMember', {
                  defaultValue: 'Open {{name}}’s Optimize tab',
                  name,
                })}
              </Button>
            ))}
          </Box>
        )}
        {isBroken && (
          <>
            {failure.why === 'other' && !!failure.detail && (
              <Box
                sx={{
                  color: 'text.secondary',
                  fontSize: 12,
                  overflowWrap: 'anywhere',
                }}
              >
                {failure.detail}
              </Box>
            )}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 0.25 }}>
              {failure.why === 'load'
                ? button(t('teamOpt.problem.reload', 'Reload the page'), () =>
                    window.location.reload()
                  )
                : retry}
              {failure.why === 'other' &&
                button(t('teamOpt.problem.feedback', 'Send feedback'), () =>
                  window.dispatchEvent(new Event('stellar:feedback'))
                )}
            </Box>
          </>
        )}
      </Box>
    </Alert>
  )
}
