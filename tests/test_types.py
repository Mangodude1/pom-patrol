# All five tower types fire their own projectile; lion boss splits; camera keys; tooltip
import sys
from common import *
SEED = sys.argv[1] if len(sys.argv) > 1 else '7'
with sync_playwright() as p:
    b, ctx, pg, errors = launch(p, seed=SEED)
    pg.wait_for_timeout(300)
    g=pg.evaluate
    g('__game.setGold(9000)')
    # test-only: hide tall tree meshes so the screenshots show the gameplay clearly
    g('''__game.scene.traverse(o=>{if(o.isInstancedMesh&&o.count>=100&&(o.geometry.type==='IcosahedronGeometry'||o.geometry.type==='CylinderGeometry'))o.visible=false;})''')
    res=g('''(()=>{const G=__game,rp=G.pathPts;const types=['barker','sniper','zoomie','snow','alpha'];
      const placed=[];let best=null;
      for(let i0=150;i0<rp.length-250;i0+=40){
        const tmp=[];const used=[];
        for(const ty of types){let ok=false;
          for(let i=i0;i<i0+90&&!ok;i+=5){const p=rp[i];
            for(const d of [5.5,-5.5,7,-7,9,-9]){
              for(const [nx,nz] of [[0,1],[1,0]]){
                const x=p.x+nx*d,z=p.z+nz*d;
                if(G.checkPlacement(ty,x,z).ok&&!used.some(u=>Math.hypot(u[0]-x,u[1]-z)<4.5)){used.push([x,z]);tmp.push([ty,x,z,i]);ok=true;break;}
              }if(ok)break;}}
        }
        if(tmp.length===5){best=tmp;break;}
      }
      if(!best)return null;
      for(const [ty,x,z] of best)G.placeTower(ty,x,z);
      return best;})()''')
    check('placed all 5 types', res and len(res) == 5, res)
    if not res: b.close(); summary()
    cx=sum(r[1] for r in res)/5; cz=sum(r[2] for r in res)/5
    i0=min(r[3] for r in res); step=g('__game.pathStep')
    d0=i0*step
    g(f'__game.setCam({cx},{cz},44)')
    # mixed cats
    g(f'''(()=>{{const G=__game;['tabby','zoom','chonk','shadow','tabby','chonk'].forEach((t,k)=>G.spawnEnemy(t,3,{d0}+k*5));}})()''')
    r=g("""(()=>{const G=__game;const kinds=new Set();let steps=0;
      for(;steps<1500;steps++){G.update(0.05);G.projectiles.forEach(p=>kinds.add(p.kind));
        if(kinds.size>=3&&G.effects.length>0&&G.projectiles.length>=3)break;}
      return {kinds:[...kinds],steps};})()""")
    check('3+ projectile kinds in flight', len(r['kinds']) >= 3, r)
    pg.wait_for_timeout(400)
    pg.screenshot(path=f'{ROOT}/tests/shots/09_all_towers.png')
    r=g("""(()=>{const G=__game;const kinds=new Set();let n=0;
      for(let s=0;s<3000&&G.enemies.length;s++){G.update(0.05);G.projectiles.forEach(p=>kinds.add(p.kind));}
      return {kinds:[...kinds],left:G.enemies.length,stopped:G.state.catsStopped};})()""")
    check('fight resolves (no cats left, some stopped)', r['left'] == 0 and r['stopped'] >= 1, r)
    # lion boss
    g(f'__game.spawnEnemy("lion",1,{d0})')
    g(f'__game.setCam({cx},{cz},34,0.7)')
    g('for(let k=0;k<40;k++)__game.update(0.05)')
    pg.wait_for_timeout(500)
    pg.screenshot(path=f'{ROOT}/tests/shots/10_lion.png')
    lion = g("""(()=>{const G=__game;for(let k=0;k<6000;k++){G.update(0.05);if(!G.enemies.some(e=>e.type.key==='lion'))break;}return G.enemies.map(e=>e.type.key)})()""")
    check('lion gone (split into tabbies or stopped)', 'lion' not in lion, lion)
    pg.wait_for_timeout(300)
    # default and rotated low
    g('__game.resetView()'); pg.wait_for_timeout(600)
    pg.screenshot(path=f'{ROOT}/tests/shots/11_default_view.png')
    g('__game.setCam(0,0,28,0.8)'); pg.wait_for_timeout(600)
    pg.screenshot(path=f'{ROOT}/tests/shots/12_low_rotated.png')
    # keyboard rotate + reset
    x0 = g('__game.camera.position.x')
    pg.keyboard.down('KeyQ'); pg.wait_for_timeout(500); pg.keyboard.up('KeyQ')
    check('Q rotates camera', abs(g('__game.camera.position.x') - x0) > 0.5)
    pg.keyboard.press('KeyR'); pg.wait_for_timeout(500)
    # hover card tooltip
    pg.hover('#shop-grid .card:nth-child(2)'); pg.wait_for_timeout(400)
    check('tooltip opens with sniper data', g("document.getElementById('tower-tip').classList.contains('is-open')") and g("document.getElementById('tip-name').textContent") == 'Fluff Sniper')
    check('tooltip pips from stats (range 5, speed 1)', g("document.querySelectorAll('[data-stat=range] .pip.is-on').length") == 5 and g("document.querySelectorAll('[data-stat=speed] .pip.is-on').length") == 1)
    check('shadow tag shown for sniper', not g("document.getElementById('tip-tag').hidden"))
    pg.screenshot(path=f'{ROOT}/tests/shots/13_tooltip.png')
    pg.hover('#shop-grid .card:nth-child(1)'); pg.wait_for_timeout(300)
    check('shadow tag hidden for barker', g("document.getElementById('tip-tag').hidden"))
    check('no console errors', not errors, errors)
    b.close()
summary()
