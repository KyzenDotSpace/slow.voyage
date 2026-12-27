import sharp from 'sharp'
for (const o of [{chromaSubsampling:'4:2:0'},{chromaSubsampling:'4:4:4'}] as const) for (const g of [false,true]) {
 let s = sharp({create:{width:1,height:1,channels:3,background:'#000'}})
 if (g) s = s.toColourspace('b-w')
 const b = await s.avif({quality:1,effort:0,...o}).toBuffer()
 console.log(o,g,b.length,b.toString('base64'))
}
