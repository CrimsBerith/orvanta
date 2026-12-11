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
