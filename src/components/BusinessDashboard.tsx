import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';
import { addDaysISO, shortDayLabel, todayISO, weekdayLabel } from '../lib/dates.ts';
import { profitText, useBusinessSummary } from '../lib/useBusinessSummary.ts';

export const BusinessDashboard: React.FC = () => {
  const TODAY_ISO = todayISO();
  const {
    state,
    activeWorkspace,
    setActiveView,
    setAddTxInitialType,
  } = useApp();

  // Today's real profit and low-stock list, calculated by the backend.
  const todaySummary = useBusinessSummary(TODAY_ISO, TODAY_ISO);
  const todayProfit = profitText(todaySummary, formatRs);
  const profitNote =
    todaySummary && todaySummary.grossProfit === null
      ? 'A sale today has no product cost'
      : 'Sales minus cost of goods sold';
  const lowStock = todaySummary?.lowStock ?? [];

  const businessTransactions = useMemo(
    () => state.transactions.filter((t) => t.workspaceId === activeWorkspace.id),
    [state.transactions, activeWorkspace.id]
  );

  const todayStats = useMemo(() => {
    const todayTx = businessTransactions.filter((t) => t.dateISO === TODAY_ISO);
    let totalSales = 0;
    let cashSales = 0;
    let nonCashSales = 0;
    let salesCount = 0;
    let totalExpenses = 0;
    let cashExpenses = 0;
    let totalPurchases = 0;
    let cashPurchases = 0;

    for (const tx of todayTx) {
      if (tx.type === 'Sale') {
        totalSales += tx.amount;
        salesCount += 1;
        if (tx.paymentMethod === 'Cash') cashSales += tx.amount;
        else nonCashSales += tx.amount;
      } else if (tx.type === 'Expense') {
        totalExpenses += tx.amount;
        if (tx.paymentMethod === 'Cash') cashExpenses += tx.amount;
      } else if (tx.type === 'Purchase') {
        totalPurchases += tx.amount;
        if (tx.paymentMethod === 'Cash') cashPurchases += tx.amount;
      }
    }

    const openingCash = activeWorkspace.openingCash;
    const expectedClosingCash = openingCash + cashSales - cashExpenses - cashPurchases;

    return {
      totalSales,
      cashSales,
      nonCashSales,
      salesCount,
      totalExpenses,
      totalPurchases,
      expectedClosingCash,
    };
  }, [businessTransactions, activeWorkspace.openingCash]);

  const sevenDayTrend = useMemo(() => {
    const days = [6, 5, 4, 3, 2, 1, 0].map((back) => {
      const iso = addDaysISO(TODAY_ISO, -back);
      const label = back === 0 ? 'Today' : weekdayLabel(iso);
      return { iso, label, short: label[0] };
    });
    const items = days.map((d) => {
      const amount = businessTransactions
        .filter((t) => t.dateISO === d.iso && t.type === 'Sale')
        .reduce((s, t) => s + t.amount, 0);
      return { ...d, amount };
    });
    const maxVal = Math.max(1, ...items.map((i) => i.amount));
    const avg = Math.round(items.reduce((s, i) => s + i.amount, 0) / items.length);
    return {
      avg,
      bars: items.map((i) => ({
        ...i,
        heightPct: Math.max(10, Math.round((i.amount / maxVal) * 100)),
      })),
    };
  }, [businessTransactions, TODAY_ISO]);

  const todayClosing = useMemo(
    () =>
      state.closingRecords.find(
        (r) => r.workspaceId === activeWorkspace.id && r.dateISO === TODAY_ISO
      ),
    [state.closingRecords, activeWorkspace.id]
  );

  const recentRecords = useMemo(() => businessTransactions.slice(0, 5), [businessTransactions]);

  return (
    <div className="px-page-margin-mobile pt-gutter-lg lg:p-0 flex flex-col gap-gutter-xl">
      {/* Mobile Header */}
      <section className="lg:hidden flex items-start justify-between gap-gutter-sm">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            {activeWorkspace.name}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Today, {shortDayLabel(TODAY_ISO)} · Business Mode
          </p>
        </div>
        {activeWorkspace.isSample && (
          <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
            <span className="font-label text-label-sm">Sample data</span>
          </span>
        )}
      </section>

      {/* Mobile Today's Sales Hero Card */}
      <article className="lg:hidden w-full bg-light-primary/90 backdrop-blur-md border border-light-on-primary/15 text-light-on-primary rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <header className="flex items-start justify-between gap-gutter-sm">
          <div>
            <p className="font-label text-label-md text-light-on-primary-container">
              Today&apos;s sales (Revenue)
            </p>
            <p className="font-headline text-display-lg-mobile text-light-on-primary tabular-nums mt-gutter-xs">
              {formatRs(todayStats.totalSales)}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded-full bg-light-primary-container text-light-on-primary-container shrink-0">
            <span className="font-label text-label-md tabular-nums">{todayStats.salesCount} {todayStats.salesCount === 1 ? 'entry' : 'entries'}</span>
          </span>
        </header>

        <div className="grid grid-cols-3 gap-gutter-sm pt-gutter-sm border-t border-light-primary-container">
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-primary-container">Cash drawer</span>
            <span className="font-title text-title-md text-light-on-primary tabular-nums">
              {formatRs(todayStats.expectedClosingCash, todayStats.expectedClosingCash < 0)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-primary-container">Expenses</span>
            <span className="font-title text-title-md text-light-on-primary tabular-nums">
              {formatRs(todayStats.totalExpenses)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-primary-container">Stock bought</span>
            <span className="font-title text-title-md text-light-on-primary tabular-nums">
              {formatRs(todayStats.totalPurchases)}
            </span>
          </div>
        </div>
      </article>

      {/* Mobile Estimated Gross Profit Notice */}
      <article className="lg:hidden bg-success-container/40 dark:bg-success-container/15 border border-success/30 rounded-md p-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <Icon name="insights" className="text-[22px] text-success shrink-0" />
          <div className="min-w-0">
            <p className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
              Gross profit today
            </p>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {profitNote}
            </p>
          </div>
        </div>
        <span className="font-title text-title-lg text-success tabular-nums shrink-0">
          {todayProfit}
        </span>
      </article>

      {/* Desktop 5 Key Metrics */}
      <section aria-label="Today's business summary" className="hidden lg:grid grid-cols-5 gap-gutter-md items-stretch">
        <article className="h-full bg-light-primary/90 backdrop-blur-md border border-light-on-primary/15 text-light-on-primary rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-primary-container">Today&apos;s sales</span>
            <Icon name="point_of_sale" className="text-[20px] text-light-on-primary-container" />
          </div>
          <div>
            <p className="font-headline text-headline-md text-light-on-primary tabular-nums">
              {formatRs(todayStats.totalSales)}
            </p>
            <p className="font-label text-label-sm text-light-on-primary-container mt-gutter-xs">
              Revenue · {todayStats.salesCount} {todayStats.salesCount === 1 ? 'entry' : 'entries'}
            </p>
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Cash drawer
            </span>
            <Icon name="payments" className="text-[20px] text-light-primary dark:text-dark-primary" />
          </div>
          <div>
            <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {formatRs(todayStats.expectedClosingCash, todayStats.expectedClosingCash < 0)}
            </p>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-gutter-xs">
              Expected drawer cash
            </p>
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Today&apos;s expenses
            </span>
            <Icon name="trending_down" className="text-[20px] text-light-error dark:text-dark-error" />
          </div>
          <div>
            <p className="font-headline text-headline-md text-light-error dark:text-dark-error tabular-nums">
              {formatRs(todayStats.totalExpenses)}
            </p>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-gutter-xs">
              Utilities &amp; shop ops
            </p>
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Stock purchases
            </span>
            <Icon name="inventory_2" className="text-[20px] text-warning" />
          </div>
          <div>
            <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {formatRs(todayStats.totalPurchases)}
            </p>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-gutter-xs">
              Wholesale restock
            </p>
          </div>
        </article>

        <article className="h-full bg-success-container/35 dark:bg-success-container/15 border border-success/30 rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-on-success-container dark:text-success">
              Gross profit today
            </span>
            <Icon name="insights" className="text-[20px] text-success" />
          </div>
          <div>
            <p className="font-headline text-headline-md text-success tabular-nums">
              {todayProfit}
            </p>
            <p className="font-label text-label-sm text-on-success-container dark:text-dark-on-surface-variant mt-gutter-xs">
              {profitNote}
            </p>
          </div>
        </article>
      </section>

      {/* Quick Actions & AI Entry Row */}
      <section className="flex flex-col lg:grid lg:grid-cols-12 gap-gutter-lg lg:items-center">
        <div className="order-1 lg:order-2 lg:col-span-7 grid grid-cols-4 gap-gutter-sm">
          <button
            type="button"
            onClick={() => setActiveView('record-sale')}
            className="flex flex-col lg:flex-row items-center justify-center gap-gutter-xs min-h-[72px] lg:min-h-[56px] px-gutter-xs lg:px-gutter-sm py-gutter-sm rounded-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high transition-colors"
          >
            <Icon name="point_of_sale" className="text-[22px] lg:text-[18px] text-success shrink-0" />
            <span className="font-label text-label-sm lg:text-label-md text-light-on-surface dark:text-dark-on-surface text-center leading-tight">
              Record sale
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAddTxInitialType('Expense');
              setActiveView('add-transaction');
            }}
            className="flex flex-col lg:flex-row items-center justify-center gap-gutter-xs min-h-[72px] lg:min-h-[56px] px-gutter-xs lg:px-gutter-sm py-gutter-sm rounded-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high transition-colors"
          >
            <Icon name="remove_circle" className="text-[22px] lg:text-[18px] text-light-error dark:text-dark-error shrink-0" />
            <span className="font-label text-label-sm lg:text-label-md text-light-on-surface dark:text-dark-on-surface text-center leading-tight">
              Add expense
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('record-purchase')}
            className="flex flex-col lg:flex-row items-center justify-center gap-gutter-xs min-h-[72px] lg:min-h-[56px] px-gutter-xs lg:px-gutter-sm py-gutter-sm rounded-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high transition-colors"
          >
            <Icon name="inventory_2" className="text-[22px] lg:text-[18px] text-warning shrink-0" />
            <span className="font-label text-label-sm lg:text-label-md text-light-on-surface dark:text-dark-on-surface text-center leading-tight">
              Add purchase
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('daily-closing')}
            className="flex flex-col lg:flex-row items-center justify-center gap-gutter-xs min-h-[72px] lg:min-h-[56px] px-gutter-xs lg:px-gutter-sm py-gutter-sm rounded-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high transition-colors"
          >
            <Icon name="lock_clock" className="text-[22px] lg:text-[18px] text-light-primary dark:text-dark-primary shrink-0" />
            <span className="font-label text-label-sm lg:text-label-md text-light-on-surface dark:text-dark-on-surface text-center leading-tight">
              Daily closing
            </span>
          </button>
        </div>

        {/* AI Shop Entry */}
        <button
          type="button"
          onClick={() => setActiveView('ai-assistant')}
          className="order-2 lg:order-1 lg:col-span-5 w-full text-left bg-light-secondary-container/50 dark:bg-dark-secondary-container/40 border border-light-outline-variant dark:border-dark-outline-variant rounded-md px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md hover:bg-light-secondary-container/80 dark:hover:bg-dark-secondary-container/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-gutter-md min-w-0">
            <Icon name="auto_awesome" className="text-[22px] text-light-primary dark:text-dark-primary shrink-0" />
            <div className="min-w-0">
              <p className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                AI shop entry
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                &ldquo;2 kg cheeni 180 per kg becha&rdquo;
              </p>
            </div>
          </div>
          <span className="w-10 h-10 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
            <Icon name="mic" className="text-[20px]" />
          </span>
        </button>
      </section>

      {/* Low stock warning (from the backend's reorder levels) */}
      {lowStock.length > 0 && (
        <button
          type="button"
          onClick={() => setActiveView('products')}
          className="w-full text-left bg-warning-container/40 border border-warning/40 rounded-md p-gutter-md flex items-center justify-between gap-gutter-md hover:bg-warning-container/60"
        >
          <div className="flex items-center gap-gutter-sm min-w-0">
            <Icon name="inventory_2" className="text-[22px] text-warning shrink-0" />
            <div className="min-w-0">
              <p className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                {lowStock.length} {lowStock.length === 1 ? 'product is' : 'products are'} low or out of stock
              </p>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {lowStock
                  .slice(0, 4)
                  .map((p) => `${p.name} (${Number(p.currentQty.toFixed(2))} ${p.unit})`)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <Icon name="arrow_forward" className="text-[20px] text-light-on-surface-variant shrink-0" />
        </button>
      )}

      {/* Two-Column Workspace: Trend + Closing on Left, Recent Records on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        <div className="lg:col-span-5 flex flex-col gap-gutter-xl">
          {/* 7-day sales trend */}
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between">
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                7-day sales trend
              </h2>
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Avg {formatRs(sevenDayTrend.avg)}/day
              </span>
            </header>
            <div className="grid grid-cols-7 gap-gutter-xs sm:gap-gutter-sm items-end h-36 pt-gutter-sm">
              {sevenDayTrend.bars.map((bar) => {
                const isToday = bar.iso === TODAY_ISO;
                return (
                  <div
                    key={bar.iso}
                    className="flex flex-col items-center gap-1 h-full justify-end"
                    title={`${bar.label}: ${formatRs(bar.amount)}`}
                  >
                    <div
                      className={`w-5 sm:w-6 rounded-t-sm transition-all duration-300 ${
                        isToday
                          ? 'bg-light-primary dark:bg-dark-primary'
                          : 'bg-light-secondary-container dark:bg-dark-secondary-container'
                      }`}
                      style={{ height: `${bar.heightPct}%` }}
                    />
                    <span
                      className={`font-label text-label-sm ${
                        isToday
                          ? 'text-light-primary dark:text-dark-primary font-semibold'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      <span className="sm:hidden">{bar.short}</span>
                      <span className="hidden sm:inline">{bar.label}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </article>

          {/* Daily Closing Summary Card */}
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Daily closing
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {todayClosing
                    ? `Closed at ${todayClosing.closedAt}`
                    : 'Expected cash drawer estimate'}
                </p>
              </div>
              <span
                className={`px-gutter-sm py-gutter-xs rounded-full font-label text-label-md ${
                  todayClosing
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-warning-container text-on-warning-container'
                }`}
              >
                {todayClosing ? 'Closed' : 'Pending'}
              </span>
            </header>
            <div className="flex items-center justify-between p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-high">
              <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {todayClosing ? 'Actual counted cash' : 'Expected closing cash'}
              </span>
              <span className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatRs(todayClosing ? todayClosing.actualClosingCash : todayStats.expectedClosingCash)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('daily-closing')}
              className="w-full inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
            >
              <Icon name="lock_clock" className="text-[18px]" />
              <span className="font-label text-label-lg">
                {todayClosing ? 'Review daily closing' : 'Start daily closing'}
              </span>
            </button>
          </article>
        </div>

        {/* Right 7 Columns: Recent Shop Records */}
        <div className="lg:col-span-7">
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Recent shop records
              </h2>
              <button
                type="button"
                onClick={() => setActiveView('transactions')}
                className="font-label text-label-lg text-light-primary dark:text-dark-primary hover:underline"
              >
                View all
              </button>
            </header>

            <table className="hidden md:table w-full text-left border-collapse">
              <thead>
                <tr className="bg-light-surface-container-low dark:bg-dark-surface-container-high border-b border-light-outline-variant dark:border-dark-outline-variant">
                  <th className="px-gutter-lg py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Description
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Type
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Method
                  </th>
                  <th className="px-gutter-lg py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {recentRecords.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-gutter-lg py-gutter-xl text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      No shop records yet. Record your first sale, purchase, or expense.
                    </td>
                  </tr>
                ) : recentRecords.map((tx) => {
                  const isSale = tx.type === 'Sale' || tx.type === 'Income';
                  const badgeClass =
                    tx.type === 'Sale'
                      ? 'bg-success-container text-on-success-container'
                      : tx.type === 'Purchase'
                      ? 'bg-warning-container text-on-warning-container'
                      : 'bg-light-error-container text-light-on-error-container';
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => setActiveView('transactions')}
                      className="hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container-high/50 cursor-pointer"
                    >
                      <td className="px-gutter-lg py-gutter-md">
                        <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                          {tx.description}
                        </p>
                        <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {tx.dateLabel}
                        </p>
                      </td>
                      <td className="px-gutter-md py-gutter-md">
                        <span className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${badgeClass}`}>
                          {tx.type}
                        </span>
                      </td>
                      <td className="px-gutter-md py-gutter-md font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {tx.paymentMethod}
                      </td>
                      <td
                        className={`px-gutter-lg py-gutter-md text-right font-label text-label-lg tabular-nums ${
                          isSale ? 'text-success' : 'text-light-error dark:text-dark-error'
                        }`}
                      >
                        {formatRs(isSale ? tx.amount : -tx.amount, true)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Mobile List */}
            <ul className="md:hidden divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {recentRecords.length === 0 ? (
                <li className="px-gutter-lg py-gutter-xl text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No shop records yet. Record your first sale, purchase, or expense.
                </li>
              ) : recentRecords.map((tx) => {
                const isSale = tx.type === 'Sale' || tx.type === 'Income';
                const badgeClass =
                  tx.type === 'Sale'
                    ? 'bg-success-container text-on-success-container'
                    : tx.type === 'Purchase'
                    ? 'bg-warning-container text-on-warning-container'
                    : 'bg-light-error-container text-light-on-error-container';
                return (
                  <li
                    key={tx.id}
                    onClick={() => setActiveView('transactions')}
                    className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md cursor-pointer"
                  >
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-gutter-xs flex-wrap">
                        <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                          {tx.description}
                        </span>
                        <span className={`px-gutter-xs py-0.5 rounded font-label text-label-sm ${badgeClass}`}>
                          {tx.type}
                        </span>
                      </div>
                      <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {tx.paymentMethod} · {tx.dateLabel}
                      </span>
                    </div>
                    <span
                      className={`font-label text-label-lg tabular-nums shrink-0 ${
                        isSale ? 'text-success' : 'text-light-error dark:text-dark-error'
                      }`}
                    >
                      {formatRs(isSale ? tx.amount : -tx.amount, true)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </article>
        </div>
      </div>
    </div>
  );
};
