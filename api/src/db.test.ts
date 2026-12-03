import postgres from "postgres";
import { describe, expect, it } from "vitest";
import { connectionOptions, sql } from "./db.js";

const LOCAL = "postgresql://postgres:postgres@127.0.0.1:54342/postgres";
const POOLER = "postgresql://postgres.ref:secret@aws-0-us-east-2.pooler.supabase.com:5432/postgres";

// What the driver ends up doing with a connection string. Nothing connects until a query runs.
const effectiveSsl = (url: string) => postgres(url, connectionOptions(url)).options.ssl;

describe("connectionOptions", () => {
  it("leaves the local stack unencrypted", () => {
    for (const host of ["127.0.0.1", "localhost", "LOCALHOST", "localhost."]) {
      const url = `postgresql://postgres:postgres@${host}:54342/postgres`;
      expect(connectionOptions(url)).not.toHaveProperty("ssl");
    }
    expect(connectionOptions("postgres:///postgres")).not.toHaveProperty("ssl");
    expect(effectiveSsl(LOCAL)).toBe(false);
  });

  it("encrypts a hosted database even when the connection string does not ask for it", () => {
    expect(connectionOptions(POOLER).ssl).toBe("require");
    expect(effectiveSsl(POOLER)).toBe("require");
    // An empty value, as a template with a missing variable leaves behind, says nothing.
    expect(effectiveSsl(`${POOLER}?sslmode=`)).toBe("require");
  });

  it("lets the connection string decide when it says how to connect", () => {
    expect(effectiveSsl(`${POOLER}?sslmode=disable`)).toBe(false);
    expect(effectiveSsl(`${POOLER}?sslmode=verify-full`)).toBe("verify-full");
    expect(effectiveSsl(`${POOLER}?ssl=require`)).toBe("require");
    expect(connectionOptions(`${POOLER}?sslrootcert=system`)).not.toHaveProperty("ssl");
  });

  it("keeps the pool small and never prepares statements", () => {
    expect(connectionOptions(LOCAL)).toMatchObject({ prepare: false, max: 5, idle_timeout: 30 });
  });

  it("is what the shared pool is built with", () => {
    expect(sql.options).toMatchObject({ prepare: false, max: 5, idle_timeout: 30, ssl: false });
  });
});
