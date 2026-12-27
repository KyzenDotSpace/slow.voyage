P=$1; N=$2; cd /home/user/slow.voyage
G=$(python3 -c "import json;print(json.dumps(json.load(open('.review/pair/$3.json'))))")
SET="const g=$G; v.physics.s=g.s; v.physics.x=g.x; v.physics.y=g.y; v.camera.position.fromArray(g.camera); v.camera.quaternion.fromArray(g.turn); v.camera.fov=g.fov; v.camera.updateProjectionMatrix(); v.camera.updateMatrixWorld(); v.car.group.position.fromArray(g.car); v.car.group.quaternion.fromArray(g.lean); v.terrain.windTime.value=g.wind; "
shot(){ curl -s "localhost:$P/?shot=$N-$1" -d "$SET $2 s.draw(); return 1" | cut -c1-300 >/dev/null; bun .review/keep/black.ts .review/lab/$N-$1.png; }
C="const f=v.terrain.foliage; let root=v.terrain.group??v.scene; while(root.parent) root=root.parent; const all=[]; root.traverse(o=>{ if(o.isInstancedMesh && o.material===f.treeMaterial && Object.hasOwn(o,'onBeforeRender')) all.push(o) }); const m=f.treeMaterial; window.keptC??=m.onBeforeCompile; window.keptK??=m.customProgramCacheKey; const swap=(id,go)=>{ m.onBeforeCompile=function(h,r){window.keptC.call(this,h,r); h.fragmentShader=go(h.fragmentShader)}; m.customProgramCacheKey=function(){return id+window.keptK.call(this)}; m.needsUpdate=true};"
shot asis ""



shot fixed "$C swap('fixed',t=>{const n=t.replace('min(foliageLevel * 2.0, 0.40)','min(sampledDiffuseColor.g * 1.6, 0.40)'); if(n===t) throw new Error('missing'); return n}); s.draw();"

