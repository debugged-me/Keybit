(async () => {
  const measure = (font, text) => { const c = document.createElement('canvas').getContext('2d'); c.font = font; return Math.round(c.measureText(text).width * 100) / 100; };
  const families = [
    { name: 'IBM Plex Sans Condensed', font: '700 34px "IBM Plex Sans Condensed"', sys: '700 34px -apple-system', text: 'All logins' },
    { name: 'IBM Plex Sans', font: '600 34px "IBM Plex Sans"', sys: '600 34px -apple-system', text: 'Favorites — Secure notes' },
    { name: 'IBM Plex Mono', font: '400 20px "IBM Plex Mono"', sys: '400 20px ui-monospace', text: 'localhost:8080 /Keybit/' },
  ];
  const rows = [];
  let allPass = true;
  for (const f of families) {
    let status, width = 0, sysWidth = 0, distinct = false;
    try {
      await document.fonts.load(f.font, f.text);
      const faces = [...document.fonts].filter(x => x.family === f.name);
      status = faces.map(x => x.status).join(' / ') || 'not declared';
      width = measure(f.font, f.text);
      sysWidth = measure(f.sys, f.text);
      distinct = Math.abs(width - sysWidth) > 1;
    } catch (e) { status = 'error: ' + e.message; }
    if (!distinct) allPass = false;
    rows.push(`<tr><td>${f.name}</td><td class="num">${status}</td><td class="num">${width}px</td><td class="num">${sysWidth}px</td><td>${distinct ? '✓ yes — real font is rendering' : '✗ NO — falling back to system font'}</td></tr>`);
  }
  document.querySelector('#rows').innerHTML = rows.join('');
  const v = document.querySelector('#verdict');
  if (allPass) { v.className = 'verdict pass'; v.textContent = 'PASS — IBM Plex Sans Condensed, IBM Plex Sans, and IBM Plex Mono are all loading from the extension.'; }
  else { v.className = 'verdict fail'; v.textContent = 'FAIL — one or more bundled fonts are not loading. Reload the extension at chrome://extensions (or helium://extensions), then hard-refresh this page.'; }
})();
