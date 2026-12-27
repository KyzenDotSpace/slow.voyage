# usage: ssr.sh name "js replacing string t"
curl -s "localhost:${P:-4102}/?shot=$1" -d "const m=v.cinema.develop.material??v.cinema.develop; window.keep??=m.fragmentShader; let t=window.keep; const r=(a,b)=>{ if(!t.includes(a)) throw new Error('missing '+a); t=t.replace(a,b)}; $2; m.fragmentShader=t; m.needsUpdate=true; return t.length" | cut -c1-600
