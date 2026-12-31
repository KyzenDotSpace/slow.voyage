import { type ReactNode, useEffect } from 'react'
import { cleanName, loadName } from '../rooms/driver-name'
import { roomLimits } from '../rooms/protocol'

const focus = (field: HTMLInputElement | null) => field?.focus()

export function NameForm({
  className,
  focused = false,
  onName,
  onCancel,
  children,
}: {
  className: string
  focused?: boolean
  onName: (name: string) => void
  onCancel?: () => void
  children: ReactNode
}) {
  useEffect(() => {
    if (!onCancel) return
    const leave = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return
      if (document.querySelector('dialog[open], .settings-panel')) return
      event.preventDefault()
      onCancel()
    }
    window.addEventListener('keydown', leave)
    return () => window.removeEventListener('keydown', leave)
  }, [onCancel])
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault()
        const name = cleanName(String(new FormData(event.currentTarget).get('name')))
        if (name) onName(name)
      }}
    >
      <input
        ref={focused ? focus : undefined}
        name="name"
        aria-label="Your name"
        placeholder="Your name"
        defaultValue={loadName()}
        required
        pattern=".*\S.*"
        title="Enter a name"
        maxLength={roomLimits.name}
        autoComplete="nickname"
        spellCheck={false}
      />
      {children}
    </form>
  )
}
