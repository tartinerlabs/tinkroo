import { Client } from "pg";

const TRIES = 500;

/**
 * Runs the calls so that they really overlap. This holds the row, starts each
 * call in turn, and waits until it is stuck on a lock: by then it has read the
 * data and made its checks. Then all go on, first come first served, so the
 * order of the calls decides who is first. Results are in the same order.
 */
export async function together<T>(
  held: { table: "orders" | "users"; id: string },
  calls: (() => Promise<T>)[],
): Promise<T[]> {
  const holder = new Client({ connectionString: process.env.DATABASE_URL });
  await holder.connect();
  try {
    await holder.query("begin");
    await holder.query(`select 1 from ${held.table} where id = $1 for update`, [
      held.id,
    ]);
    const running: Promise<T>[] = [];
    let isEarly = false;
    for (const call of calls) {
      const started = call();
      running.push(started);
      const done = () => {
        isEarly = true;
      };
      started.then(done, done);
      for (let tries = 0; ; tries++) {
        const { rows } = await holder.query<{ n: number }>(
          "select count(distinct pid)::int as n from pg_locks where not granted",
        );
        if (rows[0].n >= running.length) break;
        if (isEarly || tries === TRIES) {
          await holder.query("rollback");
          const results = await Promise.allSettled(running);
          throw new Error(
            `Call ${running.length} never waited for the ${held.table} row: ${JSON.stringify(results)}`,
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
    }
    await holder.query("commit");
    return await Promise.all(running);
  } finally {
    await holder.end();
  }
}
