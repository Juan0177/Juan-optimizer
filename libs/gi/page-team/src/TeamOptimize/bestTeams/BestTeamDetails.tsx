// juanlab: find the best teams, a row unfolded: each member's gear and Energy Recharge, the rotation
import { artifactDefIcon, weaponAsset } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactSetKey,
  CharacterKey,
  MainStatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { ArtifactSetName, WeaponName } from '@genshin-optimizer/gi/ui'
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded'
import { Box, Link, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { mainStatCaption } from '../format'
import { MemberAvatar } from '../MemberAvatar'
import { memberNamesOf } from '../memberNames'
import { RotationReadout } from '../RotationInline'
import { hairline, numSx, type } from '../ui'
import { characterName } from './characterName'
import { energyFigures } from './energyText'
import { memberSource } from './memberSource'
import type { BestTeamRow } from './searchRows'

interface Gear {
  weapon: { key: WeaponKey; refinement: number }
  /** Those with a bonus */
  sets: [ArtifactSetKey, number][]
  /** Sands, goblet, circlet */
  mains: MainStatKey[]
}

const withBonus = (sets: Partial<Record<ArtifactSetKey, number>>) =>
  (Object.entries(sets) as Gear['sets'])
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])

/**
 * What a member plays with: a TC build from the result, a real one from the database (the result
 * only names an own member's weapon and sets). Read, never written
 */
function gearOf(
  database: ArtCharDatabase,
  { sources, result }: BestTeamRow,
  characterKey: CharacterKey,
  openTeamId: string
): Gear | undefined {
  const source = sources[characterKey]
  if (source?.kind === 'tc') {
    const build = result.builds[characterKey]
    if (!build) return undefined
    const { sands, goblet, circlet } = build.mains
    return {
      weapon: build.weapon,
      sets: withBonus(build.sets),
      mains: [sands, goblet, circlet],
    }
  }
  const real = memberSource(
    database,
    characterKey,
    source?.from === 'team' ? openTeamId : undefined
  )
  const weapon =
    real.kind === 'own' ? database.weapons.get(real.weaponId) : undefined
  if (real.kind !== 'own' || !weapon) return undefined
  const pieces = real.artifactIds.flatMap((id) => database.arts.get(id) ?? [])
  const sets: Partial<Record<ArtifactSetKey, number>> = {}
  for (const { setKey } of pieces) sets[setKey] = (sets[setKey] ?? 0) + 1
  return {
    weapon,
    sets: withBonus(sets),
    mains: (['sands', 'goblet', 'circlet'] as const).flatMap(
      (slot) => pieces.find((p) => p.slotKey === slot)?.mainStatKey ?? []
    ),
  }
}

/** A source's address, when it is a page of KQM's database; anything else is never a link */
function sourceLink(url: string | undefined): string | undefined {
  try {
    const { protocol, host, username, password, href } = new URL(url ?? '')
    return protocol === 'https:' &&
      host === 'db.kqm.gg' &&
      !username &&
      !password
      ? href
      : undefined
  } catch {
    return undefined
  }
}

export function BestTeamDetails({
  row,
  openTeamId,
  changed,
}: {
  row: BestTeamRow
  openTeamId: string
  /** The own members' builds are no longer those of its figures: they are not shown */
  changed: boolean
}) {
  const { t, i18n } = useTranslation(['juanlab', 'charNames_gen'])
  const { gender } = useDBMeta()
  const { members, rotation } = row
  const names = useMemo(
    () =>
      memberNamesOf(
        members.map((characterKey) => ({ characterKey })),
        i18n,
        gender
      ),
    [members, i18n, gender]
  )
  const nameOf = (k: CharacterKey) => characterName(t, k, gender)
  const adapted = rotation.kind === 'adapted'
  const source = adapted ? undefined : rotation.source
  const link = sourceLink(source?.url)
  const sourceName =
    source && [source.name, source.author].filter(Boolean).join(' · ')
  const writtenAt = Object.entries(rotation.writtenAt ?? {}) as [
    CharacterKey,
    number,
  ][]
  return (
    <Box sx={{ borderTop: hairline, pt: 0.5 }}>
      {members.map((k) => (
        <Member
          key={k}
          row={row}
          characterKey={k}
          name={nameOf(k)}
          openTeamId={openTeamId}
          changed={changed}
        />
      ))}
      <Box sx={{ borderTop: hairline, pt: 1.25, pb: 0.5, minWidth: 0 }}>
        <RotationReadout
          text={rotation.text}
          opener={rotation.opener}
          counted={false}
          names={names}
        />
        <Box sx={{ ...type.label, mt: 1, overflowWrap: 'anywhere' }}>
          {adapted && (
            <div>
              {t('bestTeams.adaptedTip', {
                team: (rotation.adaptedFrom ?? []).map(nameOf).join(', '),
              })}
            </div>
          )}
          {!!writtenAt.length && (
            <div>
              {t('bestTeams.writtenAt', {
                list: writtenAt
                  .map(([k, c]) => `${nameOf(k)} C${c}`)
                  .join(', '),
              })}
            </div>
          )}
          {link ? (
            <Link href={link} target="_blank" rel="noopener noreferrer">
              {sourceName}
              <OpenInNewRoundedIcon
                sx={{ fontSize: 13, ml: 0.5, verticalAlign: '-2px' }}
              />
            </Link>
          ) : (
            sourceName && <div>{sourceName}</div>
          )}
        </Box>
      </Box>
    </Box>
  )
}

function Member({
  row,
  characterKey,
  name,
  openTeamId,
  changed,
}: {
  row: BestTeamRow
  characterKey: CharacterKey
  name: string
  openTeamId: string
  changed: boolean
}) {
  const { t, i18n } = useTranslation('juanlab')
  const { t: tPage } = useTranslation('page_team')
  const database = useDatabase()
  const energy = row.result.energyRecharge[characterKey]
  const constellation = row.result.constellations[characterKey]
  const source = row.sources[characterKey]
  const hidden = changed && source?.kind === 'own'
  const gear = hidden
    ? undefined
    : gearOf(database, row, characterKey, openTeamId)
  const savedIn = source?.kind === 'own' && !hidden ? source.team : undefined
  return (
    <Box
      role="group"
      aria-label={name}
      sx={{
        '& + &': { borderTop: hairline },
        py: 0.875,
        display: 'grid',
        alignItems: 'center',
        columnGap: 1.5,
        rowGap: 0.25,
        gridTemplateColumns: {
          xs: '24px minmax(0, 1fr)',
          sm: '24px minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 1fr)',
        },
        fontSize: 13,
        '& > .cell': { gridColumn: { xs: '2', sm: 'auto' }, minWidth: 0 },
      }}
    >
      <Box
        sx={{
          alignSelf: 'start',
          textAlign: 'center',
          ...type.label,
          ...numSx,
          lineHeight: 1.3,
        }}
      >
        <MemberAvatar characterKey={characterKey} size={24} />
        {constellation !== undefined && `C${constellation}`}
      </Box>
      <div className="cell">
        {gear ? (
          <Piece icon={weaponAsset(gear.weapon.key, true)}>
            <WeaponName weaponKey={gear.weapon.key} />{' '}
            {`R${gear.weapon.refinement}`}
          </Piece>
        ) : (
          !hidden && '–'
        )}
      </div>
      <div className="cell">
        {gear?.sets.map(([key, n]) => (
          <Piece key={key} icon={artifactDefIcon(key)}>
            {`${n}× `}
            <ArtifactSetName setKey={key} />
          </Piece>
        ))}
      </div>
      <Box className="cell" sx={{ ...numSx, textAlign: { sm: 'right' } }}>
        <Typography sx={{ ...type.label, color: 'text.primary' }}>
          {gear?.mains.map((key) => mainStatCaption(key, tPage)).join(' · ')}
        </Typography>
        {energy && (
          <Typography
            sx={{
              ...type.label,
              ...(row.erShort.includes(characterKey) && {
                color: 'warning.main',
              }),
            }}
          >
            {t('bestTeams.er', energyFigures(energy, i18n.language))}
          </Typography>
        )}
      </Box>
      {savedIn && (
        <Typography
          sx={{
            ...type.label,
            gridColumn: '2 / -1',
            overflowWrap: 'anywhere',
          }}
        >
          {t('bestTeams.savedIn', { team: savedIn })}
        </Typography>
      )}
    </Box>
  )
}

/** A weapon's or a set's icon and name */
function Piece({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
      <Box
        component="img"
        src={icon}
        alt=""
        sx={{ width: 20, height: 20, flexShrink: 0, objectFit: 'contain' }}
      />
      <Box component="span" sx={{ minWidth: 0, lineHeight: 1.35, ...numSx }}>
        {children}
      </Box>
    </Box>
  )
}
