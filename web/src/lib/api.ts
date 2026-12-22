export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
/** Identifies this tab, so it can ignore echoes of its own changes. */
export const clientId = Math.random().toString(36).slice(2)

let onSignedOut = () => {}
let onClosed = (_message: string) => {}
export const whenClosed = (fn: typeof onClosed) => { onClosed = fn }
export const whenSignedOut = (fn: () => void) => { onSignedOut = fn }

export async function api<T = void>(method: string, path: string, body?: unknown, keepalive = false): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method, keepalive, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'x-client': clientId, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    })
  } catch { throw new ApiError(0, 'You’re offline, or VoidSync can’t be reached.') }
  const text = await res.text()
  let data: any
  try { data = text ? JSON.parse(text) : undefined } catch { data = undefined }
  if (res.ok) return data as T
  if (data?.maintenance) onClosed(data.error)
  if (res.status === 401 && !path.startsWith('/auth')) onSignedOut()
  throw new ApiError(res.status, data?.error ?? 'VoidSync isn’t responding properly. Try again.')
}
export const get = <T>(path: string) => api<T>('GET', path)
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.')
