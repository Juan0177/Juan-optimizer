// 32 x 32-bit words, 16-byte aligned
const PIPELINE_CACHE_MAX = 64

/** Page visibility reported to worker contexts so GPU pacing pauses when the tab is hidden */
export let gpuPageVisible = true

export function setGpuPageVisible(visible: boolean) {
  gpuPageVisible = visible
}

/**
 * Serialize active GPU compute sweeps while allowing shader compilations and CPU preprocessing to
 * overlap freely across parallel weapon solves. Running 3 huge sweeps concurrently on one GPU
 * cannot speed up the GPU itself, but stacks 3x slice latency and causes UI compositor stutters.
 */
let gpuSweepTail: Promise<void> = Promise.resolve()

export function acquireGpuSweep(): Promise<() => void> {
  let release!: () => void
  const next = new Promise<void>((resolve) => {
    release = resolve
  })
  const wait = gpuSweepTail
  gpuSweepTail = gpuSweepTail.then(() => next)
  return wait.then(() => release)
}

/** Shared WebGPU device + pipeline LRU cache per JS realm (recreated automatically if lost) */
let sharedDevicePromise:
  | Promise<{ device: GPUDevice; lost: { value: boolean } } | undefined>
  | undefined

let pipelineCache = new Map<string, Promise<GPUComputePipeline>>()

export function getSharedDevice() {
  if (!sharedDevicePromise) {
    sharedDevicePromise = (async () => {
      const gpu = typeof navigator !== 'undefined' ? navigator.gpu : undefined
      if (!gpu) return undefined
      const adapter = await gpu.requestAdapter({
        powerPreference: 'high-performance',
      })
      if (!adapter || adapter.info?.isFallbackAdapter) return undefined
      const device = await adapter.requestDevice({
        requiredLimits: {
          maxStorageBufferBindingSize:
            adapter.limits.maxStorageBufferBindingSize,
          maxBufferSize: adapter.limits.maxBufferSize,
        },
      })
      const lost = { value: false }
      const entry = { device, lost }
      device.lost.then(() => {
        lost.value = true
        if (sharedDevicePromise) {
          sharedDevicePromise.then((cur) => {
            if (cur === entry) {
              sharedDevicePromise = undefined
              pipelineCache = new Map()
            }
          })
        }
      })
      return entry
    })().catch(() => {
      sharedDevicePromise = undefined
      return undefined
    })
  }
  return sharedDevicePromise
}

export function getCachedPipeline(
  device: GPUDevice,
  src: string
): Promise<GPUComputePipeline> {
  const existing = pipelineCache.get(src)
  if (existing) {
    // refresh LRU order
    pipelineCache.delete(src)
    pipelineCache.set(src, existing)
    return existing
  }
  const module = device.createShaderModule({ code: src })
  const promise = device
    .createComputePipelineAsync({
      layout: 'auto',
      compute: { module, entryPoint: 'main' },
    })
    .catch((err) => {
      pipelineCache.delete(src)
      throw err
    })
  pipelineCache.set(src, promise)
  if (pipelineCache.size > PIPELINE_CACHE_MAX) {
    const oldest = pipelineCache.keys().next().value
    if (oldest !== undefined) pipelineCache.delete(oldest)
  }
  return promise
}
