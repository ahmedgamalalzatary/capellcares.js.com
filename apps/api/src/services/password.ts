import bcrypt from "bcrypt";
import { createConcurrencyLimit } from "./concurrency-limit.js";

// Native asynchronous calls run in the worker pool. Existing bcrypt hashes remain valid.
// One hash at a time: each takes a full core for its duration, and a login or signup burst running them in parallel used both of the shared server's cores (198% CPU in the 2026-12-12 load test). Queued hashes wait off the event loop, so other requests keep being served.
const hashingSlot = createConcurrencyLimit(1);

export const hashPassword = (password: string) => hashingSlot(() => bcrypt.hash(password, 10));
export const verifyPassword = (password: string, hash: string) => hashingSlot(() => bcrypt.compare(password, hash));
