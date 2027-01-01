// An engine thread that calculates nothing: for the pool's tests
import { parentPort, threadId } from 'node:worker_threads'

export function startEngine(reply) {
  let inventory = {}
  return (call) =>
    new Promise((over) => {
      if (call.playerData) inventory = call.playerData
      const { name, input } = call
      const answer = (data) => {
        reply({
          type: 'answer',
          answer: { data: { ...data, threadId, inventory }, text: name },
          ...(name === 'load_inventory' && { playerData: inventory }),
        })
        over()
      }
      if (name === 'load_inventory')
        setTimeout(() => {
          inventory = { ...inventory, ...input }
          answer({})
        }, 50)
      else if (input.crash) process.exit(1)
      else if (input.throws) {
        reply({
          type: 'error',
          message: input.throws,
          isCallersFault: !!input.isCallersFault,
        })
        over()
      } else if (input.forever) while (true);
      else {
        console.log('on its way')
        reply({
          type: 'progress',
          progress: { progress: 0.5, message: 'Half' },
        })
        setTimeout(
          () => answer(input.says ? { says: input.says } : {}),
          input.ms ?? 0
        )
      }
    })
}

if (parentPort) {
  const answer = startEngine((reply) => parentPort.postMessage(reply))
  parentPort.on('message', answer)
}
