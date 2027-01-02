import {
  GUIDE_NUMBERS,
  GUIDE_TEXTS,
  type GuideText,
  // biome-ignore lint/style/noRestrictedImports: Wrangler bundles this and knows no aliases
} from '../../../libs/gi/usage/src/post'
import type { Guide } from './parse'

/** A dataset of Workers Analytics Engine: kept for three months, and no row of D1's is read or written */
export interface Dataset {
  writeDataPoint(point: {
    indexes: string[]
    blobs: string[]
    doubles: number[]
  }): void
}

export function storeGuide(
  dataset: Dataset,
  guide: Guide,
  where: Omit<Record<GuideText, string>, keyof Guide>
) {
  const row = { ...guide, ...where }
  dataset.writeDataPoint({
    // (what its counts are exact by, should there ever be so many that only some are kept)
    indexes: [guide.page],
    blobs: GUIDE_TEXTS.map((name) => row[name]),
    doubles: GUIDE_NUMBERS.map((name) => row[name]),
  })
}
