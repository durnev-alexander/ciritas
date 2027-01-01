export function kopecks(value: string) {
  return BigInt(value.replace('.', ''))
}
export function money(value: string | bigint) {
  const sum = typeof value === 'string' ? kopecks(value) : value
  const rubles = String(sum / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return rubles + (sum % 100n ? ',' + String(sum % 100n).padStart(2, '0') : '') + ' ₽'
}
