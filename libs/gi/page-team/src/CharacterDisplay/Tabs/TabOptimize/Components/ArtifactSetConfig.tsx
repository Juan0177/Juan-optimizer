import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import {
  CardThemed,
  InfoTooltipInline,
  ModalWrapper,
} from '@genshin-optimizer/common/ui'
import {
  deepClone,
  evalIfFunc,
  isIn,
  objKeyMap,
} from '@genshin-optimizer/common/util'
import type {
  MemberPage,
  MemberPageState,
} from '@genshin-optimizer/engine/team'
import {
  buffStateKey,
  memberPage,
  setBuffsByHand,
  setMemberPageState,
} from '@genshin-optimizer/engine/team'
import { artifactDefIcon } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allArtifactSlotKeys,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtSetExclusion,
  TeamOptBuffState,
} from '@genshin-optimizer/gi/db'
import {
  allArtifactSetExclusionKeys,
  forcedSet,
  handleArtSetExclusion,
} from '@genshin-optimizer/gi/db'
import {
  TeamCharacterContext,
  useDatabase,
  useOptConfig,
} from '@genshin-optimizer/gi/db-ui'
import { Translate } from '@genshin-optimizer/gi/i18n'
import type { DocumentConditional } from '@genshin-optimizer/gi/sheets'
import { getArtSheet } from '@genshin-optimizer/gi/sheets'
import { getArtSetStat } from '@genshin-optimizer/gi/stats'
import { SlotIcon } from '@genshin-optimizer/gi/svgicons'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import type { BuffOption, dataContextObj } from '@genshin-optimizer/gi/ui'
import {
  ArtifactSetName,
  buffStateName,
  buffStateTip,
  DataContext,
  showUndoToast,
} from '@genshin-optimizer/gi/ui'
import { UIData } from '@genshin-optimizer/gi/uidata'
import { setKeysByRarities } from '@genshin-optimizer/gi/util'
import { constant } from '@genshin-optimizer/gi/wr'
import { allNonstackBuffs } from '@genshin-optimizer/gi/wr-types'
import AutoModeIcon from '@mui/icons-material/AutoMode'
import CheckIcon from '@mui/icons-material/Check'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import SearchIcon from '@mui/icons-material/Search'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Divider,
  InputAdornment,
  Menu,
  MenuItem,
  Skeleton,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import {
  Fragment,
  memo,
  Suspense,
  useCallback,
  useContext,
  useDeferredValue,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useBuffsByHand } from '../../../../Buffs/useBuffsByHand'
import {
  DialogHead,
  floatSx,
  stackedBackdrop,
} from '../../../../TeamOptimize/OptionTile'
import {
  FieldLabel,
  focusSx,
  hairline,
  numSx,
  quickSx,
  Segmented,
  selectedSx,
  tokens,
  type,
} from '../../../../TeamOptimize/ui'
import {
  SettingsCard,
  SettingsCardButton,
  SummaryList,
  SummaryRow,
} from './SettingsCard'

type View = 'owned' | 'all' | 'byHand'
type SetInfo = {
  setKey: ArtifactSetKey
  slotCount: Record<ArtifactSlotKey, number>
  slotsOwned: number
  pieces: number
}

// Sets the optimizer can filter (the 1-piece "Prayers" sets are not part of builds).
export const configurableSetKeys = Object.entries(setKeysByRarities)
  .reverse()
  .flatMap(([, sets]) => sets)
  .filter(
    (key) => !key.includes('Prayers') && isIn(allArtifactSetExclusionKeys, key)
  )

/** A set's effects that have a condition the user can turn on, with the bonus they belong to */
function getConditionals(setKey: ArtifactSetKey) {
  const { setEffects } = getArtSheet(setKey)
  return ([2, 4] as const).flatMap((num) =>
    (setEffects[num]?.document ?? [])
      .filter((doc): doc is DocumentConditional => 'states' in doc)
      .map((cond) => ({ num, cond }))
  )
}
const conditionalsBySet = Object.fromEntries(
  configurableSetKeys.map((setKey) => [setKey, getConditionals(setKey)])
) as Record<ArtifactSetKey, ReturnType<typeof getConditionals>>

const NOTHING: readonly TeamOptBuffState[] = []
/** A member's set effects (`[set, condition]`) set by hand to something else than is worked out */
export const setEffectsByHand = (
  page: MemberPage | undefined,
  characterKey: CharacterKey,
  conditional: object,
  /** Those the rotation times for any set: a switch for one doesn't count */
  timed?: ReadonlySet<string>,
  /** What is set for its own pages only (`Team.buffsByHand`), its sets' effects among it */
  forPages: readonly TeamOptBuffState[] = NOTHING
) =>
  allArtifactSetKeys.flatMap((setKey) => {
    const conds = new Set([
      ...Object.keys(
        (conditional as Partial<Record<string, object>>)[setKey] ?? {}
      ),
      ...forPages.flatMap(({ owner, path: [item, cond] }) =>
        owner === characterKey && item === setKey ? [cond] : []
      ),
    ])
    return [...conds].flatMap((cond): [ArtifactSetKey, string][] =>
      !timed?.has(`${setKey}.${cond}`) &&
      page?.stateOf({ owner: characterKey, path: [setKey, cond] }).byHand
        ? [[setKey, cond]]
        : []
    )
  })

/**
 * Which artifact set bonuses the optimizer may use, and the state it counts their effects in. A
 * summary card opens a dialog with one row per set. Mixed builds (pieces of no bonus) are always
 * considered: the optimizer keeps them only when they are better.
 */
export default function ArtifactSetConfig({
  disabled,
  dialogOnly,
  onDialogClose,
  timed,
}: {
  disabled?: boolean
  /** Only the dialog, open at once (e.g. from a summary elsewhere): closing it calls `onDialogClose` */
  dialogOnly?: boolean
  onDialogClose?: () => void
  /** The effects (`set.condition`) Team optimize's rotation times: shown as such, not switched */
  timed?: ReadonlySet<string>
}) {
  const { t } = useTranslation(['page_character_optimize', 'artifactNames_gen'])
  const dataContext = useContext(DataContext)
  const database = useDatabase()
  const {
    teamId,
    teamChar: { key: charKey, conditional, optConfigId },
    teamCharId,
  } = useContext(TeamCharacterContext)
  const { data } = dataContext
  const pageBuffs = useBuffsByHand(teamId, charKey)
  // (Team optimize counts none of what is set for the character's own pages)
  const forPages = dialogOnly ? NOTHING : pageBuffs
  // (`conditional`: at once on a click, before the team is worked out again)
  const page = useMemo(
    () => memberPage(database, teamId, charKey, forPages),
    [database, teamId, charKey, forPages, conditional, data]
  )
  const byHand = useMemo(
    () => setEffectsByHand(page, charKey, conditional, timed, forPages),
    [page, charKey, conditional, timed, forPages]
  )
  const { artSetExclusion } = useOptConfig(optConfigId)!
  const [open, setOpen] = useState(!!dialogOnly)
  const onOpen = useCallback(() => setOpen(true), [])
  const onClose = useCallback(() => {
    setOpen(false)
    onDialogClose?.()
  }, [onDialogClose])

  const total = configurableSetKeys.length
  const isExcluded = useCallback(
    (setKey: ArtifactSetKey, num: 2 | 4) =>
      !!artSetExclusion[setKey as keyof ArtSetExclusion]?.includes(num),
    [artSetExclusion]
  )
  const allowed2 = configurableSetKeys.filter((k) => !isExcluded(k, 2))
  const allowed4 = configurableSetKeys.filter((k) => !isExcluded(k, 4))
  const forced = forcedSet(
    artSetExclusion,
    new Set(database.arts.values.map((a) => a.setKey))
  )

  const describe = (allowed: ArtifactSetKey[]) =>
    allowed.length === total
      ? t('artSetConfig.summary.anySet')
      : allowed.length === 0
        ? t('artSetConfig.summary.noSet')
        : allowed.length === 1
          ? t('artSetConfig.summary.onlySet', {
              name: t(`artifactNames_gen:${allowed[0]}`),
            })
          : t('artSetConfig.summary.someSets', {
              count: allowed.length,
              total,
            })

  return (
    <>
      {!dialogOnly && (
        <SettingsCard
          title={t('artSetConfig.heading')}
          action={
            <SettingsCardButton onClick={onOpen} disabled={disabled}>
              {t('artSetConfig.edit')}
            </SettingsCardButton>
          }
        >
          <SummaryList>
            <SummaryRow
              label={t('artSetConfig.summary.fourPc')}
              value={describe(allowed4)}
            />
            <SummaryRow
              label={t('artSetConfig.summary.twoPc')}
              value={describe(allowed2)}
            />
            {!!artSetExclusion.twoTwo?.length && (
              <SummaryRow
                label={t('artSetConfig.shapes.twoTwo', '2-piece + 2-piece')}
                value={t('artSetConfig.summary.mixedNone')}
              />
            )}
            {!!artSetExclusion.mixed?.length && (
              <SummaryRow
                label={t('artSetConfig.shapes.mixed', 'Mixed pieces')}
                value={t('artSetConfig.summary.mixedNone')}
              />
            )}
            <SummaryRow
              label={t('artSetConfig.summary.effects')}
              value={
                byHand.length
                  ? t('artSetConfig.summary.effectsByHand', {
                      defaultValue: '{{count}} by hand',
                      count: byHand.length,
                    })
                  : t('artSetConfig.summary.effectsAuto', 'Automatic')
              }
            />
          </SummaryList>
          {forced && (
            <Typography variant="caption" color="text.secondary">
              {t('artSetConfig.summary.forced', {
                name: t(`artifactNames_gen:${forced}`),
              })}
            </Typography>
          )}
        </SettingsCard>
      )}

      <ModalWrapper
        open={open}
        onClose={onClose}
        containerProps={{ maxWidth: 'lg' }}
        // (opened from another dialog: a light backdrop over its dark one)
        slotProps={dialogOnly ? stackedBackdrop : undefined}
      >
        {/* overflow: clip (not hidden) so the toolbar and footer can stick while the dialog scrolls */}
        <CardThemed sx={[{ overflow: 'clip' }, !!dialogOnly && floatSx]}>
          <Suspense
            fallback={
              <Skeleton variant="rectangular" width="100%" height={600} />
            }
          >
            <SetConfigDialog
              charKey={charKey}
              dataContext={dataContext}
              teamId={teamId}
              teamCharId={teamCharId}
              optConfigId={optConfigId}
              artSetExclusion={artSetExclusion}
              allowed2={allowed2.length}
              allowed4={allowed4.length}
              page={page}
              forPages={forPages}
              byHand={byHand}
              onClose={onClose}
              database={database}
              timed={timed}
            />
          </Suspense>
        </CardThemed>
      </ModalWrapper>
    </>
  )
}

/** The rows' layout, by the list's width: one line (wide), two (narrower), three (phones) */
const ROW_WIDE = '@container (min-width: 880px)'
const ROW_MID = '@container (min-width: 560px)'

function SetConfigDialog({
  charKey,
  dataContext,
  teamId,
  teamCharId,
  optConfigId,
  artSetExclusion,
  allowed2,
  allowed4,
  page,
  forPages,
  byHand,
  onClose,
  database,
  timed,
}: {
  charKey: CharacterKey
  dataContext: dataContextObj
  teamId: string
  teamCharId: string
  optConfigId: string
  artSetExclusion: ArtSetExclusion
  allowed2: number
  allowed4: number
  /** The states its effects are counted in */
  page: MemberPage | undefined
  /** What is set for the character's own pages only */
  forPages: readonly TeamOptBuffState[]
  /** Those set by hand (`setEffectsByHand`) */
  byHand: readonly [ArtifactSetKey, string][]
  onClose: () => void
  database: ReturnType<typeof useDatabase>
  timed?: ReadonlySet<string>
}) {
  const { t } = useTranslation(['page_character_optimize', 'artifactNames_gen'])
  const total = configurableSetKeys.length

  // How many pieces of each set the user owns, per slot.
  const allArts = useDataManagerValues(database.arts)
  const setInfos = useMemo(() => {
    const counts = objKeyMap(configurableSetKeys, () =>
      objKeyMap(allArtifactSlotKeys, () => 0)
    )
    for (const art of allArts) {
      const c = counts[art.setKey as keyof typeof counts]
      if (c) c[art.slotKey]++
    }
    // in alphabetical order (of the names as shown)
    const { compare } = new Intl.Collator()
    return configurableSetKeys
      .map((setKey): SetInfo => {
        const slotCount = counts[setKey as keyof typeof counts]
        const values = Object.values(slotCount)
        return {
          setKey,
          slotCount,
          slotsOwned: values.filter(Boolean).length,
          pieces: values.reduce((a, b) => a + b, 0),
        }
      })
      .sort((a, b) =>
        compare(
          t(`artifactNames_gen:${a.setKey}`),
          t(`artifactNames_gen:${b.setKey}`)
        )
      )
  }, [allArts, t])
  const ownedCount = setInfos.filter((s) => s.slotsOwned >= 2).length

  const [view, setView] = useState<View>(ownedCount ? 'owned' : 'all')
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search.trim().toLowerCase())
  const setsByHand = new Set(byHand.map(([setKey]) => setKey))
  const shownSets = setInfos.filter(({ setKey, slotsOwned }) => {
    // a search looks through every set, whatever the view
    if (deferredSearch)
      return t(`artifactNames_gen:${setKey}`)
        .toLowerCase()
        .includes(deferredSearch)
    if (view === 'owned') return slotsOwned >= 2
    if (view === 'byHand') return setsByHand.has(setKey)
    return true
  })

  const saveExclusion = useCallback(
    (next: ArtSetExclusion) =>
      database.optConfigs.set(optConfigId, { artSetExclusion: next }),
    [database, optConfigId]
  )
  const toggleSet = useCallback(
    (setKey: ArtifactSetKey, num: 2 | 4) =>
      saveExclusion(
        handleArtSetExclusion(
          artSetExclusion,
          setKey as keyof ArtSetExclusion,
          num
        )
      ),
    [artSetExclusion, saveExclusion]
  )
  const setAll = useCallback(
    (num: 2 | 4, exclude: boolean, except?: ArtifactSetKey) => {
      const next = deepClone(artSetExclusion)
      for (const setKey of configurableSetKeys) {
        const key = setKey as keyof ArtSetExclusion
        const rest = (next[key] ?? []).filter((n) => n !== num)
        const excludeThis = setKey === except ? !exclude : exclude
        if (excludeThis) next[key] = [...rest, num]
        else if (rest.length) next[key] = rest
        else delete next[key]
      }
      saveExclusion(next)
    },
    [artSetExclusion, saveExclusion]
  )
  // (every other set off: every build wears 4 of its pieces)
  const onlyThis4 = useCallback(
    (setKey: ArtifactSetKey) =>
      saveExclusion(
        Object.fromEntries(
          configurableSetKeys
            .filter((other) => other !== setKey)
            .map((other) => [other, [2, 4]])
        ) as ArtSetExclusion
      ),
    [saveExclusion]
  )
  // a build shape allowed or not (both off: every build wears 4 pieces of a set)
  const setShapeRule = useCallback(
    (key: 'twoTwo' | 'mixed', on: boolean) => {
      const next = deepClone(artSetExclusion)
      if (on) delete next[key]
      else next[key] = [2, 4]
      saveExclusion(next)
    },
    [artSetExclusion, saveExclusion]
  )
  // the basic view: a set used (both its bonuses allowed) or not (neither)
  const allowSets = useCallback(
    (setKeys: readonly ArtifactSetKey[], use: boolean) => {
      const next = deepClone(artSetExclusion)
      for (const setKey of setKeys) {
        const key = setKey as keyof ArtSetExclusion
        if (use) delete next[key]
        else next[key] = [2, 4]
      }
      saveExclusion(next)
    },
    [artSetExclusion, saveExclusion]
  )
  const allowSet = useCallback(
    (setKey: ArtifactSetKey, use: boolean) => allowSets([setKey], use),
    [allowSets]
  )
  const forced = forcedSet(
    artSetExclusion,
    new Set(database.arts.values.map((a) => a.setKey))
  )
  const used = configurableSetKeys.filter(
    (k) => (artSetExclusion[k as keyof ArtSetExclusion]?.length ?? 0) < 2
  ).length
  const [advanced, setAdvanced] = useState(false)
  const setEffect = useCallback(
    (path: readonly string[], value?: string) => {
      const ref = { owner: charKey, path: [...path] }
      // (one set for its own pages, as by the Team tab's switches, goes over its other state)
      const onPages = forPages.some(
        (state) => buffStateKey(state) === buffStateKey(ref)
      )
      if (onPages) setBuffsByHand(database, teamId, charKey, [{ ref, value }])
      if (!onPages || value === undefined)
        setMemberPageState(database, teamId, charKey, ref, value)
    },
    [database, teamId, charKey, forPages]
  )
  const resetByHand = () => {
    const { conditional } = database.teamChars.get(teamCharId)!
    const { buffsByHand } = database.teams.get(teamId)!
    for (const path of byHand) setEffect(path)
    showUndoToast({
      message: t('artSetConfig.effectsReset', 'Set effects reset'),
      undo: () => {
        database.teamChars.set(teamCharId, { conditional })
        database.teams.set(teamId, { buffsByHand })
      },
    })
  }

  // Every conditional set effect's states as if the full set were equipped.
  const fakeData = useMemo(
    () =>
      new UIData(
        {
          ...dataContext.data.data[0],
          artSet: objKeyMap(allArtifactSetKeys, () => constant(4)),
          nonStacking: objKeyMap(allNonstackBuffs, () => constant(charKey)),
        },
        undefined
      ),
    [charKey, dataContext]
  )

  return (
    <>
      <DialogHead
        title={t('artSetConfig.heading')}
        info={t(
          'artSetConfig.about',
          'Choose which set bonuses the optimizer may use. An effect that needs a condition counts as your team would have it; click one to set it by hand.'
        )}
        onClose={onClose}
      />

      {/* Toolbar: sticks to the top while the list scrolls (not on phones, where it is tall) */}
      <Box
        sx={{
          position: { xs: 'static', sm: 'sticky' },
          top: 0,
          zIndex: 2,
          bgcolor: 'contentNormal.main',
          borderBottom: hairline,
          px: { xs: 2, sm: 3 },
          py: 1.5,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          columnGap: 2,
          rowGap: 1.25,
        }}
      >
        <TextField
          size="small"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('artSetConfig.search')}
          inputProps={{ 'aria-label': t('artSetConfig.search') }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ fontSize: 18 }} />
              </InputAdornment>
            ),
          }}
          sx={{
            flex: '1 1 200px',
            maxWidth: 260,
            '& .MuiInputBase-root': {
              height: 34,
              fontSize: 13.5,
              borderRadius: tokens.radius.control,
            },
          }}
        />
        <Box sx={{ opacity: search ? 0.5 : 1, ...quickSx }}>
          <Segmented
            size="small"
            aria-label={t('artSetConfig.view.label')}
            value={view}
            onChange={setView}
            options={[
              {
                value: 'owned',
                label: (
                  <ViewLabel count={ownedCount}>
                    {t('artSetConfig.view.owned')}
                  </ViewLabel>
                ),
              },
              {
                value: 'all',
                label: (
                  <ViewLabel count={total}>
                    {t('artSetConfig.view.all')}
                  </ViewLabel>
                ),
              },
              {
                value: 'byHand',
                label: (
                  <ViewLabel count={setsByHand.size}>
                    {t('artSetConfig.view.byHand', 'By hand')}
                  </ViewLabel>
                ),
              },
            ]}
          />
        </Box>
        <Box sx={{ flexGrow: 1 }} />
        {advanced ? (
          <>
            <BulkControl
              label={t('artSetConfig.bulk.label4')}
              allowed={allowed4}
              total={total}
              onAll={() => setAll(4, false)}
              onNone={() => setAll(4, true)}
            />
            <BulkControl
              label={t('artSetConfig.bulk.label2')}
              allowed={allowed2}
              total={total}
              onAll={() => setAll(2, false)}
              onNone={() => setAll(2, true)}
            />
          </>
        ) : (
          <BulkControl
            label={t('artSetConfig.bulk.sets', 'Sets')}
            allowed={used}
            total={total}
            onAll={() => allowSets(configurableSetKeys, true)}
            onNone={() => allowSets(configurableSetKeys, false)}
          />
        )}
        <Tooltip
          title={t(
            'artSetConfig.advancedTip',
            'Choose the 2-piece and 4-piece bonuses separately'
          )}
        >
          <Box
            component="label"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              cursor: 'pointer',
              ...type.label,
              '&:hover': { color: 'text.primary' },
            }}
          >
            <Switch
              size="small"
              checked={advanced}
              onChange={() => setAdvanced((a) => !a)}
            />
            {t('artSetConfig.advanced', 'Advanced')}
          </Box>
        </Tooltip>
      </Box>

      {advanced && (
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: 2,
            rowGap: 0.5,
            px: { xs: 2, sm: 3 },
            py: 1,
            borderBottom: hairline,
          }}
        >
          <Typography sx={{ ...type.label, color: 'text.secondary' }}>
            {t('artSetConfig.shapes.label', 'Builds may have')}
          </Typography>
          <ShapeSwitch
            label={t('artSetConfig.shapes.twoTwo', '2-piece + 2-piece')}
            tip={t(
              'artSetConfig.shapes.twoTwoTip',
              'Two 2-piece bonuses: 2+2+1 and 3+2 builds'
            )}
            on={!artSetExclusion.twoTwo?.length}
            onChange={(on) => setShapeRule('twoTwo', on)}
          />
          <ShapeSwitch
            label={t('artSetConfig.shapes.mixed', 'Mixed pieces')}
            tip={t(
              'artSetConfig.shapes.mixedTip',
              'Pieces whose set no other piece has: 2-piece + 3 mixed, 3-piece + 2 mixed and 5 mixed builds'
            )}
            on={!artSetExclusion.mixed?.length}
            onChange={(on) => setShapeRule('mixed', on)}
          />
        </Box>
      )}

      {/* One row per set */}
      <Box role="list" sx={{ containerType: 'inline-size' }}>
        {shownSets.map(({ setKey, slotCount, slotsOwned, pieces }) => (
          <SetRow
            key={setKey}
            setKey={setKey}
            slotCount={slotCount}
            slotsOwned={slotsOwned}
            pieces={pieces}
            excluded2={
              !!artSetExclusion[setKey as keyof ArtSetExclusion]?.includes(2)
            }
            excluded4={
              !!artSetExclusion[setKey as keyof ArtSetExclusion]?.includes(4)
            }
            charKey={charKey}
            page={page}
            advanced={advanced}
            onUse={allowSet}
            onToggle={toggleSet}
            onOnly4={onlyThis4}
            onEffect={setEffect}
            fakeData={fakeData}
            timed={timed}
          />
        ))}
        {!shownSets.length && (
          <Typography
            color="text.secondary"
            sx={{ px: { xs: 2, sm: 3 }, py: 4, textAlign: 'center' }}
          >
            {t('artSetConfig.empty')}
          </Typography>
        )}
      </Box>

      {/* Footer: sticks to the bottom */}
      <Box
        sx={{
          position: 'sticky',
          bottom: 0,
          zIndex: 2,
          bgcolor: 'contentNormal.main',
          borderTop: hairline,
          px: { xs: 2, sm: 3 },
          py: 1.5,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 1,
        }}
      >
        <Typography sx={{ ...type.label, ...numSx }}>
          {forced
            ? t('artSetConfig.summary.forced', {
                name: t(`artifactNames_gen:${forced}`),
              })
            : advanced
              ? t('artSetConfig.footer.summary', {
                  four: allowed4,
                  two: allowed2,
                  total,
                })
              : t('artSetConfig.footer.using', {
                  defaultValue: 'Using {{count}} of {{total}} sets',
                  count: used,
                  total,
                })}
        </Typography>
        <Box sx={{ flexGrow: 1 }} />
        {!!byHand.length && (
          <Button
            variant="text"
            color="inherit"
            onClick={resetByHand}
            sx={{
              color: 'text.secondary',
              '&:hover': { color: 'text.primary' },
            }}
          >
            {t('artSetConfig.footer.resetByHand', {
              defaultValue_one: 'Reset {{count}} effect',
              defaultValue_other: 'Reset {{count}} effects',
              count: byHand.length,
            })}
          </Button>
        )}
        <Button
          variant="contained"
          sx={[{ px: 2.5 }, giCtaSx]}
          onClick={onClose}
        >
          {t('artSetConfig.footer.done')}
        </Button>
      </Box>
    </>
  )
}

function ViewLabel({
  children,
  count,
}: {
  children: ReactNode
  count: number
}) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', gap: 0.75 }}>
      {children}
      <Box
        component="span"
        sx={{ color: 'text.secondary', fontWeight: 500, ...numSx }}
      >
        {count}
      </Box>
    </Box>
  )
}

/** All or none of the sets' 2-piece or 4-piece bonuses */
function BulkControl({
  label,
  allowed,
  total,
  onAll,
  onNone,
}: {
  label: ReactNode
  allowed: number
  total: number
  onAll: () => void
  onNone: () => void
}) {
  const { t } = useTranslation('page_character_optimize')
  const action = (text: ReactNode, onClick: () => void, off: boolean) => (
    <ButtonBase
      onClick={onClick}
      disabled={off}
      sx={{
        height: 28,
        px: 1,
        borderRadius: tokens.radius.control,
        fontSize: 12.5,
        fontWeight: 600,
        color: 'text.secondary',
        ...quickSx,
        ...focusSx,
        '&:hover': { color: 'text.primary', bgcolor: 'action.hover' },
        '&.Mui-disabled': { opacity: 0.4 },
      }}
    >
      {text}
    </ButtonBase>
  )
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
      <FieldLabel sx={{ mr: 0.5 }}>{label}</FieldLabel>
      {action(t('artSetConfig.bulk.all'), onAll, allowed === total)}
      {action(t('artSetConfig.bulk.none'), onNone, allowed === 0)}
    </Box>
  )
}

interface SetRowProps {
  setKey: ArtifactSetKey
  slotCount: Record<ArtifactSlotKey, number>
  slotsOwned: number
  pieces: number
  excluded2: boolean
  excluded4: boolean
  charKey: CharacterKey
  /** The states its effects are counted in */
  page: MemberPage | undefined
  /** Its 2-piece and 4-piece bonuses apart (else one switch: used or not) */
  advanced: boolean
  onUse: (setKey: ArtifactSetKey, use: boolean) => void
  onToggle: (setKey: ArtifactSetKey, num: 2 | 4) => void
  onOnly4: (setKey: ArtifactSetKey) => void
  onEffect: (path: readonly string[], value: string) => void
  fakeData: UIData
  timed?: ReadonlySet<string>
}

/** (`page` is another one after each click: a row is drawn again when its own effects changed) */
const sameRow = (a: SetRowProps, b: SetRowProps) =>
  (Object.keys(b) as (keyof SetRowProps)[]).every(
    (key) =>
      a[key] === b[key] ||
      (key === 'page' &&
        conditionalsBySet[b.setKey].every(({ cond }) =>
          effectsIn(cond, b.fakeData).every(({ path }) => {
            const ref = { owner: b.charKey, path: [...path] }
            return (
              JSON.stringify(a.page?.stateOf(ref)) ===
              JSON.stringify(b.page?.stateOf(ref))
            )
          })
        ))
  )

const SetRow = memo(function SetRow({
  setKey,
  slotCount,
  slotsOwned,
  pieces,
  excluded2,
  excluded4,
  charKey,
  page,
  advanced,
  onUse,
  onToggle,
  onOnly4,
  onEffect,
  fakeData,
  timed,
}: SetRowProps) {
  const { t } = useTranslation([
    'page_character_optimize',
    'artifactNames_gen',
    'artifact',
  ])
  // (as the set's own text shows them: one whose condition doesn't hold for this character, or
  // needs another of its effects on first, is not shown)
  const conditionals = conditionalsBySet[setKey].filter(
    ({ cond }) => !cond.canShow || fakeData.get(cond.canShow).value
  )
  const rarities = getArtSetStat(setKey).rarities.filter((r) => r >= 3)
  const name = t(`artifactNames_gen:${setKey}`)
  // (a set with conditions on both bonuses names which bonus each is of)
  const bothNums = new Set(conditionals.map((c) => c.num)).size > 1

  return (
    <Box role="listitem" sx={{ '& + &': { borderTop: hairline } }}>
      <Box
        sx={{
          display: 'grid',
          alignItems: 'center',
          columnGap: 2,
          rowGap: 1,
          px: { xs: 2, sm: 3 },
          py: 1.25,
          minHeight: 64,
          gridTemplateColumns: '40px minmax(0, 1fr)',
          gridTemplateAreas: '"icon name" ". pieces" ". effects"',
          [ROW_MID]: {
            gridTemplateColumns: '40px minmax(0, 1fr) auto',
            gridTemplateAreas: '"icon name pieces" ". effects effects"',
          },
          [ROW_WIDE]: {
            gridTemplateColumns:
              '40px minmax(220px, 300px) minmax(0, 1fr) auto',
            gridTemplateAreas: '"icon name effects pieces"',
          },
        }}
      >
        <Box
          component="img"
          src={artifactDefIcon(setKey)}
          alt=""
          loading="lazy"
          sx={{
            gridArea: 'icon',
            width: 40,
            height: 40,
            // sets without two different pieces can't give a bonus
            opacity: slotsOwned >= 2 ? 1 : 0.5,
          }}
        />
        <Box
          sx={{
            gridArea: 'name',
            minWidth: 0,
            opacity: slotsOwned >= 2 ? 1 : 0.6,
          }}
        >
          <Typography
            component="div"
            sx={{
              fontSize: 14,
              fontWeight: 600,
              lineHeight: 1.35,
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
            }}
          >
            <Box
              component="span"
              sx={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              <ArtifactSetName setKey={setKey} />
            </Box>
            <InfoTooltipInline title={<SetBonusText setKey={setKey} />} />
          </Typography>
          <Tooltip
            title={allArtifactSlotKeys
              .map((s) => `${t(`artifact:slotName.${s}`)} ${slotCount[s]}`)
              .join(' · ')}
          >
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.75,
                ...type.label,
                fontSize: 12,
                ...numSx,
              }}
            >
              <span>{rarities.map((r) => `${r}★`).join(' · ')}</span>
              <Box
                component="span"
                sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}
              >
                {allArtifactSlotKeys.map((s) => (
                  <SlotIcon
                    key={s}
                    slotKey={s}
                    iconProps={{
                      sx: {
                        fontSize: 13,
                        color: slotCount[s]
                          ? 'text.secondary'
                          : 'text.disabled',
                        opacity: slotCount[s] ? 1 : 0.5,
                      },
                    }}
                  />
                ))}
              </Box>
              <span>{t('artSetConfig.row.pieces', { count: pieces })}</span>
            </Box>
          </Tooltip>
        </Box>

        {!!conditionals.length && (
          <Box
            sx={{
              gridArea: 'effects',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 0.75,
              minWidth: 0,
            }}
          >
            <Suspense fallback={<Skeleton width={160} height={30} />}>
              {conditionals.map(({ num, cond }, i) => {
                const pieces = bothNums && (
                  <Box
                    component="span"
                    sx={{ color: 'text.secondary', mr: 0.5 }}
                  >
                    {num}-pc
                  </Box>
                )
                if (timed && isTimed(cond, timed, fakeData))
                  // (several conditions in one: a chip each, as when switched)
                  return timedLabels(cond, fakeData).map((label, j) => (
                    <TimedEffectChip
                      // biome-ignore lint/suspicious/noArrayIndexKey: a set's fixed list
                      key={`${i}.${j}`}
                    >
                      {pieces}
                      {label}
                    </TimedEffectChip>
                  ))
                // a 2-piece effect also applies to 4-piece builds
                const off = num === 2 ? excluded2 && excluded4 : excluded4
                return effectsIn(cond, fakeData).map(
                  ({ path, name, options }) => {
                    const state = page?.stateOf({
                      owner: charKey,
                      path: [...path],
                    })
                    return (
                      state && (
                        <EffectControl
                          key={path.join('.')}
                          name={
                            <>
                              {pieces}
                              {condName(name)}
                            </>
                          }
                          options={options}
                          state={state}
                          off={off}
                          num={num}
                          onChange={(value) => {
                            onEffect(path, value)
                            // an effect turned on wants its set: the set used (basic), its bonus (advanced)
                            if (!value || !off) return
                            if (advanced) onToggle(setKey, num)
                            else onUse(setKey, true)
                          }}
                        />
                      )
                    )
                  }
                )
              })}
            </Suspense>
          </Box>
        )}

        <Box
          sx={{
            gridArea: 'pieces',
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
          }}
        >
          {advanced ? (
            <>
              <PieceChip
                label={t('artSetConfig.row.twoPc')}
                ariaLabel={t('artSetConfig.row.allow', { name, num: 2 })}
                on={!excluded2}
                onClick={() => onToggle(setKey, 2)}
              />
              <PieceChip
                label={t('artSetConfig.row.fourPc')}
                ariaLabel={t('artSetConfig.row.allow', { name, num: 4 })}
                on={!excluded4}
                onClick={() => onToggle(setKey, 4)}
              />
              <Tooltip title={t('artSetConfig.row.only4')}>
                <ButtonBase
                  onClick={() => onOnly4(setKey)}
                  aria-label={`${t('artSetConfig.row.only4')}: ${name}`}
                  sx={{
                    height: 30,
                    px: 1,
                    ml: 0.25,
                    borderRadius: tokens.radius.control,
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: 'text.secondary',
                    ...quickSx,
                    ...focusSx,
                    '&:hover': {
                      color: 'text.primary',
                      bgcolor: 'action.hover',
                    },
                  }}
                >
                  {t('artSetConfig.row.only', 'Only')}
                </ButtonBase>
              </Tooltip>
            </>
          ) : (
            <UseSwitch
              name={name}
              on={!(excluded2 && excluded4)}
              // (one bonus only, set in the advanced view: said, not hidden)
              note={
                excluded2 !== excluded4
                  ? excluded4
                    ? t('artSetConfig.row.only2pc', '2-pc only')
                    : t('artSetConfig.row.only4pc', '4-pc only')
                  : undefined
              }
              onChange={(use) => onUse(setKey, use)}
            />
          )}
        </Box>
      </Box>
    </Box>
  )
}, sameRow)

/** One of the build shapes the advanced view allows or not */
function ShapeSwitch({
  label,
  tip,
  on,
  onChange,
}: {
  label: string
  tip: string
  on: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Tooltip title={tip}>
      <Box
        component="label"
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.5,
          cursor: 'pointer',
          ...type.label,
          '&:hover': { color: 'text.primary' },
        }}
      >
        <Switch size="small" checked={on} onChange={() => onChange(!on)} />
        {label}
      </Box>
    </Tooltip>
  )
}

/** The basic view's one switch: the set used (its bonuses allowed) or not */
function UseSwitch({
  name,
  on,
  note,
  onChange,
}: {
  name: string
  on: boolean
  note?: ReactNode
  onChange: (use: boolean) => void
}) {
  const { t } = useTranslation('page_character_optimize')
  return (
    <Box
      component="label"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.75,
        cursor: 'pointer',
      }}
    >
      {note && (
        <Box component="span" sx={{ ...type.label, fontSize: 12 }}>
          {note}
        </Box>
      )}
      <Switch
        checked={on}
        onChange={() => onChange(!on)}
        inputProps={{
          'aria-label': t('artSetConfig.row.use', {
            defaultValue: 'Use {{name}}',
            name,
          }),
        }}
      />
    </Box>
  )
}

/** A set bonus allowed or not: a chip, one click */
function PieceChip({
  label,
  ariaLabel,
  on,
  onClick,
}: {
  label: ReactNode
  ariaLabel: string
  on: boolean
  onClick: () => void
}) {
  return (
    <ButtonBase
      role="switch"
      aria-checked={on}
      aria-label={ariaLabel}
      onClick={onClick}
      sx={(theme) => ({
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0.5,
        height: 30,
        minWidth: 64,
        px: 1.25,
        borderRadius: tokens.radius.control,
        fontSize: 12.5,
        fontWeight: 600,
        ...numSx,
        ...quickSx,
        ...focusSx,
        ...(on
          ? { ...selectedSx(theme), color: 'text.primary' }
          : {
              color: 'text.secondary',
              boxShadow: `inset 0 0 0 1px ${tokens.hairlineStrong}`,
            }),
        '&:hover': {
          color: 'text.primary',
          bgcolor: on
            ? alpha(theme.palette.primary.main, 0.16)
            : 'action.hover',
        },
      })}
    >
      {on && (
        <CheckIcon sx={{ fontSize: 15, color: 'primary.main', ml: -0.25 }} />
      )}
      {label}
    </ButtonBase>
  )
}

/** A condition's name, its element and reaction names as badges (as the effect's own text has them) */
function condName(name: ReactNode): ReactNode {
  if (name && typeof name === 'object' && 'props' in name) {
    const { key18, ns, values } = (name as { props: Record<string, unknown> })
      .props
    if (typeof key18 === 'string' && typeof ns === 'string')
      return (
        <Translate
          ns={ns}
          key18={key18}
          values={values as Record<string, string>}
          useBadge
        />
      )
  }
  return name
}

/** A condition's effects: itself with its states, or several of one state each */
function effectsIn(
  cond: DocumentConditional,
  data: UIData
): { path: readonly string[]; name: ReactNode; options: BuffOption[] }[] {
  if (!('path' in cond))
    return Object.entries(evalIfFunc(cond.states, data)).map(
      ([value, { path, name }]) => ({
        path,
        name,
        options: [{ value, name: undefined }],
      })
    )
  const options = Object.entries(evalIfFunc(cond.states, data)).map(
    ([value, { name }]) => ({ value, name: name ?? value })
  )
  return [{ path: cond.path, name: cond.name, options }]
}

/**
 * A set effect in the state it is counted in: on or off in one click (one state), or its state
 * picked from a menu (stacks). Green while on, as conditions are everywhere in the app. One the
 * rotation times is shown only
 */
function EffectControl({
  name,
  options,
  state,
  off,
  num,
  onChange,
}: {
  name: ReactNode
  options: readonly BuffOption[]
  state: MemberPageState
  /** Its bonus is not allowed: it can't apply */
  off: boolean
  /** The bonus it belongs to */
  num: 2 | 4
  onChange: (value: string) => void
}) {
  const { t } = useTranslation('page_character_optimize')
  const { t: tTeam } = useTranslation('page_team')
  const { value, automatic, byHand, timed } = state
  const several = options.length > 1
  const stateName = (value: string) =>
    value ? (
      several ? (
        buffStateName(options, value)
      ) : (
        tTeam('buffState.on', 'On')
      )
    ) : (
      <OffText />
    )
  const named = (
    <>
      {name}
      <Box component="span" sx={{ color: 'text.secondary' }}>
        {': '}
      </Box>
      {stateName(value)}
    </>
  )
  if (timed)
    return (
      <TimedEffectChip tip={buffStateTip(tTeam, state, several)}>
        {named}
      </TimedEffectChip>
    )
  const label = (
    <>
      {several ? named : name}
      {byHand && (
        <Box component="span" sx={{ color: 'text.secondary', ml: 1 }}>
          {t('artSetConfig.row.byHand', 'By hand')}
        </Box>
      )}
    </>
  )
  const tip = off
    ? t('artSetConfig.row.excludedNote', { num })
    : byHand
      ? ''
      : automatic.from === 'rule' || automatic.from === 'enemyHp'
        ? buffStateTip(tTeam, state, several)
        : t(
            'artSetConfig.row.offTip',
            'Not counted. Turn it on if your rotation has it.'
          )
  if (!several)
    return (
      <EffectChip
        on={!!value}
        off={off}
        tip={tip}
        onClick={() => onChange(value ? '' : options[0].value)}
      >
        {label}
      </EffectChip>
    )
  return (
    <EffectMenu
      state={state}
      off={off}
      tip={tip}
      label={label}
      options={options}
      stateName={stateName}
      onPick={onChange}
    />
  )
}

/** Whether the rotation times a set effect (each of its states' own, for one of several) */
const isTimed = (
  cond: DocumentConditional,
  timed: ReadonlySet<string>,
  data: UIData
) =>
  'path' in cond
    ? timed.has(cond.path.join('.'))
    : Object.values(evalIfFunc(cond.states, data)).every(({ path }) =>
        timed.has(path.join('.'))
      )

/**
 * A timed effect's labels: its name, with its states when it has two (Blizzard Strayer's "Enemy is"
 * reads as nothing alone); several conditions in one: each one's
 */
function timedLabels(cond: DocumentConditional, data: UIData): ReactNode[] {
  const states = Object.values(evalIfFunc(cond.states, data))
  if (!('path' in cond)) return states.map((st) => condName(st.name))
  if (states.length !== 2) return [condName(cond.name)]
  return [
    <>
      {condName(cond.name)}
      {': '}
      {states.map((st, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a condition's fixed states
        <Fragment key={i}>
          {i > 0 && ' / '}
          {st.name}
        </Fragment>
      ))}
    </>,
  ]
}

/** A set effect the rotation turns on and off for each hit: shown, not switched */
function TimedEffectChip({
  children,
  tip,
}: {
  children: ReactNode
  tip?: string
}) {
  const { t } = useTranslation('page_character_optimize')
  return (
    <Tooltip
      title={
        tip ??
        t(
          'artSetConfig.row.timedTip',
          'Team optimize turns this on and off for each hit, as your rotation triggers it'
        )
      }
    >
      <Box
        sx={(theme) => ({
          ...effectSx(false, false)(theme),
          cursor: 'default',
          '&:hover': {},
        })}
      >
        <AutoModeIcon sx={{ fontSize: 15, color: 'text.secondary' }} />
        <span>{children}</span>
        <Box component="span" sx={{ color: 'text.disabled', flexShrink: 0 }}>
          {t('artSetConfig.row.timed', 'From rotation')}
        </Box>
      </Box>
    </Tooltip>
  )
}

function OffText() {
  const { t } = useTranslation('page_character_optimize')
  return <>{t('artSetConfig.row.effectOff', 'Off')}</>
}

const effectSx =
  (on: boolean, off: boolean) => (theme: Parameters<typeof selectedSx>[0]) => {
    const { success } = theme.palette
    return {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 0.75,
      maxWidth: '100%',
      minHeight: 30,
      px: 1.25,
      py: 0.375,
      borderRadius: tokens.radius.control,
      fontSize: 12.5,
      fontWeight: 500,
      lineHeight: 1.3,
      textAlign: 'left' as const,
      color: on ? 'text.primary' : 'text.secondary',
      bgcolor: on ? alpha(success.main, 0.12) : 'transparent',
      boxShadow: `inset 0 0 0 1px ${on ? alpha(success.main, 0.45) : tokens.hairlineStrong}`,
      opacity: off ? 0.45 : 1,
      ...quickSx,
      ...focusSx,
      '&:hover': {
        color: 'text.primary',
        bgcolor: on ? alpha(success.main, 0.18) : 'action.hover',
      },
    }
  }

/** A condition with one state: on or off */
function EffectChip({
  on,
  off,
  tip,
  onClick,
  children,
}: {
  on: boolean
  off: boolean
  tip: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip title={tip} describeChild>
      <ButtonBase
        role="switch"
        aria-checked={on}
        onClick={onClick}
        sx={effectSx(on, off)}
      >
        <Box
          component="span"
          sx={(theme) => ({
            display: 'inline-grid',
            placeItems: 'center',
            width: 14,
            height: 14,
            flexShrink: 0,
            borderRadius: '4px',
            ...(on
              ? {
                  bgcolor: 'success.main',
                  color: theme.palette.background.default,
                }
              : { boxShadow: `inset 0 0 0 1.5px ${tokens.hairlineStrong}` }),
          })}
        >
          {on && <CheckIcon sx={{ fontSize: 12 }} />}
        </Box>
        <Box component="span" sx={{ minWidth: 0 }}>
          {children}
        </Box>
      </ButtonBase>
    </Tooltip>
  )
}

/** A condition with several states (stacks): the current one, the others in a menu */
function EffectMenu({
  state: { value, automatic, byHand },
  off,
  tip,
  label,
  options,
  stateName,
  onPick,
}: {
  state: MemberPageState
  off: boolean
  tip: string
  label: ReactNode
  options: readonly BuffOption[]
  stateName: (value: string) => ReactNode
  onPick: (value: string) => void
}) {
  const { t } = useTranslation('page_team')
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const pick = (value: string) => {
    setAnchor(null)
    onPick(value)
  }
  return (
    <>
      <Tooltip title={anchor ? '' : tip} describeChild>
        <ButtonBase
          onClick={(e) => setAnchor(e.currentTarget)}
          aria-haspopup="menu"
          aria-expanded={!!anchor}
          sx={effectSx(!!value, off)}
        >
          <Box component="span" sx={{ minWidth: 0 }}>
            {label}
          </Box>
          <ExpandMoreIcon
            sx={{ fontSize: 16, color: 'text.secondary', mr: -0.5 }}
          />
        </ButtonBase>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      >
        {!!automatic.value && (
          <MenuItem selected={!byHand} onClick={() => pick(automatic.value)}>
            {t('buffState.automatic', 'Automatic')}
            <Box component="span" sx={{ color: 'text.secondary', ml: 0.75 }}>
              {stateName(automatic.value)}
            </Box>
          </MenuItem>
        )}
        {!!automatic.value && <Divider />}
        {['', ...options.map((o) => o.value)].map((option) => (
          <MenuItem
            key={option}
            selected={(byHand || !automatic.value) && value === option}
            onClick={() => pick(option)}
          >
            {stateName(option)}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

function SetBonusText({ setKey }: { setKey: ArtifactSetKey }) {
  const { t } = useTranslation('sheet')
  return (
    <Suspense
      fallback={<Skeleton variant="rectangular" width={300} height={120} />}
    >
      <Box sx={{ display: 'grid', gap: 1.5 }}>
        {([2, 4] as const).map((num) => (
          <Box key={num}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {t(`${num}set`)}
            </Typography>
            <Typography variant="body2">
              <Translate
                ns={`artifact_${setKey}_gen`}
                key18={`setEffects.${num}`}
              />
            </Typography>
          </Box>
        ))}
      </Box>
    </Suspense>
  )
}
