const r=await Bun.file(".review/frame-cpu/dump.json").json(); const F=Number(process.argv[2]); const [a,b]=r.map((x:any)=>x.result.pictures.find((p:any)=>p.frame===F).labels as string[])
const last=(l:string)=>l.split(" ").pop()!.replace("*","")
const parse=(l:string)=>new Map(l.split(" ").slice(1,-1).flatMap(t=>t.split("|")).map(t=>{const m=t.match(/^(.*?)[=:](.*)$/);return (m?[m[1],m[2]]:[t,"1"]) as [string,string]}))
const only=(x:string[],y:string[])=>{const c=new Map<string,number>(); for(const l of y)c.set(last(l),(c.get(last(l))??0)+1); return x.filter(l=>{const n=c.get(last(l))??0; if(n)c.set(last(l),n-1); return !n})}
const ra=only(a,b), rb=only(b,a); console.log(a.length,b.length,"only before",ra.length,"only after",rb.length)
const tally=new Map<string,number>()
for(const l of rb){let m=1e9,o="";const p=parse(l);for(const x of ra){const q=parse(x);const d=[...new Set([...p.keys(),...q.keys()])].filter(k=>p.get(k)!==q.get(k));if(d.length<m){m=d.length;o=d.join(",")}} const vp=p.get("~viewport"); const k=`vp ${vp} : ${o.slice(0,240)}`; tally.set(k,(tally.get(k)??0)+1)}
console.log([...tally].sort((x,y)=>y[1]-x[1]).slice(0,24).map(x=>x[1]+" "+x[0]).join("\n"))
console.log("before only viewports", [...ra.reduce((m,l)=>m.set(parse(l).get("~viewport"),(m.get(parse(l).get("~viewport"))??0)+1),new Map())].join(" | "))
