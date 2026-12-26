Light shafts read the shadow map far less on High and Ultra

The march runs at a quarter size, stays inside the shadow map and takes 3
to 14 steps, more where the air glows. At High the occlusion pass brings
it back as it draws, so the only new pass is the small march. At Ultra one
edge aware pass replaces both blurs. Without sun in the air there is no
march.
