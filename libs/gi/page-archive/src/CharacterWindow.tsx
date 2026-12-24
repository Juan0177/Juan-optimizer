import { StarsDisplay } from '@genshin-optimizer/common/ui'
import { range } from '@genshin-optimizer/common/util'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { maxConstellationCount } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { TalentSheetElementKey } from '@genshin-optimizer/gi/sheets'
import { getCharSheet } from '@genshin-optimizer/gi/sheets'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  CharacterName,
  DocumentDisplay,
  iconAsset,
  TalentIcon,
} from '@genshin-optimizer/gi/ui'
import { Box, Skeleton, Typography } from '@mui/material'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { ArchiveWindow, Labelled } from './ArchiveWindow'

/** "Cryo · Bow", with their icons */
export function ElementAndWeapon({
  characterKey,
}: {
  characterKey: CharacterKey
}) {
  const { t } = useTranslation(['sheet_gen', 'page_weapon'])
  const element = getCharEle(characterKey)
  const { weaponType } = getCharStat(characterKey)
  return (
    <>
      <Labelled
        icon={
          <ElementIcon
            ele={element}
            iconProps={{ color: element, sx: { fontSize: 14 } }}
          />
        }
      >
        {t(`sheet_gen:element.${element}`)}
      </Labelled>
      <Labelled
        icon={
          <img
            src={imgAssets.weaponTypes[weaponType]}
            alt=""
            width={16}
            height={16}
            style={{ opacity: 0.8 }}
          />
        }
      >
        {t(`page_weapon:weaponType.${weaponType}`)}
      </Labelled>
    </>
  )
}

/** A character of the game: talents, passives and constellations */
export function CharacterWindow({
  characterKey,
  onClose,
}: {
  characterKey: CharacterKey | undefined
  onClose: () => void
}) {
  const { gender } = useDBMeta()
  return (
    <ArchiveWindow
      shown={characterKey}
      onClose={onClose}
      maxWidth="lg"
      picture={(key) => ({
        src: iconAsset(key, gender),
        rarity: getCharStat(key).rarity,
      })}
      name={(key) => <CharacterName characterKey={key} gender={gender} />}
      detail={(key) => (
        <>
          <Box
            component="span"
            sx={{ display: 'inline-flex', fontSize: 15, lineHeight: 1 }}
          >
            <StarsDisplay stars={getCharStat(key).rarity} colored inline />
          </Box>
          <ElementAndWeapon characterKey={key} />
        </>
      )}
    >
      {(key) => (
        <Suspense
          fallback={<Skeleton variant="rounded" height={600} sx={{ mt: 2 }} />}
        >
          <About characterKey={key} />
        </Suspense>
      )}
    </ArchiveWindow>
  )
}

function About({ characterKey }: { characterKey: CharacterKey }) {
  const { t } = useTranslation(['sheet_gen', 'page_team', 'page_character'])
  const { gender } = useDBMeta()
  const sheet = getCharSheet(characterKey, gender)
  const groups: [title: string, [TalentSheetElementKey, string][]][] = [
    [
      t('page_character:tabs.talent'),
      [
        ['auto', t('talents.auto')],
        ['skill', t('talents.skill')],
        ['burst', t('talents.burst')],
        ['sprint', t('talents.altSprint')],
        ['passive1', t('unlockPassive1')],
        ['passive2', t('unlockPassive2')],
        ['passive3', t('unlockPassive3')],
        ['passive', t('page_team:talents.passive', 'Passive')],
        ['lockedPassive', t('unlockLockedPassive')],
      ],
    ],
    [
      t('page_character:constellations.title'),
      range(1, maxConstellationCount).map((level) => [
        `constellation${level}` as TalentSheetElementKey,
        t('constellationLvl', { level }),
      ]),
    ],
  ]
  return groups.map(([title, talents]) => (
    <Box key={title} component="section" sx={{ mt: 2.5 }}>
      <Typography component="h3" sx={{ mb: 1, fontSize: 15, fontWeight: 650 }}>
        {title}
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gap: 1,
          gridTemplateColumns:
            'repeat(auto-fill, minmax(min(100%, 300px), 1fr))',
        }}
      >
        {talents.map(([talentKey, kind]) => {
          const talent = sheet.getTalentOfKey(talentKey)
          if (!talent) return null
          return (
            <Box
              key={talentKey}
              sx={{ p: 1.5, borderRadius: 1, bgcolor: giTokens.panelDark }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <TalentIcon src={talent.img} size={40} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography
                    component="h4"
                    sx={{
                      fontSize: 14.5,
                      fontWeight: 650,
                      lineHeight: 1.3,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {talent.name}
                  </Typography>
                  <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
                    {kind}
                  </Typography>
                </Box>
              </Box>
              {!!talent.sections && (
                <Box
                  sx={{
                    mt: 1,
                    '& .MuiTypography-root': {
                      fontSize: 13.5,
                      lineHeight: 1.55,
                    },
                  }}
                >
                  <DocumentDisplay sections={talent.sections} hideDesc />
                </Box>
              )}
            </Box>
          )
        })}
      </Box>
    </Box>
  ))
}
