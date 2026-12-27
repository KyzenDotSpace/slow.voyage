const [port, file, args = '{}'] = process.argv.slice(2)
const r = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', body: JSON.stringify({ file, args: JSON.parse(args) }) })
const t = await r.text()
if (!r.ok) { console.log(t.slice(0, 3000)); process.exit(1) }
const v = JSON.parse(t); console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1).slice(0, 20000))
