// What runs on a thread the engine starts, saying back what it hears: for the stand-in's tests
import { parentPort, workerData } from 'node:worker_threads'

parentPort.on('message', (data) => {
  if (data.fails) throw new Error(data.fails)
  parentPort.postMessage({ heard: data, startedWith: workerData })
})
