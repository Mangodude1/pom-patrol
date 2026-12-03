from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops
ROOT='./node_modules/three/'
def route(r):
    rel=r.request.url.split('three@0.160.0/')[1].split('?')[0]; r.fulfill(path=ROOT+rel, content_type='application/javascript')
H="(()=>{const pts=world.path.getSpacedPoints(300);return pts.reduce((a,p)=>a+p.x*1.3+p.z*0.7+p.y,0).toFixed(4)})()"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--allow-file-access-from-files'])
    pg=b.new_page(viewport={'width':640,'height':360}); pg.route('**/unpkg.com/three@0.160.0/**',route)
    hs=[]
    for k in range(2):
        pg.goto('file://dev/parts/world-preview.html?seed=7&view=low&still=1'); pg.wait_for_function("document.title==='ready'",timeout=200000)
        hs.append(pg.evaluate(H))
    pg.evaluate("renderAt(3.0)"); pg.screenshot(path='/tmp/a1.png')
    pg.evaluate("renderAt(4.7)"); pg.screenshot(path='/tmp/a2.png')
    b.close()
d=ImageChops.difference(Image.open('/tmp/a1.png').convert('RGB'),Image.open('/tmp/a2.png').convert('RGB')).convert('L')
changed=sum(1 for v in d.getdata() if v>6)
print('hashes',hs,'deterministic',hs[0]==hs[1],'pixels changed between t=3.0 and 4.7:',changed,'of',640*360)
