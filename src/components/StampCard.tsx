import { Coffee, Gift } from 'lucide-react'
import { cn } from '@/lib/utils'

export function StampCard({
  programName,
  balance,
  required,
  cycleNumber,
  customerName,
  customerCode,
  rewardName,
}: {
  programName: string
  balance: number
  required: number
  cycleNumber: number
  customerName: string
  customerCode: string
  rewardName?: string | null
}) {
  const total = Math.max(required, 1)
  const capped = Math.min(balance, total)
  const cells = Array.from({ length: total }, (_, i) => i < capped)
  const cols = total <= 6 ? total : total <= 8 ? 4 : 5
  const remaining = Math.max(total - balance, 0)

  return (
    <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-coffee-800 via-coffee-900 to-coffee-700 text-coffee-50 shadow-lg">
      <div className="flex items-start justify-between gap-4 p-5 pb-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-coffee-200">Digital stamp card</p>
          <p className="mt-1 text-xl font-extrabold leading-tight">{programName}</p>
          <p className="mt-0.5 text-xs text-coffee-200">
            {customerName} · {customerCode}
          </p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-black leading-none">{balance}</p>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-coffee-200">of {total} stamps</p>
        </div>
      </div>

      <div className="px-5 pb-4">
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          aria-label={`${balance} of ${total} stamps collected`}
        >
          {cells.map((filled, i) => (
            <div
              key={i}
              className={cn(
                'flex aspect-square items-center justify-center rounded-full border-2 transition',
                filled ? 'border-coffee-50 bg-coffee-50 text-coffee-900' : 'border-coffee-400/50 bg-transparent text-coffee-300',
              )}
            >
              {filled ? (
                <Coffee className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden />
              ) : (
                <span className="text-xs font-bold">{i + 1}</span>
              )}
            </div>
          ))}
        </div>
        <p className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-coffee-100">
          <Gift className="h-4 w-4 shrink-0" aria-hidden />
          {remaining === 0
            ? 'Card complete — your reward voucher has been issued!'
            : `${remaining} more ${remaining === 1 ? 'stamp' : 'stamps'} until ${rewardName ?? 'your reward'}`}
        </p>
      </div>

      <div className="flex items-center justify-between border-t border-coffee-600/40 bg-black/10 px-5 py-2 text-[11px] font-semibold uppercase tracking-wide text-coffee-200">
        <span>Card cycle {cycleNumber}</span>
        <span>Valid at all participating branches</span>
      </div>
    </div>
  )
}
