import assert from "node:assert/strict";
import test from "node:test";
import legacy from "bcryptjs";
import { hashPassword, verifyPassword } from "../../src/services/password.js";

test("password checks accept legacy hashes and keep the event loop moving during the burst", async () => {
  const oldHash = await legacy.hash("portable password", 10);

  let burstFinished = false;
  const burst = Promise.all(["portable password", "wrong", "portable password"].map(
    (password) => verifyPassword(password, oldHash)
  )).finally(() => {
    burstFinished = true;
  });

  // A progress signal from the event loop while verification is still under way: a synchronous or
  // loop-blocking implementation cannot reach this callback before the burst settles.
  const yieldedDuringBurst = await new Promise<boolean>((resolve) => {
    setImmediate(() => resolve(!burstFinished));
  });
  assert.equal(yieldedDuringBurst, true, "verification blocked the event loop until every hash finished");

  assert.deepEqual(await burst, [true, false, true]);

  // Throughput is measured separately, with a generous bound rather than a scheduling-dependent turn count.
  const started = performance.now();
  await Promise.all(["portable password", "wrong", "portable password"].map(
    (password) => verifyPassword(password, oldHash)
  ));
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 5000, `three legacy verifications took ${Math.round(elapsed)}ms`);

  const hash = await hashPassword("new password");
  assert.equal(legacy.getRounds(hash), 10);
  assert.equal(await legacy.compare("new password", hash), true);
});
