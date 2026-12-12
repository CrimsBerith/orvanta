/** Plan a safe refund for an expired NPC market offer without destroying escrow overflow. */
export function calculateEscrowRefund({ escrowRemaining, currentAmount, capacity }) {
  const escrow = Number(escrowRemaining);
  const current = Number(currentAmount);
  const cap = Number(capacity);
  if (![escrow, current, cap].every(Number.isFinite) || escrow < 0 || current < 0 || cap < 0) {
    throw new TypeError('Escrow, current amount and capacity must be finite non-negative numbers.');
  }
  const refundableCapacity = Math.max(0, cap - current);
  const refunded = Math.min(escrow, refundableCapacity);
  const remaining = escrow - refunded;
  return {
    refunded,
    remaining,
    fullyRefunded: remaining === 0,
    retryRequired: remaining > 0
  };
}

/** How much of a player's payment an NPC seller stores; the rest is consumed so a full store never blocks trade. */
export function npcPaymentCredit(currentAmount, capacity, payment) {
  const current = Number(currentAmount);
  const cap = Number(capacity);
  const pay = Number(payment);
  if (![current, cap, pay].every(Number.isFinite) || pay < 0) {
    throw new TypeError('Current amount, capacity and payment must be finite numbers, payment non-negative.');
  }
  return Math.max(0, Math.min(pay, cap - current));
}
