import { env } from "./env.js";
import { app } from "./app.js";
import { sql } from "./db.js";

const server = app.listen(env.PORT, (error) => {
  if (error) {
    console.error("could not listen on port", env.PORT, error);
    process.exit(1);
  }
  console.log(`api listening on port ${env.PORT}`);
});

// The host's load balancer keeps connections open and reuses them. Node closes an idle one
// after five seconds by default, and a request sent down a connection that has just closed
// comes back as a 502, so stay open longer than the balancer does.
server.keepAliveTimeout = 120_000;
server.headersTimeout = 125_000;

// A deploy or a spin down sends SIGTERM, and the host kills the process thirty seconds
// later. Finish the requests in flight, then let go of the database connections so their
// pooler slots are free for the next instance. A connection that finishes its request after
// close() goes idle for the long keep alive above, so keep closing those, and stop waiting
// for stragglers while there is still time to close the pool.
process.on("SIGTERM", () => {
  const reap = setInterval(() => server.closeIdleConnections(), 500);
  const force = setTimeout(() => server.closeAllConnections(), 20_000);
  server.close(() => {
    clearInterval(reap);
    clearTimeout(force);
    void sql.end({ timeout: 5 }).finally(() => process.exit(0));
  });
});
