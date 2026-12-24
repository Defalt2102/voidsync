const q = new URLSearchParams(location.search)
document.querySelector('#where').textContent = `${q.get('home')} doesn’t answer (${(q.get('why') ?? '').replace(/^ERR_/, '').replaceAll('_', ' ').toLowerCase()}).`
