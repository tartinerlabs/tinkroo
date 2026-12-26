import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() =>
        typeof address === "object" && address
          ? resolve(address.port)
          : reject(new Error("No free port")),
      );
    });
  });

/** A throwaway cluster from the machine's own Postgres, deleted afterwards. */
async function startCluster() {
  const folder = mkdtempSync(join(tmpdir(), "tinkroo-pg-"));
  const port = await freePort();
  const run = (command: string, args: string[]) =>
    execFileSync(command, args, {
      stdio: "pipe",
      // Without a locale, Postgres won't start on macOS
      env: { ...process.env, LC_ALL: "C" },
    });
  const stop = () => {
    try {
      run("pg_ctl", ["-D", folder, "-m", "immediate", "stop"]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  };
  run("initdb", ["-D", folder, "-U", "postgres", "-A", "trust", "-E", "UTF8"]);
  try {
    run("pg_ctl", [
      "-D",
      folder,
      "-w",
      "-l",
      join(folder, "server.log"),
      "-o",
      `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories='' -c fsync=off`,
      "start",
    ]);
  } catch (error) {
    console.error(readFileSync(join(folder, "server.log"), "utf8"));
    rmSync(folder, { recursive: true, force: true });
    throw error;
  }
  return { url: `postgres://postgres@127.0.0.1:${port}/postgres`, stop };
}

/**
 * An empty database with the real migrations, for tests that need row locks
 * and constraints. Uses TEST_DATABASE_URL when set (CI), else starts its own.
 * Refuses any host but this machine, so tests can never touch Neon.
 */
export default async function setup() {
  const given = process.env.TEST_DATABASE_URL;
  const { url, stop } = given
    ? { url: given, stop: () => {} }
    : await startCluster();
  try {
    if (!LOCAL_HOSTS.has(new URL(url).hostname))
      throw new Error("Database tests only run against a local Postgres.");
    const client = new Client({ connectionString: url });
    await client.connect();
    await migrate(drizzle({ client }), {
      migrationsFolder: fileURLToPath(
        new URL("../../drizzle", import.meta.url),
      ),
    });
    await client.end();
  } catch (error) {
    stop();
    throw error;
  }
  process.env.DATABASE_URL = url;
  return stop;
}
