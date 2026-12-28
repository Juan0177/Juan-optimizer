import { postedError } from '@genshin-optimizer/common/util'
import type { ClimbCommand, ClimbReply } from './rotationClimbHost'
import { ClimbSessions } from './rotationClimbJobs'

/* A rotation search's climbs in a thread of their own (see `rotationClimbHost`) */
const climbs = new ClimbSessions()

const post = (reply: ClimbReply) => self.postMessage(reply)

self.onmessage = ({ data }: MessageEvent<ClimbCommand>) => {
  const { id } = data
  try {
    if (data.type === 'start') climbs.start(id, data.job, data.line)
    else if (data.type === 'end') climbs.end(id)
    else post({ type: 'answer', id, answer: climbs.turn(id, data.turn) })
  } catch (e) {
    post({ type: 'error', id, ...postedError(e) })
  }
}
