import {
  CardThemed,
  Fold,
  ModalWrapper,
  NumberInputLazy,
  TextFieldLazy,
} from '@genshin-optimizer/common/ui'
import { arrayMove, deepClone } from '@genshin-optimizer/common/util'
import type {
  AdditiveReactionKey,
  AmpReactionKey,
  ElementKey,
  InfusionAuraElementKey,
} from '@genshin-optimizer/gi/consts'
import {
  allAmpReactionKeys,
  allMultiOptHitModeKeys,
  allowedAdditiveReactions,
  allowedAmpReactions,
} from '@genshin-optimizer/gi/consts'
import type { CustomMultiTarget, CustomTarget } from '@genshin-optimizer/gi/db'
import { initCustomTarget } from '@genshin-optimizer/gi/db'
import { CharacterContext } from '@genshin-optimizer/gi/db-ui'
import { isCharMelee } from '@genshin-optimizer/gi/stats'
import {
  AdditiveReactionModeText,
  AmpReactionModeText,
  DataContext,
  infusionVals,
  showUndoToast,
} from '@genshin-optimizer/gi/ui'
import type { CalcResult } from '@genshin-optimizer/gi/uidata'
import AddIcon from '@mui/icons-material/Add'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import CheckIcon from '@mui/icons-material/Check'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined'
import SwapHorizIcon from '@mui/icons-material/SwapHoriz'
import {
  Box,
  Button,
  ButtonBase,
  IconButton,
  InputAdornment,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useContext, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BonusStatLines } from '../../TeamOptimize/ExtraBuffs'
import {
  DialogHead,
  floatSx,
  stackedBackdrop,
} from '../../TeamOptimize/OptionTile'
import {
  EmptyLine,
  focusSx,
  hairline,
  insetSx,
  numSx,
  quickSx,
  rowHoverSx,
  tokens,
  type,
} from '../../TeamOptimize/ui'
import OptimizationTargetDisplay from '../Tabs/TabOptimize/Components/OptimizationTargetDisplay'
import { TargetSelectorModal } from '../Tabs/TabOptimize/Components/TargetSelectorModal'
import { withAt } from './useCustomTargets'

type Reaction = AmpReactionKey | AdditiveReactionKey

/** The figures that are no hit's damage */
const NOT_HITS = ['basic', 'bonusStats', 'custom', 'character', 'teamBuff']

/**
 * A custom target: its name, and its hits, each a line that opens to edit it. A change is saved at
 * once, so the total follows.
 */
export function CustomTargetEditor({
  target,
  total,
  onChange,
  onDuplicate,
  onDelete,
  onClose,
}: {
  target: CustomMultiTarget
  total?: string
  onChange: (changed: (target: CustomMultiTarget) => CustomMultiTarget) => void
  onDuplicate: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const { t } = useTranslation('page_character')
  const titleId = useId()
  const { name, description, targets: hits } = target
  const [opened, setOpened] = useState<number>()
  const [adding, setAdding] = useState(false)

  const setHits = (
    changed: (hits: readonly CustomTarget[]) => CustomTarget[]
  ) => onChange((target) => ({ ...target, targets: changed(target.targets) }))
  const setHit = (index: number, hit: CustomTarget) =>
    setHits((hits) => hits.map((h, i) => (i === index ? hit : h)))
  const move = (from: number, to: number) => {
    setHits((hits) => {
      const next = [...hits]
      arrayMove(next, from, to)
      return next
    })
    setOpened(to)
  }
  const remove = (index: number) => {
    const removed = hits[index]
    setHits((hits) => hits.filter((_, i) => i !== index))
    setOpened(undefined)
    showUndoToast({
      message: t('customTargets.hitRemoved', 'Hit removed'),
      undo: () => setHits((hits) => withAt(hits, index, removed)),
    })
  }

  return (
    <ModalWrapper
      open
      onClose={onClose}
      containerProps={{ maxWidth: 'md' }}
      slotProps={stackedBackdrop}
      aria-labelledby={titleId}
    >
      <CardThemed sx={floatSx}>
        <DialogHead
          title={
            <span id={titleId}>{t('customTargets.edit', 'Edit target')}</span>
          }
          actions={
            <Box sx={{ display: 'flex' }}>
              <CopyButton text={() => JSON.stringify(target)} />
              <HeadButton
                label={t('multiTarget.duplicate')}
                onClick={onDuplicate}
              >
                <ContentCopyIcon fontSize="small" />
              </HeadButton>
              <HeadButton
                label={t('customTargets.delete', 'Delete')}
                onClick={onDelete}
              >
                <DeleteOutlineIcon fontSize="small" />
              </HeadButton>
            </Box>
          }
          onClose={onClose}
        />
        <Box
          sx={{
            p: tokens.pad,
            display: 'flex',
            flexDirection: 'column',
            gap: 1.5,
          }}
        >
          <TextFieldLazy
            fullWidth
            size="small"
            label={t('customTargets.name', 'Name')}
            value={name}
            onChange={(name) => onChange((target) => ({ ...target, name }))}
          />
          <TextFieldLazy
            fullWidth
            multiline
            size="small"
            label={t('multiTarget.description')}
            value={description ?? ''}
            onChange={(description) =>
              onChange((target) => ({
                ...target,
                description: description || undefined,
              }))
            }
            helperText={
              isJson(description) &&
              t(
                'customTargets.pastedHere',
                'This looks like the text of a target: close this one, then use Import.'
              )
            }
          />
          <Box
            sx={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 1,
              mt: 0.5,
            }}
          >
            <Typography component="h3" sx={type.title}>
              {t('customTargets.hitsTitle', 'Hits')}
            </Typography>
            {total && !!hits.length && (
              <Typography sx={{ ...type.label, ...numSx }}>
                {t('customTargets.total', 'Total')}{' '}
                <Box
                  component="strong"
                  sx={{ ml: 0.5, fontSize: 15, color: 'text.primary' }}
                >
                  {total}
                </Box>
              </Typography>
            )}
          </Box>
          {hits.length ? (
            <Box
              component="ol"
              sx={{
                ...insetSx,
                m: 0,
                p: 0,
                listStyle: 'none',
                overflow: 'hidden',
              }}
            >
              {hits.map((hit, i) => (
                <Box
                  component="li"
                  // biome-ignore lint/suspicious/noArrayIndexKey: a hit is its place in the list
                  key={i}
                  sx={{ '& + &': { borderTop: hairline } }}
                >
                  <HitLine
                    hit={hit}
                    open={opened === i}
                    onToggle={() => setOpened(opened === i ? undefined : i)}
                  >
                    <HitFields hit={hit} onChange={(next) => setHit(i, next)} />
                    <Box
                      sx={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 0.5,
                        color: 'text.secondary',
                      }}
                    >
                      <HeadButton
                        label={t('customTargets.moveUp', 'Move up')}
                        disabled={!i}
                        onClick={() => move(i, i - 1)}
                      >
                        <ArrowUpwardIcon fontSize="small" />
                      </HeadButton>
                      <HeadButton
                        label={t('customTargets.moveDown', 'Move down')}
                        disabled={i === hits.length - 1}
                        onClick={() => move(i, i + 1)}
                      >
                        <ArrowDownwardIcon fontSize="small" />
                      </HeadButton>
                      <HeadButton
                        label={t('multiTarget.duplicate')}
                        onClick={() => {
                          setHits((hits) => withAt(hits, i + 1, deepClone(hit)))
                          setOpened(i + 1)
                        }}
                      >
                        <ContentCopyIcon fontSize="small" />
                      </HeadButton>
                      <HeadButton
                        label={t('customTargets.removeHit', 'Remove this hit')}
                        onClick={() => remove(i)}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </HeadButton>
                    </Box>
                  </HitLine>
                </Box>
              ))}
            </Box>
          ) : (
            <EmptyLine sx={{ minHeight: 48 }}>
              {t('customTargets.noHits', 'No hits yet')}
            </EmptyLine>
          )}
          <Button
            variant="outlined"
            color="inherit"
            startIcon={<AddIcon />}
            onClick={() => setAdding(true)}
            sx={{
              alignSelf: 'flex-start',
              borderStyle: 'dashed',
              color: 'text.secondary',
            }}
          >
            {t('customTargets.addHit', 'Add a hit')}
          </Button>
        </Box>
        <HitPicker
          open={adding}
          onClose={() => setAdding(false)}
          onPick={(path, multi) => {
            setHits((hits) => [...hits, initCustomTarget(path, multi)])
            setOpened(hits.length)
          }}
        />
      </CardThemed>
    </ModalWrapper>
  )
}

function HitPicker({
  open,
  selected,
  onClose,
  onPick,
}: {
  open: boolean
  selected?: string[]
  onClose: () => void
  /** `multi`: how many times it hits */
  onPick: (path: string[], multi?: number) => void
}) {
  const { t } = useTranslation('page_character')
  return (
    <TargetSelectorModal
      title={
        selected
          ? t('customTargets.changeHit', 'Change the hit')
          : t('customTargets.addHit', 'Add a hit')
      }
      showEmptyTargets
      flatOnly
      excludeHeal
      excludeSections={NOT_HITS}
      selected={selected}
      show={open}
      onClose={onClose}
      setTarget={(path, multi) => {
        onClose()
        onPick(path, multi)
      }}
    />
  )
}

const isJson = (text: string | undefined) => {
  if (!text?.trim().startsWith('{')) return false
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

function HeadButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip title={disabled ? '' : label}>
      <span>
        <IconButton
          size="small"
          color="inherit"
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
          sx={{ width: 36, height: 36 }}
        >
          {children}
        </IconButton>
      </span>
    </Tooltip>
  )
}

/** Copies the target as text, to share it or paste it into another character's list */
function CopyButton({ text }: { text: () => string }) {
  const { t } = useTranslation('page_character')
  const [copied, setCopied] = useState<boolean>()
  useEffect(() => {
    if (copied === undefined) return
    const timer = setTimeout(() => setCopied(undefined), 2200)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <HeadButton
      label={
        copied
          ? t('customTargets.copied', 'Copied')
          : copied === false
            ? t('customTargets.notCopied', 'Could not copy to the clipboard')
            : t('customTargets.copy', 'Copy as text, to share or import')
      }
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text())
          setCopied(true)
        } catch {
          setCopied(false)
        }
      }}
    >
      {copied ? (
        <CheckIcon fontSize="small" sx={{ color: 'success.main' }} />
      ) : (
        <ShareOutlinedIcon fontSize="small" />
      )}
    </HeadButton>
  )
}

/** A hit's line: how many times, which hit, and what is set for it; it opens its fields */
function HitLine({
  hit: { weight, path, reaction, hitMode, bonusStats, description },
  open,
  onToggle,
  children,
}: {
  hit: CustomTarget
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const { t } = useTranslation('page_character')
  const statCount = Object.keys(bonusStats).length
  return (
    <>
      <ButtonBase
        component="div"
        onClick={onToggle}
        aria-expanded={open}
        sx={{
          width: '100%',
          minHeight: 44,
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          px: 1.5,
          py: 0.75,
          textAlign: 'left',
          ...rowHoverSx,
          ...focusSx,
          '&:focus-visible': { outlineOffset: -2 },
        }}
      >
        <Typography
          sx={{
            flexShrink: 0,
            minWidth: 36,
            fontSize: 14,
            fontWeight: 650,
            ...numSx,
          }}
        >
          ×{weight}
        </Typography>
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: 1.5,
            rowGap: 0.25,
          }}
        >
          <Box sx={{ flex: '1 1 200px', minWidth: 0, fontSize: 14 }}>
            <OptimizationTargetDisplay
              optimizationTarget={path}
              defaultText={t(
                'customTargets.gone',
                'Not a hit of this character'
              )}
            />
          </Box>
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              columnGap: 1.5,
              ...type.label,
              ...numSx,
            }}
          >
            {reaction && <ReactionText reaction={reaction} />}
            {!!statCount && (
              <span>
                {t('customTargets.bonusStats', {
                  defaultValue_one: '{{count}} bonus stat',
                  defaultValue_other: '{{count}} bonus stats',
                  count: statCount,
                })}
              </span>
            )}
            {hitMode !== 'avgHit' && <span>{t(`hitmode.${hitMode}`)}</span>}
          </Box>
          {description && (
            <Typography
              noWrap
              sx={{ ...type.label, flexBasis: '100%', minWidth: 0 }}
            >
              {description}
            </Typography>
          )}
        </Box>
        <ExpandMoreIcon
          sx={{
            flexShrink: 0,
            fontSize: 20,
            color: 'text.secondary',
            ...quickSx,
            transform: open ? 'rotate(180deg)' : 'none',
          }}
        />
      </ButtonBase>
      <Fold in={open} unmountOnExit>
        <Box
          sx={{
            px: 1.5,
            pt: 1,
            pb: 1.25,
            display: 'flex',
            flexDirection: 'column',
            gap: 1.5,
          }}
        >
          {children}
        </Box>
      </Fold>
    </>
  )
}

function ReactionText({ reaction }: { reaction: Reaction }) {
  return (allAmpReactionKeys as readonly string[]).includes(reaction) ? (
    <AmpReactionModeText reaction={reaction as AmpReactionKey} />
  ) : (
    <AdditiveReactionModeText reaction={reaction as AdditiveReactionKey} />
  )
}

/** The reactions a hit can cause: by its own element, and by an infusion's */
const reactionsOf = (
  node: CalcResult | undefined,
  infusion: InfusionAuraElementKey | undefined
): Reaction[] => {
  const elements = [node?.info.variant, infusion] as (ElementKey | undefined)[]
  return [
    ...new Set(
      elements.flatMap((element) =>
        element
          ? [
              ...(allowedAmpReactions[element] ?? []),
              ...(allowedAdditiveReactions[element] ?? []),
            ]
          : []
      )
    ),
  ]
}

function HitFields({
  hit,
  onChange,
}: {
  hit: CustomTarget
  onChange: (hit: CustomTarget) => void
}) {
  const { t } = useTranslation(['page_character', 'loadout'])
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { data } = useContext(DataContext)
  const [picking, setPicking] = useState(false)
  const { path, weight, hitMode, reaction, infusionAura } = hit
  const node = data.getDisplayAt(path)
  const reactions = reactionsOf(node, infusionAura)
  // (an infusion turns a melee character's own hits; a reaction can be one of an infused hit)
  const infusible =
    path[0] === 'reaction' ||
    (isCharMelee(characterKey) &&
      ['normal', 'charged', 'plunging'].includes(path[0]))
  return (
    <>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.25 }}>
        <NumberInputLazy
          float
          size="small"
          label={t('customTargets.times', 'Times')}
          value={weight}
          onChange={(weight) => onChange({ ...hit, weight })}
          inputProps={{ min: 0.01 }}
          InputProps={{
            startAdornment: <InputAdornment position="start">×</InputAdornment>,
          }}
          sx={{ flex: '0 0 96px' }}
        />
        <Button
          variant="outlined"
          color="inherit"
          startIcon={<SwapHorizIcon />}
          onClick={() => setPicking(true)}
          sx={{ flex: { xs: '1 1 180px', sm: '0 0 auto' }, minHeight: 40 }}
        >
          {t('customTargets.changeHit', 'Change the hit')}
        </Button>
        <HitPicker
          open={picking}
          selected={path}
          onClose={() => setPicking(false)}
          onPick={(path) =>
            onChange({
              ...hit,
              path,
              reaction: undefined,
              infusionAura: undefined,
            })
          }
        />
        {!!reactions.length && (
          <TextField
            select
            size="small"
            label={t('customTargets.reaction', 'Reaction')}
            value={reaction ?? ''}
            onChange={(e) =>
              onChange({
                ...hit,
                reaction: (e.target.value ||
                  undefined) as CustomTarget['reaction'],
              })
            }
            SelectProps={{ displayEmpty: true }}
            InputLabelProps={{ shrink: true }}
            sx={{ flex: '1 1 170px', maxWidth: { sm: 230 } }}
          >
            <MenuItem value="">{t('noReaction')}</MenuItem>
            {reactions.map((key) => (
              <MenuItem key={key} value={key}>
                <ReactionText reaction={key} />
              </MenuItem>
            ))}
          </TextField>
        )}
        <TextField
          select
          size="small"
          label={t('customTargets.dmg', 'DMG')}
          value={hitMode}
          onChange={(e) =>
            onChange({
              ...hit,
              hitMode: e.target.value as CustomTarget['hitMode'],
            })
          }
          sx={{ flex: '1 1 150px', maxWidth: { sm: 190 } }}
        >
          {allMultiOptHitModeKeys.map((key) => (
            <MenuItem key={key} value={key}>
              {t(`hitmode.${key}`)}
            </MenuItem>
          ))}
        </TextField>
        {infusible && (
          <TextField
            select
            size="small"
            label={t('customTargets.infusion', 'Infusion')}
            value={infusionAura ?? ''}
            onChange={(e) =>
              onChange({
                ...hit,
                infusionAura: (e.target.value ||
                  undefined) as CustomTarget['infusionAura'],
                reaction: undefined,
              })
            }
            SelectProps={{ displayEmpty: true }}
            InputLabelProps={{ shrink: true }}
            sx={{ flex: '1 1 100%' }}
          >
            {Object.entries(infusionVals).map(([key, text]) => (
              <MenuItem
                key={key}
                value={key}
                sx={key ? { color: `${key}.main` } : undefined}
              >
                {text}
              </MenuItem>
            ))}
          </TextField>
        )}
        <TextFieldLazy
          multiline
          size="small"
          label={t('customTargets.note', 'Note')}
          value={hit.description}
          onChange={(description) => onChange({ ...hit, description })}
          sx={{ flex: '1 1 100%' }}
        />
      </Box>
      <Box>
        <Typography sx={{ ...type.label, mb: 1 }}>
          {t('customTargets.bonusFor', 'Bonus stats for this hit only')}
        </Typography>
        <BonusStatLines
          stats={hit.bonusStats}
          onChange={(bonusStats) => onChange({ ...hit, bonusStats })}
        />
      </Box>
    </>
  )
}
