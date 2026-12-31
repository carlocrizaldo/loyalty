import * as React from 'react'
import type { Html5Qrcode } from 'html5-qrcode'
import { Alert, Button } from '@/components/ui'

const READER_ID = 'loyalty-qr-reader'

/**
 * Camera QR scanner used by the cashier voucher screen.
 * Requires HTTPS (or localhost) and an explicit user click to start.
 */
export function QrScanner({
  active,
  onDetected,
  onClose,
}: {
  active: boolean
  onDetected: (text: string) => void
  onClose: () => void
}) {
  const scannerRef = React.useRef<Html5Qrcode | null>(null)
  const handlerRef = React.useRef(onDetected)
  handlerRef.current = onDetected
  const [error, setError] = React.useState<string | null>(null)
  const [starting, setStarting] = React.useState(false)

  React.useEffect(() => {
    if (!active) return
    let cancelled = false
    setError(null)
    setStarting(true)

    // Loaded on demand so the customer app never downloads the scanner library.
    void (async () => {
      try {
        const mod = await import('html5-qrcode')
        if (cancelled) return
        const scanner = new mod.Html5Qrcode(READER_ID, { verbose: false })
        scannerRef.current = scanner
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (decoded: string) => {
            if (cancelled) return
            handlerRef.current(decoded.trim())
          },
          () => {
            // per-frame decode misses are expected; ignore
          },
        )
        if (!cancelled) setStarting(false)
      } catch (err: unknown) {
        if (cancelled) return
        const message = err instanceof Error ? err.message : String(err)
        setError(
          /NotAllowed|Permission/i.test(message)
            ? 'Camera permission was blocked. Allow camera access in your browser settings and try again.'
            : `Camera could not start: ${message}`,
        )
        setStarting(false)
      }
    })()

    return () => {
      cancelled = true
      const instance = scannerRef.current
      scannerRef.current = null
      if (!instance) return
      instance
        .stop()
        .then(() => instance.clear())
        .catch(() => undefined)
    }
  }, [active])

  if (!active) return null

  return (
    <div className="space-y-3">
      <div id={READER_ID} className="mx-auto w-full max-w-xs overflow-hidden rounded-xl border border-coffee-200 bg-black" />
      {starting ? <p className="text-center text-xs text-muted-foreground">Starting camera…</p> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      <div className="flex justify-center">
        <Button variant="outline" size="sm" type="button" onClick={onClose}>
          Close camera
        </Button>
      </div>
    </div>
  )
}
