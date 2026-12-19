// Apply the saved theme before first paint to avoid a flash (kept out of index.html so the CSP can forbid inline scripts).
try { var t = JSON.parse(localStorage.getItem('explora.theme')); document.documentElement.dataset.theme = t || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) {}
