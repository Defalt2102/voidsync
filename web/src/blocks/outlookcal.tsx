/** Outlook Calendar. Everything it does is in cal/Cal.tsx, this only says how to find the address. */
import { CalSettings, CalView, type Provider } from './cal/Cal.tsx'
import type { BlockProps } from './registry.ts'

const p: Provider = {
  kind: 'outlookcal', name: 'Outlook Calendar', example: 'It ends with calendar.ics.',
  steps: [<>Open <a href="https://outlook.live.com/calendar/0/options/calendar/SharedCalendars" target="_blank" rel="noreferrer">Outlook’s shared calendars</a> in its settings.</>, <>Under <b>Publish a calendar</b>, pick yours and <b>Can view all details</b>, then <b>Publish</b>.</>, <>Copy the <b>ICS</b> link and paste it here.</>],
}
export const View = (props: BlockProps) => <CalView {...props} p={p} />
export const Settings = (props: BlockProps) => <CalSettings {...props} p={p} />
