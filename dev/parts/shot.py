import sys
from playwright.sync_api import sync_playwright
THREE='./node_modules/three/build/three.module.js'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--allow-file-access-from-files'])
    pg=b.new_page(viewport={'width':1500,'height':800})
    pg.on('console',lambda m:print('console:',m.text))
    pg.on('pageerror',lambda e:print('ERR',e))
    pg.route('**/unpkg.com/three@*/build/three.module.js',lambda r:r.fulfill(path=THREE,content_type='application/javascript'))
    for name,q in [('models',''),('models_far','?far=1')]:
        pg.goto('file://dev/parts/preview.html'+q)
        pg.wait_for_function("document.title==='ready'",timeout=30000)
        pg.wait_for_timeout(500)
        pg.screenshot(path=f'dev/parts/{name}.png')
    pg.locator('#svgs').screenshot(path='dev/parts/portraits.png')
    b.close()
