type Reservation = { variantId: number; qty: number };

export function orderedStock(reservations: readonly Reservation[]) {
  const quantities = new Map<number, number>();
  for (const { variantId, qty } of reservations) {
    quantities.set(variantId, (quantities.get(variantId) ?? 0) + qty);
  }
  return Array.from(quantities, ([variantId, qty]) => ({ variantId, qty }))
    .sort((a, b) => a.variantId - b.variantId);
}

export function isDeadlock(error: unknown): boolean {
  // Drizzle wraps the mysql2 error in cause.
  for (let depth = 0; depth < 4 && error && typeof error === "object"; depth++) {
    const current = error as { errno?: number; code?: string; cause?: unknown };
    if (current.errno === 1213 || current.code === "ER_LOCK_DEADLOCK") return true;
    error = current.cause;
  }
  return false;
}

// Retry only a transaction MySQL has rolled back. Provider calls and notifications stay outside.
export async function retryStockTransaction<T>(transaction: () => Promise<T>): Promise<T> {
  try {
    return await transaction();
  } catch (error) {
    if (!isDeadlock(error)) throw error;
    return transaction();
  }
}
