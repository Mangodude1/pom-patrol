const fs=require('fs');
const src=fs.readFileSync('src/10-route.js','utf8');
const gen=src.slice(src.indexOf('function generateRoad()'), src.indexOf('const rawRoad'));
const head=`function mulberry32(a){return function(){a|=0;a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
const HW=60,HH=40,mapW=120,mapH=80; let seed=0; const THREE={}; const V3=function(){};`;
const f=new Function(head+gen+'; return (s)=>{seed=s; return generateRoad();};')();
let tot=0, lens=[];
for(let s=1;s<=30;s++){const t=Date.now(); const r=f(s); const dt=Date.now()-t; tot+=dt; lens.push(Math.round(r.len)); }
console.log('avg ms',tot/30,'lens',lens.join(' '), 'min', Math.min(...lens));
