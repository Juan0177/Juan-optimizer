// juanlab: find the best teams, which weapons new TC builds may have: KQM's settings, for every weapon type
import {
  KQM_WEAPON_LIST,
  kqmDefaultExcludedWeapons,
  kqmExcludedWeapons,
  kqmWeaponSource,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { weaponAsset } from '@genshin-optimizer/gi/assets'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { allWeaponTypeKeys } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined'
import {
  Box,
  Button,
  ButtonBase,
  Menu,
  MenuItem,
  Typography,
} from '@mui/material'
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ChooserFrame,
  KqmWeaponGroups,
  SelectionSearch,
  sourceNames,
} from '../KqmChoosers'
import {
  EmptyLine,
  focusSx,
  hairline,
  numSx,
  Pill,
  quickSx,
  selectedSx,
  tokens,
  type,
  useBatches,
} from '../ui'
import type { WeaponSettings } from './weaponSettings'
import { weaponSettingsOf, weaponsOfType } from './weaponSettings'

const weaponsAt = (kqm: TeamOptKqm) =>
  allWeaponTypeKeys.map((type) => ({
    type,
    weapons: weaponsOfType(type, kqm),
  }))

export function WeaponSettingsButton({
  kqm,
  disabled,
  onSave,
}: {
  kqm: TeamOptKqm
  disabled?: boolean
  /** Once, as the window closes, when something has changed */
  onSave: (settings: WeaponSettings) => void
}) {
  const { t } = useTranslation('juanlab')
  const [open, setOpen] = useState(false)
  const on = useMemo(() => {
    const off = kqmExcludedWeapons(kqm)
    return weaponsAt(kqm)
      .flatMap(({ weapons }) => weapons)
      .filter((w) => !off.has(w.key)).length
  }, [kqm])
  return (
    <>
      <Button
        fullWidth
        variant="outlined"
        color="inherit"
        disabled={disabled}
        startIcon={<TuneOutlinedIcon />}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        sx={{ minHeight: 38, justifyContent: 'flex-start', ...numSx }}
      >
        {t('bestTeams.weapons.open')}
        <Box
          component="span"
          sx={{ ml: 'auto', pl: 1, fontWeight: 500, color: 'text.secondary' }}
        >
          {t('bestTeams.weapons.on', { n: on })}
        </Box>
      </Button>
      {open && (
        <WeaponSettingsWindow
          saved={kqm}
          onClose={(next) => {
            setOpen(false)
            if (next) onSave(weaponSettingsOf(next))
          }}
        />
      )}
    </>
  )
}

function WeaponSettingsWindow({
  saved,
  onClose,
}: {
  saved: TeamOptKqm
  onClose: (changed?: TeamOptKqm) => void
}) {
  const { t } = useTranslation([
    'juanlab',
    'page_team',
    'page_weapon',
    'weaponNames_gen',
  ])
  const [kqm, setKqm] = useState(saved)
  const [search, setSearch] = useState('')
  const [selectedOnly, setSelectedOnly] = useState(false)
  const [menu, setMenu] = useState<{
    anchor: HTMLElement
    key: WeaponKey
    refinement: number
  }>()
  const teamOpt = useMemo(() => ({ ...initTeamOpt(), kqm }), [kqm])
  const types = useMemo(() => weaponsAt(kqm), [kqm])
  const all = types.flatMap(({ weapons }) => weapons.map((w) => w.key))
  const off = useMemo(() => kqmExcludedWeapons(kqm), [kqm])
  const setOff = (keys: Iterable<WeaponKey>) =>
    setKqm((now) => ({
      ...now,
      excludedWeapons: [...new Set(keys)],
      weaponList: KQM_WEAPON_LIST,
    }))
  const toggle = useCallback(
    (key: WeaponKey) =>
      setKqm((now) => {
        const keys = kqmExcludedWeapons(now)
        if (!keys.delete(key)) keys.add(key)
        return {
          ...now,
          excludedWeapons: [...keys],
          weaponList: KQM_WEAPON_LIST,
        }
      }),
    []
  )
  const openMenu = useCallback(
    (anchor: HTMLElement, key: WeaponKey, refinement: number) =>
      setMenu({ anchor, key, refinement }),
    []
  )
  const query = useDeferredValue(search).trim().toLocaleLowerCase()
  const nameOf = (key: WeaponKey) => t(`weaponNames_gen:${key}`, key)
  const sourceOf = (key: WeaponKey) => {
    const source = kqmWeaponSource(key)
    return t(`page_team:teamOpt.kqm.source.${source}`, sourceNames[source])
  }
  const shown = types.map(({ type, weapons }) => ({
    type,
    weapons: weapons.filter(
      ({ key }) =>
        (!selectedOnly || !off.has(key)) &&
        (!query ||
          `${nameOf(key)} ${key} ${sourceOf(key)}`
            .toLocaleLowerCase()
            .includes(query))
    ),
  }))
  const count = useBatches(
    shown.reduce((n, { weapons }) => n + weapons.length, 0),
    24,
    12,
    `${query}|${selectedOnly}`
  )
  const idOf = (keys: Iterable<WeaponKey>) =>
    [...new Set(keys)]
      .filter((k) => all.includes(k))
      .sort()
      .join()
  const picks = [
    [
      t('page_team:teamOpt.kqm.defaultSelection', 'Default selection'),
      [...kqmDefaultExcludedWeapons()],
    ],
    [
      t('page_team:teamOpt.kqm.allFour', 'All 4★'),
      all.filter((k) => getWeaponStat(k)?.rarity !== 4),
    ],
    [t('page_team:teamOpt.kqm.allWeapons', 'All weapons'), []],
    [t('page_team:teamOpt.kqm.clearSelection', 'Clear selection'), all],
  ] as const
  let before = 0
  return (
    <ChooserFrame
      title={t('bestTeams.weapons.title')}
      onClose={() => onClose(kqm === saved ? undefined : kqm)}
      picks={picks.map(([label, keys]) => (
        <Pill
          key={label}
          selected={idOf(keys) === idOf(off)}
          onClick={() => setOff(keys)}
        >
          {label}
        </Pill>
      ))}
    >
      <KqmWeaponGroups
        single
        all={all}
        excludedKeys={off}
        teamOpt={teamOpt}
        setTeamOpt={(update) =>
          setKqm((now) => {
            const draft = { ...initTeamOpt(), kqm: structuredClone(now) }
            return (update(draft) ?? draft).kqm ?? now
          })
        }
      />
      <SelectionSearch
        search={search}
        setSearch={setSearch}
        selectedOnly={selectedOnly}
        setSelectedOnly={setSelectedOnly}
        label={t(
          'page_team:teamOpt.kqm.searchWeapons',
          'Search weapons or sources'
        )}
      />
      {shown.map(({ type: weaponType, weapons }) => {
        const visible = weapons.slice(0, Math.max(0, count - before))
        before += weapons.length
        const name = t(`page_weapon:weaponType.${weaponType}`, weaponType)
        return (
          !!visible.length && (
            <Box key={weaponType} role="group" aria-label={name}>
              <Typography component="h3" sx={{ ...type.title, mb: 0.75 }}>
                {name}
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gap: 0.75,
                  gridTemplateColumns: {
                    xs: 'minmax(0, 1fr)',
                    sm: 'repeat(2, minmax(0, 1fr))',
                    md: 'repeat(3, minmax(0, 1fr))',
                  },
                }}
              >
                {visible.map(({ key, refinement }) => (
                  <WeaponTile
                    key={key}
                    weaponKey={key}
                    name={nameOf(key)}
                    source={sourceOf(key)}
                    refinement={refinement}
                    on={!off.has(key)}
                    onToggle={toggle}
                    onRefinement={openMenu}
                  />
                ))}
              </Box>
            </Box>
          )
        )
      })}
      {shown.every(({ weapons }) => !weapons.length) && (
        <EmptyLine>
          {t(
            'page_team:teamOpt.kqm.noMatches',
            'No matches. Change the search or turn off Selected only.'
          )}
        </EmptyLine>
      )}
      <Menu
        open={!!menu}
        anchorEl={menu?.anchor}
        onClose={() => setMenu(undefined)}
        MenuListProps={{ dense: true }}
      >
        {[1, 2, 3, 4, 5].map((r) => (
          <MenuItem
            key={r}
            selected={r === menu?.refinement}
            onClick={() => {
              const key = menu!.key
              setMenu(undefined)
              setKqm((now) => ({
                ...now,
                refinements: { ...now.refinements, [key]: r },
              }))
            }}
            sx={numSx}
          >
            R{r}
          </MenuItem>
        ))}
      </Menu>
    </ChooserFrame>
  )
}

const WeaponTile = memo(function WeaponTile({
  weaponKey,
  name,
  source,
  refinement,
  on,
  onToggle,
  onRefinement,
}: {
  weaponKey: WeaponKey
  name: string
  source: string
  refinement: number
  on: boolean
  onToggle: (key: WeaponKey) => void
  onRefinement: (
    anchor: HTMLElement,
    key: WeaponKey,
    refinement: number
  ) => void
}) {
  const { t } = useTranslation('juanlab')
  return (
    <Box
      sx={(theme) => ({
        display: 'flex',
        height: 48,
        minWidth: 0,
        borderRadius: tokens.radius.control,
        border: on ? '1px solid transparent' : hairline,
        ...quickSx,
        ...(on && selectedSx(theme)),
      })}
    >
      <ButtonBase
        aria-pressed={on}
        aria-label={name}
        onClick={() => onToggle(weaponKey)}
        sx={{
          ...quickSx,
          ...focusSx,
          flex: 1,
          minWidth: 0,
          gap: 1,
          px: 0.75,
          justifyContent: 'flex-start',
          textAlign: 'left',
          fontFamily: 'inherit',
          borderRadius: tokens.radius.control,
          '&:hover': { bgcolor: 'action.hover' },
        }}
      >
        <Box
          component="img"
          src={weaponAsset(weaponKey, true)}
          alt=""
          loading="lazy"
          sx={{ width: 36, height: 36, flexShrink: 0, opacity: on ? 1 : 0.45 }}
        />
        <Box sx={{ minWidth: 0 }}>
          <Typography
            noWrap
            title={name}
            sx={{
              fontSize: 13,
              fontWeight: 600,
              lineHeight: 1.3,
              color: on ? 'text.primary' : 'text.secondary',
            }}
          >
            {name}
          </Typography>
          <Typography noWrap sx={{ ...type.label, fontSize: 11.5 }}>
            {source}
          </Typography>
        </Box>
      </ButtonBase>
      <ButtonBase
        aria-haspopup="menu"
        aria-label={t('bestTeams.weapons.refinement', { name, r: refinement })}
        onClick={(e) => onRefinement(e.currentTarget, weaponKey, refinement)}
        sx={{
          ...quickSx,
          ...focusSx,
          ...numSx,
          width: 40,
          flexShrink: 0,
          fontSize: 13,
          fontWeight: 600,
          color: 'text.secondary',
          borderRadius: tokens.radius.control,
          '&:hover': { color: 'text.primary', bgcolor: 'action.hover' },
        }}
      >
        R{refinement}
      </ButtonBase>
    </Box>
  )
})
