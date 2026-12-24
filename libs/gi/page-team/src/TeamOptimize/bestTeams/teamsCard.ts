// juanlab: find the best teams, the picture's content from the results and what they were made with
import { artifactDefIcon, weaponAsset } from '@genshin-optimizer/gi/assets'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import type {
  BestTeamsCardData,
  BestTeamsCardMember,
} from '@genshin-optimizer/gi/ui'
import {
  BETA_LABEL,
  compareChartArt,
  kqmCardFace,
} from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'
import { formatGain, formatRateFull } from '../format'
import { kqmStandardName } from '../KqmStandard'
import { betaOf, shareStamp } from '../kqmTeamCard'
import { characterName } from './characterName'
import { memberGear } from './memberGear'
import { standardRolls } from './rollChoice'
import type { BestTeamsOutcome } from './search'
import type { BestTeamRow } from './searchRows'
import { TOP } from './searchSizes'
import { shownRows } from './shownRows'
import type { SearchUsed } from './useBestTeams'

/** The elements in the game's order */
const ELEMENTS = ['pyro', 'hydro', 'anemo', 'electro', 'dendro', 'cryo', 'geo']
const elementOrder = (element: string) => ELEMENTS.indexOf(element)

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
  const { main, pool, locked, standard, rollKey, constellations = {} } = used
  const nameOf = (k: CharacterKey) => characterName(t, k, gender)
  const rows = shownRows(outcome.rows).flatMap(({ row, place }) =>
    place ? [row] : []
  )
  const best = rows[0]
  const gears = new Map(
    rows.map((row) => [
      row,
      new Map(
        row.members.map((k) => [
          k,
          changed && row.sources[k]?.kind === 'own'
            ? undefined
            : memberGear(database, row, k, openTeamId),
        ])
      ),
    ])
  )
  const memberOf = (row: BestTeamRow, k: CharacterKey): BestTeamsCardMember => {
    const source = row.sources[k]
    const gear = gears.get(row)?.get(k)
    return {
      ...kqmCardFace(k, gender),
      ...compareChartArt(k, gender),
      name: nameOf(k),
      constellation: row.result.constellations[k],
      own: source?.kind === 'own',
      build:
        source?.kind === 'tc'
          ? t('bestTeams.tcOf', {
              rolls: Math.round(source.rolls),
              asked: Math.round(source.asked),
            })
          : t('bestTeams.ownBuild'),
      weapon: gear && {
        icon: weaponAsset(gear.weapon.key, true),
        refinement: gear.weapon.refinement,
        rarity: getWeaponStat(gear.weapon.key).rarity,
      },
      sets: (gear?.sets ?? []).map(([key, n]) => ({
        icon: artifactDefIcon(key),
        pieces: n >= 4 ? 4 : 2,
      })),
    }
  }

  const inTeams = new Set(rows.flatMap((r) => r.members))
  const considered = [main, ...pool.filter((k) => k !== main)]
    .map((k) => ({
      ...kqmCardFace(k, gender),
      constellation: used.playedAt[k] ?? 0,
      chosen: constellations[k] !== undefined,
      // (the main is in every team too)
      locked: k === main || locked.includes(k),
      shown: inTeams.has(k),
    }))
    .sort((a, b) => elementOrder(a.element) - elementOrder(b.element))
  const chosen = considered.filter((c) => c.chosen).length
  const beta = betaOf([
    main,
    ...pool,
    ...[...gears.values()].flatMap((members) =>
      [...members.values()].flatMap((gear) =>
        gear ? [gear.weapon.key, ...gear.sets.map(([key]) => key)] : []
      )
    ),
  ])
  return {
    title: t('bestTeams.card.title', { n: rows.length, name: nameOf(main) }),
    subtitle: [
      t('bestTeams.bestOfTried', { n: outcome.tried }),
      t(kqm ? 'bestTeams.card.kqm' : 'bestTeams.card.optimize'),
    ].join(' · '),
    teams: rows.map((row) => {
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
        members: row.members.map((k) => memberOf(row, k)),
      }
    }),
    filters: [
      { label: t('bestTeams.onField'), value: nameOf(main) },
      {
        label: t('bestTeams.tcRolls'),
        value: rollKey.startsWith('main:')
          ? t('bestTeams.likeMain', { n: standardRolls(standard, 0) })
          : kqmStandardName(tPage, standard),
      },
      {
        label: t('bestTeams.lock'),
        value: locked.length
          ? locked.map(nameOf).join(', ')
          : t('bestTeams.card.nobody'),
      },
      {
        label: t('bestTeams.card.constellations'),
        value: chosen
          ? t('bestTeams.card.chosenCount', { n: chosen })
          : t('bestTeams.card.default'),
      },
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
