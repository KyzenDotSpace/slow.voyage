import sharp from 'sharp'
for (const f of process.argv.slice(2)) { const m = await Promise.all(['after','before','again'].map((k)=>sharp(`.review/lab/${f}-${k}.png`).removeAlpha().raw().toBuffer({resolveWithObject:true})))
 const mean=m.map(({data})=>data.reduce((a,b)=>a+b,0)/data.length); const W=m[0]!.info.width,H=m[0]!.info.height
 const S=8, cells:{x:number,y:number,v:number}[]=[]
 for(let y=0;y+S<=H;y+=S)for(let x=0;x+S<=W;x+=S){const s=m.map(({data})=>{let t=0;for(let j=0;j<S;j++)for(let i=0;i<S*3;i++)t+=data[((y+j)*W+x)*3+i]!;return t/(S*S*3)});cells.push({x,y,v:s[1]!/Math.max(1,mean[1]!)*mean[0]!-s[0]!})}
 cells.sort((a,b)=>Math.abs(b.v)-Math.abs(a.v)); console.log(f,mean.map(x=>x.toFixed(2)).join(' '),cells.slice(0,8).map(c=>`${c.x},${c.y}:${c.v.toFixed(1)}`).join(' ')) }
