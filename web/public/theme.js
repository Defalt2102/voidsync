// Runs before first paint so the page never flashes the wrong theme.
try { document.documentElement.dataset.theme = localStorage.getItem('voidsync-theme') === 'light' ? 'light' : 'dark' } catch {}
