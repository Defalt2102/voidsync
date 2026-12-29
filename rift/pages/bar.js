for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => { program.bar(b.dataset.do); b.blur() })
program.onBar(({ own, light, max }) => {
  document.body.className = [own && 'own', light && 'light', max && 'max'].filter(Boolean).join(' ')
  document.querySelector('[data-do=max]').ariaLabel = max ? 'Restore' : 'Maximise'
})
