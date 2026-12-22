import { type ReactNode, useEffect, useRef } from 'react'

export function Modal({
  children,
  titleId,
  onClose,
  closeKey,
  variant,
}: {
  children: ReactNode
  titleId?: string
  onClose: () => void
  closeKey?: string
  variant?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={variant ? `modal-shell ${variant}` : 'modal-shell'}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onKeyDown={(event) => {
        if (event.repeat || (event.key !== 'Escape' && event.code !== closeKey)) return
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }}
    >
      {children}
    </dialog>
  )
}
