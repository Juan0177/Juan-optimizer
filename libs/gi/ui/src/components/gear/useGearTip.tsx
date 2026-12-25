import { useTips } from '@genshin-optimizer/common/ui'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { ArtifactSetTooltipContent } from '../artifact/ArtifactSetTooltip'
import { ArtifactDetails } from '../artifact/ArtifactTooltip'
import { WeaponDetails } from '../weapon/WeaponDetails'

const kinds = ['weapon', 'artifact', 'set'] as const
type Gear = { kind: (typeof kinds)[number]; id: string }
const parts = kinds.map((kind) => `[data-tip-${kind}]`).join()

/**
 * All about a weapon, an artifact or a set over its picture or name, for many of them at once: put
 * `on` on what holds them, and `data-tip-weapon`, `data-tip-artifact` (their id) or `data-tip-set`
 * (`key:pieces`) on each (see `useTips`).
 */
export function useGearTip() {
  return useTips({
    parts,
    contentOf: (part) => {
      const kind = kinds.find((kind) => part.hasAttribute(`data-tip-${kind}`))!
      const id = part.getAttribute(`data-tip-${kind}`)!
      return <GearTipContent kind={kind} id={id} />
    },
  })
}

function GearTipContent({ kind, id }: Gear) {
  const database = useDatabase()
  if (kind === 'weapon') {
    const weapon = database.weapons.get(id)
    return weapon ? <WeaponDetails weapon={weapon} /> : null
  }
  if (kind === 'artifact') {
    const art = database.arts.get(id)
    return art ? <ArtifactDetails art={art} /> : null
  }
  const [setKey, pieces] = id.split(':')
  return (
    <ArtifactSetTooltipContent
      setKey={setKey as ArtifactSetKey}
      numInSet={+pieces}
    />
  )
}
