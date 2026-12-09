import BookmarkRoundedIcon from '@mui/icons-material/BookmarkRounded'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded'
import InsightsRoundedIcon from '@mui/icons-material/InsightsRounded'
import ScienceIcon from '@mui/icons-material/Science'
import TuneIcon from '@mui/icons-material/Tune'
import type { SvgIconProps } from '@mui/material'
import type { TFunction } from 'i18next'
import type { BuildKind } from './buildOptions'

/** Each kind's hue: equipped green, saved blue, theorycraft violet (never gold: that is selection) */
export const buildKindColor: Record<BuildKind, string> = {
  equipped: '#6fcf97',
  saved: '#7fb0ea',
  directStats: '#c49bf0',
  tc: '#c49bf0',
  import: '#c49bf0',
  kqm: '#c49bf0',
}

export function BuildKindIcon({
  kind,
  ...props
}: { kind: BuildKind } & SvgIconProps) {
  const Icon =
    kind === 'equipped'
      ? CheckroomIcon
      : kind === 'saved'
        ? BookmarkRoundedIcon
        : kind === 'directStats'
          ? TuneIcon
          : kind === 'import'
            ? FileDownloadRoundedIcon
            : kind === 'kqm'
              ? InsightsRoundedIcon
              : ScienceIcon
  return (
    <Icon
      {...props}
      sx={[
        { color: buildKindColor[kind] },
        ...(Array.isArray(props.sx) ? props.sx : [props.sx]),
      ]}
    />
  )
}

/** The kind's word (Equipped, Saved, Direct stats, Theorycraft, Imported, KQM) */
export function buildKindLabel(t: TFunction, kind: BuildKind) {
  switch (kind) {
    case 'equipped':
      return t('buildSwitch.kind.equipped', 'Equipped')
    case 'saved':
      return t('buildSwitch.kind.saved', 'Saved')
    case 'directStats':
      return t('buildSwitch.kind.directStats', 'Direct stats')
    case 'import':
      return t('buildSwitch.kind.import', 'Imported')
    case 'kqm':
      return t('buildSwitch.kind.kqm', 'KQM')
    default:
      return t('buildSwitch.kind.tc', 'Theorycraft')
  }
}
