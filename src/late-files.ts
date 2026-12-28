export const lateFiles = {
  wait: 3000,
  growth: 0.5,
  patience: 90_000,
  forgotten: 600_000,
  key: 'slow-voyage-late-files',
} as const

export const lateFileScript = `(() => {
  const playable = () => document.querySelector('.intro.is-ready, .is-driving')
  const driving = () => document.querySelector('.is-driving')
  let waiting = false
  const missingFor = () => {
    const now = Date.now()
    const since = Number(sessionStorage.getItem('${lateFiles.key}'))
    if (now - since < ${lateFiles.forgotten}) return now - since
    sessionStorage.setItem('${lateFiles.key}', now)
    return 0
  }
  const missing = (tooLate) => {
    if (waiting || tooLate()) return
    try {
      const time = missingFor()
      if (time > ${lateFiles.patience}) return
      waiting = true
      setTimeout(() => {
        waiting = false
        if (!tooLate()) location.reload()
      }, Math.max(${lateFiles.wait}, time * ${lateFiles.growth}))
    } catch {}
  }
  addEventListener('error', ({ target }) => {
    if (target.tagName === 'SCRIPT') missing(playable)
  }, true)
  addEventListener('load', () => {
    const sheets = [...document.querySelectorAll('link[rel=stylesheet]')]
    if (sheets.some(({ sheet }) => !sheet?.cssRules.length)) missing(driving)
  })
  addEventListener('vite:preloadError', () => missing(playable))
})()`
