import assert from "node:assert/strict";
import test from "node:test";
import legacy from "bcryptjs";
import { hashPassword, verifyPassword } from "../../src/services/password.js";

test("password checks accept legacy hashes while the event loop continues to run", async () => {
  const oldHash = await legacy.hash("portable password", 10);
  let ticks = 0;
  function heartbeat() {
    ticks++;
    if (ticks < 10) setImmediate(heartbeat);
  }
  const timer = setImmediate(heartbeat);
  try {
    const results = await Promise.all(["portable password", "wrong", "portable password"].map(
      (password) => verifyPassword(password, oldHash)
    ));
    assert.deepEqual(results, [true, false, true]);
    assert.ok(ticks >= 5, `Only ${ticks} event loop turns during the login burst`);
  } finally {
    clearImmediate(timer);
  }
  const hash = await hashPassword("new password");
  assert.equal(legacy.getRounds(hash), 10);
  assert.equal(await legacy.compare("new password", hash), true);
});
