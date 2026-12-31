import { tierPlan } from '../src/game/device-tier'

export type ListedFile = [name: string, bytes: number, unpacked?: number]

export interface StartManifest {
  list: readonly ListedFile[]
  scenes: readonly (readonly number[])[]
  files: Record<string, number>
  shell: readonly number[]
  ultra: number
  scout: string
  needs: readonly number[]
  cores: number
  lands: readonly string[]
  land: string
  seasons: readonly string[]
  season: string
  car: string
  lanes: number
  tail: number
}

export function startScript(manifest: StartManifest) {
  return `(()=>{try{const m=${JSON.stringify(manifest)};const read=k=>{try{return JSON.parse(localStorage.getItem(k)||"null")}catch{return null}};const s=read("slow-voyage-settings")||{};const h=/^#([a-z]+)-\\d/.exec(location.hash);const invited=/^#room-/.test(location.hash);const land=h&&m.lands.includes(h[1])?h[1]:m.lands.includes(s.landscape)?s.landscape:m.land;const season=m.seasons.includes(s.season)?s.season:m.season;const chosen=localStorage.getItem("slow-voyage-quality-chosen")==="yes";const d=read(${JSON.stringify(tierPlan.storageKey)})||{};const age=Date.now()-d.measured;const tier=chosen?s.quality:d.version===${tierPlan.version}&&age>=0&&age<${tierPlan.remembered}?d.tier:undefined;const car=s.vehicle||m.car;const c=navigator.connection||{};const light=c.saveData===true||/^(slow-2g|2g|3g)$/.test(c.effectiveType||"")||tier==="low";const known=!!(navigator.serviceWorker&&navigator.serviceWorker.controller);const href=i=>"/assets/"+m.list[i][0];const flat=m.scenes[m.files[land+"/"+season]]||[];const list=[];for(let i=0;i<flat.length;i+=4){const kind=flat[i+1];if((kind&4&&car!==m.car)||(kind&2&&invited))continue;const small=light?flat[i+2]:known?-1:flat[i+3];list.push([small>=0?small:flat[i],kind])}const weights=new Map();const whole=new Map();const weigh=i=>{weights.set(href(i),m.list[i][1]);whole.set(href(i),m.list[i][2]||m.list[i][1])};for(const i of m.shell)weigh(i);const code=m.shell.map(href).filter(path=>path.endsWith(".js"));const add=(rel,href,as,cors,rush)=>{const l=document.createElement("link");l.rel=rel;l.href=href;if(as)l.as=as;if(cors)l.crossOrigin="anonymous";l.fetchPriority=rush||light?"high":"low";document.head.appendChild(l);return l};const n=navigator;const mobile=n.userAgentData?n.userAgentData.mobile:matchMedia("(pointer: coarse)").matches&&n.maxTouchPoints>0;const capable=!mobile&&(n.hardwareConcurrency||0)>4&&!((n.deviceMemory||8)<=4);const rank=e=>e[1]&4?0:e[1]&1?1:2;const queue=list.slice().sort((a,b)=>rank(a)-rank(b));if(tier==="ultra"||(!tier&&capable))queue.unshift([m.ultra,-1]);for(const e of queue)weigh(e[0]);const root=document.documentElement;const parts=new Map();let asked=0;const paint=()=>{asked=0;let done=0,total=0;for(const [path,w] of weights){total+=w;done+=w*(parts.get(path)||0)}root.style.setProperty("--fetched",String(done/total))};const arrive=(path,part)=>{if(!weights.has(path)||parts.get(path)===1)return;parts.set(path,part);unlock();asked=asked||requestAnimationFrame(paint)};const shared=!!n.userAgentData&&!known;const follow=async path=>{if(!shared)return;try{const reader=(await fetch(path,{priority:"low"})).body.getReader();let got=0;for(;;){const {done,value}=await reader.read();if(done)return;got+=value.length;arrive(path,Math.min(.99,got/whole.get(path)))}}catch{}};let active=0;let open=false;const pump=()=>{while(open&&(!light||active<m.lanes)&&queue.length){const [i,kind]=queue.shift();const path=href(i);active++;const l=kind<0?add("modulepreload",path,"",false,true):add("preload",path,kind&1?"fetch":"image",true,kind&1);follow(path);l.onload=l.onerror=()=>{active--;pump()}}};let scouted=!((n.hardwareConcurrency||0)>=m.cores)||!window.Worker;const unlock=()=>{if(!scouted&&m.needs.every(i=>parts.get(href(i))===1)){scouted=true;window.groundScout=new Worker(m.scout,{type:"module"})}const left=code.filter(path=>parts.get(path)!==1);if(!open&&(shared&&!light?left.reduce((sum,path)=>sum+weights.get(path)*(1-(parts.get(path)||0)),0)<m.tail:left.length<2)){open=true;pump()}};for(const i of m.shell)follow(href(i));const seen=entries=>{for(const e of entries)arrive(new URL(e.name).pathname,1);if([...weights.keys()].every(path=>parts.get(path)===1))watch.disconnect()};const watch=new PerformanceObserver(l=>seen(l.getEntries()));watch.observe({type:"resource",buffered:true})}catch{}})()`
}
