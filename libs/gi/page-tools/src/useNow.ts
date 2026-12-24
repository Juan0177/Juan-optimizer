import { SECOND_MS } from '@genshin-optimizer/common/util'
import { useEffect, useState } from 'react'

/** The time, again on every full second */
export function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      setNow(Date.now())
      timer = setTimeout(tick, SECOND_MS - (Date.now() % SECOND_MS))
    }
    tick()
    return () => clearTimeout(timer)
  }, [])
  return now
}
