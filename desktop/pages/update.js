/* Told by src/main.js how far it is. */
window.part = n => { document.getElementById('part').value = n }
window.last = () => { document.getElementById('what').textContent = 'Starting the new version'; document.getElementById('part').removeAttribute('value'); document.getElementById('now').parentElement.style.visibility = 'hidden' }
