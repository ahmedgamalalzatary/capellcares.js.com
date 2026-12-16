import { after } from "node:test";

const deadlineMs = Number(process.env.TEST_EXIT_DIAGNOSTIC_MS ?? 0);

if (Number.isFinite(deadlineMs) && deadlineMs > 0) {
  after(async () => {
    const { mysqlPool } = await import("../packages/database/src/db.ts");
    await mysqlPool.end();
  });

  const timer = setTimeout(() => {
    const resources = typeof process.getActiveResourcesInfo === "function"
      ? process.getActiveResourcesInfo()
      : [];
    const handles = typeof process._getActiveHandles === "function"
      ? process._getActiveHandles()
      : [];
    const requests = typeof process._getActiveRequests === "function"
      ? process._getActiveRequests()
      : [];

    console.error(
      `[exit-diagnostic] test process stayed alive ${deadlineMs} ms after finishing without --test-force-exit.`
    );
    console.error(`[exit-diagnostic] active resources: ${[...new Set(resources)].join(", ") || "(none reported)"}`);

    for (const handle of handles) {
      if (handle === timer) continue;
      const name = handle?.constructor?.name ?? typeof handle;
      const details = [];
      if (typeof handle?.address === "function") {
        try {
          details.push(`address=${JSON.stringify(handle.address())}`);
        } catch {
          // ignore handles whose address cannot be read
        }
      }
      if (typeof handle?._idleTimeout === "number") details.push(`idleTimeout=${handle._idleTimeout}`);
      if (typeof handle?._repeat === "number") details.push(`repeat=${handle._repeat}`);
      if (typeof handle?.remoteAddress === "string") details.push(`remote=${handle.remoteAddress}`);
      if (typeof handle?.localAddress === "string") details.push(`local=${handle.localAddress}`);
      console.error(`[exit-diagnostic] handle: ${name}${details.length ? ` (${details.join(", ")})` : ""}`);
    }

    for (const request of requests) {
      const name = request?.constructor?.name ?? typeof request;
      console.error(`[exit-diagnostic] request: ${name}`);
    }

    console.error(
      "[exit-diagnostic] close the leaked server, socket, timer or worker in the test's teardown (or add after(() => ...)) instead of relying on --test-force-exit."
    );
    process.exit(1);
  }, deadlineMs);

  // Unref'd so it never keeps an otherwise-clean process alive; it only fires when another handle does.
  timer.unref();
}
