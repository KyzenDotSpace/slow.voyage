export const lateFiles = { wait: 3000, tries: 3, key: 'slow-voyage-late-files' } as const

export const lateFileScript = `(() => {
  const playable = () => document.querySelector('.intro.is-ready, .is-driving')
  const driving = () => document.querySelector('.is-driving')
  let waiting = false
  const reload = (tooLate) => {
    waiting = false
    if (tooLate()) return
    try {
      const tries = Number(sessionStorage.getItem('${lateFiles.key}'))
      if (tries >= ${lateFiles.tries}) return
      sessionStorage.setItem('${lateFiles.key}', tries + 1)
      location.reload()
    } catch {}
  }
  const missing = (tooLate) => {
    if (waiting || tooLate()) return
    waiting = true
    setTimeout(() => reload(tooLate), ${lateFiles.wait})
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
