import bcrypt from "bcrypt";

// Native asynchronous calls run in the worker pool. Existing bcrypt hashes remain valid.
export const hashPassword = (password: string) => bcrypt.hash(password, 10);
export const verifyPassword = (password: string, hash: string) => bcrypt.compare(password, hash);
