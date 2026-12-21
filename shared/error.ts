import type { ZodType } from 'zod'

/** An error whose message is safe and useful to show to the user. */
export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input)
  if (r.success) return r.data
  throw new HttpError(400, r.error.issues[0]?.message ?? 'That request is not valid.')
}
