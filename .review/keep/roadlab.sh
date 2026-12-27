P=$1; N=$2
curl -s "localhost:$P/?steps=$3" -d 'return 1' | cut -c1-200
R='const m=v.terrain.roadMaterial; window.own??=m.onBeforeCompile; window.count=(window.count??0)+1; const c=window.count; '
S='m.customProgramCacheKey=()=>"road"+c; m.needsUpdate=true; s.draw(); s.draw(); return 1'
curl -s "localhost:$P/?shot=$N-after" -d "$R m.onBeforeCompile=window.own; $S" | cut -c1-300
curl -s "localhost:$P/?shot=$N-before" -d "$R m.onBeforeCompile=function(h,r){window.own.call(this,h,r); const a='step(0.0100, roadMirrored)'; const t=h.fragmentShader; const n=t.replace(/roadMirrored \* step\([\d.]+, roadMirrored\)/,'roadMirrored'); if(n===t) throw new Error('missing'); h.fragmentShader=n}; $S" | cut -c1-300
