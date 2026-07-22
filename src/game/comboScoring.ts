export interface ComboScore {
  count: number
  base: number
  bonus: number
  total: number
}

export const scoreCombo = (base: number, rawCount: number): ComboScore => {
  const count = Number.isSafeInteger(rawCount) && rawCount > 0 ? rawCount : 1
  const bonus = Math.min((count - 1) * 10, 50)
  return { count, base, bonus, total: base + bonus }
}
