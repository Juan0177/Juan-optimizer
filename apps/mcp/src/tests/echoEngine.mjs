// An engine thread that calculates nothing: for the pool's tests
import { parentPort, threadId } from 'node:worker_threads'

let inventory = {}

parentPort.on('message', async (call) => {
  if (call.playerData) inventory = call.playerData
  const { name, input } = call
  const answer = (data) =>
    parentPort.postMessage({
      type: 'answer',
      answer: { data: { ...data, threadId, inventory }, text: name },
      ...(name === 'load_inventory' && { playerData: inventory }),
    })
  if (name === 'load_inventory') {
    await new Promise((resolve) => setTimeout(resolve, 50))
    inventory = { ...inventory, ...input }
    answer({})
  } else if (input.crash) process.exit(1)
  else if (input.throws)
    parentPort.postMessage({
      type: 'error',
      message: input.throws,
      isCallersFault: !!input.isCallersFault,
    })
  else if (input.forever) while (true);
  else {
    parentPort.postMessage({
      type: 'progress',
      progress: { progress: 0.5, message: 'Half' },
    })
    setTimeout(() => answer({}), input.ms ?? 0)
  }
})
