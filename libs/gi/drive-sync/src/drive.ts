import {
  type NewRunFile,
  type RunFile,
  runFileName,
  runIn,
  runProperties,
  runsAmong,
} from './runFiles'
import {
  type DriveFile,
  fileNameOf,
  type NewVersion,
  propertiesOf,
  type Version,
  versionIn,
  versionsIn,
} from './versions'

/** Why Drive did not do what was asked */
export type DriveProblem =
  /** The sign-in no longer holds */
  | 'signin'
  | 'offline'
  /** Too many requests, or Google has a problem: it works again later */
  | 'busy'
  /** The account has no space left */
  | 'full'
  /** The file is gone */
  | 'missing'
  | 'other'

export class DriveError extends Error {
  constructor(
    readonly problem: DriveProblem,
    message: string
  ) {
    super(message)
    this.name = 'DriveError'
  }
}

/** The Google account (`id`: Drive's own, for this account's databases on this device) */
export interface Account {
  id: string
  email: string
}

const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FILE_FIELDS = 'id,createdTime,size,appProperties'
/** An answer takes no longer than this, and a file so much longer with each byte (20 kB a second) */
const TIMEOUT = 60_000
const TIMEOUT_A_BYTE = 1 / 20
/** How long Drive may take to list a file it has */
export const LISTED_AFTER = 10 * 60_000
/** ...and for how long a result saved from here is taken for one that is there and not listed yet */
const RUN_LISTED_AFTER = 60_000

async function problemOf(response: Response): Promise<DriveProblem> {
  const { status } = response
  if (status === 401) return 'signin'
  if (status === 404) return 'missing'
  if (status === 429 || status >= 500) return 'busy'
  if (status !== 403) return 'other'
  const body = await response.text().catch(() => '')
  if (body.includes('storageQuotaExceeded')) return 'full'
  if (/rateLimitExceeded|RATE_LIMIT/i.test(body)) return 'busy'
  return /insufficient|PERMISSION_DENIED|appNotAuthorized/i.test(body)
    ? 'signin'
    : 'other'
}

const json = <T>(response: Response): Promise<T> => response.json()

/** The app's own hidden folder in the player's Drive (nothing else in it can be seen from here) */
export class Drive {
  /** The files that `versions` found, and those saved from here since */
  private known = new Set<string>()
  private listed: readonly DriveFile[] = []
  /** The results saved from here, and when: a list can be a little late */
  private savedRuns: { run: RunFile; at: number }[] = []

  /** `token`: an access token; `isStale`: the last one was refused, a new one is needed */
  constructor(private token: (isStale?: boolean) => Promise<string>) {}

  /** `take`: reads the answer; `size`: of the file that goes with it */
  private async ask<T>(
    url: string,
    take: (response: Response) => Promise<T>,
    { size = 0, ...init }: RequestInit & { size?: number } = {},
    isAgain = false
  ): Promise<T> {
    const token = await this.token(isAgain)
    let response: Response
    try {
      response = await fetch(url, {
        ...init,
        cache: 'no-store',
        headers: { ...init.headers, Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT + size * TIMEOUT_A_BYTE),
      })
      // (an answer can break off in the middle too)
      if (response.ok) return await take(response)
    } catch (e) {
      throw new DriveError('offline', String(e))
    }
    const problem = await problemOf(response)
    if (problem === 'signin' && !isAgain)
      return this.ask(url, take, { size, ...init }, true)
    throw new DriveError(problem, `Drive answered ${response.status}`)
  }

  async account(): Promise<Account> {
    const { user } = await this.ask(
      `${API}/about?fields=user(permissionId,emailAddress)`,
      json<{ user: { permissionId: string; emailAddress?: string } }>
    )
    return { id: user.permissionId, email: user.emailAddress ?? '' }
  }

  async versions(): Promise<Version[]> {
    this.listed = await this.files()
    this.known = new Set(this.listed.map(({ id }) => id))
    // (the copy was deleted, and what was just saved from here with it)
    if (!this.listed.length) this.savedRuns = []
    return versionsIn(this.listed)
  }
  /** What runs found, as of the last `versions` */
  listedRuns(): RunFile[] {
    return runsAmong(this.listed)
  }
  /** ...with what was saved from here since, or just before it */
  runs(): RunFile[] {
    const oldest = Date.now() - RUN_LISTED_AFTER
    this.savedRuns = this.savedRuns.filter(({ at }) => at > oldest)
    const files = new Map(
      this.savedRuns.map(({ run }) => [run.file, run] as const)
    )
    for (const run of this.listedRuns()) files.set(run.file, run)
    return [...files.values()]
  }
  /**
   * Whether something was saved there since the last `versions`, by another device or another tab: a
   * small request, for every few seconds
   */
  async hasNews(): Promise<boolean> {
    const query = new URLSearchParams({
      spaces: 'appDataFolder',
      // (no file is ever changed: the last ones saved)
      orderBy: 'modifiedTime desc',
      pageSize: '5',
      fields: 'files(id)',
    })
    const { files = [] } = await this.ask(
      `${API}/files?${query}`,
      json<{ files?: Pick<DriveFile, 'id'>[] }>
    )
    const isEmptied = !files.length && this.known.size > 0
    return isEmptied || files.some(({ id }) => !this.known.has(id))
  }
  private async files(): Promise<DriveFile[]> {
    const files: DriveFile[] = []
    let page: string | undefined
    do {
      const query = new URLSearchParams({
        spaces: 'appDataFolder',
        pageSize: '1000',
        fields: `nextPageToken,files(${FILE_FIELDS})`,
        ...(page && { pageToken: page }),
      })
      const answer = await this.ask(
        `${API}/files?${query}`,
        json<{ files?: DriveFile[]; nextPageToken?: string }>
      )
      files.push(...(answer.files ?? []))
      page = answer.nextPageToken
    } while (page)
    return files
  }

  save(version: NewVersion, content: ArrayBuffer): Promise<Version> {
    const properties = propertiesOf(version, content.byteLength)
    return this.upload(fileNameOf(version), properties, content, versionIn)
  }
  async saveRun(run: NewRunFile, content: ArrayBuffer): Promise<void> {
    const properties = runProperties(run, content.byteLength)
    const name = runFileName(run)
    const saved = await this.upload(name, properties, content, runIn)
    this.savedRuns.push({ run: saved, at: Date.now() })
  }
  private async upload<T>(
    name: string,
    appProperties: Record<string, string>,
    content: ArrayBuffer,
    fileIn: (file: DriveFile) => T | undefined
  ): Promise<T> {
    const boundary = crypto.randomUUID()
    const metadata = { name, parents: ['appDataFolder'], appProperties }
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/gzip\r\n\r\n`,
      content,
      `\r\n--${boundary}--`,
    ])
    const file = await this.ask(
      `${UPLOAD}?uploadType=multipart&fields=${FILE_FIELDS}`,
      json<DriveFile>,
      {
        method: 'POST',
        headers: {
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
        size: content.byteLength,
      }
    )
    const saved = fileIn(file)
    this.known.add(file.id)
    if (saved) return saved
    await this.delete(file.id).catch(() => undefined)
    throw new DriveError('other', 'Drive did not keep the whole file')
  }

  async read({
    file,
    size,
  }: Pick<Version, 'file' | 'size'>): Promise<ArrayBuffer> {
    const content = await this.ask(
      `${API}/files/${file}?alt=media`,
      (response) => response.arrayBuffer(),
      { size }
    )
    if (content.byteLength !== size)
      throw new DriveError('offline', 'Only a part of the file came')
    return content
  }

  /** Whether a file is there (its list can be a little late) */
  async has(file: string): Promise<boolean> {
    try {
      await this.ask(`${API}/files/${file}?fields=id`, async () => undefined)
      return true
    } catch (e) {
      if (e instanceof DriveError && e.problem === 'missing') return false
      throw e
    }
  }

  /** Removes all the app has in Drive */
  async clear(): Promise<void> {
    const files = await this.files()
    while (files.length)
      await Promise.all(files.splice(0, 5).map(({ id }) => this.delete(id)))
  }
  remove({ file }: Pick<Version, 'file'>): Promise<void> {
    return this.delete(file)
  }
  private async delete(file: string): Promise<void> {
    this.savedRuns = this.savedRuns.filter(({ run }) => run.file !== file)
    try {
      await this.ask(`${API}/files/${file}`, async () => undefined, {
        method: 'DELETE',
      })
    } catch (e) {
      // (another device was first)
      if (!(e instanceof DriveError && e.problem === 'missing')) throw e
    }
  }
}
