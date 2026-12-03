import postgres from "postgres";
import { env } from "./env.js";

// An empty host is the driver's own default, which is localhost.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", ""]);

// The hosted database is reached over the public internet, so that connection is encrypted
// unless the connection string itself says otherwise. The local stack has no TLS. Any other
// database without TLS needs ?sslmode=disable on its connection string.
export function connectionOptions(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  // Read the string the way the driver does: an empty value says nothing, and
  // sslrootcert=system is its way of asking for a verified certificate.
  const saysHow =
    Boolean(url.searchParams.get("sslmode") || url.searchParams.get("ssl")) ||
    url.searchParams.get("sslrootcert") === "system";
  const encrypt = !saysHow && !LOCAL_HOSTS.has(host);
  return {
    // Off so a pooler in transaction mode would not break on prepared statements. On
    // Supabase use the session pooler (port 5432) all the same: this driver pipelines
    // queries, which the transaction pooler (port 6543) does not handle safely.
    prepare: false,
    // The free plan gives a session pooler fifteen slots. Five leaves room for the second
    // instance that overlaps during a deploy and for a seed run from a laptop.
    max: 5,
    // An open connection holds its slot even when nothing is running, so hand idle ones back.
    idle_timeout: 30,
    ...(encrypt ? { ssl: "require" as const } : {}),
  };
}

export const sql = postgres(env.DATABASE_URL, connectionOptions(env.DATABASE_URL));
