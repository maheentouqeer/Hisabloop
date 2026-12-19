import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import type { BusinessSummary } from '../types.ts';

/**
 * Backend-calculated shop totals (real profit, low stock) for a date range.
 * Refetches whenever the shop's records reload, so it stays current after a
 * sale, purchase or delete.
 */
export function useBusinessSummary(from: string, to: string): BusinessSummary | null {
  const { getBusinessSummary, dataVersion } = useApp();
  const [summary, setSummary] = useState<BusinessSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    getBusinessSummary(from, to).then((s) => {
      if (!cancelled) setSummary(s);
    });
    return () => {
      cancelled = true;
    };
  }, [getBusinessSummary, from, to, dataVersion]);

  return summary;
}

/** How a profit figure should read: a real amount, or why it is unknown. */
export function profitText(summary: BusinessSummary | null, formatRs: (n: number, sign?: boolean) => string): string {
  if (!summary) return '…';
  if (summary.grossProfit === null) return 'Incomplete';
  return formatRs(summary.grossProfit, summary.grossProfit < 0);
}
