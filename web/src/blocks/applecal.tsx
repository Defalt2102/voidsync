/** Apple Calendar. Everything it does is in cal/Cal.tsx, this only says how to find the address. */
import { CalSettings, CalView, type Provider } from './cal/Cal.tsx'
import type { BlockProps } from './registry.ts'

const p: Provider = {
  kind: 'applecal', name: 'Apple Calendar', example: 'It starts with webcal:// and has icloud.com in it.',
  steps: [<>Open Calendar on your iPhone, Mac or on <a href="https://www.icloud.com/calendar" target="_blank" rel="noreferrer">icloud.com</a>.</>, <>Open the calendar’s info and turn on <b>Public Calendar</b>.</>, <>Pick <b>Share Link</b>, copy it and paste it here. Only those who have the link can see it.</>],
}
export const View = (props: BlockProps) => <CalView {...props} p={p} />
export const Settings = (props: BlockProps) => <CalSettings {...props} p={p} />
