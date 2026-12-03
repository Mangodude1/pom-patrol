function mulberry32(a){return function(){a|=0;a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
function genRoad(seed, HW, HH, MINGAP=11.5){
  let bestRes=null, found=0;
  const WIN=24, STEP=0.5, M=6, D=Math.PI/180, entryLen=16;
  for(let attempt=0;attempt<300;attempt++){
    const r=mulberry32((seed*7919+attempt*104729+1)>>>0);
    const R=(a,b)=>a+(b-a)*r();
    function sim(ops,p){ const out=[]; let X=p.x,Z=p.z,H=p.h,S=p.s;
      for(const op of ops){ if(op[0]==='s'){ const n=Math.max(1,Math.round(op[1]/STEP)); for(let i=0;i<n;i++){X+=Math.cos(H)*STEP;Z+=Math.sin(H)*STEP;S+=STEP;out.push({x:X,z:Z,h:H,s:S});} }
        else { const rad=op[1], ang=op[2]; const len=Math.abs(ang)*rad; const n=Math.max(1,Math.round(len/STEP)); const dh=ang/n, st=len/n;
          for(let i=0;i<n;i++){H+=dh/2;X+=Math.cos(H)*st;Z+=Math.sin(H)*st;H+=dh/2;S+=st;out.push({x:X,z:Z,h:H,s:S});} } }
      return out; }
    let pts=[{x:-HW-8,z:R(-HH*0.45,HH*0.45),h:R(-0.3,0.3),s:0}];
    pts=pts.concat(sim([['s',entryLen]],pts[0]));
    const g2=MINGAP*MINGAP;
    function ok(np){ for(const p of np){ if(Math.abs(p.x)>HW-M||Math.abs(p.z)>HH-M) return false; }
      for(let i=0;i<np.length;i++){ const p=np[i];
        for(let j=0;j<pts.length;j+=2){ const q=pts[j]; if(p.s-q.s<WIN) break; const dx=p.x-q.x,dz=p.z-q.z; if(dx*dx+dz*dz<g2) return false; }
        for(let j=0;j<i;j+=2){ const q=np[j]; if(p.s-q.s<WIN) break; const dx=p.x-q.x,dz=p.z-q.z; if(dx*dx+dz*dz<g2) return false; } }
      return true; }
    function space(p){ let d=0; for(;d<40;d+=2){ const X=p.x+Math.cos(p.h)*d, Z=p.z+Math.sin(p.h)*d; if(Math.abs(X)>HW-M||Math.abs(Z)>HH-M) break;
        let bad=false; for(let j=0;j<pts.length;j+=4){ const q=pts[j]; if((X-q.x)**2+(Z-q.z)**2<g2){bad=true;break;} } if(bad)break; } return d; }
    const FEAT={
      S:(sg)=>[['a',R(8,12),sg*R(70,105)*D],['s',R(0,5)],['a',R(8,12),-sg*R(70,105)*D]],
      hair:(sg)=>[['s',R(3,7)],['a',R(6,7),sg*R(172,188)*D],['s',R(3,7)]],
      sweep:(sg)=>[['a',R(24,36),sg*R(45,80)*D]],
      loop:(sg)=>{const b=R(10,30)*D, rf=R(5,7), rb=R(9,13); return [['a',rf,sg*(Math.PI/2+b)],['a',rb,-sg*(Math.PI+2*b)],['a',rf,sg*(Math.PI/2+b)]];},
      wig:(sg)=>[['a',R(12,18),sg*R(30,60)*D],['a',R(12,18),-sg*R(30,60)*D]],
      str:()=>[['s',R(6,14)]],
    };
    const req=['S','hair','sweep','loop'];
    for(let i=req.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[req[i],req[j]]=[req[j],req[i]];}
    const target=R(330,400);
    const stack=[]; // {key,n}
    let backtracks=0, reqIdx=0, guard=0;
    const fillers=['S','wig','sweep','str','S'];
    while(guard++<200){
      const last=pts[pts.length-1];
      if(reqIdx>=req.length && last.s>=target) break;
      // choose feature: required features interleaved with fillers
      let key, isReq=false;
      if(reqIdx<req.length && (r()<0.65 || last.s>target-60)) { key=req[reqIdx]; isReq=true; }
      else key=fillers[Math.floor(r()*fillers.length)];
      let best=null,bestSc=-1;
      for(let c=0;c<14;c++){ const sg=r()<0.5?1:-1; const ops=[['s',R(1,5)]].concat(FEAT[key](sg)); const np=sim(ops,last);
        if(!ok(np)) continue; const e=np[np.length-1]; let dn=40; for(let j=0;j<pts.length;j+=3){const q=pts[j]; const d=Math.hypot(e.x-q.x,e.z-q.z); if(d<dn) dn=d;} const sp=space(e); const sc=Math.min(sp,22)+(sp<10?-15:0)+Math.max(0,10-Math.abs(dn-15)*0.6)+r()*10; if(sc>bestSc){bestSc=sc;best=np;} }
      if(best){ stack.push({n:best.length,isReq}); pts=pts.concat(best); if(isReq) reqIdx++; continue; }
      if(!isReq && r()<0.5) continue; // try something else
      // backtrack
      if(stack.length===0 || backtracks>25) break;
      const top=stack.pop(); pts.length-=top.n; if(top.isReq){ reqIdx--; }
      backtracks++;
    }
    if(reqIdx<req.length) continue;
    const endp=sim([['s',4]],pts[pts.length-1]); if(!ok(endp)) continue; pts=pts.concat(endp);
    const L=pts[pts.length-1]; const dx=L.x+Math.cos(L.h)*5, dz=L.z+Math.sin(L.h)*5;
    if(Math.abs(dx)>HW-8||Math.abs(dz)>HH-8) continue;
    let denOk=true; for(const q of pts){ if(L.s-q.s<14) break; if((dx-q.x)**2+(dz-q.z)**2<12*12){denOk=false;break;} } if(!denOk) continue;
    const res={pts,attempt,len:L.s,den:{x:dx,z:dz}}; found++;
    if(!bestRes||res.len>bestRes.len) bestRes=res;
    if(res.len>=330 || found>=6) break;
  }
  return bestRes;
}
module.exports={genRoad};
if(require.main===module){ let f=0,t=Date.now(),mx=0,att=0; for(let s=1;s<=60;s++){const t0=Date.now();const g=genRoad(s,60,40); mx=Math.max(mx,Date.now()-t0); if(!g){f++;continue;} att+=g.attempt; } console.log('fails',f,'total',Date.now()-t,'max',mx,'avgAtt',att/60); 
 const g=genRoad(3,60,40); const fs=require('fs'); let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="-60 -40 120 80"><rect x="-60" y="-40" width="120" height="80" fill="#2a4"/><polyline fill="none" stroke="#c84" stroke-width="5.2" points="'+g.pts.map(p=>p.x+','+p.z).join(' ')+'"/><circle cx="'+g.den.x+'" cy="'+g.den.z+'" r="3" fill="#fff"/></svg>'; fs.writeFileSync('road3.svg',svg);}
