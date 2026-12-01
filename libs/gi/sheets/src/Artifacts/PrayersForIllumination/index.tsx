import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { data, key } = artifactFormulas.PrayersForIllumination

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  1: { document: [{ header: setHeader(1), fields: [] }] },
}
export default new ArtifactSheet(sheet, data)
