// @description Opens VoidSync beside Discord. Needs VoidSync for Windows 1.6 or newer.
// @version 1.0.0
// @author VoidSync
// @permissions links
// @platform windows

// A plugin for Sunbird (sunbird.tools), for Discord Phoenix. All it does is open one link, which Windows hands to VoidSync.
// It reads nothing of Discord and sends nothing anywhere. The other half is desktop/src/beside.js.

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-linecap="round"><circle cx="12" cy="12" r="5.6" stroke-width="2"/><path d="M6.2 11.2C3.3 12.9 1.6 14.6 2 15.7c.7 1.9 5.8.9 11.4-1.1S23 9.9 22.3 8c-.4-1.1-2.7-1.2-5.9-.5" stroke-width="2"/></svg>'

function open() {
  try {
    if (!phoenix.ui.openUrl) throw new Error('this version of Sunbird can’t open links')
    phoenix.ui.openUrl('voidsync://beside')
  } catch (e) {
    phoenix.log.warn(`VoidSync didn’t open: ${e}`)
    phoenix.ui.toast('VoidSync didn’t open. Is VoidSync for Windows installed?')
  }
}

const BUTTONS = {
  list: () => phoenix.ui.addServerListButton?.({ label: 'Void Sync', onPress: open }),
  account: () => phoenix.ui.addAccountButton({ label: 'VoidSync', icon: ICON, onPress: open }),
}
const shown = {}
function show(name, on) {
  shown[name]?.()
  shown[name] = on ? BUTTONS[name]() : undefined
}

const settings = phoenix.settings.define({
  list: { type: 'switch', title: 'Button in the server list', description: 'Under Home', default: true, onChange: on => show('list', on) },
  account: { type: 'switch', title: 'Button next to Mute', default: true, onChange: on => show('account', on) },
})
for (const name of Object.keys(BUTTONS)) show(name, settings[name])
