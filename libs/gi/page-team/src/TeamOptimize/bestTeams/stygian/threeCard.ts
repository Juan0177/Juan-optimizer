// juanlab: three teams for Stygian Onslaught, the picture's content from the results and what they were made with
import { stygianBossIcons } from '@genshin-optimizer/gi/assets'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { BETA_LABEL } from '@genshin-optimizer/gi/share-picture'
import type { ThreeTeamsCardData } from '@genshin-optimizer/gi/ui'
import { stygianBossTitle } from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'
import { kqmStandardName } from '../../KqmStandard'
import { betaOf, shareStamp } from '../../kqmTeamCard'
import {
  cardConsidered,
  cardMembers,
  constellationFilter,
  modeFilters,
} from '../cardParts'
import { characterName } from '../characterName'
import { isMine } from '../memberSource'
import { rollChoiceStandard } from '../rollChoice'
import { lostBursts, skippedMembers } from '../uncharged'
import { difficultyName } from './difficultyName'
import { hpOverDps } from './season'
import { overBy, timeText, totalText } from './timeText'
import type { ThreeOutcome, ThreeUsed } from './types'
import { NO_TEAM } from './useThreeTeams'

export function threeCardData({
  t,
  language,
  database,
  gender,
  outcome,
  used,
  changed,
}: {
  /** juanlab, charNames_gen, page_team, stygian */
  t: TFunction
  language: string
  database: ArtCharDatabase
  gender: GenderKey
  outcome: ThreeOutcome
  used: ThreeUsed
  /** The data is no longer that of the results: the real builds' gear is not known */
  changed: boolean
}): ThreeTeamsCardData {
  const { mains, pool, roll, mode, weapons } = used
  const rows = outcome.rows.map(({ boss, row, seconds, settled }) => {
    const { name, stage } = stygianBossTitle(t, boss.id)
    const shown = {
      boss: { name, stage, icon: stygianBossIcons[boss.id] },
      ...(hpOverDps(boss.id) && { signal: t('bestTeams.stygian.hpOverDps') }),
    }
    if (!row)
      return {
        card: {
          ...shown,
          late: false,
          note: t('bestTeams.stygian.card.noTeam'),
          members: [],
        },
        keys: [],
      }
    const { members, keys } = cardMembers({
      t,
      database,
      gender,
      openTeamId: NO_TEAM,
      row,
      changed,
    })
    const time = timeText(seconds)
    const over = overBy(seconds ?? 0)
    return {
      card: {
        ...shown,
        time,
        verdict:
          time === '—'
            ? undefined
            : over
              ? t('bestTeams.stygian.over', { n: over })
              : t('bestTeams.stygian.within'),
        late: over > 0,
        note: [
          t(settled ? 'bestTeams.stygian.full' : 'bestTeams.stygian.estimate'),
          t(
            row.rotation.kind === 'adapted'
              ? 'bestTeams.adapted'
              : 'bestTeams.readyRotation'
          ),
        ].join(' · '),
        ...(row.skipped && {
          skipped: t('bestTeams.card.skipped', {
            names: skippedMembers(row)
              .map((k) => characterName(t, k, gender))
              .join(', '),
          }),
        }),
        warning: lostBursts(row).length
          ? t('bestTeams.card.erShort', {
              names: lostBursts(row)
                .map((k) => characterName(t, k, gender))
                .join(', '),
            })
          : undefined,
        members,
      },
      keys,
    }
  })
  const teams = outcome.rows.flatMap((r) => r.row ?? [])
  const characters = [...new Set([...mains, ...pool])]
  const considered = cardConsidered(characters, {
    gender,
    rows: teams,
    playedAt: used.playedAt,
    constellations: used.constellations,
  })
  const total = totalText(
    outcome.rows.map((r) => (r.row ? r.seconds : undefined))
  )
  const beta = betaOf([...characters, ...rows.flatMap((r) => r.keys)])
  return {
    title: t('bestTeams.stygian.link'),
    subtitle: [
      difficultyName(t, outcome.difficulty),
      t('bestTeams.stygian.covered', {
        n: teams.length,
        of: outcome.rows.length,
      }),
      t('bestTeams.stygian.notGuaranteed'),
    ].join(' · '),
    ...(total !== '—' && {
      total: { label: t('bestTeams.stygian.total'), time: total },
    }),
    rows: rows.map((r) => r.card),
    filters: [
      {
        label: t('bestTeams.onField'),
        value: mains.map((k) => characterName(t, k, gender)).join(', '),
      },
      ...modeFilters(t, mode, weapons),
      // (no TC build is made of rolls there)
      ...(isMine(mode)
        ? []
        : [
            {
              label: t('bestTeams.tcRolls'),
              value:
                roll.kind === 'main'
                  ? t('bestTeams.stygian.likeMain')
                  : kqmStandardName(t, rollChoiceStandard(roll, undefined)!),
            },
          ]),
      constellationFilter(t, considered),
      { label: t('bestTeams.card.tried'), value: `${outcome.tried}` },
    ],
    considered,
    beta: beta.length ? BETA_LABEL : undefined,
    labels: {
      filters: t('bestTeams.card.filters'),
      considered: t('bestTeams.card.considered', { n: considered.length }),
      shown: t('bestTeams.stygian.card.shown'),
      chosen: t('bestTeams.card.chosen'),
      locked: '',
      siteName: shareStamp(language),
    },
  }
}
