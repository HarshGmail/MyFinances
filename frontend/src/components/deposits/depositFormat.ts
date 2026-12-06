export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatWholeRupees(amount: number): string {
  return formatRupees(Math.round(amount));
}

export function formatDepositDate(date: Date): string {
  return date.toLocaleDateString('en-IN');
}
