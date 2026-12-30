import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { useOpenedOnce } from '@genshin-optimizer/common/react-util'
import {
  CardThemed,
  DropdownButton,
  InfoTooltipInline,
  ModalWrapper,
  NumberInputLazy,
  SolidToggleButtonGroup,
  useBottomBar,
} from '@genshin-optimizer/common/ui'
import {
  clamp,
  deepClone,
  range,
  shouldShowDevComponents,
} from '@genshin-optimizer/common/util'
import type { Processed, ScanningData } from '@genshin-optimizer/gi/art-scanner'
import { ScanningQueue } from '@genshin-optimizer/gi/art-scanner'
import { artifactAsset, imgAssets } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactRarity,
  ArtifactSetKey,
  ArtifactSlotKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allSubstatKeys,
  artSlotMainKeys,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { cachedArtifact } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import type { IArtifact, ISubstat } from '@genshin-optimizer/gi/good'
import { getArtSetStat } from '@genshin-optimizer/gi/stats'
import { SlotIcon, StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import { countUse } from '@genshin-optimizer/gi/usage'
import {
  getArtifactEfficiency,
  getMainStatDisplayStr,
  randomizeArtifact,
} from '@genshin-optimizer/gi/util'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import LockOpenRoundedIcon from '@mui/icons-material/LockOpenRounded'
import LockRoundedIcon from '@mui/icons-material/LockRounded'
import ShuffleRoundedIcon from '@mui/icons-material/ShuffleRounded'
import {
  Alert,
  Box,
  Button,
  IconButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  ToggleButton,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import {
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useState,
} from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useDeleteGear } from '../../../util'
import { askConfirm } from '../../Confirm'
import { LocationAutocomplete } from '../../character'
import { ARTIFACT_CARD_HEIGHT, GEAR_CARD_WIDTH } from '../../gear/GearCard'
import { showUndoToast } from '../../UndoToast'
import { ArtifactCardObj } from '../ArtifactCard'
import { ArtifactRarityDropdown } from '../ArtifactRarityDropdown'
import { ArtifactSetAutocomplete } from '../ArtifactSetAutocomplete'
import { ArtifactStatWithUnit } from '../ArtifactStatKeyDisplay'
import { ArtifactSetName, ArtifactSetSlotName } from '../ArtifactTrans'
import { PercentBadge } from '../PercentBadge'
import { artifactReducer, mergeScannedInitialValues } from './ArtifactReducer'
import { textsFromImage } from './ScanningUtil'
import { ScreenshotScan } from './ScreenshotScan'
import { SubstatInput } from './SubstatInput'

const allSubstatFilter = new Set(allSubstatKeys)

function getDefaultSlotKey(
  artifactSet?: ArtifactSetKey
): Extract<ArtifactSlotKey, 'flower' | 'circlet'> {
  return artifactSet?.startsWith('Prayers') ? 'circlet' : 'flower'
}

export type ArtifactEditorProps = {
  /** Open while it names an artifact, or is 'new' */
  artifactIdToEdit?: string
  cancelEdit: () => void
  /** Reads screenshots too: chosen, or pasted anywhere on the page */
  allowUpload?: boolean
  /** Stays open after one is added, for the next */
  allowEmpty?: boolean
  disableSet?: boolean
  fixedSlotKey?: ArtifactSlotKey
}

/** (artifacts saved by earlier versions carry empty lines there: none of theirs is locked) */
const withoutEmptyUnactivated = (artifact: IArtifact): IArtifact =>
  artifact.unactivatedSubstats?.some(({ key }) => key)
    ? artifact
    : { ...artifact, unactivatedSubstats: undefined }

/** An artifact's set, stats and rolls: to change one, or to add one by hand or from a screenshot */
export function ArtifactEditor(props: ArtifactEditorProps) {
  const opened = useOpenedOnce(!!props.artifactIdToEdit)
  // (one that reads screenshots listens for a pasted one while closed)
  return opened || props.allowUpload ? <Editor {...props} /> : null
}

function Editor({
  artifactIdToEdit = '',
  cancelEdit,
  allowUpload = false,
  allowEmpty = false,
  disableSet = false,
  fixedSlotKey,
}: ArtifactEditorProps) {
  const [queue] = useState(
    () => new ScanningQueue(textsFromImage, shouldShowDevComponents)
  )
  const { t } = useTranslation(['artifact', 'ui'])
  const titleId = useId()
  const footer = useBottomBar<HTMLDivElement>()

  const database = useDatabase()
  const deleteGear = useDeleteGear()

  const [show, setShow] = useState(false)

  const [artifact, artifactDispatch] = useReducer(artifactReducer, undefined)

  const [scanning, setScanning] = useState<ScanningData>({
    processedNum: 0,
    outstandingNum: 0,
    scanningNum: 0,
    unreadable: [],
  })
  const { processedNum } = scanning
  const queueTotal =
    processedNum + scanning.outstandingNum + scanning.scanningNum

  const [scannedData, setScannedData] = useState(
    undefined as undefined | Omit<Processed, 'artifact'>
  )

  const uploadFiles = useCallback(
    (files?: FileList | null) => {
      if (!files?.length) return
      countUse('import-scan')
      setShow(true)
      queue.addFiles(Array.from(files).map((f) => ({ f, fName: f.name })))
    },
    [queue]
  )
  const artValuesDirty = useDataManagerValues(database.arts)
  const {
    old,
    oldType,
  }: {
    old: ICachedArtifact | undefined
    oldType: 'edit' | 'duplicate' | 'upgrade' | ''
  } = useMemo(() => {
    const databaseArtifact =
      artValuesDirty && artifactIdToEdit && database.arts.get(artifactIdToEdit)
    if (databaseArtifact) return { old: databaseArtifact, oldType: 'edit' }
    if (artifact === undefined) return { old: undefined, oldType: '' }
    const { duplicated, upgraded } =
      artValuesDirty && database.arts.findDups(artifact)
    return {
      old: duplicated[0] ?? upgraded[0],
      oldType: duplicated.length !== 0 ? 'duplicate' : 'upgrade',
    }
  }, [artifact, artifactIdToEdit, database, artValuesDirty])
  const isEdit = oldType === 'edit'
  // an artifact of the inventory keeps its slot, and so does one made for a slot
  const keptSlotKey = isEdit ? old?.slotKey : fixedSlotKey
  const disableEditSlot = !!keptSlotKey

  const { artifact: cArtifact, errors } = useMemo(() => {
    if (!artifact) return { artifact: undefined, errors: [] as ReactNode[] }
    const validated = cachedArtifact(artifact, artifactIdToEdit)
    return validated
  }, [artifact, artifactIdToEdit])

  const artStat = artifact && getArtSetStat(artifact.setKey)
  const reset = useCallback(() => {
    cancelEdit()
    artifactDispatch({ type: 'reset' })
    setScannedData(undefined)
  }, [cancelEdit, artifactDispatch])
  const update = useCallback(
    (newValue: Partial<IArtifact>) => {
      const newStat =
        (newValue.setKey && getArtSetStat(newValue.setKey)) ?? artStat

      function pick<T>(
        value: T | undefined,
        available: readonly T[],
        prefer?: T
      ): T {
        return value && available.includes(value)
          ? value
          : (prefer ?? available[0])
      }

      if (newValue.setKey && newStat) {
        newValue.rarity = pick(
          artifact?.rarity,
          newStat.rarities,
          Math.max(...newStat.rarities)
        ) as ArtifactRarity
        // The slot it has, else the one it is for (e.g. a new artifact from the artifact swap UI), else
        // 'flower' for all sets and 'circlet' for Prayers Set (Which only have circlets).
        newValue.slotKey =
          artifact?.slotKey ?? keptSlotKey ?? getDefaultSlotKey(newValue.setKey)
      }
      // a new artifact starts fully levelled (+20 for 5★): that is what most entered artifacts are
      if (newValue.rarity)
        newValue.level = artifact?.level ?? 4 * newValue.rarity
      if (newValue.level)
        newValue.level = clamp(
          newValue.level,
          0,
          4 * (newValue.rarity ?? artifact?.rarity ?? 5)
        )
      if (newValue.slotKey)
        newValue.mainStatKey = pick(
          artifact?.mainStatKey,
          artSlotMainKeys[newValue.slotKey]
        )

      if (newValue.mainStatKey) {
        newValue.substats = [0, 1, 2, 3].map((i) =>
          artifact && artifact.substats[i].key !== newValue.mainStatKey
            ? artifact!.substats[i]
            : { key: '', value: 0 }
        )
      }
      artifactDispatch({ type: 'update', artifact: newValue })
    },
    [artifact, artStat, artifactDispatch, keptSlotKey]
  )
  const setSubstat = useCallback(
    (index: number, substat: ISubstat, isUnactivatedSubstat: boolean) => {
      const type = isUnactivatedSubstat ? 'unactivatedSubstat' : 'substat'
      artifactDispatch({ type: type, index, substat })
    },
    [artifactDispatch]
  )
  const setInitialSubstatValue = useCallback(
    (index: number, value?: number) => {
      artifactDispatch({ type: 'initialValue', index, value })
    },
    [artifactDispatch]
  )
  const isValid = !errors.length
  const { rarity = 5, level = 0 } = artifact ?? {}
  // Same as above when assigning newValue.slotKey in update.
  const slotKey = artifact?.slotKey ?? keptSlotKey ?? 'flower'
  const { currentEfficiency = 0, maxEfficiency = 0 } = cArtifact
    ? getArtifactEfficiency(cArtifact, allSubstatFilter)
    : {}
  const close = useCallback(() => {
    setShow(false)
    queue.clearQueue()
    reset()
  }, [queue, reset])
  const onClose = async () => {
    // (a new one that is not in the inventory yet)
    const unsaved = !isEdit && !!(queueTotal || artifact)
    if (
      unsaved &&
      !(await askConfirm({
        title: t('editor.discard', 'Discard this artifact?'),
        detail: t('editor.discardDetail', 'It is not in your inventory yet.'),
        action: t('editor.discardAction', 'Discard'),
        danger: true,
      }))
    )
      return
    close()
  }

  const updateSetKey = useCallback(
    (setKey: ArtifactSetKey | '') =>
      update({ setKey: setKey as ArtifactSetKey }),
    [update]
  )
  const setACDisable = useCallback(
    (key: ArtifactSetKey | '') => {
      if (key === '') return true
      //Disable being able to select any of the prayer set unless the current slotkey is circlet
      if (
        disableEditSlot &&
        slotKey !== 'circlet' &&
        (key === 'PrayersForDestiny' ||
          key === 'PrayersForIllumination' ||
          key === 'PrayersForWisdom' ||
          key === 'PrayersToSpringtime')
      )
        return true
      return false
    },
    [disableEditSlot, slotKey]
  )

  // (as text: another artifact that changes meanwhile, in another tab too, leaves what is entered)
  const stored = useMemo(
    () =>
      artValuesDirty && artifactIdToEdit
        ? JSON.stringify(database.arts.get(artifactIdToEdit))
        : undefined,
    [artifactIdToEdit, database, artValuesDirty]
  )
  useEffect(() => {
    if (artifactIdToEdit === 'new') {
      setShow(true)
      artifactDispatch({ type: 'reset' })
    } else if (stored) {
      setShow(true)
      artifactDispatch({
        type: 'overwrite',
        artifact: withoutEmptyUnactivated(JSON.parse(stored)),
      })
    }
  }, [artifactIdToEdit, stored])

  // When there is scanned artifacts and no artifact in editor, put latest scanned artifact in editor
  useEffect(() => {
    if (!processedNum || scannedData) return
    const processed = queue.shiftProcessed()
    if (!processed) return
    const { artifact: scannedArt, ...rest } = processed
    setScannedData(rest)
    artifactDispatch({
      type: 'overwrite',
      // (one already in the inventory, or this one before its upgrade: its first rolls are kept)
      artifact: mergeScannedInitialValues(
        scannedArt,
        database.arts,
        artifactIdToEdit
      ),
    })
  }, [queue, processedNum, scannedData, database, artifactIdToEdit])

  // (not while the page is drawn ahead, out of sight)
  useLayoutEffect(() => {
    const pasteFunc = (e: Event) => {
      // Don't handle paste if targetting the edit team modal
      const target = e.target as HTMLElement
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
        return
      }

      uploadFiles((e as ClipboardEvent).clipboardData?.files)
    }

    if (!allowUpload) return
    window.addEventListener('paste', pasteFunc)
    return () => window.removeEventListener('paste', pasteFunc)
  }, [uploadFiles, allowUpload])

  // register callback to scanning queue
  useEffect(() => {
    queue.callback = setScanning
    return () => {
      queue.callback = () => {}
    }
  }, [queue])

  const added = (id: string) => {
    countUse('add-artifact')
    showUndoToast({
      message: t('editor.addedToast', 'Artifact added'),
      undo: () => database.arts.remove(id),
    })
    if (allowEmpty) reset()
    else close()
  }
  // (another artifact already in the inventory: the same one, or this one before its upgrade)
  const known = !isEdit && old
  const hasSubstat = artifact?.substats.some((s) => s.key)

  return (
    <ModalWrapper
      open={show}
      onClose={onClose}
      aria-labelledby={titleId}
      data-testid="artifact-editor"
    >
      {/* (clipped, not hidden: a hidden overflow would keep the footer from staying in view) */}
      <CardThemed sx={{ overflow: 'clip' }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            px: { xs: 1.5, sm: 2.5 },
            pt: 2,
          }}
        >
          <Box
            className={artifact ? `grad-${rarity}star` : undefined}
            sx={{
              width: 56,
              height: 56,
              flexShrink: 0,
              borderRadius: '12px',
              bgcolor: giTokens.panelDark,
              overflow: 'hidden',
            }}
          >
            <Box
              component="img"
              src={
                artifact
                  ? artifactAsset(artifact.setKey, artifact.slotKey)
                  : imgAssets.slot[slotKey]
              }
              alt=""
              sx={{
                display: 'block',
                width: '100%',
                height: '100%',
                ...(!artifact && { p: 1.5, opacity: 0.5 }),
              }}
            />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              id={titleId}
              component="h2"
              noWrap
              sx={{ fontSize: 17, fontWeight: 650, lineHeight: 1.35 }}
            >
              {artifact ? (
                // (each set's texts are loaded when first needed: not a reason to hide the dialog)
                <Suspense fallback={'\u00a0'}>
                  <ArtifactSetSlotName
                    setKey={artifact.setKey}
                    slotKey={artifact.slotKey}
                  />
                </Suspense>
              ) : (
                t('editor.titleNew', 'Add an artifact')
              )}
            </Typography>
            <Typography noWrap sx={{ fontSize: 13, color: 'text.secondary' }}>
              {artifact ? (
                <ArtifactSetName setKey={artifact.setKey} />
              ) : (
                t('editor.start', 'Choose its set, then enter its stats')
              )}
            </Typography>
          </Box>
          {artifact && (
            <IconButton
              aria-pressed={artifact.lock}
              aria-label={t('ui:locked')}
              title={artifact.lock ? t('ui:locked') : t('ui:unlocked')}
              onClick={() => update({ lock: !artifact.lock })}
              sx={{ color: artifact.lock ? 'text.primary' : 'text.secondary' }}
            >
              {artifact.lock ? <LockRoundedIcon /> : <LockOpenRoundedIcon />}
            </IconButton>
          )}
          <IconButton
            onClick={onClose}
            aria-label={t('ui:close')}
            sx={{ ml: -1, mr: -1 }}
          >
            <CloseRoundedIcon />
          </IconButton>
        </Box>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: 'minmax(0, 1fr)',
              md: 'minmax(0, 9fr) minmax(0, 11fr)',
            },
            alignItems: 'start',
            columnGap: 3,
            rowGap: 2,
            px: { xs: 1.5, sm: 2.5 },
            py: 2,
          }}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {!disableSet && (
              <Box sx={{ display: 'flex', gap: 1 }}>
                <ArtifactSetAutocomplete
                  size="small"
                  artSetKey={artifact?.setKey ?? ''}
                  setArtSetKey={updateSetKey}
                  // (without a set the form is empty: one of the inventory would lose all it has)
                  disableClearable={isEdit}
                  sx={{ flexGrow: 1 }}
                  getOptionDisabled={({ key }) => setACDisable(key)}
                />
                <ArtifactRarityDropdown
                  rarity={artifact ? rarity : undefined}
                  onChange={(r) => update({ rarity: r })}
                  filter={(r) => !!artStat?.rarities?.includes?.(r)}
                  disabled={!artStat}
                />
              </Box>
            )}
            {!disableEditSlot && (
              <SolidToggleButtonGroup
                quiet
                exclusive
                fullWidth
                size="small"
                value={artifact?.slotKey ?? null}
                disabled={!artStat || artifact?.setKey?.startsWith('Prayer')}
                aria-label={t('slot')}
                onChange={(_, slotKey: ArtifactSlotKey | null) =>
                  slotKey && update({ slotKey })
                }
              >
                {allArtifactSlotKeys.map((key) => (
                  <ToggleButton
                    key={key}
                    value={key}
                    aria-label={t(`slotName.${key}`)}
                    title={t(`slotName.${key}`)}
                  >
                    <SlotIcon slotKey={key} />
                  </ToggleButton>
                ))}
              </SolidToggleButtonGroup>
            )}
            <Box
              data-testid="main-stat"
              sx={{ display: 'flex', alignItems: 'center', gap: 2 }}
            >
              <DropdownButton
                variant="outlined"
                color="inherit"
                disabled={!artStat}
                startIcon={
                  artifact?.mainStatKey ? (
                    <StatIcon statKey={artifact.mainStatKey} />
                  ) : undefined
                }
                title={
                  artifact ? (
                    <ArtifactStatWithUnit statKey={artifact.mainStatKey} />
                  ) : (
                    t('mainStat')
                  )
                }
                sx={{ minWidth: 200, height: 40, ...pickerButtonSx }}
              >
                {artSlotMainKeys[slotKey].map((key) => (
                  <MenuItem
                    key={key}
                    selected={artifact?.mainStatKey === key}
                    onClick={() => update({ mainStatKey: key })}
                  >
                    <ListItemIcon>
                      <StatIcon statKey={key} />
                    </ListItemIcon>
                    <ListItemText>
                      <ArtifactStatWithUnit statKey={key} />
                    </ListItemText>
                  </MenuItem>
                ))}
              </DropdownButton>
              {artifact && (
                <Typography
                  sx={{
                    fontSize: 22,
                    fontWeight: 700,
                    letterSpacing: '-0.015em',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {getMainStatDisplayStr(artifact.mainStatKey, rarity, level)}
                </Typography>
              )}
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <NumberInputLazy
                size="small"
                label={t('editor.level')}
                value={level}
                disabled={!artStat}
                inputProps={{ min: 0, max: rarity * 4 }}
                onChange={(next) => next !== level && update({ level: next })}
                sx={{ width: 76, flexShrink: 0 }}
              />
              <SolidToggleButtonGroup
                quiet
                exclusive
                fullWidth
                size="small"
                value={level}
                disabled={!artStat}
                aria-label={t('editor.level')}
                onChange={(_, level: number | null) =>
                  level !== null && update({ level })
                }
                sx={{
                  flex: 1,
                  flexWrap: 'nowrap',
                  gap: 0.5,
                  '& .MuiToggleButtonGroup-grouped': { px: 0.25, minWidth: 0 },
                }}
              >
                {range(0, rarity).map((i) => (
                  <ToggleButton key={i} value={4 * i}>
                    {4 * i}
                  </ToggleButton>
                ))}
              </SolidToggleButtonGroup>
            </Box>
            <LocationAutocomplete
              location={artifact?.location ?? ''}
              setLocation={(location) => update({ location })}
              autoCompleteProps={{ disabled: !artifact }}
              textFieldProps={{ label: t('editor.wornBy', 'Worn by') }}
            />
            {allowUpload && !isEdit && (
              <ScreenshotScan
                onFiles={uploadFiles}
                queue={scanning}
                scanned={scannedData}
                onClear={() => queue.clearQueue()}
              />
            )}
          </Box>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {[0, 1, 2, 3].map((index) => (
              <SubstatInput
                key={index}
                index={index}
                artifact={cArtifact}
                setSubstat={setSubstat}
                setInitialSubstatValue={setInitialSubstatValue}
                onChange={setSubstat}
              />
            ))}
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                minHeight: 28,
                px: 1.25,
                fontSize: 13,
                color: 'text.secondary',
              }}
            >
              {t('editor.curSubEff')}
              <InfoTooltipInline
                title={<Trans t={t} i18nKey="editor.curSubEffDesc" />}
              />
              <Box
                sx={{
                  ml: 'auto',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                }}
              >
                {artifact && (
                  <PercentBadge
                    valid={isValid}
                    max={9}
                    value={isValid ? currentEfficiency : '–'}
                  />
                )}
                {isValid && maxEfficiency - currentEfficiency > 1e-6 && (
                  <span title={t('editor.maxSubEff')}>
                    → {(maxEfficiency * 100).toFixed()}%
                  </span>
                )}
              </Box>
            </Box>
          </Box>
          {known && (
            <Box sx={{ gridColumn: '1 / -1' }}>
              <Typography sx={{ fontSize: 14, fontWeight: 650, mb: 1 }}>
                {oldType === 'duplicate'
                  ? t('editor.dupArt')
                  : t('editor.upArt')}
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${GEAR_CARD_WIDTH}px), 320px))`,
                  gridAutoRows: ARTIFACT_CARD_HEIGHT + 24,
                  gap: 1.5,
                }}
              >
                <Compared label={t('editor.inInventory', 'In your inventory')}>
                  <ArtifactCardObj artifact={known} />
                </Compared>
                {cArtifact && (
                  <Compared label={t('editor.thisOne', 'This one')}>
                    <ArtifactCardObj artifact={cArtifact} />
                  </Compared>
                )}
              </Box>
            </Box>
          )}
          {/* only a hint until the first substat is entered (a fresh +20 artifact "has 0 rolls" by
              definition, which is not a mistake yet) */}
          {!isValid && (
            <Alert
              variant="outlined"
              severity={hasSubstat ? 'error' : 'info'}
              sx={{ gridColumn: '1 / -1' }}
            >
              {errors.map((e, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: messages have no id
                <div key={i}>{e}</div>
              ))}
            </Alert>
          )}
        </Box>
        <Box
          ref={footer}
          sx={{
            position: 'sticky',
            bottom: 0,
            zIndex: 1,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 1,
            px: { xs: 1.5, sm: 2.5 },
            py: 1.25,
            bgcolor: giTokens.panel,
            borderTop: `1px solid ${giTokens.hairlineStrong}`,
          }}
        >
          {isEdit ? (
            <Box
              component="span"
              title={old?.lock ? t('cantDeleteLock') : undefined}
              sx={{ mr: 'auto' }}
            >
              <Button
                color="error"
                variant="outlined"
                disabled={old?.lock}
                startIcon={<DeleteOutlineRoundedIcon />}
                onClick={() => {
                  deleteGear({ artifactIds: [artifactIdToEdit] })
                  close()
                }}
              >
                {t('editor.delete')}
              </Button>
            </Box>
          ) : (
            <Button
              color="inherit"
              disabled={!artifact}
              onClick={() => {
                const cleared = artifact && deepClone(artifact)
                reset()
                if (cleared)
                  showUndoToast({
                    message: t('editor.cleared', 'Cleared'),
                    undo: () => {
                      setShow(true)
                      artifactDispatch({ type: 'overwrite', artifact: cleared })
                    },
                  })
              }}
              sx={{ mr: 'auto' }}
            >
              {t('editor.btnClear')}
            </Button>
          )}
          {process.env['NODE_ENV'] === 'development' && (
            <Button
              color="inherit"
              startIcon={<ShuffleRoundedIcon />}
              onClick={() =>
                artifactDispatch({
                  type: 'overwrite',
                  artifact: randomizeArtifact(artifact),
                })
              }
            >
              {t('editor.btnRandom')}
            </Button>
          )}
          {known && (
            <Button
              variant="outlined"
              color="inherit"
              disabled={!artifact || !isValid}
              onClick={() => {
                const before = deepClone(known)
                database.arts.set(known.id, artifact!)
                showUndoToast({
                  message: t('editor.updatedToast', 'Artifact updated'),
                  undo: () => database.arts.set(before.id, before),
                })
                if (allowEmpty) reset()
                else close()
              }}
            >
              {t('editor.btnUpdate')}
            </Button>
          )}
          <Button
            disabled={!artifact || !isValid}
            startIcon={isEdit ? undefined : <AddRoundedIcon />}
            onClick={() => {
              if (isEdit) {
                database.arts.set(artifactIdToEdit, artifact!)
                close()
              } else added(database.arts.new(artifact!))
            }}
            sx={artifact && isValid ? giCtaSx : undefined}
          >
            {isEdit ? t('editor.btnSave') : t('editor.btnAdd')}
          </Button>
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

const pickerButtonSx = {
  justifyContent: 'flex-start',
  '& .MuiButton-endIcon': { ml: 'auto', color: 'text.secondary' },
} as const

function Compared({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
      <Typography
        sx={{
          height: 24,
          fontSize: 12.5,
          fontWeight: 600,
          color: 'text.secondary',
        }}
      >
        {label}
      </Typography>
      <Box sx={{ flex: 1, minHeight: 0 }}>{children}</Box>
    </Box>
  )
}
