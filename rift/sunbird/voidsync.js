// @description Puts VoidSync into Discord. Needs VoidSync Rift 0.11 or newer.
// @version 1.0.0
// @author VoidSync
// @permissions links
// @platform windows

// A plugin for Sunbird (sunbird.tools), for Discord Phoenix. All it does is open one link, which Windows hands to VoidSync.
// It reads nothing of Discord and sends nothing anywhere. The other half is rift/src/phoenix.js.

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-linecap="round"><circle cx="12" cy="12" r="5.6" stroke-width="2"/><path d="M6.2 11.2C3.3 12.9 1.6 14.6 2 15.7c.7 1.9 5.8.9 11.4-1.1S23 9.9 22.3 8c-.4-1.1-2.7-1.2-5.9-.5" stroke-width="2"/></svg>'

// The black hole, the dock and VoidSync itself are Rift's. It looks for these three bars, and its button goes on top of them.
// Every line below is room for the dock. Without Rift, this is a plain button that opens it.
const BARS = '\u2580\u2580\n\u2580\u2580\u2580\u2580\n\u2580\u2580', LINE = 14
const room = blocks => (blocks ? '\n\u00a0'.repeat(Math.ceil((blocks * 40 + 32) / LINE)) : '')

function open() {
  try {
    if (!phoenix.ui.openUrl) throw new Error('this version of Sunbird can’t open links')
    phoenix.ui.openUrl('voidsync-rift://toggle')
  } catch (e) {
    phoenix.log.warn(`VoidSync didn’t open: ${e}`)
    phoenix.ui.toast('VoidSync didn’t open. Is VoidSync Rift installed?')
  }
}

const settings = phoenix.settings.define({
  blocks: { type: 'number', title: 'Blocks in the dock', description: 'How much room there is below the button, for up to 5 blocks', min: 0, max: 5, step: 1, default: 3, onChange: n => list?.update({ label: BARS + room(Math.round(n)) }) },
  account: { type: 'switch', title: 'Another button next to Mute', default: false, onChange: show },
})
const list = phoenix.ui.addServerListButton?.({ label: BARS + room(Math.round(settings.blocks)), onPress: open })
let account
function show(on) {
  account?.()
  account = on ? phoenix.ui.addAccountButton({ label: 'VoidSync', icon: ICON, onPress: open }) : undefined
}
show(settings.account)
