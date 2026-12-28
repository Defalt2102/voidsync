/**
 * Marks on the page itself (`<html data-…>`) for what changes the look of other parts while it's there, such as `data-side` for the panel on the right.
 * CSS could ask with `:has()`, but then the browser looks through everything again whenever anything on the page changes.
 */
import { useLayoutEffect } from 'react'

export function useMark(name: string, on: boolean | string = true) {
  useLayoutEffect(() => {
    if (on === false) return
    const { dataset } = document.documentElement
    dataset[name] = on === true ? '' : on
    return () => { delete dataset[name] }
  }, [name, on])
}
/** The same for as long as something is really there, also while it slides out. */
export function Mark({ name }: { name: string }) { useMark(name); return null }
