import { useDataEntryBase } from '@genshin-optimizer/common/database-ui'
import {
  CardThemed,
  filterToggleValue,
  ListToolbar,
  NoMatches,
  SearchField,
  SolidToggleButtonGroup,
} from '@genshin-optimizer/common/ui'
import { handleMultiSelect } from '@genshin-optimizer/common/util'
import { artifactDefIcon } from '@genshin-optimizer/gi/assets'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactRarityKeys,
  allArtifactSetKeys,
} from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { Translate } from '@genshin-optimizer/gi/i18n'
import { getArtSheet } from '@genshin-optimizer/gi/sheets'
import { getArtSetStat } from '@genshin-optimizer/gi/stats'
import { ArtifactSetName, QuietStars } from '@genshin-optimizer/gi/ui'
import { Box, ToggleButton, Typography } from '@mui/material'
import { Fragment, useDeferredValue, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

const handleRarity = handleMultiSelect([...allArtifactRarityKeys])
const maxRarity = (setKey: ArtifactSetKey) =>
  Math.max(
    ...getArtSetStat(setKey).rarities
  ) as (typeof allArtifactRarityKeys)[number]
const setsOf = (setKey: ArtifactSetKey) =>
  Object.keys(getArtSheet(setKey).setEffects)

export default function TabArtifact() {
  // (the search reads the sets' effects too)
  const { t } = useTranslation([
    'ui',
    'artifactNames_gen',
    ...allArtifactSetKeys.map((key) => `artifact_${key}_gen`),
  ])
  const database = useDatabase()
  const {
    artifact: { rarity },
  } = useDataEntryBase(database.displayArchive)
  const setRarity = (rarity: (typeof allArtifactRarityKeys)[number][]) =>
    database.displayArchive.set({ artifact: { rarity } })
  const [search, setSearch] = useState('')
  const wanted = useDeferredValue(search).trim().toLowerCase()

  const shown = useMemo(
    () =>
      allArtifactSetKeys.filter(
        (key) =>
          rarity.includes(maxRarity(key)) &&
          (!wanted ||
            [
              t(`artifactNames_gen:${key}`),
              ...setsOf(key).map((n) =>
                t(`artifact_${key}_gen:setEffects.${n}`)
              ),
            ].some((text) => text.toLowerCase().includes(wanted)))
      ),
    [rarity, wanted, t]
  )
  const reset = () => {
    setSearch('')
    setRarity([...allArtifactRarityKeys])
  }
  const narrowed = !!search || rarity.length < allArtifactRarityKeys.length
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <ListToolbar
        shown={shown.length}
        total={allArtifactSetKeys.length}
        onReset={narrowed ? reset : undefined}
      >
        <SearchField
          autoFocus
          value={search}
          onChange={setSearch}
          label={t('archive.searchSets', 'Search sets and effects')}
        />
        <SolidToggleButtonGroup
          quiet
          size="small"
          value={filterToggleValue(rarity, allArtifactRarityKeys)}
        >
          {allArtifactRarityKeys.map((star) => (
            <ToggleButton
              key={star}
              value={star}
              onClick={() => setRarity(handleRarity(rarity, star))}
            >
              <QuietStars stars={star} />
            </ToggleButton>
          ))}
        </SolidToggleButtonGroup>
      </ListToolbar>
      {!shown.length && (
        <NoMatches
          title={t('archive.noSets', 'No matching sets')}
          onClear={reset}
        />
      )}
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns:
            'repeat(auto-fill, minmax(min(100%, 380px), 1fr))',
        }}
      >
        {shown.map((setKey) => (
          <SetCard key={setKey} setKey={setKey} />
        ))}
      </Box>
    </Box>
  )
}

/** A set: its picture, name and rarities, and what its pieces do together */
function SetCard({ setKey }: { setKey: ArtifactSetKey }) {
  const { t } = useTranslation('sheet')
  const rarities = [...getArtSetStat(setKey).rarities].sort((a, b) => b - a)
  return (
    <CardThemed
      sx={{
        p: { xs: 1.5, sm: 2 },
        // (off the screen it takes its place, and is drawn when it comes near)
        contentVisibility: 'auto',
        containIntrinsicSize: 'auto 200px',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
        <Box
          className={`grad-${maxRarity(setKey)}star`}
          sx={{
            width: 48,
            height: 48,
            flexShrink: 0,
            borderRadius: '10px',
            overflow: 'hidden',
          }}
        >
          <Box
            component="img"
            src={artifactDefIcon(setKey)}
            alt=""
            loading="lazy"
            decoding="async"
            sx={{ display: 'block', width: '100%', height: '100%' }}
          />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="h2"
            sx={{ fontSize: 15, fontWeight: 650, lineHeight: 1.3 }}
          >
            <ArtifactSetName setKey={setKey} />
          </Typography>
          <Typography
            sx={{ mt: 0.25, fontSize: 12.5, color: 'text.secondary' }}
          >
            {rarities.map((r) => `${r}★`).join(' · ')}
          </Typography>
        </Box>
      </Box>
      <Box
        component="dl"
        sx={{
          m: 0,
          mt: 1.5,
          display: 'grid',
          gridTemplateColumns: 'auto minmax(0, 1fr)',
          columnGap: 1.5,
          rowGap: 1,
          fontSize: 13.5,
          lineHeight: 1.5,
          '& dt': { fontWeight: 650, color: 'text.secondary' },
          '& dd': { m: 0 },
          // (the translated text's own Typography would reset it to the body size)
          '& .MuiTypography-root': {
            fontSize: 'inherit',
            lineHeight: 'inherit',
          },
        }}
      >
        {setsOf(setKey).map((n) => (
          <Fragment key={n}>
            <dt>{t(`${n}set`)}</dt>
            <dd>
              <Translate
                ns={`artifact_${setKey}_gen`}
                key18={`setEffects.${n}`}
              />
            </dd>
          </Fragment>
        ))}
      </Box>
    </CardThemed>
  )
}
