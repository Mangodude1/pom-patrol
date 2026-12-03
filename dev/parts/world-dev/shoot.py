"""Render world-preview.html views to PNGs.
usage: python3 shoot.py SEED view1,view2,... [W H] [extra query]"""
import sys, os
from playwright.sync_api import sync_playwright

ROOT = './node_modules/three/'
OUT = 'dev/parts/world-shots/'
os.makedirs(OUT, exist_ok=True)
seed = sys.argv[1] if len(sys.argv) > 1 else '7'
views = (sys.argv[2] if len(sys.argv) > 2 else 'overview').split(',')
W = int(sys.argv[3]) if len(sys.argv) > 3 else 1280
H = int(sys.argv[4]) if len(sys.argv) > 4 else 720
extra = sys.argv[5] if len(sys.argv) > 5 else ''

def route(r):
    url = r.request.url
    rel = url.split('three@0.160.0/')[1].split('?')[0]
    r.fulfill(path=ROOT + rel, content_type='application/javascript')

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome',
                          args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files'])
    pg = b.new_page(viewport={'width': W, 'height': H})
    pg.on('console', lambda m: print('console:', m.text[:20000]))
    pg.on('pageerror', lambda e: print('PAGEERROR', e))
    pg.route('**/unpkg.com/three@0.160.0/**', route)
    for v in views:
        pg.goto(f'file://dev/parts/world-preview.html?seed={seed}&view={v}&still=1{extra}')
        pg.wait_for_function("document.title==='ready'", timeout=240000)
        pg.wait_for_timeout(300)
        name = f'{OUT}s{seed}_{v}.png'
        pg.screenshot(path=name)
        print('saved', name)
    b.close()
