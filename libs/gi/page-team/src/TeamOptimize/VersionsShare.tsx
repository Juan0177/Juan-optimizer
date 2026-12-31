import {
  kqmEnergyRequirement,
  kqmMemberConstellation,
  kqmTalentLevel,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { artifactDefIcon, weaponAsset } from '@genshin-optimizer/gi/assets'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { signatureWeapons } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type {
  VersionsCardData,
  VersionsCardTeam,
} from '@genshin-optimizer/gi/share-picture'
import {
  BETA_LABEL,
  cardRotations,
  joinNotes,
  kqmCardFace,
} from '@genshin-optimizer/gi/share-picture'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { currentRelease, VersionsPictureDialog } from '@genshin-optimizer/gi/ui'
import IosShareRoundedIcon from '@mui/icons-material/IosShareRounded'
import { alpha, Box, Button, Tooltip } from '@mui/material'
import type { TFunction } from 'i18next'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatRateFull, localizeDecimal, secondsText } from './format'
import { KqmCardViewPicker, useKqmCardView } from './KqmCardViewPicker'
import { kqmRunNotes } from './kqmRunNotes'
import {
  betaOf,
  ER_NOTE,
  kqmCardDetails,
  kqmMembersStats,
  shareStamp,
} from './kqmTeamCard'
import { shownLength } from './rotationLength'
import {
  kqmRotationId,
  savedTimingOf,
  writtenRotationOf,
} from './rotationStore'
import { savedRunOf } from './savedRun'
import { shownRotation } from './shownRotation'
import { memberName } from './ui'
import type { PictureOrder } from './VersionsPicker'
import { PictureTeams } from './VersionsPicker'
import type { VersionRow } from './versionRows'

/** Teams on the picture at first: more make it too large for some phones */
const USUAL_TEAMS = 12

/** What the picture says of each team, best first, and under them all */
function useSheet(rows: readonly VersionRow[], rootId: string) {
  const { t, i18n } = useTranslation([
    'page_team',
    'charNames_gen',
    'weaponNames_gen',
    'artifactNames_gen',
  ])
  // (juanlab: the figures in the site's language)
  const locale = i18n?.language
  const { gender } = useDBMeta()
  const database = useDatabase()
  // (made when the picture opens, from the runs then)
  // biome-ignore lint/correctness/useExhaustiveDependencies: made when the picture opens
  return useMemo(() => {
    const root = database.teams.get(rootId)
    const charName = (ck: CharacterKey) => memberName(t, ck, gender)
    const keys: string[] = []
    const best = [...rows].sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
    const teams = best.map((row): VersionsCardTeam => {
      const summary = row.summary!
      const time = summary.rotationTime
      // (its own settings: constellations, the ER calculator's field time, its ER targets)
      const teamKqm = database.teams.get(row.id)?.teamOpt?.kqm
      const calc = teamKqm?.energyCalculator
      const names = row.members.map((ck) => ({
        characterKey: ck,
        name: charName(ck),
      }))
      // (a run kept in brief before its ER needed was: its full result's, else the team's target)
      const saved = summary.er
        ? undefined
        : database.teamKqmResults.getRun(row.id)
      const savedEr =
        saved?.savedAt === summary.savedAt
          ? (
              saved.run.result as {
                energyRecharge?: Record<string, { minimum?: number }>
              }
            ).energyRecharge
          : undefined
      return {
        members: row.members.map((ck) => {
          const gear = summary.gear[ck]
          const damage = summary.memberTotals[ck] ?? 0
          keys.push(
            ck,
            ...(gear ? [gear.weapon, ...Object.keys(gear.sets)] : [])
          )
          return {
            ...kqmCardFace(ck, gender),
            name: charName(ck),
            constellation: kqmMemberConstellation(ck, teamKqm),
            ...(gear && signatureWeapons[ck] === gear.weapon
              ? { signature: gear.refinement }
              : {}),
            weapon: {
              name: gear ? t(`weaponNames_gen:${gear.weapon}`) : '–',
              refinement: gear?.refinement ?? 1,
              icon: gear ? weaponAsset(gear.weapon as never, true) : undefined,
            },
            sets: Object.keys(gear?.sets ?? {}).map((key) => ({
              name: t(`artifactNames_gen:${key}`),
              icon: artifactDefIcon(key as never),
            })),
            share: summary.total > 0 ? damage / summary.total : undefined,
            field:
              summary.field?.[ck] !== undefined
                ? secondsText(summary.field[ck].toFixed(1), locale)
                : time !== undefined &&
                    calc?.members[ck]?.fieldTime !== undefined
                  ? secondsText(
                      ((calc.members[ck]!.fieldTime / 100) * time).toFixed(1),
                      locale
                    )
                  : undefined,
            er: `${Math.round(
              summary.er?.[ck] ??
                savedEr?.[ck]?.minimum ??
                kqmEnergyRequirement(teamKqm, ck)
            )}%`,
          }
        }),
        dps: formatRateFull(summary.total, time, locale),
        // juanlab: il danno per rotazione accanto al DPS
        dpr: time
          ? formatRateFull(summary.total, undefined, locale)
          : undefined,
        value: summary.total / (time || 1),
        // (juanlab: in the site's language, "20,0 s"; English as Stellar writes it)
        seconds:
          time !== undefined
            ? `${localizeDecimal(shownLength(time, summary.pace).toFixed(1), locale)} s`
            : undefined,
        rotations: cardRotations(
          shownRotation(
            database.teams.get(row.id)?.rotationDocuments?.kqm,
            names,
            t as unknown as TFunction
          ),
          names,
          t('page_team:teamOpt.kqm.share.rotation', 'Rotation')
        ),
      }
    })
    const entries = best.map((row, i) => ({ row, team: teams[i] }))
    return {
      title: root?.name ?? '',
      entries,
      notes: joinNotes(
        root
          ? kqmRunNotes({
              t: t as unknown as TFunction,
              team: root,
              timing: savedTimingOf(database, kqmRotationId(rootId)),
              charName,
              keys: [...new Set(best.flatMap((row) => row.members))],
            })
          : []
      ),
      beta: betaOf(keys).length ? BETA_LABEL : undefined,
      labels: {
        dps: rows.some((r) => r.summary?.rotationTime) ? 'DPS' : 'DPR',
        share: t('page_team:teamOpt.versions.cellShare', 'Share'),
        field: t('page_team:teamOpt.kqm.share.colField', 'Field'),
        er: t('page_team:teamOpt.versions.cellEr', 'ER req'),
        stamp: shareStamp(locale),
        dpr: 'DPR', // juanlab
      },
    }
  }, [])
}

/**
 * "Share" in the variants panel: the original and its variants with a current run, as one picture
 * to post (best first; each team's members, weapons, sets, damage and rotation)
 */
export function VersionsShare({
  rows,
  rootId,
}: {
  rows: readonly VersionRow[]
  rootId: string
}) {
  const { t } = useTranslation('page_team')
  const [open, setOpen] = useState(false)
  const shown = rows.filter((r) => r.fresh && r.summary)
  return (
    <>
      <Tooltip
        describeChild
        title={
          shown.length < 2
            ? t('teamOpt.versions.shareNeeds', 'Run at least two of them first')
            : ''
        }
      >
        <Box
          component="span"
          sx={{ display: 'inline-flex', flex: { xs: '1 1 auto', sm: 'none' } }}
        >
          <Button
            variant="outlined"
            startIcon={
              <IosShareRoundedIcon sx={{ fontSize: '18px !important' }} />
            }
            disabled={shown.length < 2}
            onClick={() => setOpen(true)}
            sx={{
              minHeight: { xs: 40, sm: 34 },
              py: 0,
              px: 1.5,
              flex: 1,
              borderRadius: 999,
              fontWeight: 650,
              color: giTokens.goldLight,
              borderColor: alpha(giTokens.gold, 0.5),
              bgcolor: alpha(giTokens.gold, 0.1),
              '&:hover': {
                borderColor: giTokens.gold,
                bgcolor: alpha(giTokens.gold, 0.18),
              },
            }}
          >
            {t('teamOpt.kqm.share.button', 'Share')}
          </Button>
        </Box>
      </Tooltip>
      {open && (
        <VersionsPicture
          rows={shown}
          leftOut={rows.length - shown.length}
          rootId={rootId}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

function VersionsPicture({
  rows,
  leftOut,
  rootId,
  onClose,
}: {
  /** Those with a current run */
  rows: readonly VersionRow[]
  /** How many have none */
  leftOut: number
  rootId: string
  onClose: () => void
}) {
  const { t, i18n } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const database = useDatabase()
  const sheet = useSheet(rows, rootId)
  // juanlab: l'immagine normale o Dettagliata; le statistiche fuori combattimento di ogni membro
  // dalla run salvata di ogni squadra (la stessa che mostra la sua riga), ai talenti KQM
  // dell'originale; calcolate una volta per apertura e vista
  const locale = i18n?.language
  const [view, setView] = useKqmCardView()
  // biome-ignore lint/correctness/useExhaustiveDependencies: dalle run di quando si apre l'immagine
  const stats = useMemo(() => {
    if (view !== 'detailed') return undefined
    const talent = kqmTalentLevel(database.teams.get(rootId)?.teamOpt?.kqm)
    return new Map(
      sheet.entries.map(({ row }) => {
        const saved = database.teamKqmResults.getRun(row.id)
        const result =
          saved && saved.savedAt === row.summary?.savedAt
            ? savedRunOf(saved).result
            : undefined
        return [
          row.id,
          result
            ? kqmMembersStats(
                database,
                row.members.map((key) => ({
                  key,
                  build: result.builds[key],
                  constellation: result.constellations?.[key] ?? 0,
                })),
                talent
              )
            : {},
        ] as const
      })
    )
  }, [sheet, view])
  const { entries } = sheet
  // the teams' order on it: best first, or as arranged
  const [order, setOrder] = useState<PictureOrder>('dps')
  const [arranged, setArranged] = useState(() => entries.map((e) => e.row.id))
  const [left, setLeft] = useState<string[]>(() =>
    entries.slice(USUAL_TEAMS).map((e) => e.row.id)
  )
  const data = useMemo((): VersionsCardData => {
    const { entries, ...rest } = sheet
    const byId = new Map(entries.map((e) => [e.row.id, e]))
    const ids = order === 'custom' ? arranged : entries.map((e) => e.row.id)
    // juanlab: nella vista Dettagliata, il blocco di ogni membro
    const withDetails = ({ row, team }: (typeof entries)[number]) => {
      const own = stats?.get(row.id)
      if (!own) return team
      return {
        ...team,
        members: team.members.map((m, i) => {
          const ms = own[row.members[i]]
          return ms
            ? {
                ...m,
                details: kqmCardDetails(t as unknown as TFunction, ms, locale),
              }
            : m
        }),
      }
    }
    return {
      ...rest,
      ...(stats
        ? { detailsNote: t('page_team:teamOpt.card.erNote', ER_NOTE) }
        : {}),
      teams: ids
        .filter((id) => !left.includes(id))
        .map((id) => withDetails(byId.get(id)!)),
      ranked: order === 'dps',
    }
  }, [sheet, order, arranged, left, stats, t, locale])
  return (
    <VersionsPictureDialog
      use="picture-variants"
      title={t('teamOpt.versions.teamVariants', 'Team variants')}
      alt={t('teamOpt.versions.shareVariantsAlt', {
        defaultValue: '{{team}} and its variants, compared',
        team: sheet.title,
      })}
      kind="variants"
      teamId={rootId}
      data={data}
      // juanlab: Normale / Dettagliata
      view={<KqmCardViewPicker value={view} onChange={setView} />}
      fileSuffix={view === 'detailed' ? '-detailed' : ''}
      watermark={(named) => ({
        app: 'Juan-optimizer',
        version: currentRelease.version,
        generatedAt: new Date().toISOString(),
        site: globalThis.location?.host,
        picture: 'versions',
        view, // juanlab
        gender,
        settings: database.teams.get(rootId)?.teamOpt?.kqm && {
          ...database.teams.get(rootId)!.teamOpt!.kqm!,
          attacks: undefined,
        },
        teams: rows
          .filter((r) => !left.includes(r.id))
          .map((r) => ({
            id: r.id,
            name: named ? database.teams.get(r.id)?.name : undefined,
            members: r.members,
            rotation: writtenRotationOf(database, kqmRotationId(r.id)),
            summary: r.summary,
          })),
      })}
      onClose={onClose}
    >
      <PictureTeams
        rows={entries.map((e) => e.row)}
        leftOut={leftOut}
        rootId={rootId}
        order={order}
        arranged={arranged}
        left={left}
        onOrder={setOrder}
        onArrange={setArranged}
        onLeave={setLeft}
      />
    </VersionsPictureDialog>
  )
}
