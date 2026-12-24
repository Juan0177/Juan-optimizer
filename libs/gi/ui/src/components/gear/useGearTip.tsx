import { BootstrapTooltip } from '@genshin-optimizer/common/ui'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import type { PointerEvent, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { ArtifactSetTooltipContent } from '../artifact/ArtifactSetTooltip'
import { ArtifactDetails } from '../artifact/ArtifactTooltip'
import { WeaponDetails } from '../weapon/WeaponDetails'

const kinds = ['weapon', 'artifact', 'set'] as const
type GearTip = {
  anchor: HTMLElement
  kind: (typeof kinds)[number]
  id: string
  open: boolean
}
const selector = kinds.map((kind) => `[data-tip-${kind}]`).join()

/**
 * All about a weapon, an artifact or a set over its picture or name, for many of them at once: put
 * `on` on what holds them, and `data-tip-weapon`, `data-tip-artifact` (their id) or `data-tip-set`
 * (`key:pieces`) on each. One tooltip serves them all, made when the pointer first rests on one: a
 * long list has none of its own for every picture.
 */
export function useGearTip() {
  const [tip, setTip] = useState<GearTip>()
  const waiting = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(waiting.current), [])
  const close = () => {
    clearTimeout(waiting.current)
    setTip((tip) => (tip?.open ? { ...tip, open: false } : tip))
  }
  const onPointerOver = ({ target, pointerType }: PointerEvent) => {
    // (a touch opens what it touches)
    if (pointerType !== 'mouse') return
    const anchor = (target as Element).closest<HTMLElement>(selector)
    if (!anchor) return close()
    if (tip?.open && tip.anchor === anchor) return
    const kind = kinds.find((kind) => anchor.hasAttribute(`data-tip-${kind}`))!
    const id = anchor.getAttribute(`data-tip-${kind}`)!
    clearTimeout(waiting.current)
    waiting.current = setTimeout(
      () => setTip({ anchor, kind, id, open: true }),
      // (from one to the next at once)
      tip?.open ? 0 : 120
    )
  }
  const element: ReactNode = tip && (
    <BootstrapTooltip
      open={tip.open}
      placement="top"
      disableInteractive
      title={<GearTipContent kind={tip.kind} id={tip.id} />}
      PopperProps={{ anchorEl: tip.anchor }}
      TransitionProps={{
        timeout: { enter: 140, exit: 90 },
        onExited: () => setTip((tip) => (tip?.open ? tip : undefined)),
      }}
    >
      <span aria-hidden hidden />
    </BootstrapTooltip>
  )
  return {
    on: { onPointerOver, onPointerLeave: close, onPointerDown: close },
    element,
  }
}

function GearTipContent({ kind, id }: Pick<GearTip, 'kind' | 'id'>) {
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
