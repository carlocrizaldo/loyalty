import * as React from 'react'
import QRCode from 'qrcode'

export function QRCodeImage({
  value,
  size = 220,
  className,
  alt = 'QR code',
}: {
  value: string
  size?: number
  className?: string
  alt?: string
}) {
  const [src, setSrc] = React.useState<string | null>(null)

  React.useEffect(() => {
    let cancelled = false
    if (!value) {
      setSrc(null)
      return
    }
    QRCode.toDataURL(value, {
      width: size,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#3a2411', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setSrc(url)
      })
      .catch(() => {
        if (!cancelled) setSrc(null)
      })
    return () => {
      cancelled = true
    }
  }, [value, size])

  if (!src) {
    return (
      <div
        className={`flex animate-pulse items-center justify-center rounded-lg bg-coffee-100 text-xs text-coffee-500 ${className ?? ''}`}
        style={{ width: size, height: size }}
        aria-label={alt}
      >
        QR
      </div>
    )
  }
  return <img src={src} width={size} height={size} alt={alt} className={className} />
}
