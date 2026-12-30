/** What runs the sync: loaded only where it is on, or is being set up */
export const loadConnection = () => import('../connection.js')

type Connection = Awaited<ReturnType<typeof loadConnection>>
/** Does something with it that the player asked for; what fails shows as the sync's state */
export async function withConnection(
  act: (connection: Connection) => Promise<unknown>
): Promise<boolean> {
  try {
    await act(await loadConnection())
    return true
  } catch (e) {
    console.error(e)
    return false
  }
}
