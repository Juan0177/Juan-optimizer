import {
  BootstrapTooltip,
  CardThemed,
  ModalWrapper,
} from '@genshin-optimizer/common/ui'
import { clamp } from '@genshin-optimizer/common/util'
import type { LocationKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import {
  useArtifact,
  useDatabase,
  useDBMeta,
} from '@genshin-optimizer/gi/db-ui'
import { getArtifactEfficiency } from '@genshin-optimizer/gi/util'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import LockOpenRoundedIcon from '@mui/icons-material/LockOpenRounded'
import LockRoundedIcon from '@mui/icons-material/LockRounded'
import { Box, IconButton, Skeleton, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense, useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExcludeIcon } from '../../consts'
import { GearRatingContext } from '../../context'
import { useBuildsWith } from '../../util'
import { CharacterName, CharIconSide, WearerButton } from '../character'
import {
  ARTIFACT_CARD_HEIGHT,
  GearCardBody,
  GearCardRoot,
} from '../gear/GearCard'
import { ArtifactPicture, SubstatLines } from '../gear/GearParts'
import { RatingSteps } from '../gear/GearRating'
import { ArtifactSetTooltip, quickTooltipProps } from './ArtifactSetTooltip'
import { ArtifactDetails } from './ArtifactTooltip'
import { ArtifactSetName } from './ArtifactTrans'

type Data = {
  /** What a click on the card does (open it, choose it) */
  onClick?: () => void
  onDelete?: () => void
  onLockToggle?: () => void
  setLocation?: (lk: LocationKey) => void
  mainStatAssumptionLevel?: number
  /** The substats its roll value counts: the others are dimmed */
  effFilter?: Set<SubstatKey>
  /** Last at its foot */
  tag?: ReactNode
  /** At its foot instead of who wears it */
  lead?: ReactNode
  excluded?: boolean
}
const allSubstats = new Set(allSubstatKeys)

/**
 * An artifact in a list: its main stat, its substats with their rolls, its set and its wearer.
 * Chosen for a character whose artifacts are rated (`GearRatingContext`): the tier it reaches
 */
export function ArtifactCard({
  artifactId,
  ...rest
}: { artifactId: string } & Data) {
  const artifact = useArtifact(artifactId)
  if (!artifact) return null
  return (
    <Suspense
      fallback={
        <Skeleton
          variant="rounded"
          sx={{ height: '100%', minHeight: ARTIFACT_CARD_HEIGHT }}
        />
      }
    >
      <ArtifactCardObj artifact={artifact} {...rest} />
    </Suspense>
  )
}

export function ArtifactCardObj({
  artifact,
  onClick,
  onDelete,
  onLockToggle,
  setLocation,
  mainStatAssumptionLevel = 0,
  effFilter = allSubstats,
  tag,
  lead,
  excluded = false,
}: { artifact: ICachedArtifact } & Data) {
  const { t } = useTranslation(['artifact', 'ui'])
  const { t: tp } = useTranslation('page_team')
  const { id, lock, setKey, location } = artifact
  const rating = useContext(GearRatingContext)
  const rated = rating?.counts.size ? rating.ratePiece(artifact) : undefined
  const deleteLabel = lock ? t('cantDeleteLock') : t('delete', 'Delete')
  return (
    <GearCardRoot data-artifact-card="">
      <GearCardBody onClick={onClick}>
        <BootstrapTooltip
          placement="top"
          disableInteractive
          enterDelay={500}
          enterNextDelay={500}
          {...quickTooltipProps}
          title={<ArtifactDetails art={artifact} />}
        >
          <span className="g-face">
            <ArtifactPicture
              art={artifact}
              t={tp}
              mainStatLevel={mainStatAssumptionLevel}
            />
            <span className="g-stats">
              <SubstatLines
                art={artifact}
                t={tp}
                counts={
                  effFilter.size < allSubstats.size ? effFilter : undefined
                }
                rolls
              />
            </span>
          </span>
        </BootstrapTooltip>
        {rated && <RatingSteps level={rated.level} />}
        <span className="g-set">
          {setKey ? (
            <ArtifactSetTooltip setKey={setKey}>
              <span className="g-setname">
                <ArtifactSetName setKey={setKey} />
              </span>
            </ArtifactSetTooltip>
          ) : (
            <span className="g-setname">{t('autocompleteLabels.set')}</span>
          )}
          <RollValue artifact={artifact} counts={effFilter} />
        </span>
      </GearCardBody>
      {onLockToggle ? (
        <button
          type="button"
          className="g-btn g-lock"
          data-off={!lock || undefined}
          aria-pressed={lock}
          aria-label={t('ui:locked')}
          title={lock ? t('ui:locked') : t('ui:unlocked')}
          onClick={onLockToggle}
        >
          {lock ? <LockRoundedIcon /> : <LockOpenRoundedIcon />}
        </button>
      ) : (
        (excluded || lock) && (
          <span
            className="g-btn g-lock"
            title={excluded ? t('ui:excluded') : t('ui:locked')}
          >
            {excluded ? <ExcludeIcon /> : <LockRoundedIcon />}
          </span>
        )
      )}
      <div className="g-bar">
        {lead ?? <WearerButton location={location} setLocation={setLocation} />}
        {!!id && <BuildsWith artifactId={id} />}
        {onDelete && (
          <button
            type="button"
            className="g-btn g-danger"
            disabled={lock}
            aria-label={deleteLabel}
            title={deleteLabel}
            onClick={onDelete}
          >
            <DeleteOutlineRoundedIcon />
          </button>
        )}
        {tag}
      </div>
    </GearCardRoot>
  )
}

const percent = (value: number) => `${(value * 100).toFixed()}%`
/** Its colour on the roll scale: 9 perfect rolls the best there is */
const tone = (value: number) => `g-r${clamp(Math.floor(value / 0.9) - 4, 1, 6)}`

/** What its rolls are worth: of the substats counted, of all of them, and at most once at +20 */
function RollValue({
  artifact,
  counts,
}: {
  artifact: ICachedArtifact
  counts: Set<SubstatKey>
}) {
  const { t } = useTranslation('artifact')
  const { currentEfficiency: now, maxEfficiency: most } = getArtifactEfficiency(
    artifact,
    counts
  )
  const all = getArtifactEfficiency(artifact, allSubstats).currentEfficiency
  const more = most - now > 1e-6
  return (
    <span
      className="g-sum"
      title={[
        `${t('editor.curSubEff')}: ${percent(now)}`,
        ...(now === all
          ? []
          : [`${t('card.allSubstats', 'All substats')}: ${percent(all)}`]),
        ...(more ? [`${t('editor.maxSubEff')}: ${percent(most)}`] : []),
      ].join('\n')}
    >
      <b className={tone(now)}>{percent(now)}</b>
      {now !== all && ` / ${percent(all)}`}
      {more && ` → ${percent(most)}`}
    </span>
  )
}

/** How many saved builds have it: a click lists them */
function BuildsWith({ artifactId }: { artifactId: string }) {
  const { t } = useTranslation('artifact')
  const count = useBuildsWith(artifactId)
  const [open, setOpen] = useState(false)
  if (!count) return null
  return (
    <>
      <button
        type="button"
        className="g-btn"
        style={{ padding: '0 8px' }}
        title={t('artifactUsage')}
        onClick={() => setOpen(true)}
      >
        {t('builds', { count })}
      </button>
      {open && (
        <BuildsWithDialog
          artifactId={artifactId}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

function BuildsWithDialog({
  artifactId,
  onClose,
}: {
  artifactId: string
  onClose: () => void
}) {
  const { t } = useTranslation(['artifact', 'ui'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const builds = database.builds.entries.filter(([, { artifactIds }]) =>
    Object.values(artifactIds).includes(artifactId)
  )
  return (
    <ModalWrapper
      open
      onClose={onClose}
      aria-label={t('artifactUsage')}
      containerProps={{ maxWidth: 'xs' }}
    >
      <CardThemed sx={{ p: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
          <Typography component="h2" variant="h6" sx={{ flexGrow: 1 }}>
            {t('artifactUsage')}
          </Typography>
          <IconButton onClick={onClose} aria-label={t('ui:close', 'Close')}>
            <CloseRoundedIcon />
          </IconButton>
        </Box>
        <Box
          component="ul"
          sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 0.5 }}
        >
          {builds.map(([id, { characterKey, name }]) => (
            <Box
              component="li"
              key={id}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                minHeight: 36,
                fontSize: 14,
              }}
            >
              <CharIconSide characterKey={characterKey} />
              <Box component="span" sx={{ fontWeight: 600 }}>
                <CharacterName characterKey={characterKey} gender={gender} />
              </Box>
              <Box
                component="span"
                sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}
              >
                {name}
              </Box>
            </Box>
          ))}
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}
