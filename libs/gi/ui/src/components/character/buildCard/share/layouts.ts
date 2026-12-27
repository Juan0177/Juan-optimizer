import type { ShareLayout } from './kit'
import type { TeamPictureModel, VersionsPictureModel } from './model'
import type { TeamLayoutId, VersionsLayoutId } from './style'
import { boardLayout } from './teamBoard'
import { cardsLayout } from './teamCards'
import { compactLayout } from './teamCompact'
import { lineupLayout } from './teamLineup'
import { rowsLayout } from './teamRows'
import { sheetLayout } from './teamSheet'
import { spotlightLayout } from './teamSpotlight'
import { versionsCardsLayout } from './versionsCards'
import { versionsCompactLayout } from './versionsCompact'
import { versionsLineupLayout } from './versionsLineup'
import { versionsRankingLayout } from './versionsRanking'
import { versionsSheetLayout } from './versionsSheet'
import { versionsSimpleLayout } from './versionsSimple'

export const TEAM_LAYOUTS: Record<
  TeamLayoutId,
  ShareLayout<TeamPictureModel>
> = {
  sheet: sheetLayout,
  rows: rowsLayout,
  cards: cardsLayout,
  board: boardLayout,
  spotlight: spotlightLayout,
  lineup: lineupLayout,
  compact: compactLayout,
}

export const VERSIONS_LAYOUTS: Record<
  VersionsLayoutId,
  ShareLayout<VersionsPictureModel>
> = {
  cards: versionsCardsLayout,
  simple: versionsSimpleLayout,
  sheet: versionsSheetLayout,
  ranking: versionsRankingLayout,
  lineup: versionsLineupLayout,
  compact: versionsCompactLayout,
}
