import { useDataManagerEntries } from '@genshin-optimizer/common/database-ui'
import { StarsDisplay } from '@genshin-optimizer/common/ui'
import { objKeyMap } from '@genshin-optimizer/common/util'
import {
  allArtifactSlotKeys,
  allTravelerKeys,
  charKeyToLocCharKey,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import {
  CharacterContext,
  useCharMeta,
  useDatabase,
  useDBMeta,
} from '@genshin-optimizer/gi/db-ui'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import FavoriteBorderRoundedIcon from '@mui/icons-material/FavoriteBorderRounded'
import FavoriteRoundedIcon from '@mui/icons-material/FavoriteRounded'
import LayersClearRoundedIcon from '@mui/icons-material/LayersClearRounded'
import {
  Box,
  Button,
  IconButton,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildEditContext, DataContext } from '../../../context'
import { BetaNotice } from '../../../juanlab/beta' // juanlab-beta
import { SendToGcwebButton } from '../../../juanlab/GcwebLink' // juanlab
import { removeCharacterWithUndo } from '../../../util'
import { askConfirm } from '../../Confirm'
import { showUndoToast } from '../../UndoToast'
import { BuildCardButton } from '../buildCard'
import { CharacterLevelSelect } from '../CharacterLevelSelect'
import { ConstellationToggle, TalentLevelRows } from '../CharacterLevels'
import { EquippedGrid } from '../EquippedGrid'
import { MemberArt } from '../MemberArt'
import { SheetStats } from '../SheetStats'
import { CharacterName } from '../Trans'
import { CharacterBuilds } from './CharacterBuilds'
import { CharacterTeams } from './CharacterTeams'
import { Section } from './parts'
import { TravelerGenderSelect } from './TravelerGenderSelect'
import { unequipArtifacts } from './unequipArtifacts'

export function Content({
  titleId,
  onClose,
}: {
  titleId: string
  onClose: () => void
}) {
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  return (
    <Box sx={{ px: { xs: 1.5, sm: 2.5 }, pt: 1.5, pb: 2.5 }}>
      <Header titleId={titleId} onClose={onClose} />
      <BetaNotice characterKey={characterKey} />
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            md: '288px minmax(0, 1fr)',
          },
          alignItems: 'start',
          columnGap: 2.5,
          rowGap: 2.5,
          mt: 1.5,
        }}
      >
        <Levels />
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            minWidth: 0,
          }}
        >
          <Gear />
          <Stats />
        </Box>
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 2 }}>
        <CharacterBuilds />
        <CharacterTeams />
      </Box>
    </Box>
  )
}

function Header({
  titleId,
  onClose,
}: {
  titleId: string
  onClose: () => void
}) {
  const { t } = useTranslation(['page_character', 'ui'])
  const database = useDatabase()
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { gender } = useDBMeta()
  const { favorite } = useCharMeta(characterKey)
  const element = getCharEle(characterKey)
  const theme = useTheme()
  // (a phone: the actions as icons, their names in tooltips, so they keep one row)
  const phone = !useMediaQuery(theme.breakpoints.up('sm'))
  const favoriteLabel = favorite
    ? t('card.unfavorite', 'Remove from favorites')
    : t('card.favorite', 'Add to favorites')
  return (
    <Box
      component="header"
      sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
    >
      <ElementIcon
        ele={element}
        iconProps={{ sx: { fontSize: 26, color: `${element}.main` } }}
      />
      <Typography
        id={titleId}
        noWrap
        component="h2"
        sx={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.015em' }}
      >
        <CharacterName characterKey={characterKey} gender={gender} />
      </Typography>
      {!phone && (
        <Box component="span" sx={{ fontSize: 14, flexShrink: 0 }}>
          <StarsDisplay
            stars={getCharStat(characterKey).rarity}
            colored
            inline
          />
        </Box>
      )}
      <IconButton
        aria-label={favoriteLabel}
        aria-pressed={favorite}
        title={favoriteLabel}
        onClick={() =>
          database.charMeta.set(characterKey, { favorite: !favorite })
        }
        sx={{
          color: favorite ? 'error.main' : 'text.secondary',
          mr: 'auto',
        }}
      >
        {favorite ? <FavoriteRoundedIcon /> : <FavoriteBorderRoundedIcon />}
      </IconButton>
      <TravelerGenderSelect />
      <BuildCardButton compact={phone} />
      {/* juanlab: solo con il collegamento a gc-web attivo */}
      <SendToGcwebButton />
      <DeleteButton compact={phone} onDeleted={onClose} />
      <IconButton onClick={onClose} aria-label={t('ui:close')} sx={{ mr: -1 }}>
        <CloseRoundedIcon />
      </IconButton>
    </Box>
  )
}

function DeleteButton({
  compact,
  onDeleted,
}: {
  compact: boolean
  onDeleted: () => void
}) {
  const { t } = useTranslation(['page_character', 'ui', 'charNames_gen'])
  const database = useDatabase()
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { gender } = useDBMeta()
  const teams = useDataManagerEntries(database.teams)
  const name = t(
    `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`
  )
  const onDelete = async () => {
    const count = teams.filter(([, { loadoutData }]) =>
      loadoutData.some(
        (datum) =>
          datum &&
          database.teamChars.get(datum.teamCharId)?.key === characterKey
      )
    ).length
    if (
      count &&
      !(await askConfirm({
        title: t('deleteAsk.title', {
          defaultValue: 'Delete {{name}}?',
          name,
        }),
        detail: t('deleteAsk.detail', {
          defaultValue_one:
            'Leaves the team it is in, with its loadouts. Its weapon and artifacts stay in your inventory.',
          defaultValue_other:
            'Leaves the {{count}} teams it is in, with its loadouts. Its weapon and artifacts stay in your inventory.',
          count,
        }),
        action: t('ui:delete'),
        danger: true,
      }))
    )
      return
    // (closed first: nothing here can draw a character that is gone)
    onDeleted()
    showUndoToast({
      message: t('deleteAsk.done', { defaultValue: '{{name}} deleted', name }),
      undo: removeCharacterWithUndo(database, characterKey),
    })
  }
  const label = t('ui:delete')
  const button = (
    <Button
      variant="outlined"
      color="error"
      size="small"
      aria-label={label}
      startIcon={compact ? undefined : <DeleteOutlineRoundedIcon />}
      onClick={onDelete}
      sx={compact ? { minWidth: 0, px: 1 } : undefined}
    >
      {compact ? <DeleteOutlineRoundedIcon /> : label}
    </Button>
  )
  return compact ? <Tooltip title={label}>{button}</Tooltip> : button
}

function Levels() {
  const { t } = useTranslation('page_character')
  const database = useDatabase()
  const {
    character: { key: characterKey, level, ascension, constellation },
  } = useContext(CharacterContext)
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          sm: 'repeat(2, minmax(0, 1fr))',
          md: 'minmax(0, 1fr)',
        },
        gap: 2,
      }}
    >
      <Box
        sx={{
          position: 'relative',
          height: { xs: 190, sm: 'auto', md: 230 },
          borderRadius: 1.5,
          overflow: 'hidden',
          bgcolor: giTokens.panelDark,
        }}
      >
        <MemberArt
          characterKey={characterKey}
          zoom={5}
          anchorX={0.5}
          anchorY={0.36}
          sizes="1440px"
        />
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <CharacterLevelSelect
          level={level}
          ascension={ascension}
          setBoth={(change) => {
            // (one Traveler, whatever the element)
            const keys = (allTravelerKeys as readonly string[]).includes(
              characterKey
            )
              ? allTravelerKeys
              : [characterKey]
            for (const key of keys) database.chars.set(key, change)
          }}
        />
        <Part title={t('constellations.title')}>
          <ConstellationToggle
            value={constellation}
            onChange={(constellation) =>
              database.chars.set(characterKey, { constellation })
            }
          />
        </Part>
        <Part title={t('talents.title', 'Talents')}>
          <TalentLevelRows
            setTalent={(key, level) =>
              database.chars.set(characterKey, (character) => {
                character.talent[key] = level
              })
            }
          />
        </Part>
      </Box>
    </Box>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Typography
        component="h3"
        sx={{ fontSize: 12.5, fontWeight: 600, color: 'text.secondary' }}
      >
        {title}
      </Typography>
      {children}
    </Box>
  )
}

/** What its screen in the game shows, in this gear */
function Stats() {
  const { t } = useTranslation('page_character')
  const { data } = useContext(DataContext)
  return (
    <Section title={t('statsTitle', 'Stats')}>
      <Box
        sx={{
          px: 1.5,
          py: 1,
          borderRadius: 1,
          bgcolor: giTokens.panelDark,
          boxShadow: `inset 0 0 0 1px ${giTokens.hairline}`,
        }}
      >
        <SheetStats wide data={data} />
      </Box>
    </Section>
  )
}

function Gear() {
  const { t } = useTranslation('page_character')
  const database = useDatabase()
  const {
    character: { key: characterKey, equippedArtifacts, equippedWeapon },
  } = useContext(CharacterContext)
  const location = charKeyToLocCharKey(characterKey)
  const wearing = Object.values(equippedArtifacts).some(
    (id) => !!id && !!database.arts.get(id)
  )
  const unequip = () => {
    const { count, undo } = unequipArtifacts(database, characterKey)
    if (count)
      showUndoToast({
        message: t('unequipArtifactsDone', {
          defaultValue_one: 'Unequipped {{count}} artifact',
          defaultValue_other: 'Unequipped {{count}} artifacts',
          count,
        }),
        undo,
      })
  }
  return (
    <Section
      title={t('gearTitle', 'Gear')}
      action={
        wearing && (
          <Tooltip
            arrow
            describeChild
            title={t(
              'unequipArtifactsTip',
              'Move every artifact this character wears to the inventory, as when gearing another team. The weapon stays: a character always holds one.'
            )}
          >
            <Button
              size="small"
              color="inherit"
              startIcon={<LayersClearRoundedIcon />}
              onClick={unequip}
            >
              {t('unequipArtifacts', 'Unequip artifacts')}
            </Button>
          </Tooltip>
        )
      }
    >
      <BuildEditContext.Provider value={'equipped'}>
        <EquippedGrid
          weaponTypeKey={getCharStat(characterKey).weaponType}
          weaponId={equippedWeapon}
          artifactIds={objKeyMap(allArtifactSlotKeys, (slotKey) =>
            database.arts.get(equippedArtifacts[slotKey])
              ? equippedArtifacts[slotKey]
              : ''
          )}
          setWeapon={(id) => database.weapons.set(id, { location })}
          setArtifact={(slotKey, id) =>
            id
              ? database.arts.set(id, { location })
              : database.arts.set(equippedArtifacts[slotKey], { location: '' })
          }
        />
      </BuildEditContext.Provider>
    </Section>
  )
}
