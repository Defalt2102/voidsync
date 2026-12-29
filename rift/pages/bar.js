for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => { program.bar(b.dataset.do); b.blur() })
program.onBar(({ own, void: dark, light, max }) => {
  document.body.className = [own && 'own', dark && 'void', light && 'light', max && 'max'].filter(Boolean).join(' ')
  document.querySelector('[data-do=max]').ariaLabel = max ? 'Restore' : 'Maximise'
})
