// Slow tiers run many long synchronous tests back to back: a turn of the event loop after each
// lets the worker read the runner's replies, which otherwise time out ("Timeout calling
// onTaskUpdate") and fail a run whose tests all passed.
afterEach(() => new Promise((resolve) => setTimeout(resolve, 0)))
