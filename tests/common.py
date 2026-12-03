import pathlib
from playwright.sync_api import sync_playwright
ROOT = str(pathlib.Path(__file__).resolve().parent.parent)
CHROME_ARGS = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox']

# Fonts: answer the Google Fonts requests with local @fontsource copies (same trick as
# the UI kit screenshots). If the copies are missing, font requests are just aborted.
FONTS = pathlib.Path('/tmp/fontdl')
FONT_FILES = {
    'lilita.woff2': FONTS / 'fontsource-lilita-one-5.3.0/package/files/lilita-one-latin-400-normal.woff2',
    'n700.woff2': FONTS / 'fontsource-nunito-5.3.0/package/files/nunito-latin-700-normal.woff2',
    'n800.woff2': FONTS / 'fontsource-nunito-5.3.0/package/files/nunito-latin-800-normal.woff2',
    'n900.woff2': FONTS / 'fontsource-nunito-5.3.0/package/files/nunito-latin-900-normal.woff2',
}
HAVE_FONTS = all(f.exists() for f in FONT_FILES.values())
FONT_CSS = """
@font-face{font-family:'Lilita One';font-weight:400;src:url(https://fonts.gstatic.com/local/lilita.woff2) format('woff2');font-display:block}
@font-face{font-family:'Nunito';font-weight:700;src:url(https://fonts.gstatic.com/local/n700.woff2) format('woff2');font-display:block}
@font-face{font-family:'Nunito';font-weight:800;src:url(https://fonts.gstatic.com/local/n800.woff2) format('woff2');font-display:block}
@font-face{font-family:'Nunito';font-weight:900;src:url(https://fonts.gstatic.com/local/n900.woff2) format('woff2');font-display:block}
"""

def route(r):
    u = r.request.url
    if 'unpkg.com/three@0.160.0/' in u:
        r.fulfill(path=f'{ROOT}/node_modules/three/' + u.split('three@0.160.0/')[1], content_type='application/javascript')
    elif 'fonts.googleapis.com' in u:
        if HAVE_FONTS: r.fulfill(status=200, content_type='text/css', body=FONT_CSS, headers={'Access-Control-Allow-Origin': '*'})
        else: r.abort()
    elif 'fonts.gstatic.com/local/' in u and HAVE_FONTS:
        r.fulfill(status=200, content_type='font/woff2', body=FONT_FILES[u.rsplit('/', 1)[1]].read_bytes(), headers={'Access-Control-Allow-Origin': '*'})
    elif 'fonts.g' in u:
        r.abort()
    else:
        r.continue_()

def wait_game(pg):
    for _ in range(40):
        if pg.evaluate('!!window.__game'): break
        pg.wait_for_timeout(500)
    else:
        raise SystemExit('LOADFAIL')

def launch(p, accept=True, seed='7', w=1280, h=720, reduced_motion=None, query=None):
    b = p.chromium.launch(args=CHROME_ARGS)
    opts = {'viewport': {'width': w, 'height': h}}
    if reduced_motion: opts['reduced_motion'] = reduced_motion
    ctx = b.new_context(**opts)
    if accept: ctx.add_init_script("try{ if(!localStorage.getItem('pompatrol.legal.v1')) localStorage.setItem('pompatrol.legal.v1','accepted:1.0'); }catch(e){}")
    pg = ctx.new_page()
    pg.set_default_timeout(180000)   # software GL renders the full jungle at a few seconds per frame
    errors = []
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
    pg.on('pageerror', lambda e: errors.append('PAGEERR ' + str(e)))
    pg.route('**/*', route)
    pg.goto(f'file://{ROOT}/index.html?' + (query if query is not None else f'seed={seed}'))
    wait_game(pg)
    pg.evaluate('document.fonts.ready.then(()=>0)')
    pg.wait_for_timeout(500)
    return b, ctx, pg, errors

# Tiny assertion helper: every test prints PASS/FAIL lines and a SUMMARY
results = []
def check(name, cond, extra=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (('  ' + str(extra)) if extra else ''))
def summary():
    failed = [n for n, ok in results if not ok]
    print('SUMMARY', len(results) - len(failed), '/', len(results), 'failed:', failed)
    if failed: raise SystemExit(1)

# Screen position of a world point
def to_screen(pg, x, z, y=None):
    ys = 'G.world.heightAt(%s,%s)' % (x, z) if y is None else str(y)
    return pg.evaluate(f'''(()=>{{const G=__game;const p=new G.camera.position.constructor({x},{ys},{z});p.project(G.camera);return [(p.x+1)/2*innerWidth,(1-p.y)/2*innerHeight]}})()''')
