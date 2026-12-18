import React, { useMemo, useState } from 'react';
import { MONTH_OPTIONS, addDaysISO, monthRange, shortDayLabel, todayISO } from '../lib/dates.ts';
import { profitText, useBusinessSummary } from '../lib/useBusinessSummary.ts';
import { useApp } from '../context/AppContext.tsx';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';

type BusinessPeriod = 'Daily' | 'Weekly' | 'Monthly';

const CATEGORY_BAR_COLORS = [
  'bg-light-primary dark:bg-dark-primary',
  'bg-warning',
  'bg-light-secondary dark:bg-dark-secondary',
  'bg-light-outline dark:bg-dark-outline',
];

export const ReportsView: React.FC = () => {
  const { state, activeWorkspace, setSelectedMonth, setActiveView, showToast } = useApp();
  const [bizPeriod, setBizPeriod] = useState<BusinessPeriod>('Monthly');

  const isBusiness = activeWorkspace.mode === 'business';
  const activeMonthObj = MONTH_OPTIONS.find((m) => m.key === state.selectedMonth) || MONTH_OPTIONS[0];

  const workspaceTx = useMemo(
    () => state.transactions.filter((t) => t.workspaceId === activeWorkspace.id),
    [state.transactions, activeWorkspace.id]
  );

  // Filtered transactions for Home Reports or Business Reports
  const periodTx = useMemo(() => {
    if (!isBusiness) {
      return workspaceTx.filter((t) => t.monthKey === state.selectedMonth);
    }
    if (bizPeriod === 'Daily') {
      return workspaceTx.filter((t) => t.dateISO === todayISO());
    }
    if (bizPeriod === 'Weekly') {
      return workspaceTx.filter((t) => t.dateISO >= addDaysISO(todayISO(), -6) && t.dateISO <= todayISO());
    }
    return workspaceTx.filter((t) => t.monthKey === state.selectedMonth);
  }, [workspaceTx, isBusiness, state.selectedMonth, bizPeriod]);

  // Home metrics
  const homeMetrics = useMemo(() => {
    let income = 0;
    let expenses = 0;
    let sharedOut = 0;
    let personalOut = 0;
    const categoryTotals = new Map<string, number>();

    for (const tx of periodTx) {
      if (tx.type === 'Income') {
        income += tx.amount;
      } else {
        expenses += tx.amount;
        if (tx.scope === 'Personal only') personalOut += tx.amount;
        else sharedOut += tx.amount;
        categoryTotals.set(tx.category, (categoryTotals.get(tx.category) || 0) + tx.amount);
      }
    }

    const sharedPct = expenses > 0 ? Math.round((sharedOut / expenses) * 100) : 0;
    const personalPct = expenses > 0 ? 100 - sharedPct : 0;

    const categories = Array.from(categoryTotals.entries())
      .map(([name, total]) => ({
        name,
        total,
        pct: expenses > 0 ? Math.round((total / expenses) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    const memberSummaries = activeWorkspace.members.map((m) => {
      let mIn = 0;
      let mOut = 0;
      for (const tx of periodTx) {
        if (tx.memberName !== m.name) continue;
        if (tx.type === 'Income') mIn += tx.amount;
        else mOut += tx.amount;
      }
      return {
        id: m.id,
        name: m.name,
        income: mIn,
        outflow: mOut,
        net: mIn - mOut,
      };
    });

    return {
      income,
      expenses,
      net: income - expenses,
      entryCount: periodTx.filter((t) => t.type !== 'Income').length,
      sharedOut,
      personalOut,
      sharedPct,
      personalPct,
      categories,
      memberSummaries,
    };
  }, [periodTx, activeWorkspace.members]);

  // Real profit for the selected shop period, calculated by the backend.
  const bizRange =
    bizPeriod === 'Daily'
      ? { from: todayISO(), to: todayISO() }
      : bizPeriod === 'Weekly'
      ? { from: addDaysISO(todayISO(), -6), to: todayISO() }
      : monthRange(state.selectedMonth);
  const bizSummary = useBusinessSummary(bizRange.from, bizRange.to);

  // Business metrics
  const bizMetrics = useMemo(() => {
    let sales = 0;
    let purchases = 0;
    let expenses = 0;
    const expenseByCat = new Map<string, number>();

    for (const tx of periodTx) {
      if (tx.type === 'Sale') {
        sales += tx.amount;
      } else if (tx.type === 'Purchase') {
        purchases += tx.amount;
      } else if (tx.type === 'Expense') {
        expenses += tx.amount;
        expenseByCat.set(tx.category, (expenseByCat.get(tx.category) || 0) + tx.amount);
      }
    }

    const expenseCategories = Array.from(expenseByCat.entries())
      .map(([name, total]) => ({
        name,
        total,
        pct: expenses > 0 ? Math.round((total / expenses) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    return {
      sales,
      purchases,
      expenses,
      expenseCategories,
    };
  }, [periodTx]);

  const handleExportCsv = () => {
    const isShop = activeWorkspace.mode === 'business';
    const quote = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const header = isShop
      ? ['Date', 'Type', 'Category', 'Description', 'Customer / Supplier', 'Member', 'Payment Method', 'Amount (PKR)']
      : ['Date', 'Type', 'Category', 'Description', 'Member', 'Visibility', 'Amount (PKR)'];
    const rows = periodTx.map((tx) => [
      tx.dateISO,
      tx.type,
      quote(tx.category),
      quote(tx.description),
      ...(isShop ? [quote(tx.partyName ?? '')] : []),
      quote(tx.memberName),
      quote(isShop ? tx.paymentMethod : tx.scope),
      String(tx.amount),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const suffix = isBusiness ? bizPeriod.toLowerCase() : state.selectedMonth;
    link.download = `${activeWorkspace.shortName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${suffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Exported CSV statement');
  };

  if (!isBusiness) {
    return (
      <div className="flex flex-col gap-gutter-xl">
        {/* Mobile Contextual Header with Month Selector (Stitch HomeReportsMobile) */}
        <header className="lg:hidden sticky top-0 z-30 bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low/90 backdrop-blur-md border-b border-light-outline-variant/60 dark:border-dark-outline-variant px-page-margin-mobile py-gutter-md flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <button
              type="button"
              aria-label="Back to home dashboard"
              onClick={() => setActiveView('dashboard')}
              className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low/70 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container shrink-0"
            >
              <Icon name="arrow_back" className="text-[22px]" />
            </button>
            <div className="min-w-0">
              <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface truncate">
                Home reports
              </h1>
              <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {activeWorkspace.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-gutter-xs shrink-0">
            <select
              aria-label="Select report month"
              value={state.selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="min-h-[40px] pl-gutter-md pr-gutter-sm rounded-full bg-light-surface-container-low/70 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-md cursor-pointer"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.shortLabel} {m.key.slice(0, 4)}
                </option>
              ))}
            </select>
          </div>
        </header>

        <div className="px-page-margin-mobile lg:p-0 flex flex-col gap-gutter-xl">
          {/* Desktop Export bar */}
          <div className="hidden lg:flex items-center justify-between gap-gutter-sm">
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Showing household summary for {activeMonthObj.label}
            </p>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-secondary-container text-light-on-secondary-container hover:bg-light-surface-variant font-label text-label-lg"
            >
              <Icon name="download" className="text-[18px]" />
              <span>Export CSV</span>
            </button>
          </div>

          {/* Monthly Income vs Expenses Summary */}
          <section className="grid grid-cols-2 gap-gutter-md lg:gap-gutter-lg">
            <article className="bg-success-container/40 border border-success/30 rounded-md p-gutter-lg flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-success-container">Monthly income</span>
              <p className="font-headline text-headline-md lg:text-headline-lg text-success tabular-nums">
                {formatRs(homeMetrics.income)}
              </p>
              <span className="font-label text-label-sm text-on-success-container">
                Net saved: {formatRs(homeMetrics.net)}
              </span>
            </article>

            <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Monthly expenses
              </span>
              <p className="font-headline text-headline-md lg:text-headline-lg text-light-error dark:text-dark-error tabular-nums">
                {formatRs(homeMetrics.expenses)}
              </p>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {homeMetrics.entryCount} recorded {homeMetrics.entryCount === 1 ? 'entry' : 'entries'}
              </span>
            </article>
          </section>

          {/* Personal vs Shared Spending */}
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Personal vs. shared spending
              </h2>
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                {formatRs(homeMetrics.expenses)}
              </span>
            </header>
            <div className="w-full h-3 rounded-full bg-light-surface-container dark:bg-dark-surface-variant overflow-hidden flex">
              <div
                className="h-full bg-light-primary dark:bg-dark-primary transition-all duration-300"
                style={{ width: `${homeMetrics.sharedPct}%` }}
              />
              <div
                className="h-full bg-light-secondary dark:bg-dark-secondary transition-all duration-300"
                style={{ width: `${homeMetrics.personalPct}%` }}
              />
            </div>
            <div className="grid grid-cols-2 gap-gutter-md">
              <div className="flex items-center justify-between gap-gutter-xs p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-high">
                <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                  Shared ({homeMetrics.sharedPct}%)
                </span>
                <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {formatRs(homeMetrics.sharedOut)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-gutter-xs p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-high">
                <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Personal ({homeMetrics.personalPct}%)
                </span>
                <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {formatRs(homeMetrics.personalOut)}
                </span>
              </div>
            </div>
          </article>

          {/* Breakdown Grids (Stacked on Mobile, 2-Col on Desktop) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
            {/* Category Breakdown */}
            <article className="lg:col-span-7 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Category breakdown
              </h2>
              {homeMetrics.categories.length === 0 ? (
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No expenses recorded for {activeMonthObj.label}.
                </p>
              ) : (
                <div className="flex flex-col gap-gutter-md">
                  {homeMetrics.categories.map((cat, idx) => (
                    <div key={cat.name} className="flex flex-col gap-gutter-xs">
                      <div className="flex items-center justify-between gap-gutter-sm">
                        <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                          {cat.name}
                        </span>
                        <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                          {formatRs(cat.total)} ({cat.pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-variant overflow-hidden">
                        <div
                          className={`h-full rounded-full ${CATEGORY_BAR_COLORS[idx % CATEGORY_BAR_COLORS.length]}`}
                          style={{ width: `${Math.max(4, cat.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>

            {/* Member-wise Summaries */}
            <article className="lg:col-span-5 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Member summaries
              </h2>
              <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {homeMetrics.memberSummaries.map((m) => (
                  <div key={m.id} className="py-gutter-sm first:pt-0 last:pb-0 flex items-center justify-between gap-gutter-sm">
                    <div className="min-w-0">
                      <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                        {m.name}
                      </p>
                      <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        In: {formatRs(m.income)} · Out: {formatRs(m.outflow)}
                      </p>
                    </div>
                    <span
                      className={`font-label text-label-lg tabular-nums shrink-0 ${
                        m.net >= 0 ? 'text-success' : 'text-light-error dark:text-dark-error'
                      }`}
                    >
                      {formatRs(m.net, true)}
                    </span>
                  </div>
                ))}
              </div>
            </article>
          </div>

          {/* Mobile Export Statement Button */}
          <div className="lg:hidden">
            <button
              type="button"
              onClick={handleExportCsv}
              className="w-full inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-lg rounded bg-light-secondary-container text-light-on-secondary-container font-label text-label-lg"
            >
              <Icon name="download" className="text-[18px]" />
              <span>Export {activeMonthObj.shortLabel} CSV statement</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // BUSINESS REPORTS VIEW
  const periodLabel =
    bizPeriod === 'Daily'
      ? `Today, ${shortDayLabel(todayISO())}`
      : bizPeriod === 'Weekly'
      ? 'Last 7 days'
      : activeMonthObj.label;

  return (
    <div className="px-page-margin-mobile pt-gutter-lg lg:p-0 flex flex-col gap-gutter-xl">
      {/* Header & Period Toggle */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <h1 className="lg:hidden font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Shop reports
          </h1>
          <p className="hidden lg:block font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {activeWorkspace.name} · {periodLabel}
          </p>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 min-h-[40px] px-gutter-md rounded bg-light-secondary-container text-light-on-secondary-container hover:bg-light-surface-variant font-label text-label-md"
          >
            <Icon name="download" className="text-[18px]" />
            <span>Export CSV</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-gutter-xs p-1 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant max-w-md">
          {(['Daily', 'Weekly', 'Monthly'] as BusinessPeriod[]).map((p) => {
            const active = bizPeriod === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => setBizPeriod(p)}
                className={`min-h-[40px] rounded font-label text-label-md transition-colors ${
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {p}
              </button>
            );
          })}
        </div>
      </section>

      {/* Sales, Expenses, Purchase Costs Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md lg:gap-gutter-lg">
        <article className="col-span-2 bg-light-primary/90 backdrop-blur-md border border-light-on-primary/15 text-light-on-primary rounded-md p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md">
          <div>
            <span className="font-label text-label-md text-light-on-primary-container">
              Total sales ({periodLabel})
            </span>
            <p className="font-headline text-display-lg-mobile lg:text-display-lg text-light-on-primary tabular-nums mt-gutter-xs">
              {formatRs(bizMetrics.sales)}
            </p>
          </div>
          <Icon name="point_of_sale" className="text-[28px] text-light-on-primary-container shrink-0" />
        </article>

        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Purchase costs
          </span>
          <p className="font-title text-title-lg lg:text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {formatRs(bizMetrics.purchases)}
          </p>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Stock restock
          </span>
        </article>

        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Shop expenses
          </span>
          <p className="font-title text-title-lg lg:text-headline-md text-light-error dark:text-dark-error tabular-nums">
            {formatRs(bizMetrics.expenses)}
          </p>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Rent, bills, staff
          </span>
        </article>
      </section>

      {/* Gross Profit Estimate */}
      <article className="bg-success-container/40 border border-success/30 rounded-md p-gutter-lg flex flex-col gap-gutter-xs">
        <div className="flex items-center justify-between gap-gutter-md">
          <span className="font-title text-title-md text-on-success-container">
            Gross profit
          </span>
          <span className="font-headline text-headline-md text-success tabular-nums">
            {profitText(bizSummary, formatRs)}
          </span>
        </div>
        <p className="font-label text-label-sm text-on-success-container">
          {bizSummary && bizSummary.grossProfit === null
            ? 'Incomplete: a sale in this period has no product cost.'
            : 'Sales minus the stock cost of the goods sold.'}
        </p>
        {bizSummary && bizSummary.operatingProfit !== null && (
          <p className="font-label text-label-md text-on-success-container">
            After shop expenses (net profit): {formatRs(bizSummary.operatingProfit, bizSummary.operatingProfit < 0)}
          </p>
        )}
      </article>

      {/* Shop Expense Breakdown */}
      <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
          Shop expense breakdown
        </h2>
        {bizMetrics.expenseCategories.length === 0 ? (
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No operating expenses recorded for {periodLabel.toLowerCase()}.
          </p>
        ) : (
          <div className="flex flex-col gap-gutter-md">
            {bizMetrics.expenseCategories.map((cat, idx) => (
              <div key={cat.name} className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                    {cat.name}
                  </span>
                  <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {formatRs(cat.total)}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-variant overflow-hidden">
                  <div
                    className={`h-full rounded-full ${CATEGORY_BAR_COLORS[idx % CATEGORY_BAR_COLORS.length]}`}
                    style={{ width: `${Math.max(5, cat.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </article>
    </div>
  );
};
