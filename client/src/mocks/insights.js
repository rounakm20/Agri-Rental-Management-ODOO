import { getStore, requireAuth } from './store.js';

const BASE_30 = {
  101: { days: 24, hours: 168 },
  102: { days: 18, hours: 102 },
  201: { days: 22, hours: 144 },
  301: { days: 9, hours: 42 },
  401: { days: 26, hours: 196 },
};

export default [
  [
    'GET',
    '/insights',
    ({ query }) => {
      requireAuth(['owner', 'staff']);
      const store = getStore();
      const days = Number(query.days || 30);
      const factor = days === 7 ? 0.25 : days === 90 ? 2.8 : 1;

      return store.resources
        .filter((r) => r.type !== 'operator')
        .map((r) => {
          const base = BASE_30[r.id] || { days: 6, hours: 28 };
          const daysUsed = Math.min(days, Math.max(1, Math.round(base.days * factor)));
          const hoursUsed = Math.round(base.hours * factor);
          const avgPerDay = hoursUsed / days;

          let label = 'normal';
          if (avgPerDay >= 5.2) label = 'overused';
          else if (avgPerDay < 1.8) label = 'idle';

          return {
            id: r.id,
            name: r.name,
            type: r.type,
            days_used: daysUsed,
            hours_used: hoursUsed,
            label,
          };
        })
        .sort((a, b) => b.hours_used - a.hours_used);
    },
  ],
];
