/**
 * "Rs. 1,500"; a negative amount always keeps its minus ("-Rs. 1,500").
 * withSign also puts "+" on positive amounts.
 */
export function formatRs(amount: number, withSign = false): string {
  const abs = Math.abs(Math.round(amount)).toLocaleString('en-US');
  if (!withSign) {
    return Math.round(amount) < 0 ? `-Rs. ${abs}` : `Rs. ${abs}`;
  }
  if (amount > 0) {
    return `+Rs. ${abs}`;
  }
  if (amount < 0) {
    return `-Rs. ${abs}`;
  }
  return 'Rs. 0';
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'HS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
