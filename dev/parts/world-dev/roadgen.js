// Prototype of the road generator (pure JS, no THREE)
function mulberry32(a){return function(){a|=0;a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
function genRoad(seed, HW, HH, TMIN=300, TMAX=360){
  const MINGAP=11.5, WIN=24, STEP=0.5, M=6;
  const D=Math.PI/180;
  for(let attempt=0;attempt<600;attempt++){
    const r=mulberry32((seed*7919+attempt*104729)>>>0);
    const R=(a,b)=>a+(b-a)*r();
    const pts=[]; // {x,z,h,s}
    let x=-HW-8, z=R(-HH*0.45,HH*0.45), h=R(-0.3,0.3);
    pts.push({x,z,h,s:0});
    const entryLen=16;
    function sim(ops,px,pz,ph,s0){ const out=[]; let X=px,Z=pz,H=ph,S=s0;
      for(const op of ops){ if(op[0]==='s'){ const n=Math.max(1,Math.round(op[1]/STEP)); for(let i=0;i<n;i++){X+=Math.cos(H)*STEP;Z+=Math.sin(H)*STEP;S+=STEP;out.push({x:X,z:Z,h:H,s:S});} }
        else { const rad=op[1], ang=op[2]; const len=Math.abs(ang)*rad; const n=Math.max(1,Math.round(len/STEP)); const dh=ang/n; const st=len/n;
          for(let i=0;i<n;i++){H+=dh/2;X+=Math.cos(H)*st;Z+=Math.sin(H)*st;H+=dh/2;S+=st;out.push({x:X,z:Z,h:H,s:S});} } }
      return out; }
    function ok(newPts){ for(const p of newPts){ if(p.s>entryLen && (Math.abs(p.x)>HW-M||Math.abs(p.z)>HH-M)) return false;
        if(p.s<=entryLen && Math.abs(p.z)>HH-M) return false; }
      const all=pts.concat(newPts);
      for(const p of newPts){ for(let j=0;j<all.length;j+=2){ const q=all[j]; if(p.s-q.s<WIN) break; const dx=p.x-q.x,dz=p.z-q.z; if(dx*dx+dz*dz<MINGAP*MINGAP) return false; } }
      return true; }
    function space(p){ // free distance ahead
      let d=0; for(;d<40;d+=2){ const X=p.x+Math.cos(p.h)*d, Z=p.z+Math.sin(p.h)*d; if(Math.abs(X)>HW-M||Math.abs(Z)>HH-M) break;
        let bad=false; for(let j=0;j<pts.length;j+=4){ const q=pts[j]; if(p.s-q.s<WIN) break; if((X-q.x)**2+(Z-q.z)**2<MINGAP*MINGAP){bad=true;break;} } if(bad)break; }
      return d; }
    const FEAT={
      S:(sg)=>{const R1=R(8,12),A=R(70,105)*D; return [['a',R1,sg*A],['s',R(0,5)],['a',R(8,12),-sg*R(70,105)*D]];},
      hair:(sg)=>[['s',R(3,7)],['a',R(6,7),sg*R(172,188)*D],['s',R(3,7)]],
      sweep:(sg)=>[['a',R(24,36),sg*R(45,80)*D]],
      loop:(sg)=>{const b=R(20,45)*D, rf=R(5,7), rb=R(9,11); return [['a',rf,sg*(Math.PI/2+b)],['a',rb,-sg*(Math.PI+2*b)],['a',rf,sg*(Math.PI/2+b)]];},
      wig:(sg)=>[['a',R(12,18),sg*R(30,60)*D],['a',R(12,18),-sg*R(30,60)*D]],
      str:()=>[['s',R(6,14)]],
    };
    const bag=['S','hair','sweep','loop'];
    for(let i=bag.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]];}
    const nOpt=1+Math.floor(r()*3); for(let k=0;k<nOpt;k++){ bag.splice(Math.floor(r()*(bag.length+1)),0,'?'+['S','wig','sweep','str'][Math.floor(r()*4)]); }
    // entry
    let e=sim([['s',entryLen]],x,z,h,0); pts.push(...e);
    let fail=false; var key0=""; const target=R(TMIN,TMAX); const used=[];
    let bi=0;
    while(true){
      const last=pts[pts.length-1];
      let key, optional=false; if(bi<bag.length){ key=bag[bi]; if(key[0]==='?'){optional=true;key=key.slice(1);} } else if(last.s<target) key=['S','wig','sweep','str'][Math.floor(r()*4)]; else break;
      let best=null,bestSc=-1;
      for(let c=0;c<20;c++){ const sg=r()<0.5?1:-1; const ops=[['s',R(1,6)]].concat(FEAT[key](sg)); const np=sim(ops,last.x,last.z,last.h,last.s);
        if(!ok(np)) continue; const sc=space(np[np.length-1])+r()*10; if(sc>bestSc){bestSc=sc;best=np;} }
      if(!best){ key0=key+bi; if(bi<bag.length && !optional){fail=true;break;} if(bi>=bag.length){ if(last.s>=target*0.85) break; fail=true;break;} bi++; continue; }
      pts.push(...best); used.push(key); bi++;
      if(pts[pts.length-1].s>target+60) break;
    }
    if(fail){ global.F=(global.F||{}); global.F[key0]=(global.F[key0]||0)+1; continue;}
    // ending + den check
    const end=sim([['s',4]],pts[pts.length-1].x,pts[pts.length-1].z,pts[pts.length-1].h,pts[pts.length-1].s);
    if(!ok(end)) continue; pts.push(...end);
    const L=pts[pts.length-1]; const dx=L.x+Math.cos(L.h)*5, dz=L.z+Math.sin(L.h)*5;
    if(Math.abs(dx)>HW-8||Math.abs(dz)>HH-8) continue;
    let denOk=true; for(const q of pts){ if(L.s-q.s<14) break; if((dx-q.x)**2+(dz-q.z)**2<12*12){denOk=false;break;} } if(!denOk) continue;
    return {pts,attempt,used,len:L.s,den:{x:dx,z:dz}};
  }
  return null;
}
module.exports={genRoad,mulberry32};
if(require.main===module){ let fails=0; const t=Date.now(); for(let s=1;s<=40;s++){ const g=genRoad(s,60,40); if(!g){fails++;continue;} console.log(s,g.attempt,Math.round(g.len),g.used.join(',')); } console.log('fails',fails,'ms',Date.now()-t); }
