# New-world screenshots: tests/shots/world_*.png  (usage: python3 shoot_world.py [seed] [scenes])
import sys
from common import *
S = f'{ROOT}/tests/shots'
SEED = sys.argv[1] if len(sys.argv) > 1 else '7'
SCENES = sys.argv[2].split(',') if len(sys.argv) > 2 else ['alltypes', 'low', 'boss_bridge', 'defeat']

PLACE5 = '''(()=>{const G=__game,rp=G.pathPts;G.setGold(50000);const types=['barker','sniper','zoomie','snow','alpha'];
  for(let i0=Math.floor(rp.length*0.3);i0<rp.length-200;i0+=30){const tmp=[],used=[];
    for(const ty of types){let ok=false;
      for(let i=i0;i<i0+80&&!ok;i+=4){const p=rp[i];
        for(const d of [5.5,-5.5,7,-7]){for(const [nx,nz] of [[0,1],[1,0]]){const x=p.x+nx*d,z=p.z+nz*d;
          if(G.checkPlacement(ty,x,z).ok&&!used.some(u=>Math.hypot(u[0]-x,u[1]-z)<4.5)){used.push([x,z]);tmp.push([ty,x,z,i]);ok=true;break;}}if(ok)break;}}}
    if(tmp.length===5){for(const [ty,x,z] of tmp){const t=G.placeTower(ty,x,z).tower;G.buyUpgrade(t,0);}return tmp;}}
  return null;})()'''
WAVE = '''(()=>{const G=__game;const i0=%d;['tabby','zoom','chonk','shadow','tabby','chonk','tabby','zoom'].forEach((t,k)=>G.spawnEnemy(t,4,G.pathStep*i0-6-k*3.5));
  for(let k=0;k<400;k++){G.update(0.05);if(G.projectiles.length>=3&&G.enemies.length>=6)break;}return {enemies:G.enemies.length,proj:G.projectiles.length,stopped:G.state.catsStopped};})()'''

with sync_playwright() as p:
    allerr = []
    for name in SCENES:
        b, ctx, pg, errors = launch(p, seed=SEED)
        g = pg.evaluate
        info = ''
        if name in ('alltypes', 'low'):
            res = g(PLACE5)
            i0 = min(r[3] for r in res)
            cx = sum(r[1] for r in res) / 5; cz = sum(r[2] for r in res) / 5
            info = g(WAVE % i0)
            if name == 'alltypes': g(f'__game.setCam({cx},{cz},50)')
            else: g(f'__game.setCam({cx},{cz},24,0.55)')
            g('__game.startWave()')                # real round running (play token in fast-forward state)
        elif name == 'boss_bridge':
            info = g('''(()=>{const G=__game,br=G.world.debug.bridges[0];let bi=0,bd=1e9;G.pathPts.forEach((p,i)=>{const d=Math.hypot(p.x-br.x,p.z-br.z);if(d<bd){bd=d;bi=i;}});
              for(let r=0;r<9;r++){G.startWave();for(let k=0;k<6000&&G.state.waveActive;k++){G.enemies.slice().forEach(e=>G.damageEnemy(e,1e9));G.update(0.05);}}
              G.startWave();G.enemies.length;const L=G.spawnEnemy('lion',1,G.pathStep*bi);G.spawnEnemy('tabby',1,G.pathStep*bi-5);G.spawnEnemy('tabby',1,G.pathStep*bi-8);
              G.update(0.016);G.setCam(br.x,br.z,30,0.5);return {bridgeY:br.y,ground:br.ground,lionY:+L.pos.y.toFixed(2)};})()''')
        elif name == 'defeat':
            g('__game.startWave()')
            g('(()=>{const G=__game;for(let k=0;k<4;k++)G.spawnEnemy("lion",1,G.world.pathLength-3-k);})()')
            g('for(let i=0;i<40;i++)__game.update(0.1)')
        pg.wait_for_timeout(1200)
        stats = g('({calls:__game.renderer.info.render.calls,tris:__game.renderer.info.render.triangles,build:__game.world.stats.buildMs})')
        path = f'{S}/world_{name}_s{SEED}.png'
        pg.screenshot(path=path, animations='disabled')
        print(path, info, stats, 'errors:', errors)
        allerr += errors
        b.close()
    print('ALL ERRORS', allerr)
