// The same rules as on the server, in services/toolPrice.js
export const priceForHours = (hours, dayPrice, hourPrice) =>
  Math.floor(hours / 24) * dayPrice + Math.min((hours % 24) * hourPrice, dayPrice);

export function estimate({ price, price_per, hour_price, days, hours, acres }) {
  if (price_per === 'acre') return { quantity: acres, unit: 'acre', rate: price, amount: Math.round(acres * price) };
  if (price_per === 'hour') return { quantity: hours, unit: 'hour', rate: price, amount: hours ? Math.round(hours * price) : null };
  if (hours) return { quantity: hours, unit: 'hour', rate: hour_price, amount: priceForHours(hours, price, hour_price) };
  return { quantity: days, unit: 'day', rate: price, amount: days * price };
}
