/** A file of the built package: the scripts lie beside each other */
export const packagedFile = (name: string) =>
  // @ts-expect-error TypeScript takes these files for CommonJS; the build makes modules of them
  new URL(name, import.meta.url)
