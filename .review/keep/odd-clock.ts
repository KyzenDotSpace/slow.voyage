const kind = process.env.ODD_CLOCK
const real = performance.now.bind(performance)
let at = 1000
if (kind === 'race') performance.now = () => (at += 25)
if (kind === 'still') performance.now = () => at
if (kind === 'jumpy') performance.now = () => real() + (at += Math.random() < 0.3 ? 4 : 0)
