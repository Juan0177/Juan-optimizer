import { errorFrom, postedError, workerFailure } from './workerError'

class RunError extends Error {}

describe('errors that come out of a worker', () => {
  it('keep their words, stack and kind', () => {
    const thrown = new Error('No build')
    const posted = structuredClone(postedError(thrown))
    const error = errorFrom(posted, RunError)
    expect(error).toBeInstanceOf(RunError)
    expect(error.message).toBe('No build')
    expect(error.stack).toBe(thrown.stack)
  })

  it('may be anything that was thrown', () => {
    expect(postedError('stopped').message).toBe('stopped')
    expect(postedError(undefined).message).toBe('undefined')
    expect(errorFrom(postedError('stopped')).message).toBe('stopped')
  })

  it('tell the place an uncaught one came from', () => {
    const failure = workerFailure(
      {
        message: 'Uncaught Error: x',
        filename: 'https://a.b/worker.js',
        lineno: 3,
        colno: 7,
      },
      'The worker failed'
    )
    expect(errorFrom(failure).stack).toContain('https://a.b/worker.js:3:7')
  })

  it('have words of their own when the worker did not load', () => {
    expect(workerFailure({}, 'The worker failed')).toEqual({
      message: 'The worker failed',
    })
  })
})
