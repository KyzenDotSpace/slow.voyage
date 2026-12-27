import sharp from 'sharp'
const [a='',b='']=process.argv.slice(2)
const [x,y]=await Promise.all([a,b].map(f=>sharp(f).removeAlpha().raw().toBuffer({resolveWithObject:true})))
const h=new Map<number,number>(); for(let i=0;i<x!.data.length;i++){const d=y!.data[i]!-x!.data[i]!;h.set(d,(h.get(d)??0)+1)}
console.log([...h].sort((p,q)=>p[0]-q[0]).map(([d,n])=>`${d}:${n}`).join(' '))
