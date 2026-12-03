import sys, json
from playwright.sync_api import sync_playwright
ROOT='./node_modules/three/'
def route(r):
    rel=r.request.url.split('three@0.160.0/')[1].split('?')[0]; r.fulfill(path=ROOT+rel, content_type='application/javascript')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--allow-file-access-from-files'])
    pg=b.new_page(viewport={'width':400,'height':300}); pg.route('**/unpkg.com/three@0.160.0/**',route)
    pg.on('pageerror', lambda e: print('ERR', e))
    pg.goto('file://dev/parts/world-preview.html?seed=%s&view=overview&still=1'%sys.argv[1]); pg.wait_for_function("document.title==='ready'",timeout=200000)
    print(pg.evaluate(sys.argv[2]))
    b.close()
