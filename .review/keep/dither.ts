import sharp from 'sharp'
const P='.review/check/b/fjord-rain/again/probe/'
const raw=async(n:string)=>(await sharp(P+n).removeAlpha().raw().toBuffer({resolveWithObject:true}))
const fr=(x:number)=>x-Math.floor(x)
for (const [ref,names,box] of [['17.25-after.webp',['17.50-after.webp','17.75-after.webp','18.00-after.webp'],[335,48,390,72]],['48.25-after.webp',['48.50-after.webp','48.75-after.webp','49.00-after.webp'],[0,44,38,58]]] as const) {
 const a=await raw(ref); const W=a.info.width,H=a.info.height
 for (const n of names){ const b=await raw(n); const hit=Array(16).fill(0),all=Array(16).fill(0)
  for(let y=box[1];y<box[3];y++)for(let x=box[0];x<box[2];x++){ const p=(y*W+x)*3; const L=(d:any)=>d[p]+d[p+1]+d[p+2]; const d=fr(52.9829189*fr((x+.5)*0.06711056+(H-1-y+.5)*0.00583715)); const k=Math.floor(d*16); all[k]++; if(Math.abs(L(b.data)-L(a.data))>70)hit[k]++ }
  console.log(n,W,H,hit.map((h,i)=>(h/Math.max(1,all[i])).toFixed(1)).join(' ')) } }
