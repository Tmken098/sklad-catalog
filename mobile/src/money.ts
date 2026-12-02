// Работа с деньгами.
//
// Почему не просто Number("180.00") * количество? Числа с запятой в
// JavaScript (как float в Python) считаются неточно: 0.1 + 0.2 даёт
// 0.30000000000000004. Для денег так нельзя.
//
// Решение: считать в КОПЕЙКАХ (целых числах), а в сомы переводить только
// в момент показа на экране. Целые числа считаются точно.

// "180.00" -> 18000 (копеек). Math.round убирает возможную неточность.
export function toCents(price: string): number {
  return Math.round(Number(price) * 100);
}

// 18000 -> "180", 18050 -> "180.50"
export function formatCents(cents: number): string {
  const rounded = cents % 100 === 0;
  return rounded ? String(cents / 100) : (cents / 100).toFixed(2);
}
