/** Google Calendar. Everything it does is in cal/Cal.tsx, this only says how to find the address. */
import { CalSettings, CalView, type Provider } from './cal/Cal.tsx'
import type { BlockProps } from './registry.ts'

const p: Provider = {
  kind: 'gcal', name: 'Google Calendar', example: 'It ends with basic.ics.',
  steps: [<>Open <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noreferrer">Google Calendar’s settings</a> on a computer.</>, <>On the left, pick your calendar, then <b>Integrate calendar</b>.</>, <>Copy the <b>Secret address in iCal format</b> and paste it here.</>],
}
export const View = (props: BlockProps) => <CalView {...props} p={p} />
export const Settings = (props: BlockProps) => <CalSettings {...props} p={p} />
