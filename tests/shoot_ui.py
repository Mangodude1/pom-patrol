# UI screenshots of the real game: tests/shots/ui_*.png
# usage: python3 shoot_ui.py [scene,scene,...] [WxH]
import sys
from common import *
S = f'{ROOT}/tests/shots'
SCENES = sys.argv[1].split(',') if len(sys.argv) > 1 and sys.argv[1] else ['gameplay', 'selected', 'tooltip', 'boss', 'pause', 'defeat', 'victory', 'gate']
W, H = (map(int, sys.argv[2].split('x')) if len(sys.argv) > 2 else (1280, 720))

SETUP = '''(()=>{const G=__game,rp=G.pathPts;G.setGold(20000);
  const types=['barker','sniper','zoomie','snow','alpha','barker'];const placed=[];
  for(let i=150;i<rp.length-150&&placed.length<types.length;i+=22){const p=rp[i];
    for(const [dx,dz] of [[6,0],[-6,0],[0,6],[0,-6],[8,0],[0,8]]){const ty=types[placed.length],x=p.x+dx,z=p.z+dz;
      if(G.checkPlacement(ty,x,z).ok){placed.push(G.placeTower(ty,x,z).tower);break;}}}
  const t=placed[0];G.buyUpgrade(t,0);G.buyUpgrade(t,0);G.buyUpgrade(t,1);
  const s=placed[1];for(let k=0;k<3;k++)G.buyUpgrade(s,0);G.buyUpgrade(s,1);
  return placed.map(t=>[t.x,t.z]);})()'''

# Test-only: software rendering makes one screenshot take ~3 s, longer than the banner
# stays up and the "+$" pops live. These helpers keep them on screen for the capture.
HOLD_BANNER = """(()=>{const B=document.getElementById('banner');new MutationObserver(()=>{if(!B.classList.contains('is-open')||B.classList.contains('is-leaving')){B.classList.remove('is-leaving');B.classList.add('is-open');}}).observe(B,{attributes:true,attributeFilter:['class']});})()"""
HOLD_POPS = """(()=>{document.querySelectorAll('.pop-gold').forEach(p=>{p.remove=()=>{};});const st=document.createElement('style');st.textContent='.pop-gold{animation:none!important}';document.head.appendChild(st);return document.querySelectorAll('.pop-gold').length;})()"""

def scene(pg, name):
    g = pg.evaluate
    if name == 'gate':
        pg.wait_for_timeout(700); return
    spots = g(SETUP)
    cx = sum(s[0] for s in spots[:3]) / 3; cz = sum(s[1] for s in spots[:3]) / 3
    if name in ('gameplay', 'pause'):
        g('__game.setGold(1240)')
        g('__game.startWave()')
        g('for(let i=0;i<200;i++)__game.update(0.05)')
        g('document.getElementById("btn-play").click()')                        # 2x
        g('__game.towers[0].kills=12')
        # frame the tower that is about to stop a cat, then step until a few cats are stopped (gold pops)
        g('''(()=>{const G=__game;let best=null,bd=1e9;for(const t of G.towers)for(const e of G.enemies){const d=Math.hypot(t.x-e.pos.x,t.z-e.pos.z);if(d<bd){bd=d;best=t;}}best=best||G.towers[0];G.setCam(best.x,best.z+6,78);
          const c0=G.state.catsStopped;for(let k=0;k<400&&G.state.catsStopped<c0+3;k++)G.update(0.05);})()''')
        print('pops held:', g(HOLD_POPS))
        pg.wait_for_timeout(300)
        if name == 'pause':
            pg.click('#btn-mute'); pg.keyboard.press('Escape')
            pg.wait_for_timeout(900)
    elif name == 'selected':
        g('__game.setGold(380)')
        g('__game.towers[0].kills=37')
        g(f'__game.setCam({spots[0][0]},{spots[0][1]},56)')
        g('__game.selectTower(__game.towers[0])')
        pg.wait_for_timeout(700)
    elif name == 'selected2':
        g('__game.setGold(1450)')
        g('__game.towers[1].kills=112')
        g(f'__game.setCam({spots[1][0]},{spots[1][1]},56)')
        g('__game.selectTower(__game.towers[1])')
        pg.wait_for_timeout(700)
    elif name == 'tooltip':
        g('__game.setGold(380)')
        g(f'__game.setCam({cx},{cz},70)')
        pg.hover('#shop-grid .card[data-tower="sniper"]'); pg.wait_for_timeout(600)
    elif name == 'boss':
        g('(()=>{const G=__game;for(let r=0;r<9;r++){G.startWave();for(let k=0;k<6000&&G.state.waveActive;k++){G.enemies.slice().forEach(e=>G.damageEnemy(e,1e9));G.update(0.05);}}})()')
        g('__game.setGold(905)')
        g('__game.startWave()')
        g('for(let i=0;i<120;i++)__game.update(0.05)')
        g('(()=>{const G=__game;const e=G.enemies[0]||G.towers[0];const p=e.pos||e;G.setCam(p.x,p.z,62);})()')
        pg.wait_for_timeout(300)
        g(HOLD_BANNER)
        pg.wait_for_timeout(1500)
    elif name == 'defeat':
        g('__game.startWave()')
        g('(()=>{const G=__game;for(let k=0;k<4;k++)G.spawnEnemy("lion",1,G.world.pathLength-3-k);})()')
        g('for(let i=0;i<40;i++)__game.update(0.1)')
        pg.wait_for_timeout(700)
    elif name == 'victory':
        g('__game.endGame(true)'); pg.wait_for_timeout(700)

with sync_playwright() as p:
    allerr = []
    for name in SCENES:
        b, ctx, pg, errors = launch(p, accept=(name != 'gate'), w=W, h=H)
        scene(pg, name)
        fonts = pg.evaluate("document.fonts.check('20px \"Lilita One\"') && document.fonts.check('900 20px Nunito')")
        suffix = '' if (W, H) == (1280, 720) else f'_{W}x{H}'
        path = f'{S}/ui_{name}{suffix}.png'
        pg.screenshot(path=path, animations='disabled')
        print(path, 'fonts:', fonts, 'errors:', errors)
        allerr += errors
        b.close()
    print('ALL ERRORS', allerr)
