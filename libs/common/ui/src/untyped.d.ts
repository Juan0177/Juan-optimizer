declare module 'cssjanus' {
  const cssjanus: { transform: (css: string) => string }
  export default cssjanus
}
declare module 'stylis' {
  export const prefixer: import('@emotion/cache').StylisPlugin
}
