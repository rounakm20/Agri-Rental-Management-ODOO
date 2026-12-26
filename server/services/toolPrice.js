// A small tool by the hour. A part of a day never costs more than the whole day.
export const priceForHours = (hours, dayPrice, hourPrice) =>
  Math.floor(hours / 24) * dayPrice + Math.min((hours % 24) * hourPrice, dayPrice);

// About what one booking will cost. amount is null when only the machine's meter can tell.
export function estimate({ price, price_per, hour_price, days, hours, acres }) {
  if (price_per === 'acre') return { quantity: acres, unit: 'acre', rate: price, amount: Math.round(acres * price) };
  if (price_per === 'hour') return { quantity: hours, unit: 'hour', rate: price, amount: hours ? Math.round(hours * price) : null };
  if (hours) return { quantity: hours, unit: 'hour', rate: hour_price, amount: priceForHours(hours, price, hour_price) };
  return { quantity: days, unit: 'day', rate: price, amount: days * price };
}
