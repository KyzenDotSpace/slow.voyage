const edit = async (p: string, pairs: [string, string][]) => { let t = await Bun.file(p).text(); for (const [a, b] of pairs) { if (t.split(a).length !== 2) throw new Error(p + a); t = t.replace(a, () => b) } await Bun.write(p, t) }
await edit('src/game/grime.ts', [[`  return mix(
    mix(mix(grimeHash(cell), grimeHash(cell + vec3(1.0, 0.0, 0.0)), f.x),
        mix(grimeHash(cell + vec3(0.0, 1.0, 0.0)), grimeHash(cell + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(grimeHash(cell + vec3(0.0, 0.0, 1.0)), grimeHash(cell + vec3(1.0, 0.0, 1.0)), f.x),
        mix(grimeHash(cell + vec3(0.0, 1.0, 1.0)), grimeHash(cell + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z
  );`, `  vec3 low = fract(cell * 0.3183099 + vec3(0.71, 0.113, 0.419)) * 17.0;
  vec3 high = fract((cell + 1.0) * 0.3183099 + vec3(0.71, 0.113, 0.419)) * 17.0;
  vec4 across = vec4(low.x, high.x, low.x, high.x);
  vec4 up = vec4(low.yy, high.yy);
  vec4 area = across * up;
  vec4 sum = across + up;
  vec4 corners = mix(fract(area * low.z * (sum + low.z)), fract(area * high.z * (sum + high.z)), f.z);
  vec2 edge = mix(corners.xz, corners.yw, f.x);
  return mix(edge.x, edge.y, f.y);`]])
await edit('src/game/paint.ts', [[`  float a = paintHash(cell).x;
  float b = paintHash(cell + vec3(1.0, 0.0, 0.0)).x;
  float c = paintHash(cell + vec3(0.0, 1.0, 0.0)).x;
  float d = paintHash(cell + vec3(1.0, 1.0, 0.0)).x;
  float e = paintHash(cell + vec3(0.0, 0.0, 1.0)).x;
  float g = paintHash(cell + vec3(1.0, 0.0, 1.0)).x;
  float h = paintHash(cell + vec3(0.0, 1.0, 1.0)).x;
  float k = paintHash(cell + vec3(1.0, 1.0, 1.0)).x;
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);`,
`  vec3 low = fract(cell * vec3(0.1031, 0.1030, 0.0973));
  vec3 high = fract((cell + 1.0) * vec3(0.1031, 0.1030, 0.0973));
  vec4 across = vec4(low.x, high.x, low.x, high.x);
  vec4 up = vec4(low.yy, high.yy);
  vec4 flat4 = across * (up + 33.33) + up * (across + 33.33);
  vec4 near = flat4 + low.z * (low.z + 33.33);
  vec4 far = flat4 + high.z * (high.z + 33.33);
  vec4 corners = mix(
    fract((across + near + up + near) * (low.z + near)),
    fract((across + far + up + far) * (high.z + far)),
    f.z
  );
  vec2 edge = mix(corners.xz, corners.yw, f.x);
  return mix(edge.x, edge.y, f.y);`.replaceAll('flat4', 'level')]])
