/** The winter holidays (1 December to 6 January, the visitor's own date): the site's festive touches */
export function isHolidaySeason(date = new Date()) {
  const month = date.getMonth()
  return month === 11 || (month === 0 && date.getDate() <= 6)
}
