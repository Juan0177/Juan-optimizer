/*
 * juanlab: Google Drive sync on Juan-optimizer. (Used by the build and by tests of the Worker too: it
 * imports nothing.)
 */

/**
 * Whether the site has it: the card in the settings, the sync itself, the privacy page and the FAQ
 * that tells of it. Off until our own Worker is up (tools/drive-worker/README.md)
 */
export const DRIVE_SYNC: boolean = false

/** Our own Worker (tools/drive-worker/juanlab.toml): Stellar's serves only its own sites */
export const DRIVE_WORKER =
  'https://juanlab-drive.gianni-nacu-4055.workers.dev/api/drive'

export const isLocal = (hostname: string) =>
  /^(localhost|127\.0\.0\.1)$/.test(hostname)
