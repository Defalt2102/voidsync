/** Whether this companion shows reminders. */
const NEEDS = [1, 7]
export const canRemind = (version: string | null) => { const [a, b] = (version ?? '0.0').split('.').map(Number); return a > NEEDS[0] || (a === NEEDS[0] && b >= NEEDS[1]) }
