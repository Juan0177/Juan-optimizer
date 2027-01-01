/** The ways an error is closed, by its status; it is open with any other one */
export const CLOSED = {
  done: {
    ...{ name: 'Fixed', icon: 'done', keys: 'D' },
    title: 'It is back when a later version has it',
  },
  notbug: {
    ...{ name: 'Not a bug', icon: 'checked', keys: 'N' },
    title: 'Checked, and the site works as it should',
  },
  cantfix: {
    ...{ name: 'Can’t fix', icon: 'blocked', keys: 'X' },
    title:
      'Its cause is outside the site: the browser, the device, the network',
  },
  unexplained: {
    ...{ name: 'No cause found', icon: 'help', keys: 'U' },
    title: 'It is back when a later version has it',
  },
}
export const isOpenError = ({ status }) => !(status in CLOSED)
