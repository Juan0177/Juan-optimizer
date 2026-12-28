import {
  useDataEntryBase,
  useDataManagerKeys,
  useDataManagerValues,
} from '@genshin-optimizer/common/database-ui'
import {
  EmptyState,
  ListToolbar,
  NoMatches,
  notePendingNavigation,
  PageHeader,
  SearchField,
  SortByButton,
  VirtualGrid,
} from '@genshin-optimizer/common/ui'
import { filterFunction, sortFunction } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allCharacterRarityKeys,
  allElementKeys,
  allWeaponTypeKeys,
  isCharacterKey,
} from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import type { CharacterSortKey } from '@genshin-optimizer/gi/ui'
import {
  CHARACTER_CARD_HEIGHT,
  CharacterCard,
  CharacterEditor,
  CharacterRarityToggle,
  CharacterSingleSelectionModal,
  characterFilterConfigs,
  characterSortConfigs,
  characterSortMap,
  ElementToggle,
  EnkaImportButton,
  useCharSelectionCallback,
  WeaponToggle,
} from '@genshin-optimizer/gi/ui'
import AddIcon from '@mui/icons-material/Add'
import PeopleIcon from '@mui/icons-material/People'
import { Box, Button } from '@mui/material'
import {
  Suspense,
  useCallback,
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useMatch, useNavigate } from 'react-router-dom'

const sortKeys = Object.keys(characterSortMap) as CharacterSortKey[]

export default function PageCharacter() {
  const database = useDatabase()
  const navigate = useNavigate()
  const {
    params: { characterKey: characterKeyRaw },
  } = useMatch({ path: '/characters/:characterKey', end: false }) ?? {
    params: {},
  }
  const characterKey =
    characterKeyRaw && isCharacterKey(characterKeyRaw) ? characterKeyRaw : null
  // (a link to a character not added yet adds it, and one to none leads to the list)
  useLayoutEffect(() => {
    if (characterKey) database.chars.getWithInitWeapon(characterKey)
    else if (characterKeyRaw) navigate('/characters')
  }, [characterKey, characterKeyRaw, navigate, database])

  const { t } = useTranslation([
    'page_character',
    // Always load these 2 so character names are loaded for searching/sorting
    'charNames_gen',
  ])

  const { weaponType, element, rarity, sortType, ascending } = useDataEntryBase(
    database.displayCharacter
  )
  const [searchTerm, setSearchTerm] = useState('')
  const deferredSearchTerm = useDeferredValue(searchTerm)
  const [adding, setAdding] = useState(false)
  const editCharacter = useCharSelectionCallback()

  const favorites = useDataManagerValues(database.charMeta)
  const charKeys = useDataManagerKeys(database.chars)
  const shownKeys = useMemo(
    () =>
      favorites &&
      charKeys
        .filter(
          filterFunction(
            { element, weaponType, rarity, name: deferredSearchTerm },
            characterFilterConfigs(database)
          )
        )
        .sort(
          sortFunction(
            characterSortMap[sortType] ?? [],
            ascending,
            characterSortConfigs(database),
            ['new', 'favorite']
          )
        ),
    [
      database,
      favorites,
      charKeys,
      element,
      weaponType,
      rarity,
      deferredSearchTerm,
      sortType,
      ascending,
    ]
  )

  const filtered =
    !!searchTerm ||
    element.length < allElementKeys.length ||
    weaponType.length < allWeaponTypeKeys.length ||
    rarity.length < allCharacterRarityKeys.length
  const reset = () => {
    setSearchTerm('')
    database.displayCharacter.set({
      element: [...allElementKeys],
      weaponType: [...allWeaponTypeKeys],
      rarity: [...allCharacterRarityKeys],
    })
  }

  const card = useCallback(
    (key: string) => (
      <CharacterCard
        characterKey={key as CharacterKey}
        onClick={() => {
          // the editor takes a moment to render: show the progress bar meanwhile
          notePendingNavigation()
          navigate(`/characters/${key}`)
        }}
      />
    ),
    [navigate]
  )

  return (
    <Box display="flex" flexDirection="column" gap={1.5}>
      {characterKey && (
        <CharacterEditor
          characterKey={characterKey}
          onClose={() => navigate('/characters')}
        />
      )}
      <Suspense fallback={false}>
        <CharacterSingleSelectionModal
          newFirst
          show={adding}
          onHide={() => setAdding(false)}
          onSelect={editCharacter}
        />
      </Suspense>
      <PageHeader
        title={t('ui:tabs.characters')}
        count={charKeys.length}
        actions={
          <>
            <EnkaImportButton variant="outlined" color="inherit" />
            <Button
              sx={giCtaSx}
              startIcon={<AddIcon />}
              onClick={() => setAdding(true)}
            >
              {t('header.add')}
            </Button>
          </>
        }
      />
      {charKeys.length === 0 ? (
        <EmptyState
          icon={<PeopleIcon />}
          title={t('empty.title')}
          description={t('empty.description')}
          actions={
            <>
              <EnkaImportButton />
              <Button
                variant="outlined"
                color="inherit"
                onClick={() => setAdding(true)}
                startIcon={<AddIcon />}
              >
                {t('empty.add')}
              </Button>
            </>
          }
        />
      ) : (
        <ListToolbar
          shown={shownKeys.length}
          total={charKeys.length}
          onReset={filtered ? reset : undefined}
          end={
            <SortByButton
              sortKeys={sortKeys}
              value={sortType}
              onChange={(sortType) => {
                if (sortType !== 'new')
                  database.displayCharacter.set({ sortType })
              }}
              ascending={ascending}
              onChangeAsc={(ascending) =>
                database.displayCharacter.set({ ascending })
              }
            />
          }
        >
          <SearchField
            autoFocus
            value={searchTerm}
            onChange={setSearchTerm}
            label={t('toolbar.search', 'Search characters')}
          />
          <ElementToggle
            value={element}
            onChange={(element) => database.displayCharacter.set({ element })}
          />
          <WeaponToggle
            value={weaponType}
            onChange={(weaponType) =>
              database.displayCharacter.set({ weaponType })
            }
          />
          <CharacterRarityToggle
            value={rarity}
            onChange={(rarity) => database.displayCharacter.set({ rarity })}
          />
        </ListToolbar>
      )}
      {charKeys.length > 0 && !shownKeys.length && (
        <NoMatches
          title={t('empty.noMatches', 'No matching characters')}
          onClear={reset}
        />
      )}
      <VirtualGrid
        ids={shownKeys}
        minWidth={276}
        rowHeight={CHARACTER_CARD_HEIGHT}
        fillsPage
      >
        {card}
      </VirtualGrid>
    </Box>
  )
}
