# Gate, pause, mute, saved settings, defeat, victory, boss banner, reduced motion
from common import *
import sys
SEED = sys.argv[1] if len(sys.argv) > 1 else '7'
S=f'{ROOT}/tests/shots'
with sync_playwright() as p:
    # ---------- 1. gate blocks the game ----------
    b,ctx,pg,errors=launch(p,accept=False,seed=SEED)
    g=pg.evaluate
    check('gate visible', g("!document.getElementById('lg-root').hidden"))
    check('game not started', g('__game.state.started')==False)
    g('__game.startWave()'); g("document.getElementById('btn-play').click()")
    check('Space/startWave blocked by gate', g('__game.state.round')==0)
    check('Sfx not initialised', g('__game.Sfx.ctx')==None)
    pg.screenshot(path=f'{S}/30_gate.png')
    check('gate uses UI kit card', g("!!document.querySelector('#lg-card .skin use[href=\"#skin-frame\"]')") and g("!!document.querySelector('#lg-card .lg-pom')"))
    check('Start disabled until ticked', g("document.getElementById('lg-start').getAttribute('aria-disabled')")=='true')
    pg.click('#lg-check'); pg.click('#lg-start'); pg.wait_for_timeout(300)
    check('game started after accept', g('__game.state.started'))
    check('stored acceptance', g("localStorage.getItem('pompatrol.legal.v1')")=='accepted:1.0')
    pg.mouse.click(300,300); pg.wait_for_timeout(300)
    check('Sfx initialised after first click', g('__game.Sfx.ctx')!=None)
    check('no errors gate', not errors); print(errors)
    b.close()

    # ---------- 2. pause, mute, best, defeat ----------
    b,ctx,pg,errors=launch(p, seed=SEED)
    g=pg.evaluate
    g("localStorage.setItem('pompatrol.best','abc')")
    g('__game.setGold(5000)')
    g('__game.startWave()'); pg.wait_for_timeout(300)
    for k in range(20): g('__game.update(0.1)')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
    t0=g('__game.gameTime'); d0=g('__game.enemies.map(e=>e.dist)')
    check('Esc opens pause menu', g("document.getElementById('pause-menu').classList.contains('is-open')") and g('__game.state.paused'))
    pg.screenshot(path=f'{S}/31_pause.png')
    pg.wait_for_timeout(1500)
    check('time frozen while paused', abs(g('__game.gameTime')-t0)<1e-9 and g('__game.enemies.map(e=>e.dist)')==d0)
    check('pause button highlighted', g("document.getElementById('btn-pause').classList.contains('is-selected')"))
    pg.click('#menu-resume'); pg.wait_for_timeout(800)
    check('time runs after resume', g('__game.gameTime')>t0)
    pg.click('#btn-pause'); pg.wait_for_timeout(200)
    check('pause button works', g('__game.state.paused')); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    check('Esc resumes', not g('__game.state.paused'))
    # mute persistence
    pg.click('#btn-mute'); pg.wait_for_timeout(200)
    check('mute class + storage', g("document.getElementById('btn-mute').classList.contains('is-muted')") and g("localStorage.getItem('pompatrol.mute')")=='1')
    check('menu sound shows Off', g("document.getElementById('menu-sound').classList.contains('is-muted')") and g("document.getElementById('menu-sound-state').textContent")=='Off')
    pg.reload(); wait_game(pg); pg.wait_for_timeout(500)
    check('mute persists after reload', g('__game.state.muted') and g("document.getElementById('btn-mute').classList.contains('is-muted')") and g('__game.Sfx.muted'))
    pg.click('#btn-mute'); check('unmute stored 0', g("localStorage.getItem('pompatrol.mute')")=='0')
    g("localStorage.setItem('pompatrol.mute','junk')"); 
    pg.reload()
    wait_game(pg)
    check('junk mute value ignored', g('__game.state.muted')==False)
    g("localStorage.setItem('pompatrol.best','abc')"); pg.reload()
    wait_game(pg)
    check('junk best ignored (0)', g('__game.state.bestRound')==0)
    # defeat flow
    g('__game.setGold(5000)')
    g('__game.startWave()')
    g('(()=>{const G=__game;G.towers.length;for(let k=0;k<4;k++)G.spawnEnemy("lion",1,G.world.pathLength-3-k);})()')
    g('for(let i=0;i<40;i++)__game.update(0.1)')
    pg.wait_for_timeout(500)
    st=g('__game.state')
    check('defeat triggered', st['gameOver'] and g("document.getElementById('defeat-screen').classList.contains('is-open')"))
    check('defeat stats shown', g("document.getElementById('defeat-round').textContent")=='1' and g("document.getElementById('defeat-round-inline').textContent")=='1' and g("document.getElementById('defeat-placed').textContent")=='0' and g("document.getElementById('defeat-stopped').textContent")==str(g('__game.state.catsStopped')))
    check('lives plank low + play token disabled', g("document.getElementById('hud-lives').classList.contains('is-low')") and g("document.getElementById('btn-play').classList.contains('is-disabled')"))
    check('Try again focused', g('document.activeElement.id')=='btn-retry')
    check('best saved', g("localStorage.getItem('pompatrol.best')")=='1' and g("document.getElementById('defeat-best').textContent")=='1')
    pg.screenshot(path=f'{S}/32_defeat.png')
    g('__game.startWave()')
    check('cannot start wave after defeat', g('__game.state.round')==1)
    url=pg.url
    pg.click('#btn-retry'); pg.wait_for_timeout(2500)
    check('Try again keeps same seed', ('seed='+SEED) in pg.url)
    wait_game(pg)
    check('fresh game after retry', g('__game.state.lives')==100 and g('__game.state.started'))
    pg.click('#btn-pause'); pg.click('#menu-restart'); pg.wait_for_timeout(2500)
    check('pause menu Restart reloads same seed', ('seed='+SEED) in pg.url)
    pg.goto(f'file://{ROOT}/index.html?seed='+SEED)
    wait_game(pg)
    pg.click('#btn-pause'); pg.click('#menu-quit'); pg.wait_for_timeout(2500)
    check('Quit to title shows gate again', g("!document.getElementById('lg-root').hidden") and g('__game.state.started')==False)
    pg.screenshot(path=f'{S}/33_title.png')
    check('no errors', not errors); print(errors)
    b.close()

    # ---------- 3. victory + effects ----------
    b,ctx,pg,errors=launch(p, seed=SEED)
    g=pg.evaluate
    g('__game.setGold(9000)')
    g('__game.scene.traverse(o=>{if(o.isInstancedMesh&&o.count>=100&&(o.geometry.type==="IcosahedronGeometry"||o.geometry.type==="CylinderGeometry"))o.visible=false;})')
    spot=g('''(()=>{const G=__game,rp=G.pathPts;for(let i=200;i<rp.length-100;i+=7){const p=rp[i];for(const d of [6,-6,8,-8]){for(const [nx,nz] of [[0,1],[1,0]]){const x=p.x+nx*d,z=p.z+nz*d;if(G.checkPlacement('alpha',x,z).ok)return [x,z,i];}}}})()''')
    x,z,i=spot
    g(f'__game.placeTower("alpha",{x},{z})'); g(f'__game.placeTower("snow",{x+6},{z})')
    g(f'__game.setCam({x},{z},34)')
    g(f'''(()=>{{const G=__game;for(let k=0;k<4;k++)G.spawnEnemy('tabby',1,G.pathStep*{i}+k*2);G.spawnEnemy('chonk',1,G.pathStep*{i}+8);}})()''')
    mx=0
    for k in range(60):
        g('__game.update(0.05)')
        mx=max(mx,g('__game.state.shakeAmp'))
    check('ground pound shakes camera', mx>0)
    g('(()=>{const G=__game;G.burst(G.camera.position.clone().setY(0),[0xffffff],5,3,1,1)})()')
    # catch a burst in a screenshot
    g('''(()=>{const G=__game;const e=G.spawnEnemy('lion',1,G.pathStep*%d+4);e.hp=1;G.towers[0].cooldown=0;G.update(0.05);G.update(0.05);})()'''%i)
    g('for(let k=0;k<6;k++)__game.update(0.05)')
    pg.wait_for_timeout(300); pg.screenshot(path=f'{S}/34_burst.png')
    check('pool bounded', g('__game.scene.children.length')<5000)
    # boss banner on round 10
    g('(()=>{const G=__game;for(let r=0;r<9;r++){G.startWave();for(let k=0;k<6000&&G.state.waveActive;k++){G.enemies.slice().forEach(e=>G.damageEnemy(e,1e9));G.update(0.05);}}})()')
    check('round 9 cleared', g('__game.state.round')==9 and not g('__game.state.waveActive'), g('__game.state'))
    g('__game.startWave()'); pg.wait_for_timeout(700)
    check('boss banner on round 10', g("document.getElementById('banner').classList.contains('banner--boss')") and g("document.getElementById('banner-kicker').textContent")=='Boss round 10')
    pg.screenshot(path=f'{S}/36_boss_banner.png')
    pg.wait_for_timeout(2600)
    check('banner leaves after a moment', not g("document.getElementById('banner').classList.contains('is-open')"))
    g('__game.endGame(true)'); pg.wait_for_timeout(400)
    check('victory screen', g("document.getElementById('victory-screen').classList.contains('is-open')") and g("document.getElementById('victory-lives').textContent")==str(g('__game.state.lives')) and g("document.getElementById('victory-placed').textContent")==str(g('__game.state.pomsPlaced')))
    pg.screenshot(path=f'{S}/35_victory.png')
    check('best 30 stored', g("localStorage.getItem('pompatrol.best')")=='30')
    check('no errors v', not errors); print(errors)
    b.close()
    # ---------- 4. reduced motion ----------
    b,ctx,pg,errors=launch(p,reduced_motion='reduce',seed=SEED)
    g=pg.evaluate
    g('__game.setGold(9000)')
    spot=g('''(()=>{const G=__game,rp=G.pathPts;for(let i=200;i<rp.length-100;i+=7){const p=rp[i];for(const d of [6,-6]){const x=p.x,z=p.z+d;if(G.checkPlacement('alpha',x,z).ok)return [x,z,i];}}})()''')
    g(f'__game.placeTower("alpha",{spot[0]},{spot[1]})'); g(f'__game.spawnEnemy("tabby",1,__game.pathStep*{spot[2]})')
    mx=0
    for k in range(30):
        g('__game.update(0.05)'); mx=max(mx,g('__game.state.shakeAmp'))
    check('no shake with reduced motion', mx==0)
    check('no errors reduced motion', not errors); print(errors)
    b.close()
summary()
