// juanlab: find the best teams, the picture's content from the results and what they were made with
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { BETA_LABEL } from '@genshin-optimizer/gi/share-picture'
import type { BestTeamsCardData } from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'
import { formatGain, formatRateFull } from '../format'
import { kqmStandardName } from '../KqmStandard'
import { betaOf, shareStamp } from '../kqmTeamCard'
import {
  cardConsidered,
  cardMembers,
  constellationFilter,
  modeFilters,
} from './cardParts'
import { characterName } from './characterName'
import { isMine } from './memberSource'
import { standardRolls } from './rollChoice'
import type { BestTeamsOutcome } from './search'
import { TOP } from './searchSizes'
import { shownRows } from './shownRows'
import type { SearchUsed } from './useBestTeams'

export function teamsCardData({
  t,
  tPage,
  language,
  database,
  gender,
  openTeamId,
  kqm,
  outcome,
  used,
  changed,
}: {
  /** juanlab, charNames_gen */
  t: TFunction
  /** page_team */
  tPage: TFunction
  language: string
  database: ArtCharDatabase
  gender: GenderKey
  openTeamId: string
  /** Made in KQM Theorycrafting, else in Team optimize */
  kqm: boolean
  outcome: BestTeamsOutcome
  used: SearchUsed
  /** The data is no longer that of the results: the real builds' gear is not known */
  changed: boolean
}): BestTeamsCardData {
  const { main, pool, locked, standard, rollKey, mode, weapons } = used
  const nameOf = (k: CharacterKey) => characterName(t, k, gender)
  const rows = shownRows(outcome.rows).flatMap(({ row, place }) =>
    place ? [row] : []
  )
  const best = rows[0]
  const cards = rows.map((row) =>
    cardMembers({ t, database, gender, openTeamId, row, changed })
  )
  const characters = [main, ...pool.filter((k) => k !== main)]
  const considered = cardConsidered(characters, {
    gender,
    rows,
    playedAt: used.playedAt,
    constellations: used.constellations,
    // (the main is in every team too)
    locked: [main, ...locked],
  })
  const beta = betaOf([...characters, ...cards.flatMap((c) => c.keys)])
  return {
    title: t('bestTeams.card.title', { n: rows.length, name: nameOf(main) }),
    subtitle: [
      t('bestTeams.bestOfTried', { n: outcome.tried }),
      t(kqm ? 'bestTeams.card.kqm' : 'bestTeams.card.optimize'),
    ].join(' · '),
    teams: rows.map((row, i) => {
      const short = !!row.erShort.length
      return {
        dps: formatRateFull(row.dps, undefined, language),
        share: best ? row.dps / best.dps : 1,
        // (as in the list: none against a team that ranks by another rule)
        gap:
          row !== best && best && short === !!best.erShort.length
            ? formatGain(row.dps / best.dps - 1, language)
            : undefined,
        note: short
          ? t('bestTeams.card.erShort', {
              names: row.erShort.map(nameOf).join(', '),
            })
          : t(
              row.rotation.kind === 'adapted'
                ? 'bestTeams.adapted'
                : 'bestTeams.readyRotation'
            ),
        warning: short,
        members: cards[i]!.members,
      }
    }),
    filters: [
      { label: t('bestTeams.onField'), value: nameOf(main) },
      ...modeFilters(t, mode, weapons),
      // (no TC build is made of rolls there)
      ...(isMine(mode)
        ? []
        : [
            {
              label: t('bestTeams.tcRolls'),
              value: rollKey.startsWith('main:')
                ? t('bestTeams.likeMain', { n: standardRolls(standard, 0) })
                : kqmStandardName(tPage, standard),
            },
          ]),
      {
        label: t('bestTeams.lock'),
        value: locked.length
          ? locked.map(nameOf).join(', ')
          : t('bestTeams.card.nobody'),
      },
      constellationFilter(t, considered),
      { label: t('bestTeams.card.tried'), value: `${outcome.tried}` },
    ],
    considered,
    beta: beta.length ? BETA_LABEL : undefined,
    labels: {
      dps: 'DPS',
      filters: t('bestTeams.card.filters'),
      considered: t('bestTeams.card.considered', { n: considered.length }),
      shown: t('bestTeams.card.shown', { n: Math.min(TOP, rows.length) }),
      chosen: t('bestTeams.card.chosen'),
      locked: t('bestTeams.lock'),
      siteName: shareStamp(language),
    },
  }
}
