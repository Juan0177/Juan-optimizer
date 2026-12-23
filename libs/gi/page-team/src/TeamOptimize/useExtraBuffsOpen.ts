import { useEffect, useRef, useState } from 'react'

/**
 * Whether the Extra buffs section is open: on coming to a tab (Team optimize and KQM have a switch
 * each) it is when it has buffs that count, and it is closed while they are switched off. A buff
 * added while they count opens it; turning the switch leaves it as it is.
 */
export function useExtraBuffsOpen({
  mode,
  count,
  off,
}: {
  mode: string
  count: number
  off: boolean
}) {
  const state = useState(() => count > 0 && !off)
  const [, setOpen] = state
  const isOff = useRef(off)
  isOff.current = off
  const shownMode = useRef(mode)
  useEffect(() => {
    const came = shownMode.current !== mode
    shownMode.current = mode
    if (isOff.current) {
      if (came) setOpen(false)
    } else if (count) setOpen(true)
  }, [mode, count, setOpen])
  return state
}
