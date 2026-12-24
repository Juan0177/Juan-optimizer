import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { useBoolState } from '@genshin-optimizer/common/react-util'
import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  ElementKey,
  LocationCharacterKey,
} from '@genshin-optimizer/gi/consts'
import {
  allElementKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import SearchIcon from '@mui/icons-material/Search'
import {
  alpha,
  Box,
  Checkbox,
  InputAdornment,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from './MemberAvatar'
import {
  DialogHead,
  floatSx,
  OptionTile,
  stackedBackdrop,
  TileAction,
} from './OptionTile'
import {
  controlSx,
  EmptyLine,
  hairline,
  memberName,
  numSx,
  Pill,
  tokens,
  type as typo,
} from './ui'
import type { TeamOptUpdate } from './useTeamOpt'

/** With more characters than this, one can be looked up by name */
const SEARCH_FROM = 9

/** A character with artifacts on that can be taken: whose they are, and how many */
export interface ArtifactOwner {
  location: LocationCharacterKey
  characterKey: CharacterKey
  element: ElementKey
  count: number
}

/**
 * The characters with artifacts equipped (most artifacts first), without those at `skip` and the
 * artifacts in `skipArts`, which can't be taken whatever is chosen
 */
export function useArtifactOwners(
  skip: ReadonlySet<string>,
  skipArts?: ReadonlySet<string>
): ArtifactOwner[] {
  const database = useDatabase()
  // (subscribed: an artifact equipped or taken off anywhere shows at once)
  const arts = useDataManagerValues(database.arts)
  return useMemo(() => {
    const counts = new Map<LocationCharacterKey, number>()
    for (const { id, location } of arts) {
      if (!location || skip.has(location) || skipArts?.has(id)) continue
      counts.set(location, (counts.get(location) ?? 0) + 1)
    }
    return [...counts]
      .map(([location, count]) => {
        const characterKey = database.chars.LocationToCharacterKey(location)
        return {
          location,
          characterKey,
          element: getCharEle(characterKey),
          count,
        }
      })
      .sort((a, b) => b.count - a.count || a.location.localeCompare(b.location))
  }, [arts, database, skip, skipArts])
}

/**
 * "Other characters' artifacts": whether Team Optimize takes artifacts equipped on characters
 * outside the team, and (like the weapons' chooser) from which of them.
 */
export function OtherCharsSettings({
  members,
  teamOpt,
  setTeamOpt,
  disabled,
}: {
  members: TeamOptMember[]
  teamOpt: TeamOpt
  setTeamOpt: (update: TeamOptUpdate) => void
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const owners = useArtifactOwners(
    useMemo(() => new Set(members.map((m) => m.location)), [members])
  )
  const [show, onShow, onHide] = useBoolState()
  const notFrom = new Set<string>(teamOpt.excludedLocations ?? [])
  const allowed = owners.filter((o) => !notFrom.has(o.location)).length
  const title = t('teamOpt.others.title', 'Characters to take artifacts from')
  return (
    <>
      <OptionTile
        label={t('teamOpt.pool.others', 'Other characters’ artifacts')}
        checked={teamOpt.useOtherChars}
        disabled={disabled}
        onChange={() =>
          setTeamOpt((o) => {
            o.useOtherChars = !o.useOtherChars
          })
        }
        action={
          teamOpt.useOtherChars &&
          !!owners.length && (
            <Tooltip arrow title={title}>
              <span style={{ display: 'inline-flex' }}>
                <TileAction
                  onClick={(e) => {
                    // (not the tile's toggle)
                    e.preventDefault()
                    onShow()
                  }}
                  disabled={disabled}
                  aria-label={title}
                >
                  {t('teamOpt.pool.othersCount', {
                    defaultValue: '{{allowed}}/{{total}} characters',
                    allowed,
                    total: owners.length,
                  })}
                </TileAction>
              </span>
            </Tooltip>
          )
        }
      />
      {show && (
        <ArtifactOwnersDialog
          owners={owners}
          notFrom={teamOpt.excludedLocations ?? []}
          setNotFrom={(next) =>
            setTeamOpt((o) => {
              if (next.length) o.excludedLocations = next
              else delete o.excludedLocations
            })
          }
          info={t(
            'teamOpt.others.desc',
            'The team can take the artifacts equipped on the ticked characters. Its own members’ artifacts are always used. A character who equips artifacts later is ticked, as in the Optimize tab.'
          )}
          onClose={onHide}
          // (over the run dialog, already dimmed: a light backdrop, not a second dark one)
          stacked
        />
      )}
    </>
  )
}

/** Which characters' equipped artifacts can be taken: a tick each, by element */
export function ArtifactOwnersDialog({
  teamId,
  owners,
  notFrom: excluded,
  setNotFrom: setExcluded,
  info,
  onClose,
  stacked,
}: {
  /** The team open, if its members can be listed */
  teamId?: string
  owners: ArtifactOwner[]
  /** The characters left out, also ones that are not listed */
  notFrom: readonly LocationCharacterKey[]
  setNotFrom: (locations: LocationCharacterKey[]) => void
  info: string
  onClose: () => void
  /** Over another dialog */
  stacked?: boolean
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const titleId = useId()
  const [search, setSearch] = useState('')
  const notFrom = new Set<string>(excluded)
  const listed = owners.map((o) => o.location)
  // (only the listed ones are set: a character left out with no artifacts on stays left out)
  const setNotFrom = (locations: LocationCharacterKey[]) =>
    setExcluded([
      ...new Set([
        ...excluded.filter((l) => !listed.includes(l)),
        ...locations,
      ]),
    ])
  const toggle = (location: LocationCharacterKey) =>
    setNotFrom(
      notFrom.has(location)
        ? listed.filter((l) => l !== location && notFrom.has(l))
        : [...listed.filter((l) => notFrom.has(l)), location]
    )
  /** The characters in this team (when its members can be listed), and the ones in other teams */
  const [inTeam, inTeams] = useMemo(() => {
    const here = new Set<LocationCharacterKey>()
    const others = new Set<LocationCharacterKey>()
    for (const [id, team] of database.teams.entries)
      for (const datum of team.loadoutData) {
        const key = datum && database.teamChars.get(datum.teamCharId)?.key
        if (key) (id === teamId ? here : others).add(charKeyToLocCharKey(key))
      }
    return [here, others]
  }, [database, teamId])
  // the quick picks: lit when the ticks are exactly theirs
  const sameAs = (locations: LocationCharacterKey[]) =>
    locations.length === listed.filter((l) => notFrom.has(l)).length &&
    locations.every((l) => notFrom.has(l))
  const picks = [
    { key: 'all', label: t('teamOpt.weapons.all', 'All'), locations: [] },
    {
      key: 'free',
      label: t('teamOpt.others.notInTeams', 'Not in other teams'),
      locations: listed.filter((l) => inTeams.has(l)),
    },
    {
      key: 'none',
      label: t('teamOpt.weapons.pickNone', 'None'),
      locations: listed,
    },
  ]
  const allowedCount = listed.filter((l) => !notFrom.has(l)).length
  const wanted = search.trim().toLowerCase()
  const found = wanted
    ? owners.filter((o) =>
        memberName(t, o.characterKey, gender).toLowerCase().includes(wanted)
      )
    : owners
  const groups = allElementKeys
    .map((element) => ({
      element,
      owners: found.filter((o) => o.element === element),
    }))
    .filter((g) => g.owners.length)
  return (
    <ModalWrapper
      open
      onClose={onClose}
      containerProps={{ maxWidth: 'md' }}
      slotProps={stacked ? stackedBackdrop : undefined}
      aria-labelledby={titleId}
    >
      <CardThemed sx={stacked ? floatSx : undefined}>
        <DialogHead
          title={
            <span id={titleId}>
              {t('teamOpt.others.title', 'Characters to take artifacts from')}
            </span>
          }
          info={info}
          actions={
            <Typography sx={{ ...typo.label, ...numSx, whiteSpace: 'nowrap' }}>
              {t('teamOpt.weapons.groupCount', {
                defaultValue: '{{allowed}} of {{total}}',
                allowed: allowedCount,
                total: listed.length,
              })}
            </Typography>
          }
          onClose={onClose}
        />
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 0.75,
            px: { xs: 1.5, sm: 2.5 },
            py: 1.25,
            borderBottom: hairline,
          }}
        >
          {picks.map((p) => (
            <Pill
              key={p.key}
              selected={sameAs(p.locations)}
              onClick={() => setNotFrom(p.locations)}
            >
              {p.label}
            </Pill>
          ))}
          {owners.length > SEARCH_FROM && (
            <TextField
              size="small"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('teamOpt.others.search', 'Find a character')}
              inputProps={{
                'aria-label': t('teamOpt.others.search', 'Find a character'),
              }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon sx={{ fontSize: 18 }} />
                  </InputAdornment>
                ),
                sx: controlSx,
              }}
              sx={{
                ml: 'auto',
                width: { xs: '100%', sm: 220 },
                '& fieldset': { border: 0 },
              }}
            />
          )}
        </Box>
        <Box
          sx={{
            px: { xs: 1.5, sm: 2.5 },
            py: 2,
            display: 'flex',
            flexDirection: 'column',
            gap: 2.5,
            maxHeight: { xs: 'calc(100dvh - 170px)', sm: '70vh' },
            overflowY: 'auto',
          }}
        >
          {!groups.length && (
            <EmptyLine>
              {owners.length
                ? t('teamOpt.others.notFound', 'No character by that name')
                : t('teamOpt.others.nobody', 'Nobody else has artifacts on.')}
            </EmptyLine>
          )}
          {groups.map((group) => {
            const locations = group.owners.map((o) => o.location)
            const ticked = locations.filter((l) => !notFrom.has(l)).length
            return (
              <Box component="section" key={group.element}>
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    minHeight: 32,
                    mb: 1,
                  }}
                >
                  <ElementIcon
                    ele={group.element}
                    iconProps={{ sx: { fontSize: 22 } }}
                  />
                  <Box sx={{ flexGrow: 1 }} />
                  <Box sx={{ display: 'flex', gap: 0.5 }}>
                    <Pill
                      selected={ticked === locations.length}
                      onClick={() =>
                        setNotFrom(
                          listed.filter(
                            (l) => notFrom.has(l) && !locations.includes(l)
                          )
                        )
                      }
                    >
                      {t('teamOpt.weapons.all', 'All')}
                    </Pill>
                    <Pill
                      selected={ticked === 0}
                      onClick={() =>
                        setNotFrom([
                          ...listed.filter((l) => notFrom.has(l)),
                          ...locations,
                        ])
                      }
                    >
                      {t('teamOpt.weapons.pickNone', 'None')}
                    </Pill>
                  </Box>
                  <Typography sx={{ ...typo.label, ...numSx }}>
                    {t('teamOpt.weapons.groupCount', {
                      defaultValue: '{{allowed}} of {{total}}',
                      allowed: ticked,
                      total: locations.length,
                    })}
                  </Typography>
                </Box>
                <Box
                  sx={{
                    display: 'grid',
                    gap: 1,
                    gridTemplateColumns: {
                      xs: 'minmax(0, 1fr)',
                      sm: 'repeat(2, minmax(0, 1fr))',
                      md: 'repeat(3, minmax(0, 1fr))',
                    },
                  }}
                >
                  {group.owners.map((owner) => (
                    <OwnerRow
                      key={owner.location}
                      owner={owner}
                      allowed={!notFrom.has(owner.location)}
                      note={
                        inTeam.has(owner.location)
                          ? t('teamOpt.others.inThisTeam', 'in this team')
                          : inTeams.has(owner.location)
                            ? t('teamOpt.others.inTeam', 'in another team')
                            : undefined
                      }
                      onToggle={() => toggle(owner.location)}
                    />
                  ))}
                </Box>
              </Box>
            )
          })}
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

function OwnerRow({
  owner,
  allowed,
  note,
  onToggle,
}: {
  owner: ArtifactOwner
  allowed: boolean
  /** Said under the name, after the count */
  note?: string
  onToggle: () => void
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const nameId = useId()
  return (
    <Box
      component="label"
      sx={(theme) => ({
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        minWidth: 0,
        pl: 0.5,
        pr: 1,
        py: 0.75,
        cursor: 'pointer',
        borderRadius: tokens.radius.inset,
        bgcolor: tokens.inset,
        border: hairline,
        // (not ticked: quiet, readable again under the pointer)
        opacity: allowed ? 1 : 0.5,
        transition: 'opacity .12s, border-color .12s',
        '&:hover': {
          opacity: allowed ? 1 : 0.85,
          borderColor: alpha(theme.palette.text.primary, 0.14),
        },
        '&:focus-within': { opacity: 1 },
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
      })}
    >
      <Checkbox
        size="small"
        checked={allowed}
        onChange={onToggle}
        sx={{ p: 0.5 }}
        inputProps={{ 'aria-labelledby': nameId }}
      />
      <MemberAvatar characterKey={owner.characterKey} size={34} />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          id={nameId}
          noWrap
          sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35 }}
        >
          <CharacterName characterKey={owner.characterKey} gender={gender} />
        </Typography>
        <Typography
          noWrap
          sx={{ fontSize: 12.5, color: 'text.secondary', ...numSx }}
        >
          {t('teamOpt.others.count', {
            defaultValue_one: '{{count}} artifact',
            defaultValue_other: '{{count}} artifacts',
            count: owner.count,
          })}
          {note && ` · ${note}`}
        </Typography>
      </Box>
    </Box>
  )
}
