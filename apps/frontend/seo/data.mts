/**
 * The numbers of the team pages as files anyone can use: `/data/team-dps.json` with everything,
 * `/data/team-dps.csv` as a table with a line for each team
 */
import type { Site } from './parts.mts'
import { ROTATIONS, SETTINGS, USUAL } from './settings'
import type { Options } from './shell.mts'
import {
  calculatorLink,
  type Team,
  type Teams,
  teamLabel,
  teamPath,
} from './teams.mts'
import { ENEMY, setsText } from './words'

export const DATA_JSON = 'data/team-dps.json'
export const DATA_CSV = 'data/team-dps.csv'

const ABOUT = `The DPS of Genshin Impact teams over their first ${ROTATIONS} rotations in the Spiral Abyss and in Stygian Onslaught, each played hit by hit against ${ENEMY}, with KQM-standard artifacts and no weapons from limited banners. Where it says nothing else, a number is for the Abyss, played by a pro.`

const OTHERS = SETTINGS.filter((setting) => setting !== USUAL)

const memberData = ({
  character,
  constellation,
  weapon,
  sets,
  sands,
  goblet,
  circlet,
  dps,
  sharePercent,
  energyRecharge,
}: Team['members'][number]) => ({
  character,
  constellation,
  weapon: `${weapon.name} R${weapon.refinement}`,
  artifacts: setsText(sets),
  mainStats: { sands, goblet, circlet },
  dps,
  sharePercent,
  energyRecharge,
})

const csvCell = (value: string | number) =>
  /[",\n]/.test(String(value))
    ? `"${String(value).replaceAll('"', '""')}"`
    : String(value)

export function dataFiles({ opts, data, fights }: Site) {
  const { teams, generated, version, game, upgrades } = data
  const dpsIn = SETTINGS.map(
    (setting) =>
      [
        setting,
        new Map(
          fights[setting].teams.map((team) => [teamPath(team), team.dps])
        ),
      ] as const
  )
  const rows = teams.map((team, i) => ({
    rank: i + 1,
    name: teamLabel(team),
    dps: team.dps,
    dpsByFight: Object.fromEntries(
      dpsIn.map(([setting, dps]) => [setting, dps.get(teamPath(team))!])
    ),
    rotationSeconds: team.rotationSeconds,
    damagePerRotation: team.damagePerRotation,
    members: team.members.map(memberData),
    rotation: team.rotation,
    ...(team.opener && { firstRotation: team.opener }),
    rotationFrom: team.source.name,
    page: opts.siteUrl + teamPath(team),
    calculator: opts.siteUrl + calculatorLink(team),
  }))
  const json = {
    name: 'Genshin Impact team DPS',
    about: ABOUT,
    source: `${opts.siteName}, ${opts.siteUrl}`,
    gameVersion: game,
    calculatedOn: generated,
    calculatedWith: `${opts.siteName} ${version}`,
    teams: rows,
    // the team's DPS with C0 to C6 of a character, in the best team for each role they have
    constellations: Object.entries(upgrades)
      .flatMap(([character, byRole]) =>
        Object.entries(byRole).map(([role, best]) => ({
          character,
          role,
          ...best,
        }))
      )
      .map(
        ({
          character,
          role,
          members,
          free,
          weapon,
          withWeapon,
          rotations,
        }) => ({
          character,
          role,
          team: members,
          dpsByConstellation: free,
          ...(weapon && {
            limitedWeapon: `${weapon.name} R${weapon.refinement}`,
            isSignature: !!weapon.isSignature,
            dpsWithLimitedWeapon: withWeapon,
          }),
          // (where another one than the team's does more)
          ...(rotations && {
            otherRotations: rotations.map((other) => ({
              rotation: other.rotation,
              ...(other.opener && { firstRotation: other.opener }),
              atConstellations: other.free ?? [],
              atConstellationsWithLimitedWeapon: other.withWeapon ?? [],
            })),
          }),
        })
      ),
  }
  const head = [
    'rank',
    'team',
    'dps',
    ...OTHERS.map((setting) => `dps_${setting.replace('-', '_')}`),
    'rotation_seconds',
    'damage_per_rotation',
    ...[1, 2, 3, 4].flatMap((n) => [
      `character_${n}`,
      `constellation_${n}`,
      `weapon_${n}`,
      `artifacts_${n}`,
      `dps_${n}`,
    ]),
    'rotation',
    'page',
  ]
  const csv = [
    head,
    ...rows.map((row) => [
      row.rank,
      row.name,
      row.dps,
      ...OTHERS.map((setting) => row.dpsByFight[setting]!),
      row.rotationSeconds,
      row.damagePerRotation,
      ...row.members.flatMap((m) => [
        m.character,
        m.constellation,
        m.weapon,
        m.artifacts,
        m.dps,
      ]),
      row.rotation,
      row.page,
    ]),
  ]
  return {
    [DATA_JSON]: `${JSON.stringify(json, null, 1)}\n`,
    [DATA_CSV]: `${csv.map((cells) => cells.map(csvCell).join(',')).join('\n')}\n`,
  }
}

/** The files as search engines for data read of them */
export const datasetLd = (opts: Options, { generated, game }: Teams) => ({
  '@type': 'Dataset',
  '@id': `${opts.siteUrl}teams/#dataset`,
  name: `Genshin Impact team DPS (version ${game})`,
  description: `${ABOUT} With each member's build, share of the damage and Energy Recharge needs, and what constellations add.`,
  url: `${opts.siteUrl}teams/`,
  isAccessibleForFree: true,
  // juanlab: without a /terms/ page, no license link to it
  ...(opts.termsPage !== false && {
    license: `${opts.siteUrl}terms/#numbers`,
  }),
  dateModified: generated,
  creator: {
    '@type': 'Organization',
    name: opts.siteName,
    url: opts.siteUrl,
  },
  keywords: ['Genshin Impact', 'team DPS', 'damage calculation', 'rotations'],
  distribution: [
    {
      '@type': 'DataDownload',
      encodingFormat: 'text/csv',
      contentUrl: opts.siteUrl + DATA_CSV,
    },
    {
      '@type': 'DataDownload',
      encodingFormat: 'application/json',
      contentUrl: opts.siteUrl + DATA_JSON,
    },
  ],
})
