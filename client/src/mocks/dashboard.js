import { getStore, requireAuth } from './store.js';

const PERIOD_DATA = {
  today: {
    income: 12600,
    cost: 4200,
    jobs_done: 4,
    machines: [
      { id: 101, name: 'Mahindra 575 DI', income: 4000, cost: 1350, hours_used: 4 },
      { id: 102, name: 'John Deere 5050D', income: 3600, cost: 1150, hours_used: 3.5 },
      { id: 401, name: 'Combine Harvester #1', income: 5000, cost: 1700, hours_used: 2.5 },
    ],
  },
  week: {
    income: 86400,
    cost: 31200,
    jobs_done: 23,
    machines: [
      { id: 401, name: 'Combine Harvester #1', income: 38000, cost: 13800, hours_used: 19 },
      { id: 101, name: 'Mahindra 575 DI', income: 24000, cost: 8900, hours_used: 24 },
      { id: 102, name: 'John Deere 5050D', income: 16200, cost: 5800, hours_used: 18 },
      { id: 301, name: 'Seed Drill 9-Tyne #1', income: 8200, cost: 2700, hours_used: 9 },
    ],
  },
  season: {
    income: 428500,
    cost: 162400,
    jobs_done: 118,
    machines: [
      { id: 401, name: 'Combine Harvester #1', income: 196000, cost: 74200, hours_used: 98 },
      { id: 101, name: 'Mahindra 575 DI', income: 112000, cost: 43800, hours_used: 112 },
      { id: 102, name: 'John Deere 5050D', income: 76500, cost: 29400, hours_used: 85 },
      { id: 301, name: 'Seed Drill 9-Tyne #1', income: 44000, cost: 15000, hours_used: 48 },
    ],
  },
};

export default [
  [
    'GET',
    '/dashboard',
    ({ query }) => {
      requireAuth(['owner']);
      const store = getStore();
      const period = PERIOD_DATA[query.period] ? query.period : 'season';
      const base = PERIOD_DATA[period];

      // Compute pending from actual bills in store so drill-down matches
      const byVillageMap = {};
      let pending = 0;
      for (const b of store.bills) {
        const due = Number(b.due || 0);
        if (due <= 0) continue;
        pending += due;
        const v = b.farmer?.village || 'Unknown';
        byVillageMap[v] = (byVillageMap[v] || 0) + due;
      }

      const by_village = Object.entries(byVillageMap)
        .map(([village, p]) => ({ village, pending: p }))
        .sort((a, b) => b.pending - a.pending);

      return {
        income: base.income,
        cost: base.cost,
        pending,
        jobs_done: base.jobs_done,
        by_machine: base.machines.map((m) => ({ ...m })),
        by_village,
      };
    },
  ],
];
