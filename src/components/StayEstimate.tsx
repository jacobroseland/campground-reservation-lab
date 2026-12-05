import { formatPrice } from '../lib/format'
import { plural } from '../lib/messages'
import { estimateLodging } from '../lib/pricing'
import type { DateRange } from '../lib/types'
import styles from './StayEstimate.module.css'

/**
 * Estimated lodging subtotal for a valid stay. Always says that taxes and fees
 * are not included, because neither is modeled yet.
 */
export function StayEstimate({
  nightlyPriceCents,
  range,
}: {
  nightlyPriceCents: number
  range: DateRange
}) {
  const { nights, subtotalCents } = estimateLodging(nightlyPriceCents, range)
  return (
    <>
      <p className={styles.line}>
        <span>Estimated lodging subtotal for {plural(nights, 'night')}</span>
        <strong>{formatPrice(subtotalCents)}</strong>
      </p>
      <p className={styles.note}>Taxes and fees not included.</p>
    </>
  )
}
