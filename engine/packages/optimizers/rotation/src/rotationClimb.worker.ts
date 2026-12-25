import type { ClimbCommand, ClimbReply } from './rotationClimbHost'
import { climbSession } from './rotationClimbJobs'

/* A rotation search's climbs in a thread of their own (see `rotationClimbHost`) */
const sessions = new Map<number, ReturnType<typeof climbSession>>()

const post = (reply: ClimbReply) => self.postMessage(reply)

self.onmessage = ({ data }: MessageEvent<ClimbCommand>) => {
  const { id } = data
  try {
    if (data.type === 'start')
      sessions.set(id, climbSession(data.job, data.line))
    else if (data.type === 'end') sessions.delete(id)
    else post({ type: 'answer', id, answer: sessions.get(id)!.turn(data.turn) })
  } catch (e) {
    post({ type: 'error', id, message: String((e as Error)?.message ?? e) })
  }
}
