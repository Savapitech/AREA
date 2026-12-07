import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 20 });

export async function reset() {
  await pool.query(
    'CREATE TABLE IF NOT EXISTS effects (id int NOT NULL, pid int NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp())',
  );
  await pool.query('TRUNCATE effects');
}

export async function record(id) {
  await pool.query('INSERT INTO effects (id, pid) VALUES ($1, $2)', [id, process.pid]);
}

export async function summary(expected) {
  const { rows } = await pool.query(
    'SELECT count(*)::int AS total, count(DISTINCT id)::int AS done FROM effects',
  );
  const { total, done } = rows[0];
  return { done, lost: expected - done, duplicated: total - done };
}

export async function done() {
  const { rows } = await pool.query('SELECT count(DISTINCT id)::int AS n FROM effects');
  return rows[0].n;
}

export async function perWorker() {
  const { rows } = await pool.query('SELECT pid, count(*)::int AS n FROM effects GROUP BY pid ORDER BY pid');
  return rows.map((r) => r.n);
}

export async function firstRedelivery() {
  const { rows } = await pool.query(
    `SELECT min(at) AS at FROM (
       SELECT at, row_number() OVER (PARTITION BY id ORDER BY at) AS n FROM effects
     ) e WHERE n = 2`,
  );
  return rows[0].at ? rows[0].at.getTime() : null;
}

export function end() {
  return pool.end();
}
