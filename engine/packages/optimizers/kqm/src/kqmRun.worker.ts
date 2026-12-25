import type { KqmWorkerReply, KqmWorkerRequest } from './kqmRunClient'
import { createKqmRunHost } from './kqmRunHost'

const post = (reply: KqmWorkerReply) => self.postMessage(reply)
const handle = createKqmRunHost(post)
self.onmessage = ({ data }: MessageEvent<KqmWorkerRequest>) => handle(data)
post(
  typeof Worker === 'undefined'
    ? { type: 'unavailable', message: 'Nested workers unavailable' }
    : { type: 'ready' }
)
