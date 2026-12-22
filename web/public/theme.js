// Runs before first paint so the page never flashes the wrong theme.
try { document.documentElement.dataset.theme = localStorage.getItem('voidsync-theme') === 'light' ? 'light' : 'dark' } catch {}
try { const h = localStorage.getItem('voidsync-accent'); if (/^\d{1,3}$/.test(h)) document.documentElement.style.setProperty('--hue', h) } catch {}
