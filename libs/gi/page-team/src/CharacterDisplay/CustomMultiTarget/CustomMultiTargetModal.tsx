import { CardThemed, ModalWrapper, usePrev } from '@genshin-optimizer/common/ui'
import { deepClone } from '@genshin-optimizer/common/util'
import type { CustomMultiTarget } from '@genshin-optimizer/gi/db'
import { initCustomMultiTarget } from '@genshin-optimizer/gi/db'
import { DataContext, showUndoToast } from '@genshin-optimizer/gi/ui'
import { UIData } from '@genshin-optimizer/gi/uidata'
import { useCounted } from '@genshin-optimizer/gi/usage'
import AddIcon from '@mui/icons-material/Add'
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded'
import FileUploadOutlinedIcon from '@mui/icons-material/FileUploadOutlined'
import { Box, Button, ButtonBase, Skeleton, Typography } from '@mui/material'
import { Suspense, useContext, useId, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { DialogHead } from '../../TeamOptimize/OptionTile'
import {
  EmptyLine,
  focusSx,
  hairline,
  insetSx,
  numSx,
  rowHoverSx,
  tokens,
  type,
} from '../../TeamOptimize/ui'
import { CustomTargetEditor } from './CustomTargetEditor'
import { ImportCustomTarget } from './ImportCustomTarget'
import { useCustomTargets } from './useCustomTargets'

/** The character's custom targets: several hits, weighted, optimized as one */
export function CustomMultiTargetModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const titleId = useId()
  useCounted('multi-target', open)
  return (
    <ModalWrapper
      open={open}
      onClose={onClose}
      containerProps={{ maxWidth: 'md' }}
      aria-labelledby={titleId}
    >
      <CardThemed>
        <Suspense
          fallback={
            <Skeleton variant="rectangular" width="100%" height={320} />
          }
        >
          <Content titleId={titleId} onClose={onClose} />
        </Suspense>
      </CardThemed>
    </ModalWrapper>
  )
}

function Content({
  titleId,
  onClose,
}: {
  titleId: string
  onClose: () => void
}) {
  const { t } = useTranslation(['page_character', 'page_character_optimize'])
  const { targets, add, change, remove } = useCustomTargets()
  const [editing, setEditing] = useState<number>()
  const [importing, setImporting] = useState(false)
  // (a new one opens at once, when it is in the list)
  const [opening, setOpening] = useState(false)
  if (usePrev(targets) !== targets && opening) {
    setOpening(false)
    setEditing(targets.length - 1)
  }
  const edited = editing === undefined ? undefined : targets[editing]
  const { data } = useContext(DataContext)
  const totalOf = (index: number) => {
    const total =
      targets[index].targets.length > 0 &&
      data.getDisplayAt(['custom', `${index}`])
    return total ? Math.round(total.value).toLocaleString('en-US') : undefined
  }

  const deleteTarget = (index: number) => {
    const { name } = targets[index]
    setEditing(undefined)
    showUndoToast({
      undo: remove(index),
      message: t('page_character:customTargets.deleted', {
        defaultValue: '“{{name}}” deleted',
        name,
      }),
    })
  }
  const duplicate = (target: CustomMultiTarget) => {
    const copy = deepClone(target)
    copy.name = t('page_character:customTargets.copyName', {
      defaultValue: '{{name}} (copy)',
      name: target.name,
    })
    add(copy)
    setOpening(true)
  }

  return (
    <TargetsDataContext>
      <DialogHead
        title={
          <span id={titleId}>
            {t('page_character_optimize:settings.multiTargets')}
          </span>
        }
        info={
          <>
            {t(
              'customTargets.about',
              'Several hits, each with its own weight, optimized as one figure. For the damage of a whole rotation, use the team’s rotation as the target instead.'
            )}
            <br />
            <br />
            <Trans t={t} i18nKey="multiTarget.info1">
              Note: Community-created Multi-Optimization Targets can be found in
              <a
                href={process.env['NX_URL_KQM_MULTI_GUIDE']}
                target="_blank"
                rel="noreferrer"
              >
                KQM's Multi-Optimization Guide
              </a>
              ; however, the validity of such configurations cannot be
              guaranteed.
            </Trans>
          </>
        }
        onClose={onClose}
      />
      <Box sx={{ p: tokens.pad }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 1.25 }}>
          <Button
            size="small"
            variant="outlined"
            color="inherit"
            startIcon={<AddIcon />}
            onClick={() => {
              add(initCustomMultiTarget(targets.length + 1))
              setOpening(true)
            }}
          >
            {t('customTargets.new', 'New target')}
          </Button>
          <Button
            size="small"
            variant="outlined"
            color="inherit"
            startIcon={<FileUploadOutlinedIcon />}
            onClick={() => setImporting(true)}
          >
            {t('customTargets.import', 'Import')}
          </Button>
        </Box>
        {targets.length ? (
          <Box
            component="ul"
            sx={{
              ...insetSx,
              m: 0,
              p: 0,
              listStyle: 'none',
              overflow: 'hidden',
            }}
          >
            {targets.map((target, i) => (
              <Box
                component="li"
                // biome-ignore lint/suspicious/noArrayIndexKey: a target is its place in the list
                key={i}
                sx={{ '& + &': { borderTop: hairline } }}
              >
                <TargetRow
                  target={target}
                  total={totalOf(i)}
                  onClick={() => setEditing(i)}
                />
              </Box>
            ))}
          </Box>
        ) : (
          <EmptyLine sx={{ minHeight: 56 }}>
            {t('page_character_optimize:settings.noTargets')}
          </EmptyLine>
        )}
      </Box>
      {edited && editing !== undefined && (
        <CustomTargetEditor
          key={editing}
          target={edited}
          total={totalOf(editing)}
          onChange={(changed) => change(editing, changed)}
          onDuplicate={() => duplicate(edited)}
          onDelete={() => deleteTarget(editing)}
          onClose={() => setEditing(undefined)}
        />
      )}
      {importing && (
        <ImportCustomTarget
          onImport={(target) => {
            add(target)
            setImporting(false)
          }}
          onClose={() => setImporting(false)}
        />
      )}
    </TargetsDataContext>
  )
}

/** A target sets its hits' reaction and infusion itself: the page's own are taken out */
function TargetsDataContext({ children }: { children: React.ReactNode }) {
  const { data, teamData } = useContext(DataContext)
  const context = useMemo(() => {
    // (copies: only these two fields change)
    const own = { ...data.data[0] }
    own.hit = { ...own.hit }
    own.infusion = { ...own.infusion }
    delete own.hit.reaction
    delete own.infusion.team
    return { data: new UIData(own, undefined), teamData }
  }, [data, teamData])
  return <DataContext.Provider value={context}>{children}</DataContext.Provider>
}

function TargetRow({
  target: { name, description, targets },
  total,
  onClick,
}: {
  target: CustomMultiTarget
  total?: string
  onClick: () => void
}) {
  const { t } = useTranslation('page_character')
  return (
    <ButtonBase
      onClick={onClick}
      aria-haspopup="dialog"
      sx={{
        width: '100%',
        minHeight: 48,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        px: 1.5,
        py: 0.75,
        textAlign: 'left',
        ...rowHoverSx,
        ...focusSx,
        '&:focus-visible': { outlineOffset: -2 },
      }}
    >
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 600, lineHeight: '20px' }}>
          {name}
        </Typography>
        {description && (
          <Typography noWrap sx={{ ...type.label, lineHeight: '18px' }}>
            {description}
          </Typography>
        )}
      </Box>
      <Box sx={{ flexShrink: 0, textAlign: 'right', ...numSx }}>
        {total && (
          <Typography
            sx={{ fontSize: 14, fontWeight: 600, lineHeight: '20px' }}
          >
            {total}
          </Typography>
        )}
        <Typography sx={{ ...type.label, lineHeight: '18px' }}>
          {t('customTargets.hits', {
            defaultValue_one: '{{count}} hit',
            defaultValue_other: '{{count}} hits',
            count: targets.length,
          })}
        </Typography>
      </Box>
      <ChevronRightRoundedIcon
        sx={{ fontSize: 20, color: 'text.secondary', mr: -0.5 }}
      />
    </ButtonBase>
  )
}
