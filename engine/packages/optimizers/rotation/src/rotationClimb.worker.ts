import type { ClimbCommand, ClimbReply } from './rotationClimbHost'
import { ClimbSession } from './rotationClimbSession'

/* A rotation search's climb in a thread of its own (see `rotationClimbHost`) */
let session: ClimbSession | undefined

const post = (reply: ClimbReply) => self.postMessage(reply)

self.onmessage = ({ data }: MessageEvent<ClimbCommand>) => {
  try {
    if (data.type === 'start') session = new ClimbSession(data.job, data.line)
    else post({ type: 'answer', answer: session!.turn(data.turn) })
  } catch (e) {
    post({ type: 'error', message: String((e as Error)?.message ?? e) })
  }
}
