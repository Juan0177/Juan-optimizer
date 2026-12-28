/** An error as a worker posts it: with its stack, which the page can't tell otherwise */
export interface PostedError {
  message: string
  stack?: string
}

export function postedError(error: unknown): PostedError {
  const { message, stack } = Object(error) as Partial<Error>
  return { message: String(message ?? error), stack }
}

/** The error a worker posted, on the page: `As` its own kind, for who tells them apart */
export function errorFrom(
  { message, stack }: PostedError,
  As: new (message: string) => Error = Error
): Error {
  const error = new As(message)
  if (stack) error.stack = stack
  return error
}

type Failed = Pick<ErrorEvent, 'message' | 'filename' | 'lineno' | 'colno'>

/**
 * What ended a worker, by its `error` event: the browser tells its words and one place, and
 * nothing at all (`instead`) of a file that did not load
 */
export function workerFailure(
  event: Partial<Failed> | undefined,
  instead: string
): PostedError {
  const { message = '', filename, lineno, colno } = event ?? {}
  const words = message || instead
  return {
    message: words,
    ...(filename && {
      stack: `${words}\n    at ${filename}:${lineno}:${colno}`,
    }),
  }
}
