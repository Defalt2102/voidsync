document.body.className = location.hash.slice(1)
document.querySelector('button').addEventListener('click', () => globalThis.everywhere.say('back'))
addEventListener('contextmenu', e => e.preventDefault())
