import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/**
 * Numeric input that keeps local text state so intermediate typing (e.g. "82.")
 * survives; commits the parsed number on every change, or `emptyValue` when
 * cleared. Mount it only after any async prefill has resolved (or pass a key)
 * so the initial value is correct.
 */
export function NumberInput({
  id,
  value,
  emptyValue,
  onCommit,
  label,
  inputMode = 'numeric',
  className,
}: {
  id?: string
  value: number | null
  emptyValue: number | null
  onCommit: (n: number | null) => void
  label: string
  inputMode?: 'numeric' | 'decimal'
  className?: string
}) {
  const [text, setText] = useState(value ? String(value) : '')
  return (
    <Input
      id={id}
      aria-label={label}
      inputMode={inputMode}
      value={text}
      placeholder="–"
      autoComplete="off"
      onChange={(e) => {
        const t = e.target.value
        setText(t)
        if (t.trim() === '') {
          onCommit(emptyValue)
          return
        }
        const n = Number(t)
        if (Number.isFinite(n)) onCommit(n)
      }}
      className={cn('h-9 bg-[#16243f] px-1 text-center', className)}
    />
  )
}
