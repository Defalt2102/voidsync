const all = [...document.querySelectorAll('[name=way]')]
chrome.storage.local.get('way').then(({ way = 'picture' }) => { for (const i of all) i.checked = i.value === way })
for (const i of all) i.addEventListener('change', () => chrome.storage.local.set({ way: i.value }))
