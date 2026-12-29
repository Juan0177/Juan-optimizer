/** Where in the source, of a place the viewer could read back: `libs/a/src/a.ts:4 in f` */
export const inFile = ({ file, line, within }) =>
  `${file}:${line}${within ? ` in ${within}` : ''}`

const counted = (list) =>
  list.map(({ name, visits }) => `${name} ${visits}`).join(', ')

/** An error as plain text: for a terminal, or to paste somewhere */
export const errorText = (x) =>
  [
    `${x.kindName}: ${x.message}`,
    `  ${x.visits} visits, ${x.times} times, ${x.first} to ${x.last}, v${x.versions[0]}${x.versions.length > 1 ? ` to v${x.versions.at(-1)}` : ''}, ${counted(x.sites)}`,
    ...Object.entries({
      Pages: x.pages,
      Running: x.running,
      Browsers: x.browsers,
      Systems: x.systems,
      Devices: x.devices,
    })
      .filter(([, list]) => list.length)
      .map(([title, list]) => `  ${title}: ${counted(list)}`),
    ...x.places.flatMap((place) =>
      place.file
        ? [
            `    ${inFile(place)}`,
            ...(place.code ? [`        ${place.code}`] : []),
          ]
        : [`    ${place.raw}`]
    ),
  ].join('\n')
