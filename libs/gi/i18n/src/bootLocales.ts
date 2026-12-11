// NOTE: the production build of apps/frontend replaces this module with the precomputed English
// `ui` and `page_home` bundles (plugin `go-boot-locales` in apps/frontend/vite.config.mts), so
// first-time English visits initialize synchronously with zero locale round trips while dev/tests
// load from disk as usual.
export const bootEnLocales:
  | Record<string, Record<string, unknown>>
  | undefined = undefined
