const F=v.terrain.open.field, L=F.layout; window.log??=[]; window.hist??=new Map(); window.fr??=0;
for(let n=0;n<COUNT;n++){ s.step(1/60); window.fr++;
 const T=F.tiles; const now=[]; for(const [k,t] of T){ const h=window.hist.get(k)??[]; const m=t.item; const st=[+(t.amount.toFixed(3)), t.far?1:0, m.visible?1:0, m.material?.fade?.value??m.material?.type]; const last=h[h.length-1]; if(!last||last[1]!==st[0]) {h.push([window.fr,...st]); if(h.length>8)h.shift(); window.hist.set(k,h)} }
 const S=v.physics.s,X=v.physics.x; let bad=0, eg=null, worst=0;
 for(let a=-90;a<=700;a+=34)for(let b=-500;b<=500;b+=34){ let up=0,down=0; const at=[]; for(let l=0;l<L.levels;l++){const z=L.leaf*(1<<l); const k=l+'/'+Math.floor((X+b)/z)+'/'+Math.floor((S+a)/z); const t=T.get(k); if(t&&t.amount!==0){ at.push(k); if(t.amount>0)up=Math.max(up,t.amount); else down=Math.max(down,-t.amount)} } const h=1-up-down; if(h>0.03){bad++; if(h>worst){worst=h; eg=at.concat([a,b])}} }
 if(bad) window.log.push({f:window.fr,S:+S.toFixed(1),bad,worst:+worst.toFixed(2),eg,h:eg.slice(0,-2).map(k=>[k,window.hist.get(k)])}) }
const out=window.log.splice(0); return {n:out.length, frames:window.fr, layout:L, fade:F.fade, rear:F.rear, first:out.slice(0,3), last:out.at(-1)}
