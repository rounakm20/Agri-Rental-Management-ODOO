import { addDays, todayInIndia } from './days.js';

// The first day of the period, in India. A week starts on Monday, a season in June or November.
export function periodStart(period, today = todayInIndia()) {
  if (period === 'today') return today;
  if (period === 'week') return addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const [year, month] = today.split('-').map(Number);
  if (month >= 6 && month <= 10) return `${year}-06-01`;
  return `${month >= 11 ? year : year - 1}-11-01`;
}

// The machine that earns the money of a job: drill, harvester or reaper, and the tractor for rotavator work
const MAIN_MACHINE = `
  (SELECT r.id FROM schedule sc JOIN resources r ON r.id = sc.resource_id
   WHERE sc.booking_id = i.booking_id AND r.type IN ('seed_drill', 'harvester', 'straw_reaper', 'tractor')
   ORDER BY r.type = 'tractor', r.id LIMIT 1)`;

export async function makeReport(pool, period) {
  const from = [periodStart(period)];
  const day = (column) => `(${column} AT TIME ZONE 'Asia/Kolkata')::date`;

  const totals = await pool.query(
    `SELECT (SELECT coalesce(sum(amount), 0) FROM bill_items WHERE done_on >= $1) AS income,
            (SELECT count(*)::int FROM job_details WHERE ${day('finished_at')} >= $1) AS jobs_done`,
    from
  );
  const machines = await pool.query(
    `WITH income AS (
       SELECT ${MAIN_MACHINE} AS id, sum(i.amount) AS total FROM bill_items i
       WHERE i.booking_id IS NOT NULL AND i.done_on >= $1 GROUP BY 1
     ), cost AS (
       SELECT resource_id AS id, sum(amount) AS total FROM (
         SELECT resource_id, cost AS amount FROM diesel WHERE ${day('created_at')} >= $1
         UNION ALL SELECT resource_id, cost FROM repairs WHERE cost > 0 AND ${day('fixed_at')} >= $1
         UNION ALL SELECT resource_id, amount FROM expenses WHERE spent_on >= $1 AND spent_on <= $2
       ) c GROUP BY 1
     ), hours AS (
       SELECT sc.resource_id AS id, round(sum(extract(epoch FROM sc.ends_at - sc.starts_at)) / 3600, 1) AS total
       FROM schedule sc JOIN job_details j ON j.booking_id = sc.booking_id
       WHERE ${day('j.finished_at')} >= $1 GROUP BY 1
     )
     SELECT r.id, r.name, coalesce(income.total, 0) AS income, coalesce(cost.total, 0) AS cost,
            coalesce(hours.total, 0) AS hours_used
     FROM resources r
     LEFT JOIN income USING (id) LEFT JOIN cost USING (id) LEFT JOIN hours USING (id)
     WHERE r.type <> 'operator' AND coalesce(income.total, cost.total, hours.total) IS NOT NULL
     ORDER BY income DESC, cost DESC, r.id`,
    [...from, todayInIndia()]
  );
  // All unpaid money, also from before this period
  const villages = await pool.query(
    `SELECT f.village, sum(b.due) AS pending FROM (
       SELECT l.farmer_id,
              (SELECT coalesce(sum(amount), 0) FROM bill_items WHERE bill_id = l.id)
              - (SELECT coalesce(sum(amount), 0) FROM payments WHERE bill_id = l.id) AS due
       FROM bills l) b
     JOIN farmers f ON f.id = b.farmer_id WHERE b.due > 0
     GROUP BY f.village ORDER BY pending DESC, f.village`
  );

  const add = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0);
  return {
    income: totals.rows[0].income,
    cost: add(machines.rows, 'cost'),
    pending: add(villages.rows, 'pending'),
    jobs_done: totals.rows[0].jobs_done,
    by_machine: machines.rows,
    by_village: villages.rows,
  };
}

// Only work that was really started counts, not a job that is still a plan.
// In 30 days, 240 hours or more is overused and under 60 is idle. Other periods in proportion.
export async function machineUse(pool, days) {
  const { rows } = await pool.query(
    `SELECT id, name, type, days_used, hours_used,
            CASE WHEN hours_used >= 240 * $1 / 30.0 THEN 'overused'
                 WHEN hours_used < 60 * $1 / 30.0 THEN 'idle' ELSE 'normal' END AS label
     FROM (
       SELECT r.id, r.name, r.type,
              count(DISTINCT (s.starts_at AT TIME ZONE 'Asia/Kolkata')::date)::int AS days_used,
              coalesce(round(sum(extract(epoch FROM s.ends_at - s.starts_at)) / 3600, 1), 0) AS hours_used
       FROM resources r
       LEFT JOIN (SELECT sc.* FROM schedule sc JOIN job_details j ON j.booking_id = sc.booking_id
                  WHERE sc.ends_at <= now() AND sc.starts_at > now() - $1::int * interval '1 day') s ON s.resource_id = r.id
       WHERE r.type <> 'operator'
       GROUP BY r.id
     ) used
     ORDER BY hours_used DESC, id`,
    [days]
  );
  return rows;
}
