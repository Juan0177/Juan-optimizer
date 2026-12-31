import { useEffect, useRef, useState } from 'react'

/**
 * The time (ms) of something that plays once, from when half of it is on screen to `end`. Where
 * motion is not wanted it is at its end from the start, until it is played by hand.
 */
export function usePlayOnce(end: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [startedAt, setStartedAt] = useState<number>()
  const [time, setTime] = useState(() =>
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? end
      : 0
  )
  const isWaiting = startedAt === undefined && time < end

  useEffect(() => {
    if (!isWaiting || !ref.current) return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.intersectionRatio >= 0.5))
          setStartedAt(performance.now())
      },
      { threshold: 0.5 }
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [isWaiting])

  useEffect(() => {
    if (startedAt === undefined) return undefined
    const timer = setInterval(() => {
      const now = Math.min(end, performance.now() - startedAt)
      setTime(now)
      if (now === end) clearInterval(timer)
    }, 30)
    return () => clearInterval(timer)
  }, [startedAt, end])

  const replay = () => {
    setTime(0)
    setStartedAt(performance.now())
  }
  return { ref, time, replay }
}
