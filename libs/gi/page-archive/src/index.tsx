import { AnvilIcon } from '@genshin-optimizer/common/svgicons'
import { PageHeader } from '@genshin-optimizer/common/ui'
import { FlowerIcon } from '@genshin-optimizer/gi/svgicons'
import PeopleIcon from '@mui/icons-material/People'
import { Box, Skeleton, Tab, Tabs } from '@mui/material'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Navigate,
  Route,
  Link as RouterLink,
  Routes,
  useMatch,
} from 'react-router-dom'
import TabArtifact from './TabArtifact'
import TabCharacter from './TabCharacter'
import TabWeapon from './TabWeapon'

const tabs = [
  { value: 'artifacts', icon: <FlowerIcon /> },
  { value: 'weapons', icon: <AnvilIcon /> },
  { value: 'characters', icon: <PeopleIcon /> },
] as const

/** Every artifact set, weapon and character of the game, whether the player has it or not */
export default function PageArchive() {
  const { t } = useTranslation('ui')
  const match = useMatch({ path: '/archive/:tab', end: false })
  const tab =
    tabs.find(({ value }) => value === match?.params.tab)?.value ?? 'artifacts'
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <PageHeader title={t('tabs.archive')} />
      <Tabs
        component="nav"
        value={tab}
        variant="scrollable"
        scrollButtons={false}
        sx={{
          minHeight: 0,
          borderBottom: 1,
          borderColor: 'divider',
          '& .MuiTab-root': {
            minHeight: 44,
            minWidth: 0,
            px: { xs: 1.25, sm: 2 },
            fontSize: 14,
            color: 'text.secondary',
            transition: 'color .12s',
            '& svg': { fontSize: 18 },
            '&:hover, &.Mui-selected': { color: 'text.primary' },
          },
          '& .MuiTabs-indicator': { height: 2, borderRadius: 1 },
        }}
      >
        {tabs.map(({ value, icon }) => (
          <Tab
            key={value}
            value={value}
            icon={icon}
            iconPosition="start"
            label={t(`tabs.${value}`)}
            component={RouterLink}
            to={`/archive/${value}`}
          />
        ))}
      </Tabs>
      <Suspense fallback={<Skeleton variant="rounded" height={1000} />}>
        <Routes>
          <Route path="artifacts" element={<TabArtifact />} />
          <Route path="weapons" element={<TabWeapon />} />
          <Route path="characters" element={<TabCharacter />} />
          <Route path="*" element={<Navigate to="artifacts" replace />} />
        </Routes>
      </Suspense>
    </Box>
  )
}
