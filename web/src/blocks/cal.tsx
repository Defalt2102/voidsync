/** Calendar: Google, Apple and Outlook in one block, several at once if someone likes. What it shows and does is in cal/Cal.tsx, this only says how to find an address. */
import { CalSettings, CalView, type Provider } from './cal/Cal.tsx'
import type { BlockProps } from './registry.ts'

const from: Provider[] = [
  { kind: 'gcal', name: 'Google', example: 'It ends with basic.ics.',
    steps: [<>Open <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noreferrer">Google Calendar’s settings</a> on a computer.</>, <>On the left, pick your calendar, then <b>Integrate calendar</b>.</>, <>Copy the <b>Secret address in iCal format</b> and paste it here.</>] },
  { kind: 'applecal', name: 'Apple', example: 'It starts with webcal:// and has icloud.com in it.',
    steps: [<>Open Calendar on your iPhone, Mac or on <a href="https://www.icloud.com/calendar" target="_blank" rel="noreferrer">icloud.com</a>.</>, <>Open the calendar’s info and turn on <b>Public Calendar</b>.</>, <>Pick <b>Share Link</b>, copy it and paste it here. Only those who have the link can see it.</>] },
  { kind: 'outlookcal', name: 'Outlook', example: 'It ends with calendar.ics.',
    steps: [<>Open <a href="https://outlook.live.com/calendar/0/options/calendar/SharedCalendars" target="_blank" rel="noreferrer">Outlook’s shared calendars</a> in its settings.</>, <>Under <b>Publish a calendar</b>, pick yours and <b>Can view all details</b>, then <b>Publish</b>.</>, <>Copy the <b>ICS</b> link and paste it here.</>] },
]
export const View = (props: BlockProps) => <CalView {...props} from={from} />
export const Settings = (props: BlockProps) => <CalSettings {...props} from={from} />
