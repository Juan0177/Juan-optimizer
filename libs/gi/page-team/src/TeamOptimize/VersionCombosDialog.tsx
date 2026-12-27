import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import { Box, Button, Typography } from '@mui/material'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ComboEdit } from './ComboList'
import { ComboList, comboRotation } from './ComboList'
import { ComboPoolGrid } from './ComboPoolGrid'
import type { ComboRotationPreview, VersionCombo } from './kqmVersionCombos'
import {
  comboAutoRotation,
  comboMainMember,
  existingFamilyComboKeys,
  familyPartHints,
  versionCombos,
} from './kqmVersionCombos'
import type { VersionJob } from './kqmVersionQueue'
import { searchesSeconds } from './kqmVersionQueue'
import { createVersion, versionName } from './kqmVersions'
import { likelyMain } from './likelyMain'
import { memberNamesOf } from './memberNames'
import { ProgressBeam } from './motion'
import { kqmRotationId, writtenRotationOf } from './rotationStore'
import { Setting, TimeLimitSetting } from './SearchSettings'
import { insetSx, numSx, Segmented, tokens, type } from './ui'
import { useComboPool } from './useComboPool'
import { VersionDialog, VersionDialogFoot } from './VersionDialog'
import { useVersionSearchInfo } from './VersionSearchPopover'
import { aboutTime } from './VersionSearchStatus'
import { SEARCH_SECONDS, useSearchSeconds } from './versionSearchTime'

/** Teams made before the page is drawn again */
const BATCH = 3

/**
 * Makes many variants at once: every team up to 8 characters can make, at each of the
 * constellations and with each of the signature weapons ticked. Their rotations are looked for, or
 * come from this team's.
 */
export function VersionCombosDialog({
  teamId,
  onClose,
  onCreated,
}: {
  teamId: string
  onClose: () => void
  /** Those made, with what is to be done for each */
  onCreated: (jobs: VersionJob[]) => void
}) {
  const { t, i18n } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const database = useDatabase()
  const names = useMemo(() => ({ i18n, gender }), [i18n, gender])
  const rootKqm = database.teams.get(teamId)?.teamOpt?.kqm
  const { rootMembers, mainDps, familyHints, existing } = useMemo(
    () => ({
      rootMembers: teamOptMembers(database, teamId).map((m) => m.characterKey),
      mainDps: comboMainMember(database, teamId, names),
      familyHints: familyPartHints(database, teamId, names),
      existing: existingFamilyComboKeys(database, teamId),
    }),
    [database, teamId, names]
  )
  const pool = useComboPool({ rootMembers, rootKqm, mainDps, familyHints })
  const { investments, usualCons, steps, parts } = pool
  const { combos, total, inFamily } = useMemo(
    () =>
      versionCombos({
        pool: pool.pool,
        locked: pool.locked,
        rootMembers,
        mainDps,
        investments,
        usualCons,
        existing,
      }),
    [
      pool.pool,
      pool.locked,
      rootMembers,
      mainDps,
      investments,
      usualCons,
      existing,
    ]
  )
  const hasSwaps = combos.some((c) => c.swaps.length)

  // (other members need another rotation; at other constellations the team's own, if any, goes on)
  const [mode, setMode] = useState<'auto' | 'own'>()
  const [hasOwn] = useState(
    () => !!writtenRotationOf(database, kqmRotationId(teamId)).text.trim()
  )
  const isAuto = !hasOwn || (mode ?? (hasSwaps ? 'auto' : 'own')) === 'auto'
  const [seconds, setSeconds] = useSearchSeconds()
  const info = useVersionSearchInfo()

  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set())
  const [edits, setEdits] = useState<Record<string, ComboEdit>>({})
  const [mains, setMains] = useState<Record<string, CharacterKey>>({})
  const [showRotations, setShowRotations] = useState(false)
  const [showInTeams, setShowInTeams] = useState(false)
  const [done, setDone] = useState<number>()
  const busy = done !== undefined
  const ticked = combos.filter((c) => !unticked.has(c.key))

  const onToggle = useCallback(
    (key: string) =>
      setUnticked((now) => {
        const next = new Set(now)
        if (!next.delete(key)) next.add(key)
        return next
      }),
    []
  )
  const onEdit = useCallback(
    (key: string, edit?: ComboEdit) =>
      setEdits(({ [key]: _, ...rest }) =>
        edit ? { ...rest, [key]: edit } : rest
      ),
    []
  )
  const onMain = useCallback(
    (setKey: string, main: CharacterKey) =>
      setMains((now) => ({ ...now, [setKey]: main })),
    []
  )
  /** A team's rotation as it comes from the original's or a template: the same at any investment */
  const autoOf = useMemo(() => {
    const made = new Map<string, ComboRotationPreview>()
    return ({ setKey, swaps }: VersionCombo) => {
      const known = made.get(setKey)
      if (known) return known
      const auto = comboAutoRotation(
        database,
        teamId,
        rootMembers,
        swaps,
        names,
        {
          partOverrides: steps,
          userEditedParts: new Set(Object.keys(parts) as CharacterKey[]),
          mainDps,
        }
      )
      made.set(setKey, auto)
      return auto
    }
  }, [database, teamId, rootMembers, names, steps, parts, mainDps])
  const mainOf = (combo: VersionCombo) =>
    mains[combo.setKey] ??
    (mainDps && combo.members.includes(mainDps)
      ? mainDps
      : likelyMain(
          autoOf(combo).text,
          memberNamesOf(
            combo.members.map((characterKey) => ({ characterKey })),
            i18n,
            gender
          )
        ))

  const create = () => {
    const jobs: VersionJob[] = []
    const make = (combo: VersionCombo) => {
      const { text, opener } = comboRotation(autoOf(combo), edits[combo.key])
      const id = createVersion(
        database,
        teamId,
        combo.swaps,
        names,
        { text, opener },
        combo.cons,
        versionName(combo.members, combo.cons, names, combo.sig),
        undefined,
        combo.sig,
        showInTeams
      )
      if (id)
        jobs.push({
          id,
          search: isAuto ? { main: mainOf(combo), seconds } : undefined,
        })
    }
    const next = (at: number) => {
      setDone(at)
      setTimeout(() => {
        for (const combo of ticked.slice(at, at + BATCH)) make(combo)
        if (at + BATCH < ticked.length) return next(at + BATCH)
        setDone(undefined)
        if (jobs.length) onCreated(jobs)
        onClose()
      }, 20)
    }
    next(0)
  }

  const title = t('teamOpt.versions.combosTitle', 'Combinations')
  const smallButtonSx = {
    minHeight: 28,
    minWidth: 0,
    px: 1.25,
    fontSize: 12.5,
    color: 'text.secondary',
  } as const
  return (
    <VersionDialog
      title={title}
      label={title}
      maxWidth="md"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          {busy && (
            <Box sx={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
              <ProgressBeam
                value={done / Math.max(1, ticked.length)}
                color={tokens.gold}
              />
            </Box>
          )}
          <VersionDialogFoot
            showInTeams={showInTeams}
            onShowInTeams={setShowInTeams}
            note={
              isAuto && ticked.length
                ? aboutTime(t, searchesSeconds(ticked.length, seconds))
                : undefined
            }
            busy={busy}
            disabled={!ticked.length}
            isSearch={isAuto}
            onCancel={onClose}
            onGo={create}
          >
            {busy
              ? t('teamOpt.versions.creatingBatch', {
                  defaultValue: 'Creating {{done}} / {{total}}',
                  done,
                  total: ticked.length,
                })
              : isAuto
                ? ticked.length
                  ? t('teamOpt.versions.createSearchBatch', {
                      defaultValue: 'Create and search {{count}}',
                      count: ticked.length,
                    })
                  : t('teamOpt.versions.createSearch', 'Create and search')
                : ticked.length
                  ? t('teamOpt.versions.createBatch', {
                      defaultValue: 'Create and run {{count}}',
                      count: ticked.length,
                    })
                  : t('teamOpt.versions.create', 'Create and run')}
          </VersionDialogFoot>
        </>
      }
    >
      <ComboPoolGrid
        pool={pool}
        rootMembers={rootMembers}
        mainDps={mainDps}
        isAuto={isAuto}
        familyHints={familyHints}
        disabled={busy}
      />
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            sm: 'repeat(2, minmax(0, 1fr))',
          },
          columnGap: 2.5,
          rowGap: 1.5,
        }}
      >
        <Setting label={t('teamOpt.versions.rotationsOf', 'Rotations')}>
          <Segmented
            size="small"
            fullWidth
            value={isAuto ? 'auto' : 'own'}
            onChange={setMode}
            aria-label={t('teamOpt.versions.rotationsOf', 'Rotations')}
            options={[
              {
                value: 'auto',
                tip: info,
                disabled: busy,
                label: (
                  <Box
                    component="span"
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.625,
                    }}
                  >
                    <AutoFixHighIcon sx={{ fontSize: 15 }} />
                    {t('teamOpt.versions.findAuto', 'Find automatically')}
                  </Box>
                ),
              },
              {
                value: 'own',
                disabled: busy || !hasOwn,
                label: t('teamOpt.versions.fromThisTeam', 'From this team’s'),
              },
            ]}
          />
        </Setting>
        {isAuto && (
          <TimeLimitSetting
            label={t('teamOpt.versions.timePerTeam', 'Time limit per team')}
            budget={seconds}
            budgets={SEARCH_SECONDS}
            onBudget={setSeconds}
            disabled={busy}
          />
        )}
      </Box>
      <Box>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 1,
            mb: 1,
            minHeight: 28,
          }}
        >
          <Typography sx={{ ...type.title, ...numSx, fontSize: 14 }}>
            {combos.length
              ? t('teamOpt.versions.newVariants', {
                  defaultValue: 'New variants ({{selected}} of {{total}})',
                  selected: ticked.length,
                  total: combos.length,
                })
              : t('teamOpt.versions.newVariantsTitle', 'New variants')}
          </Typography>
          {(inFamily > 0 || total > combos.length) && (
            <Typography sx={{ ...type.label, ...numSx }}>
              {total > combos.length
                ? t('teamOpt.versions.firstOf', {
                    defaultValue: 'the first of {{total}}',
                    total: total.toLocaleString(),
                  })
                : t('teamOpt.versions.alreadyExist', {
                    defaultValue_one: '{{count}} already exists',
                    defaultValue_other: '{{count}} already exist',
                    count: inFamily,
                  })}
            </Typography>
          )}
          {combos.length > 0 && (
            <Box sx={{ ml: 'auto', display: 'flex', gap: 0.75 }}>
              {!isAuto && (
                <Button
                  size="small"
                  color="inherit"
                  aria-pressed={showRotations}
                  onClick={() => setShowRotations((now) => !now)}
                  sx={smallButtonSx}
                >
                  {showRotations
                    ? t('teamOpt.versions.hideRotations2', 'Hide rotations')
                    : t('teamOpt.versions.showRotations2', 'Show rotations')}
                </Button>
              )}
              {combos.length > 1 && (
                <Button
                  size="small"
                  color="inherit"
                  disabled={busy}
                  onClick={() =>
                    setUnticked(
                      ticked.length === combos.length
                        ? new Set(combos.map((c) => c.key))
                        : new Set()
                    )
                  }
                  sx={smallButtonSx}
                >
                  {ticked.length === combos.length
                    ? t('teamOpt.versions.deselectAll', 'Deselect all')
                    : t('teamOpt.versions.selectAll', 'Select all')}
                </Button>
              )}
            </Box>
          )}
        </Box>
        {combos.length ? (
          <ComboList
            combos={combos}
            isOn={(key) => !unticked.has(key)}
            rootMembers={rootMembers}
            rootKqm={rootKqm}
            autoOf={isAuto ? undefined : autoOf}
            edits={edits}
            // (only where it isn't the original's main DPS)
            mainOf={(combo) =>
              isAuto && !(mainDps && combo.members.includes(mainDps))
                ? mainOf(combo)
                : undefined
            }
            showRotation={showRotations}
            disabled={busy}
            onToggle={onToggle}
            onEdit={onEdit}
            onMain={onMain}
          />
        ) : (
          <Box sx={{ ...insetSx, px: 2, py: 2.25 }}>
            <Typography sx={type.label}>
              {pool.pool.length < rootMembers.length
                ? t(
                    'teamOpt.versions.needMoreChars',
                    'Add characters so the pool has at least {{count}} members.',
                    { count: rootMembers.length }
                  )
                : t(
                    'teamOpt.versions.addToCombine',
                    'Add a character, or tick another constellation or signature weapon.'
                  )}
            </Typography>
          </Box>
        )}
      </Box>
    </VersionDialog>
  )
}
