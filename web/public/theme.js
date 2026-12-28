// Runs before first paint so the page never flashes the wrong theme.
try { document.documentElement.dataset.theme = localStorage.getItem('voidsync-theme') === 'light' ? 'light' : 'dark' } catch {}
try { const h = localStorage.getItem('voidsync-accent'); if (/^\d{1,3}$/.test(h)) document.documentElement.style.setProperty('--hue', h) } catch {}
try {
  const l = JSON.parse(localStorage.getItem('voidsync-look') || '{}'), r = document.documentElement
  for (const [k, v] of [['--round', l.round], ['--type', l.text], ['--airy', `${l.clear}%`]]) if (Number.isFinite(parseFloat(v))) r.style.setProperty(k, v)
  if (localStorage.getItem('voidsync-light')) r.dataset.light = r.dataset.calm = ''
  if (l.calm) r.dataset.calm = ''
  if (Array.isArray(l.tint)) { r.dataset.tint = ''; r.style.setProperty('--th', +l.tint[0]); r.style.setProperty('--tc', +l.tint[1]) }
} catch {}
// Asks who's signed in while everything else still loads. Guests aren't, and inside Discord people sign in first: an answer from before that would be used after it.
if (!/[?&](guest|frame_id)=/.test(location.search)) { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'fetch'; l.href = '/api/me'; l.crossOrigin = ''; document.head.append(l) }
