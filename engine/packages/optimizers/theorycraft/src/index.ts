export { compactArtifacts } from './foreground.js'
export type {
  CountResult,
  FinalizeResult,
  TCWorkerResult,
  TotalResult,
} from './optimizeTc.js'
export { getMinSubAndOtherRolls, optimizeTcUsingNodes } from './optimizeTc.js'

const TCWorker = () =>
  new Worker(new URL('./optimizeTcWorker.ts', import.meta.url), {
    type: 'module',
  })

export { TCWorker }
