import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';
import { selectOnFocus } from '../lib/selectOnFocus.ts';
import { shortDayLabel, todayISO } from '../lib/dates.ts';

export const DailyClosingView: React.FC = () => {
  const { state, activeWorkspace, setActiveView, completeDailyClosing, showToast } = useApp();
  const TODAY_ISO = todayISO();

  const cashSummary = useMemo(() => {
    const todayTx = state.transactions.filter(
      (t) => t.workspaceId === activeWorkspace.id && t.dateISO === TODAY_ISO
    );
    let cashSales = 0;
    let cashExpenses = 0;
    let cashPurchases = 0;
    let nonCashExcluded = 0;

    for (const tx of todayTx) {
      if (tx.type === 'Sale') {
        if (tx.paymentMethod === 'Cash') cashSales += tx.amount;
        else nonCashExcluded += tx.amount;
      } else if (tx.type === 'Expense' && tx.paymentMethod === 'Cash') {
        cashExpenses += tx.amount;
      } else if (tx.type === 'Purchase' && tx.paymentMethod === 'Cash') {
        cashPurchases += tx.amount;
      }
    }

    const openingCash = activeWorkspace.openingCash;
    const expectedClosingCash = openingCash + cashSales - cashExpenses - cashPurchases;

    return {
      openingCash,
      cashSales,
      cashExpenses,
      cashPurchases,
      nonCashExcluded,
      expectedClosingCash,
    };
  }, [state.transactions, activeWorkspace.id, activeWorkspace.openingCash, TODAY_ISO]);

  const existingTodayClosing = useMemo(
    () =>
      state.closingRecords.find(
        (r) => r.workspaceId === activeWorkspace.id && r.dateISO === TODAY_ISO
      ),
    [state.closingRecords, activeWorkspace.id]
  );

  const pastClosings = useMemo(
    () =>
      state.closingRecords.filter(
        (r) => r.workspaceId === activeWorkspace.id && r.dateISO !== TODAY_ISO
      ),
    [state.closingRecords, activeWorkspace.id]
  );

  // Empty until the shopkeeper counts the drawer (or today's saved count).
  const [actualCashInput, setActualCashInput] = useState(
    existingTodayClosing ? String(existingTodayClosing.actualClosingCash) : ''
  );
  const hasCount = actualCashInput.trim() !== '';

  const actualCash = Math.max(0, Number(actualCashInput) || 0);
  const difference = actualCash - cashSummary.expectedClosingCash;

  const diffLabel =
    difference === 0
      ? 'Balanced (Rs. 0)'
      : difference < 0
      ? `-Rs. ${Math.abs(difference).toLocaleString('en-US')} short`
      : `+Rs. ${difference.toLocaleString('en-US')} over`;

  const handleCompleteClosing = () => {
    if (!hasCount) {
      showToast('Count the cash in the drawer and enter the amount first', 'error');
      return;
    }
    const nowTime = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
    completeDailyClosing({
      workspaceId: activeWorkspace.id,
      dateISO: TODAY_ISO,
      dateLabel: `Today, ${shortDayLabel(TODAY_ISO)}`,
      openingCash: cashSummary.openingCash,
      cashSales: cashSummary.cashSales,
      cashExpenses: cashSummary.cashExpenses,
      cashPurchases: cashSummary.cashPurchases,
      nonCashExcluded: cashSummary.nonCashExcluded,
      expectedClosingCash: cashSummary.expectedClosingCash,
      actualClosingCash: actualCash,
      difference,
      closedAt: nowTime,
      status: 'Closed',
    });
  };

  return (
    <div className="w-full max-w-[520px] mx-auto flex flex-col pb-12">
      {/* Task Flow Header */}
      <header className="sticky top-0 lg:static z-30 bg-light-surface-container-lowest/85 dark:bg-dark-surface-container/85 backdrop-blur-md border-b lg:border lg:rounded-md border-light-outline-variant/60 dark:border-dark-outline-variant px-page-margin-mobile lg:px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            aria-label="Back to business dashboard"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low/70 dark:bg-dark-surface-container-high border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container"
          >
            <Icon name="arrow_back" className="text-[22px]" />
          </button>
          <div>
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Daily closing
            </h1>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {shortDayLabel(TODAY_ISO)} · {activeWorkspace.shortName}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full ${
            existingTodayClosing
              ? 'bg-success-container text-on-success-container'
              : 'bg-warning-container text-on-warning-container'
          }`}
        >
          <span className="font-label text-label-md">
            {existingTodayClosing ? 'Closed' : 'Open'}
          </span>
        </span>
      </header>

      {/* Main Content */}
      <div className="px-page-margin-mobile lg:px-0 pt-gutter-lg flex flex-col gap-gutter-lg">
        {/* Estimate Notice */}
        <div className="px-gutter-md py-gutter-sm rounded-md bg-light-surface-container-low/70 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant flex items-center gap-gutter-sm">
          <Icon name="info" className="text-[20px] text-light-primary dark:text-dark-primary shrink-0" />
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Calculations below are estimates based on your recorded cash entries.
          </p>
        </div>

        {/* Recorded Cash Flow Breakdown */}
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            Cash drawer summary
          </h2>

          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Opening cash
              </span>
              <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatRs(cashSummary.openingCash, cashSummary.openingCash < 0)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Recorded cash sales
              </span>
              <span className="font-label text-label-lg text-success tabular-nums">
                +{formatRs(cashSummary.cashSales)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Recorded cash expenses
              </span>
              <span className="font-label text-label-lg text-light-error dark:text-dark-error tabular-nums">
                -{formatRs(cashSummary.cashExpenses)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Cash stock purchases
              </span>
              <span className="font-label text-label-lg text-light-error dark:text-dark-error tabular-nums">
                -{formatRs(cashSummary.cashPurchases)}
              </span>
            </div>
          </div>

          <div className="pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
            <div>
              <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Expected closing cash
              </p>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {formatRs(cashSummary.nonCashExcluded)} non-cash sales not counted
              </p>
            </div>
            <span className="font-headline text-headline-md text-light-primary dark:text-dark-primary tabular-nums">
              {formatRs(cashSummary.expectedClosingCash, cashSummary.expectedClosingCash < 0)}
            </span>
          </div>
        </article>

        {/* Actual Closing Cash Input */}
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Actual closing cash counted (Rs.)
            </span>
            <input
              type="number"
              onFocus={selectOnFocus}
              inputMode="numeric"
              min={0}
              value={actualCashInput}
              onChange={(e) => setActualCashInput(e.target.value)}
              placeholder="Count the drawer and enter the total"
              className="min-h-[52px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </label>

          {/* Difference / Discrepancy Row */}
          {hasCount && (
          <div
            className={`p-gutter-md rounded border flex items-center justify-between ${
              difference === 0
                ? 'bg-success-container/60 border-success/30 text-on-success-container'
                : 'bg-warning-container/60 border-warning/30 text-on-warning-container'
            }`}
          >
            <div className="flex items-center gap-gutter-xs">
              <Icon name="balance" className="text-[20px]" />
              <span className="font-label text-label-lg">Difference</span>
            </div>
            <span className="font-title text-title-md tabular-nums">{diffLabel}</span>
          </div>
          )}
        </article>

        {/* Confirm Closing CTA */}
        <button
          type="button"
          onClick={handleCompleteClosing}
          className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-xl py-gutter-md rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
        >
          <Icon name={existingTodayClosing ? 'check_circle' : 'lock'} className="text-[20px]" />
          <span className="font-label text-label-lg">
            {existingTodayClosing ? 'Update daily closing' : 'Complete daily closing'}
          </span>
        </button>

        {/* Past Closing History */}
        {pastClosings.length > 0 && (
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
            <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              Recent closings
            </h3>
            {pastClosings.map((rec) => (
              <div
                key={rec.id}
                className="flex items-center justify-between p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-high"
              >
                <div>
                  <p className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    {rec.dateLabel}
                  </p>
                  <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Closed {rec.closedAt} · Diff: {formatRs(rec.difference, true)}
                  </p>
                </div>
                <span className="font-title text-title-md text-success tabular-nums">
                  {formatRs(rec.actualClosingCash)}
                </span>
              </div>
            ))}
          </article>
        )}
      </div>
    </div>
  );
};
