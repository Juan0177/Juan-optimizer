import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import { artifactAsset, weaponAsset } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { SlotIcon } from '@genshin-optimizer/gi/svgicons'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import {
  ArtifactSetName,
  CharacterName,
  WeaponName,
} from '@genshin-optimizer/gi/ui'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  alpha,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  FormControlLabel,
  IconButton,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type EquipGearChange,
  equipChanges,
  equipTeamResult,
  planTeamEquip,
  sharedWeaponCopies,
} from './apply'
import { mainStatCaption } from './format'
import { MemberAvatar } from './MemberAvatar'
import { hairline, numSx, tokens, type } from './ui'

/**
 * Equip, looked at first: per member what it gets (the members to equip ticked), what each other
 * character ends up with, a backup of their gear, and who gets a weapon two results share
 */
export function EquipDiffDialog({
  teamId,
  result,
  open,
  onClose,
  onEquipped,
}: {
  teamId: string
  result: TeamOptResult
  open: boolean
  onClose: () => void
  onEquipped: () => void
}) {
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('sm'), { noSsr: true })
  const titleId = useId()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={phone}
      fullWidth
      maxWidth="md"
      aria-labelledby={titleId}
      PaperProps={{
        sx: {
          bgcolor: tokens.panel,
          backgroundImage: 'none',
          border: { sm: hairline },
          borderRadius: { xs: 0, sm: 3 },
        },
      }}
    >
      {open && (
        <DiffContent
          teamId={teamId}
          result={result}
          titleId={titleId}
          onClose={onClose}
          onEquipped={onEquipped}
        />
      )}
    </Dialog>
  )
}

function DiffContent({
  teamId,
  result,
  titleId,
  onClose,
  onEquipped,
}: {
  teamId: string
  result: TeamOptResult
  titleId: string
  onClose: () => void
  onEquipped: () => void
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const team = useTeam(teamId)
  const [initial] = useState(() =>
    equipChanges(database, teamId, result).map((m) => m.characterKey)
  )
  const [selected, setSelected] = useState<readonly CharacterKey[]>(initial)
  const [keepers, setKeepers] = useState<Record<string, CharacterKey>>({})
  // (worked out again when a choice or the team changes)
  const plan = useMemo(
    () =>
      planTeamEquip(database, teamId, result, {
        members: selected,
        weaponKeepers: keepers,
      }),
    [database, teamId, result, selected, keepers, team]
  )
  // every member Equip could change, ticked or not (a weapon two share: as it is kept now)
  const candidates = useMemo(
    () =>
      equipChanges(database, teamId, result, { weaponKeepers: keepers }).map(
        (m) => m.characterKey
      ),
    [database, teamId, result, keepers]
  )
  const shared = useMemo(
    () => sharedWeaponCopies(database, teamId, result, keepers),
    [database, teamId, result, keepers]
  )
  const [backup, setBackup] = useState(true)
  const toggle = (key: CharacterKey) =>
    setSelected((current) =>
      current.includes(key)
        ? current.filter((k) => k !== key)
        : candidates.filter((k) => k === key || current.includes(k))
    )
  const equip = () => {
    equipTeamResult(database, teamId, result, {
      members: selected,
      weaponKeepers: keepers,
      ...(backup &&
        plan.displaced.length && {
          backupName: t('equipDiff.backupName', {
            defaultValue: 'Before equipping {{team}}',
            team: team?.name ?? '',
          }),
        }),
    })
    onEquipped()
    onClose()
  }
  const count = plan.members.length

  return (
    <>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: { xs: 2, sm: 3 },
          pt: { xs: 1.5, sm: 2 },
          pb: 1,
        }}
      >
        <CheckroomIcon sx={{ color: 'text.secondary' }} />
        <Typography id={titleId} component="h2" sx={{ ...type.title, flex: 1 }}>
          {t('equipDiff.title', 'Equip the result')}
        </Typography>
        <IconButton
          onClick={onClose}
          aria-label={t('equipDiff.close', 'Close')}
        >
          <CloseRoundedIcon />
        </IconButton>
      </Box>
      <DialogContent
        sx={{ px: { xs: 2, sm: 3 }, pt: 0.5, pb: 2, display: 'grid', gap: 2 }}
      >
        <Box sx={{ display: 'grid', gap: 1 }}>
          <SectionLabel
            tip={t(
              'equipDiff.membersTip',
              'Each ticked member equips the result’s artifacts and weapon. A member on a saved build switches to Equipped; the saved build is kept.'
            )}
          >
            {t('equipDiff.members', {
              defaultValue_one: '{{count}} of {{total}} members',
              defaultValue_other: '{{count}} of {{total}} members',
              count,
              total: candidates.length,
            })}
          </SectionLabel>
          {candidates.map((key) => {
            const change = plan.members.find((m) => m.characterKey === key)
            const keeper = shared.get(key)
            return (
              <MemberDiff
                key={key}
                characterKey={key}
                checked={!!change}
                onToggle={() => toggle(key)}
                change={change}
                note={
                  change?.fromSaved
                    ? t(
                        'equipDiff.fromSaved',
                        'Switches from its saved build to Equipped'
                      )
                    : undefined
                }
                shared={
                  keeper && (
                    <SharedWeapon
                      keeper={keeper}
                      onGive={() => {
                        const weaponId = result.weapons?.[key]
                        if (weaponId)
                          setKeepers((k) => ({ ...k, [weaponId]: key }))
                      }}
                    />
                  )
                }
              />
            )
          })}
        </Box>
        {!!plan.displaced.length && (
          <Box sx={{ display: 'grid', gap: 1 }}>
            <SectionLabel
              warning
              tip={t(
                'equipDiff.displacedTip',
                'A piece moves from whoever wears it now; that character gets the piece it replaces (or nothing). Their saved builds are not changed.'
              )}
            >
              {t('equipDiff.displaced', {
                defaultValue_one: 'Takes gear from {{count}} other character',
                defaultValue_other:
                  'Takes gear from {{count}} other characters',
                count: plan.displaced.length,
              })}
            </SectionLabel>
            {plan.displaced.map((change) => (
              <DisplacedDiff key={change.location} change={change} />
            ))}
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={backup}
                  onChange={(_, on) => setBackup(on)}
                />
              }
              label={
                <Typography sx={{ fontSize: 13.5 }}>
                  {t(
                    'equipDiff.backup',
                    'Save their gear as saved builds first'
                  )}
                </Typography>
              }
              sx={{ m: 0 }}
            />
          </Box>
        )}
      </DialogContent>
      <DialogActions
        sx={{
          borderTop: hairline,
          px: { xs: 2, sm: 3 },
          py: 1.25,
          pb: { xs: 'max(10px, env(safe-area-inset-bottom))', sm: 1.25 },
          gap: 1,
        }}
      >
        <Button color="inherit" onClick={onClose}>
          {t('teamOpt.result.cancel', 'Cancel')}
        </Button>
        <Button
          variant="contained"
          disabled={!count}
          onClick={equip}
          sx={count ? giCtaSx : undefined}
        >
          {t('equipDiff.confirm', {
            defaultValue_one: 'Equip {{count}} member',
            defaultValue_other: 'Equip {{count}} members',
            count,
          })}
        </Button>
      </DialogActions>
    </>
  )
}

function SectionLabel({
  children,
  tip,
  warning = false,
}: {
  children: ReactNode
  tip: string
  warning?: boolean
}) {
  return (
    <Tooltip arrow title={tip} placement="top-start">
      <Typography
        component="h3"
        sx={{
          ...type.label,
          fontSize: 13,
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          width: 'fit-content',
          cursor: 'help',
          color: warning ? 'warning.light' : 'text.secondary',
        }}
      >
        {warning && <WarningAmberRoundedIcon sx={{ fontSize: 16 }} />}
        {children}
      </Typography>
    </Tooltip>
  )
}

function MemberDiff({
  characterKey,
  checked,
  onToggle,
  change,
  note,
  shared,
}: {
  characterKey: CharacterKey
  checked: boolean
  onToggle: () => void
  change?: EquipGearChange
  note?: string
  shared?: ReactNode
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 0.75,
        p: 1.25,
        borderRadius: tokens.radius.inset,
        bgcolor: tokens.inset,
        border: hairline,
        opacity: checked ? 1 : 0.6,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Checkbox
          size="small"
          checked={checked}
          onChange={onToggle}
          inputProps={{
            'aria-label': t('equipDiff.equipMember', 'Equip this member'),
          }}
          sx={{ p: 0.5, ml: -0.5 }}
        />
        <MemberAvatar characterKey={characterKey} size={28} />
        <Typography sx={{ fontSize: 14, fontWeight: 650, flex: 1 }} noWrap>
          <CharacterName characterKey={characterKey} gender={gender} />
        </Typography>
        {note && checked && (
          <Typography sx={{ ...type.label, fontSize: 12 }}>{note}</Typography>
        )}
      </Box>
      {checked && change && <GearRows change={change} />}
      {checked && change && !change.slots.length && !change.weapon && (
        <Typography sx={{ ...type.label, fontSize: 12.5, pl: 4.5 }}>
          {t('equipDiff.noGearChange', 'Already wears this gear')}
        </Typography>
      )}
      {shared}
    </Box>
  )
}

function DisplacedDiff({ change }: { change: EquipGearChange }) {
  const { gender } = useDBMeta()
  return (
    <Box
      sx={(theme) => ({
        display: 'grid',
        gap: 0.75,
        p: 1.25,
        borderRadius: tokens.radius.inset,
        bgcolor: alpha(theme.palette.warning.main, 0.05),
        border: `1px solid ${alpha(theme.palette.warning.main, 0.25)}`,
      })}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <MemberAvatar characterKey={change.characterKey} size={28} />
        <Typography sx={{ fontSize: 14, fontWeight: 650 }} noWrap>
          <CharacterName characterKey={change.characterKey} gender={gender} />
        </Typography>
      </Box>
      <GearRows change={change} />
    </Box>
  )
}

/** Per changed slot: the piece before, an arrow, the piece after */
function GearRows({ change }: { change: EquipGearChange }) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 0.5,
        pl: { xs: 0, sm: 4.5 },
        gridTemplateColumns: {
          xs: '1fr',
          sm: 'repeat(2, minmax(0, 1fr))',
        },
      }}
    >
      {change.weapon && (
        <DiffRow
          icon={null}
          before={<WeaponPiece id={change.weapon.before} />}
          after={
            change.weapon.after ? (
              <WeaponPiece id={change.weapon.after} />
            ) : (
              <Typography sx={{ ...type.label, fontSize: 12 }}>
                {t('equipDiff.starterWeapon', 'A new Lv. 1 weapon')}
              </Typography>
            )
          }
        />
      )}
      {change.slots.map(({ slotKey, before, after }) => (
        <DiffRow
          key={slotKey}
          icon={
            <SlotIcon slotKey={slotKey} iconProps={{ sx: { fontSize: 16 } }} />
          }
          before={<ArtPiece id={before} slotKey={slotKey} />}
          after={<ArtPiece id={after} slotKey={slotKey} />}
        />
      ))}
    </Box>
  )
}

function DiffRow({
  icon,
  before,
  after,
}: {
  icon: ReactNode
  before: ReactNode
  after: ReactNode
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
        minHeight: 34,
        minWidth: 0,
      }}
    >
      <Box
        sx={{
          ...type.label,
          width: 22,
          display: 'flex',
          justifyContent: 'center',
          color: 'text.secondary',
          flexShrink: 0,
          fontSize: 11,
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0, display: 'flex' }}>{before}</Box>
      <ArrowForwardRoundedIcon
        sx={{ fontSize: 16, color: 'text.secondary', flexShrink: 0 }}
      />
      <Box sx={{ minWidth: 0, display: 'flex' }}>{after}</Box>
    </Box>
  )
}

function ArtPiece({ id, slotKey }: { id?: string; slotKey: ArtifactSlotKey }) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const art = id ? database.arts.get(id) : undefined
  if (!art)
    return (
      <Typography sx={{ ...type.label, fontSize: 12 }}>
        {t('equipDiff.empty', 'Empty')}
      </Typography>
    )
  return (
    <Tooltip arrow title={<ArtifactSetName setKey={art.setKey} />}>
      <Box
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.5,
          minWidth: 0,
        }}
      >
        <Box
          component="img"
          src={artifactAsset(art.setKey, slotKey)}
          alt=""
          sx={{ width: 28, height: 28, objectFit: 'contain', flexShrink: 0 }}
        />
        <Typography
          noWrap
          sx={{ ...type.label, ...numSx, fontSize: 12, color: 'text.primary' }}
        >
          {mainStatCaption(art.mainStatKey, t)}
          {art.level < 20 && (
            <Box component="span" sx={{ color: 'text.secondary' }}>
              {` +${art.level}`}
            </Box>
          )}
        </Typography>
      </Box>
    </Tooltip>
  )
}

function WeaponPiece({ id }: { id?: string }) {
  const database = useDatabase()
  const weapon = id ? database.weapons.get(id) : undefined
  if (!weapon) return <Box />
  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        minWidth: 0,
      }}
    >
      <Box
        component="img"
        src={weaponAsset(weapon.key, weapon.ascension >= 2)}
        alt=""
        sx={{ width: 28, height: 28, objectFit: 'contain', flexShrink: 0 }}
      />
      <Typography
        noWrap
        sx={{ ...type.label, fontSize: 12, color: 'text.primary' }}
      >
        <WeaponName weaponKey={weapon.key} />
        <Box component="span" sx={{ ...numSx, color: 'text.secondary' }}>
          {` R${weapon.refinement}`}
        </Box>
      </Typography>
    </Box>
  )
}

/** A member whose weapon another member gets (one copy): who gets it, and the way to swap */
function SharedWeapon({
  keeper,
  onGive,
}: {
  keeper: CharacterKey
  onGive: () => void
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        flexWrap: 'wrap',
        pl: { xs: 0, sm: 4.5 },
      }}
    >
      <Typography
        sx={{ ...type.label, fontSize: 12.5, color: 'warning.light' }}
      >
        {t(
          'equipDiff.sharedWeapon',
          'Needs a 2nd copy of the weapon: keeps its own.'
        )}{' '}
        {t('equipDiff.sharedKeeper', 'It goes to')}{' '}
        <CharacterName characterKey={keeper} gender={gender} />
      </Typography>
      <Button size="small" color="inherit" onClick={onGive}>
        {t('equipDiff.giveHere', 'Give it to this member')}
      </Button>
    </Box>
  )
}
