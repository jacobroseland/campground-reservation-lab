const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

/** Prices are stored as integer cents and formatted only for display. */
export function formatPrice(cents: number): string {
  return usd.format(cents / 100)
}
