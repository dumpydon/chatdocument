import { useRef, useEffect, type ReactNode } from 'react'
import { X, FileText } from 'lucide-react'
import type { Claim } from '../shared/library'
export function Dialog({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-heading"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section>
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 id="dialog-heading">{title}</h2>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  )
}

export function Evidence({ claim, close }: { claim: Claim; close: () => void }) {
  const { source, quote } = claim
  const text = source.body.replace(/\s+/g, ' ')
  const match = quote.replace(/\s+/g, ' ')
  const i = text.indexOf(match)
  return (
    <Dialog title="Source passage" close={close}>
      <div className="flex items-center gap-2 font-medium break-all">
        <FileText size={18} className="shrink-0" />
        {source.name}
      </div>
      <div className="muted mt-1">
        Page {source.page} · Version {source.version}
      </div>
      <p className="passage">
        {text.slice(0, i)}
        <mark>{match}</mark>
        {text.slice(i + match.length)}
      </p>
    </Dialog>
  )
}
