import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { authRelations } from "./schema/auth";
import { customerRelations } from "./schema/customers";
import { makerRelations } from "./schema/makers";
import { orderRelations } from "./schema/orders";

// Neon's settings for Vercel Fluid: attachDatabasePool keeps the instance
// alive until idle connections close, so a short idle timeout matters.
// https://neon.com/docs/guides/serverless-connection-pooling
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 2,
  idleTimeoutMillis: 5000,
});

attachDatabasePool(pool);

export const db = drizzle({
  client: pool,
  relations: {
    ...authRelations,
    ...makerRelations,
    ...customerRelations,
    ...orderRelations,
  },
});
