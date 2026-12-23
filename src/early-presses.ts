declare global {
  interface Window {
    takeEarlyPresses?: () => string[]
  }
}

export const earlyPressScript = `(() => {
  const presses = new Set()
  const hold = (event) => {
    const button = event.target.closest('.top-actions button')
    if (!button) return
    event.stopImmediatePropagation()
    const label = button.getAttribute('aria-label')
    if (label !== 'Fullscreen') presses.add(label)
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else document.documentElement.requestFullscreen?.().catch(() => {})
  }
  addEventListener('click', hold, true)
  window.takeEarlyPresses = () => {
    removeEventListener('click', hold, true)
    const held = [...presses]
    presses.clear()
    return held
  }
})()`
