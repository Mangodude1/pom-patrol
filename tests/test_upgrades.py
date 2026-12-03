# Upgrade panel: buy by hotkey and click, path cap, MAX, unaffordable, sell refund, targeting
import sys
from common import *
import sys
SEED = sys.argv[1] if len(sys.argv) > 1 else '7'
with sync_playwright() as p:
    b,ctx,pg,errors=launch(p, seed=SEED)
    g=pg.evaluate
    g('__game.setGold(20000)')
    g('''__game.scene.traverse(o=>{if(o.isInstancedMesh&&o.count>=100&&(o.geometry.type==='IcosahedronGeometry'||o.geometry.type==='CylinderGeometry'))o.visible=false;})''')
    spot=g('''(()=>{const G=__game,rp=G.pathPts;for(let i=200;i<rp.length-100;i+=7){const p=rp[i];for(const d of [6,-6,8,-8]){for(const [nx,nz] of [[0,1],[1,0]]){const x=p.x+nx*d,z=p.z+nz*d;if(G.checkPlacement('barker',x,z).ok)return [x,z,i];}}}})()''')
    x,z,i=spot; print('spot',spot)
    # place by real click through shop + mouse
    g(f'__game.setCam({x},{z},40)'); pg.wait_for_timeout(300)
    sp=g(f'''(()=>{{const G=__game;const p=new G.camera.position.constructor({x},0,{z});p.y=G.world.heightAt({x},{z});p.project(G.camera);return [(p.x+1)/2*innerWidth,(1-p.y)/2*innerHeight]}})()''')
    pg.click('#shop-grid .card[data-tower="barker"]'); pg.mouse.move(sp[0],sp[1]); pg.wait_for_timeout(200); pg.mouse.click(sp[0],sp[1]); pg.wait_for_timeout(300)
    check('placed by click, panel opens', g('__game.towers.length')==1 and g("document.getElementById('upgrade-panel').classList.contains('is-open')"))
    check('panel shows name, portrait, sell', g("document.getElementById('upg-name').textContent")=='Barker Pom' and g("document.querySelectorAll('#upg-portrait svg').length")==1 and g("document.getElementById('upg-sell').textContent")=='140')
    check('path names from UPGRADES', g("document.querySelector('#upg-path-0 .path-name').textContent")=='Loud Lungs' and g("document.querySelector('#upg-path-1 .path-name').textContent")=='Keen Nose')
    check('next tile is lime button with name+price', g("document.getElementById('upg-tier-0-0').className")=='tier is-next' and g("document.querySelector('#upg-tier-0-0 .tier-title').textContent")=='Bigger Woof' and '$100' in g("document.querySelector('#upg-tier-0-0 .tier-price').textContent"))
    check('later tiles locked', g("document.getElementById('upg-tier-0-1').classList.contains('is-locked')") and g("document.getElementById('upg-tier-0-1').disabled"))
    pg.screenshot(path=f'{ROOT}/tests/shots/20_panel_open.png')
    # buy via hotkeys and clicks
    gold0=g('__game.state.gold')
    pg.keyboard.press('Comma'); pg.wait_for_timeout(100)
    check('Comma buys path 0 tier 1', g('__game.towers[0].tiers')==[1,0] and gold0-g('__game.state.gold')==100 and g('__game.towers[0].stats.range')==17)
    check('bought tile shows check', g("document.getElementById('upg-tier-0-0').classList.contains('is-bought')") and g("document.querySelectorAll('#upg-tier-0-0 use[href=\"#icon-check\"]').length")==1)
    pg.click('#upg-tier-0-1'); pg.wait_for_timeout(100)
    check('click buys path 0 tier 2', g('__game.towers[0].tiers')==[2,0])
    pg.keyboard.press('Period'); pg.keyboard.press('Period')
    check('Period x2 buys path 1 tiers 1-2 (Keen Nose)', g('__game.towers[0].tiers')==[2,2] and g('__game.towers[0].stats.seesHidden'))
    # path cap: path1 to 3, then path2 tier3 must be refused
    pg.click('#upg-tier-0-2'); pg.wait_for_timeout(100)
    check('path 0 to tier 3', g('__game.towers[0].tiers')==[3,2])
    pg.keyboard.press('Period'); pg.wait_for_timeout(100)
    check('path 1 tier 3 refused (cap)', g('__game.towers[0].tiers')==[3,2])
    check('capped tile locked', g("document.getElementById('upg-tier-1-2').classList.contains('is-locked')") and g("document.getElementById('upg-tier-1-2').classList.contains('is-capped')"))
    check('path 0 shows MAX', g("document.getElementById('upg-path-0').classList.contains('is-max')") and not g("document.querySelector('#upg-path-0 .tier-max').hidden"))
    check('path 1 no MAX', g("document.querySelector('#upg-path-1 .tier-max').hidden"))
    pg.screenshot(path=f'{ROOT}/tests/shots/21_panel_upgraded.png')
    # unaffordable class
    g('__game.setGold(0)'); pg.wait_for_timeout(200)
    pg.keyboard.press('Comma')  # nothing to buy on a maxed path; must not throw
    g('__game.sellTower(__game.towers[0])'); g('__game.setGold(20000)'); g(f'__game.selectTower(__game.placeTower("barker",{x},{z}).tower)'); g('__game.setGold(50)'); pg.wait_for_timeout(200)
    check('unaffordable next tile', g("document.getElementById('upg-tier-0-0').className")=='tier is-next is-unaffordable' and g("document.getElementById('upg-tier-0-0').getAttribute('aria-disabled')")=='true')
    check('shop cards dimmed when broke', g("document.querySelectorAll('#shop-grid .card.is-unaffordable').length")==5)
    pg.click('#upg-tier-0-0', force=True); pg.wait_for_timeout(100)
    check('clicking unaffordable tier: error toast, no buy', g('__game.towers[0].tiers')==[0,0] and g("document.getElementById('toast').classList.contains('is-error')"), g("document.getElementById('toast-text').textContent"))
    for k in range(3): g('__game.setGold(20000)'); g('__game.buyUpgrade(__game.towers[0],0)'); g('__game.buyUpgrade(__game.towers[0],1)')
    # sell refund
    g('__game.setGold(1000)'); spent=g('__game.towers[0].spent'); expect=int(spent*0.7)
    pg.keyboard.press('Backspace'); pg.wait_for_timeout(100)
    check('Backspace sells for 70%', g('__game.state.gold')-1000==expect and g('__game.towers.length')==0, (spent, expect))
    check('panel closes after sell', not g("document.getElementById('upgrade-panel').classList.contains('is-open')"))
    # targeting modes
    g('__game.setGold(5000)')
    g(f'__game.placeTower("barker",{x},{z})')
    res=g(f'''(()=>{{const G=__game;const tw=G.towers[0];tw.stats.range=40;
      const a=G.spawnEnemy('tabby',1,{g("__game.pathStep")}*{i}-4);   // nearest start? place around tower
      const b=G.spawnEnemy('chonk',1,{g("__game.pathStep")}*{i}+6);
      const c=G.spawnEnemy('tabby',1,{g("__game.pathStep")}*{i}+30);
      a.hp=a.maxHp=5;b.hp=b.maxHp=60;c.hp=c.maxHp=8;
      for(const e of G.enemies){{G.update(0.001);}}
      const out={{}};
      for(const m of ['first','last','strong','close']){{tw.targeting=m;const t=G.findTarget(tw);out[m]=G.enemies.indexOf(t);}}
      out.dist=G.enemies.map(e=>Math.round(Math.hypot(e.pos.x-tw.x,e.pos.z-tw.z)));
      return out;}})()''')
    check('targeting modes pick different cats', res['first']!=res['last'] and res['strong']==1, res)
    # Tab cycles
    g('__game.towers[0].targeting="first"'); g('__game.selectTower(__game.towers[0])')
    modes=[]
    for k in range(5):
        modes.append(g("document.getElementById('upg-target').textContent")); pg.keyboard.press('Tab')
    check('Tab cycles targeting', modes==['First','Last','Strong','Close','First'], modes)
    pg.click('#target-prev'); check('arrow button cycles back', g("document.getElementById('upg-target').textContent")=='First')
    pg.click('#target-next'); check('arrow button cycles forward', g("document.getElementById('upg-target').textContent")=='Last')
    # Esc deselects
    pg.keyboard.press('Escape'); check('Esc closes panel', not g("document.getElementById('upgrade-panel').classList.contains('is-open')") and g('__game.selected')==None)
    g('__game.selectTower(__game.towers[0])'); pg.wait_for_timeout(400); pg.click('#upg-close'); pg.wait_for_timeout(100)
    check('close button deselects', g('__game.selected')==None)
    # health bars visible after damage + visual tiers screenshot
    g('__game.enemies.forEach(e=>__game.update(0.01))')
    g('''(()=>{const G=__game;const tw=G.towers[0];G.sellTower(tw);G.setGold(20000);
      const r=G.placeTower("sniper",%s,%s).tower;for(let k=0;k<3;k++)G.buyUpgrade(r,0);G.buyUpgrade(r,1);G.buyUpgrade(r,1);G.selectTower(r);})()'''%(x,z))
    g(f'__game.setCam({x},{z},26)'); pg.wait_for_timeout(500)
    pg.screenshot(path=f'{ROOT}/tests/shots/22_tier_look.png')
    check('no console errors', not errors, errors); b.close()
summary()
