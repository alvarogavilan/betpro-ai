"""plan_app.html → carpeta de la página web (index.html, manifiesto e icono). Uso: web.py <plan_app.html> <carpeta>"""
import json, sys, pathlib
t = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8'); D = pathlib.Path(sys.argv[2])
cab = ('<html lang="es"><head><meta name="robots" content="noindex,nofollow"><link rel="manifest" href="manifest.json"><link rel="icon" href="icono.svg"><link rel="apple-touch-icon" href="icono.png">'
       '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Mi plan"><meta name="theme-color" content="#1f6b4a">')
assert t.count('<html><head>') == 1; (D / 'index.html').write_text(t.replace('<html><head>', cab), encoding='utf-8'); (D / '.nojekyll').write_text('')
(D / 'robots.txt').write_text('User-agent: *\nDisallow: /\n')
(D / 'manifest.json').write_text(json.dumps(dict(name='Tu plan de apuestas', short_name='Mi plan', start_url='./', display='standalone', background_color='#f3f5f2', theme_color='#1f6b4a', icons=[dict(src='icono.png', sizes='180x180', type='image/png')])))
(D / 'icono.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><rect width="180" height="180" rx="36" fill="#1f6b4a"/><path d="M48 94l28 28 58-64" fill="none" stroke="#fff" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/></svg>')
p = pathlib.Path(__file__).with_name('icono.png')
if p.exists(): (D / 'icono.png').write_bytes(p.read_bytes())
