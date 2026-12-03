// check omega neck gap
const D=Math.PI/180;
function sim(ops){const out=[];let X=0,Z=0,H=0,S=0;for(const op of ops){if(op[0]==='s'){for(let i=0;i<op[1]/0.5;i++){X+=Math.cos(H)*.5;Z+=Math.sin(H)*.5;S+=.5;out.push({x:X,z:Z,s:S})}}else{const len=Math.abs(op[2])*op[1];const n=Math.round(len/.5);const dh=op[2]/n,st=len/n;for(let i=0;i<n;i++){H+=dh/2;X+=Math.cos(H)*st;Z+=Math.sin(H)*st;H+=dh/2;S+=st;out.push({x:X,z:Z,s:S})}}}return out}
for(const b of [10,20,30,45,60]) for(const rf of [4,6,8]) for (const rb of [8,10,12]){
 const p=sim([['s',10],['a',rf,(90+b)*D],['a',rb,-(180+2*b)*D],['a',rf,(90+b)*D],['s',10]]);
 let mn=1e9; for(const a of p) for(const q of p) if(q.s-a.s>24) mn=Math.min(mn,Math.hypot(a.x-q.x,a.z-q.z));
 console.log(b,rf,rb,mn.toFixed(1));
}
