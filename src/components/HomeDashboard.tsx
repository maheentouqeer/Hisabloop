import React, { useMemo } from 'react';
import { MONTH_OPTIONS } from '../lib/dates.ts';
import { useApp } from '../context/AppContext.tsx';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';

export const HomeDashboard: React.FC = () => {
  const {
    state,
    activeWorkspace,
    setActiveView,
    setSelectedMonth,
    toggleGroceryPurchased,
    setAddTxInitialType,
    showToast,
  } = useApp();

  const activeMonthObj = MONTH_OPTIONS.find((m) => m.key === state.selectedMonth) || MONTH_OPTIONS[0];
  const firstName = state.user.name.split(' ')[0];

  const workspaceTransactions = useMemo(
    () => state.transactions.filter((t) => t.workspaceId === activeWorkspace.id),
    [state.transactions, activeWorkspace.id]
  );

  const monthTransactions = useMemo(
    () => workspaceTransactions.filter((t) => t.monthKey === state.selectedMonth),
    [workspaceTransactions, state.selectedMonth]
  );

  const summary = useMemo(() => {
    let income = 0;
    let expenses = 0;
    let expenseCount = 0;
    const incomeContributors = new Set<string>();

    for (const tx of monthTransactions) {
      if (tx.type === 'Income') {
        income += tx.amount;
        incomeContributors.add(tx.memberName);
      } else if (tx.type === 'Expense' || tx.type === 'Purchase') {
        expenses += tx.amount;
        expenseCount += 1;
      }
    }

    const budgetLimit = activeWorkspace.monthlyBudgetLimit || 0;
    const remainingBudget = budgetLimit - expenses;
    const usedPercent = budgetLimit > 0 ? Math.min(100, Math.round((expenses / budgetLimit) * 100)) : 0;
    const netSavings = income - expenses;
    const savingsPercent = income > 0 ? Math.round((netSavings / income) * 100) : 0;

    return {
      income,
      expenses,
      expenseCount,
      contributorCount: Math.max(incomeContributors.size, 1),
      budgetLimit,
      remainingBudget,
      usedPercent,
      netSavings,
      savingsPercent,
    };
  }, [monthTransactions, activeWorkspace.monthlyBudgetLimit]);

  const monthlySeries = useMemo(() => {
    const orderedMonths = [...MONTH_OPTIONS].reverse().map((m) => ({ key: m.key, label: m.shortLabel }));
    const rows = orderedMonths.map((m) => {
      let inc = 0;
      let exp = 0;
      for (const tx of workspaceTransactions) {
        if (tx.monthKey !== m.key) continue;
        if (tx.type === 'Income') inc += tx.amount;
        else if (tx.type === 'Expense' || tx.type === 'Purchase') exp += tx.amount;
      }
      return { ...m, income: inc, expenses: exp };
    });
    const maxVal = Math.max(1, ...rows.flatMap((r) => [r.income, r.expenses]));
    return rows.map((r) => ({
      ...r,
      incomeHeight: Math.max(8, Math.round((r.income / maxVal) * 100)),
      expenseHeight: Math.max(8, Math.round((r.expenses / maxVal) * 100)),
    }));
  }, [workspaceTransactions]);

  const topCategories = useMemo(() => {
    const totals = new Map<string, number>();
    for (const tx of monthTransactions) {
      if (tx.type !== 'Expense' && tx.type !== 'Purchase') continue;
      totals.set(tx.category, (totals.get(tx.category) || 0) + tx.amount);
    }
    const entries = Array.from(totals.entries())
      .map(([name, total]) => ({
        name,
        total,
        pct: summary.expenses > 0 ? Math.round((total / summary.expenses) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);
    return entries;
  }, [monthTransactions, summary.expenses]);

  const memberBreakdown = useMemo(() => {
    return activeWorkspace.members.map((member) => {
      let spent = 0;
      let income = 0;
      for (const tx of monthTransactions) {
        if (tx.memberName !== member.name) continue;
        if (tx.type === 'Income') income += tx.amount;
        else if (tx.type === 'Expense' || tx.type === 'Purchase') spent += tx.amount;
      }
      return { ...member, spent, income };
    });
  }, [activeWorkspace.members, monthTransactions]);

  const pendingGroceries = useMemo(
    () => state.groceryItems.filter((g) => g.workspaceId === activeWorkspace.id && !g.purchased),
    [state.groceryItems, activeWorkspace.id]
  );

  const pendingEstimated = useMemo(
    () => pendingGroceries.reduce((sum, g) => sum + g.estimatedPrice, 0),
    [pendingGroceries]
  );

  const recentTransactions = useMemo(() => monthTransactions.slice(0, 4), [monthTransactions]);

  const categoryBarColors = ['bg-light-primary dark:bg-dark-primary', 'bg-warning', 'bg-light-secondary dark:bg-dark-secondary'];

  return (
    <div className="px-page-margin-mobile pt-gutter-lg lg:p-0 flex flex-col gap-gutter-xl">
      {/* Mobile Greeting & Month Strip */}
      <section className="lg:hidden flex items-start justify-between gap-gutter-sm">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Assalam-o-Alaikum, {firstName}
          </h1>
          <div className="flex items-center gap-gutter-xs">
            <select
              aria-label="Select month"
              value={state.selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-transparent border-none p-0 pr-5 font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant focus:ring-0 cursor-pointer"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.key} value={m.key} className="text-light-on-surface bg-light-surface">
                  {m.label} · Home Mode
                </option>
              ))}
            </select>
          </div>
        </div>
        {activeWorkspace.isSample && (
          <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
            <span className="font-label text-label-sm">Sample data</span>
          </span>
        )}
      </section>

      {/* Mobile Hero Budget Card */}
      <article className="lg:hidden w-full bg-light-primary/90 backdrop-blur-md border border-light-on-primary/15 text-light-on-primary rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between gap-gutter-sm">
          <div>
            <p className="font-label text-label-md text-light-on-primary-container">
              Remaining household budget
            </p>
            <p className="font-headline text-display-lg-mobile text-light-on-primary tabular-nums mt-gutter-xs">
              {summary.budgetLimit > 0 ? formatRs(summary.remainingBudget) : 'No budget set'}
            </p>
          </div>
          {summary.budgetLimit > 0 ? (
            <span className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded-full bg-light-primary-container text-light-on-primary-container shrink-0">
              <span className="font-label text-label-md tabular-nums">{summary.usedPercent}% used</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setActiveView('budget')}
              className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded-full bg-light-primary-container text-light-on-primary-container shrink-0 font-label text-label-md"
            >
              Set budget
            </button>
          )}
        </header>

        <div className="w-full h-2 rounded-full bg-light-primary-container overflow-hidden">
          <div
            className="h-full rounded-full bg-light-inverse-primary transition-all duration-300"
            style={{ width: `${summary.usedPercent}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-gutter-sm pt-gutter-sm border-t border-light-primary-container">
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-primary-container">Income</span>
            <span className="font-title text-title-md text-light-on-primary tabular-nums">
              {formatRs(summary.income)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-primary-container">Expenses</span>
            <span className="font-title text-title-md text-light-on-primary tabular-nums">
              {formatRs(summary.expenses)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-label text-label-sm text-light-on-primary-container">Savings</span>
            <span className="font-title text-title-md text-light-on-primary tabular-nums">
              {formatRs(summary.netSavings)}
            </span>
          </div>
        </div>
      </article>

      {/* Desktop Top Financial Summary Row (4 equal-height cards) */}
      <section aria-label="Monthly summary" className="hidden lg:grid grid-cols-4 gap-gutter-lg items-stretch">
        <article className="h-full bg-light-primary/90 backdrop-blur-md border border-light-on-primary/15 text-light-on-primary rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-primary-container">Remaining budget</span>
            <Icon name="savings" className="text-[20px] text-light-on-primary-container" />
          </div>
          <div>
            {summary.budgetLimit > 0 ? (
              <>
                <p className="font-headline text-headline-lg text-light-on-primary tabular-nums">
                  {formatRs(summary.remainingBudget)}
                </p>
                <p className="font-label text-label-md text-light-on-primary-container mt-gutter-xs">
                  of {formatRs(summary.budgetLimit)} limit ({summary.usedPercent}% used)
                </p>
              </>
            ) : (
              <>
                <p className="font-headline text-headline-lg text-light-on-primary">No budget set</p>
                <button
                  type="button"
                  onClick={() => setActiveView('budget')}
                  className="font-label text-label-md text-light-on-primary-container mt-gutter-xs hover:underline"
                >
                  Set category budgets &rarr;
                </button>
              </>
            )}
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Monthly income
            </span>
            <Icon name="trending_up" className="text-[20px] text-success" />
          </div>
          <div>
            <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {formatRs(summary.income)}
            </p>
            <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container mt-gutter-xs">
              <span className="font-label text-label-sm">
                {summary.contributorCount} {summary.contributorCount === 1 ? 'contributor' : 'contributors'}
              </span>
            </span>
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Monthly expenses
            </span>
            <Icon name="trending_down" className="text-[20px] text-light-error dark:text-dark-error" />
          </div>
          <div>
            <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {formatRs(summary.expenses)}
            </p>
            <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-light-error-container text-light-on-error-container mt-gutter-xs">
              <span className="font-label text-label-sm">
                {summary.expenseCount} {summary.expenseCount === 1 ? 'transaction' : 'transactions'}
              </span>
            </span>
          </div>
        </article>

        <article className="h-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Net savings
            </span>
            <Icon name="account_balance" className="text-[20px] text-light-primary dark:text-dark-primary" />
          </div>
          <div>
            <p
              className={`font-headline text-headline-lg tabular-nums ${
                summary.netSavings >= 0 ? 'text-success' : 'text-light-error'
              }`}
            >
              {formatRs(summary.netSavings)}
            </p>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant mt-gutter-xs">
              {summary.savingsPercent}% of income saved
            </p>
          </div>
        </article>
      </section>

      {/* Quick Entry & Actions Row */}
      <section className="flex flex-col lg:grid lg:grid-cols-12 gap-gutter-lg lg:items-center">
        {/* Quick Actions Grid (Mobile first on mobile, right 7 cols on desktop) */}
        <div className="order-1 lg:order-2 lg:col-span-7 grid grid-cols-4 gap-gutter-sm">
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
            onClick={() => {
              setAddTxInitialType('Income');
              setActiveView('add-transaction');
            }}
            className="flex flex-col lg:flex-row items-center justify-center gap-gutter-xs min-h-[72px] lg:min-h-[56px] px-gutter-xs lg:px-gutter-sm py-gutter-sm rounded-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high transition-colors"
          >
            <Icon name="add_circle" className="text-[22px] lg:text-[18px] text-success shrink-0" />
            <span className="font-label text-label-sm lg:text-label-md text-light-on-surface dark:text-dark-on-surface text-center leading-tight">
              Add income
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('grocery')}
            className="flex flex-col lg:flex-row items-center justify-center gap-gutter-xs min-h-[72px] lg:min-h-[56px] px-gutter-xs lg:px-gutter-sm py-gutter-sm rounded-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high transition-colors"
          >
            <Icon name="shopping_basket" className="text-[22px] lg:text-[18px] text-light-primary dark:text-dark-primary shrink-0" />
            <span className="font-label text-label-sm lg:text-label-md text-light-on-surface dark:text-dark-on-surface text-center leading-tight">
              Add grocery
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('reports')}
            className="flex flex-col lg:flex-row items-center justify-center gap-gutter-xs min-h-[72px] lg:min-h-[56px] px-gutter-xs lg:px-gutter-sm py-gutter-sm rounded-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high transition-colors"
          >
            <Icon name="bar_chart" className="text-[22px] lg:text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0" />
            <span className="font-label text-label-sm lg:text-label-md text-light-on-surface dark:text-dark-on-surface text-center leading-tight">
              Reports
            </span>
          </button>
        </div>

        {/* AI Quick Entry Bar */}
        <button
          type="button"
          onClick={() => setActiveView('ai-assistant')}
          className="order-2 lg:order-1 lg:col-span-5 w-full text-left bg-light-secondary-container/50 dark:bg-dark-secondary-container/40 border border-light-outline-variant dark:border-dark-outline-variant rounded-md px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md hover:bg-light-secondary-container/80 dark:hover:bg-dark-secondary-container/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-gutter-md min-w-0">
            <Icon name="auto_awesome" className="text-[22px] text-light-primary dark:text-dark-primary shrink-0" />
            <div className="min-w-0">
              <p className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                <span className="lg:hidden">Type or speak an entry</span>
                <span className="hidden lg:inline">AI quick entry</span>
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                &ldquo;Kal 2500 ki grocery li&rdquo;
              </p>
            </div>
          </div>
          <span className="w-10 h-10 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
            <Icon name="mic" className="text-[20px]" />
          </span>
        </button>
      </section>

      {/* Main Two-Column Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        {/* Left 7 Columns on Desktop: Charts + Recent Transactions */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-xl order-2 lg:order-1">
          {/* Income vs Expenses & Category Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-stretch">
            <article className="h-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md">
              <header className="flex items-center justify-between">
                <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  Income vs. expenses
                </h2>
                <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Oct – Dec
                </span>
              </header>
              <div className="grid grid-cols-3 gap-gutter-md items-end pt-gutter-sm">
                {monthlySeries.map((bar) => (
                  <button
                    key={bar.key}
                    type="button"
                    onClick={() => setSelectedMonth(bar.key)}
                    className="flex flex-col items-center gap-gutter-xs group"
                    title={`${bar.label}: Income ${formatRs(bar.income)} · Expenses ${formatRs(bar.expenses)}`}
                  >
                    <div className="w-full flex items-end justify-center gap-1 h-28">
                      <div
                        className="w-5 rounded-t-sm bg-success transition-all duration-300"
                        style={{ height: `${bar.incomeHeight}%` }}
                      />
                      <div
                        className="w-5 rounded-t-sm bg-light-error/80 transition-all duration-300"
                        style={{ height: `${bar.expenseHeight}%` }}
                      />
                    </div>
                    <span
                      className={`font-label text-label-md ${
                        state.selectedMonth === bar.key
                          ? 'text-light-primary dark:text-dark-primary font-semibold'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      {bar.label}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-center gap-gutter-lg pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                <div className="flex items-center gap-gutter-xs">
                  <span className="w-3 h-3 rounded-sm bg-success" />
                  <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Income
                  </span>
                </div>
                <div className="flex items-center gap-gutter-xs">
                  <span className="w-3 h-3 rounded-sm bg-light-error/80" />
                  <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Expenses
                  </span>
                </div>
              </div>
            </article>

            <article className="h-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md">
              <header className="flex items-center justify-between">
                <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  Top categories
                </h2>
                <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {activeMonthObj.shortLabel}
                </span>
              </header>
              <div className="flex flex-col gap-gutter-md">
                {topCategories.length === 0 ? (
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    No expenses logged for {activeMonthObj.label} yet.
                  </p>
                ) : (
                  topCategories.map((cat, idx) => (
                    <div key={cat.name} className="flex flex-col gap-gutter-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                          {cat.name}
                        </span>
                        <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                          {formatRs(cat.total)}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container-high overflow-hidden">
                        <div
                          className={`h-full rounded-full ${categoryBarColors[idx % categoryBarColors.length]}`}
                          style={{ width: `${Math.max(6, cat.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveView('budget')}
                className="text-left font-label text-label-md text-light-primary dark:text-dark-primary hover:underline pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant"
              >
                Review category limits &rarr;
              </button>
            </article>
          </div>

          {/* Recent Transactions */}
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Recent transactions
              </h2>
              <button
                type="button"
                onClick={() => setActiveView('transactions')}
                className="font-label text-label-lg text-light-primary dark:text-dark-primary hover:underline"
              >
                View all
              </button>
            </header>

            {recentTransactions.length === 0 ? (
              <div className="p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No transactions in {activeMonthObj.label}.
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <table className="hidden md:table w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-light-surface-container-low dark:bg-dark-surface-container-high border-b border-light-outline-variant dark:border-dark-outline-variant">
                      <th className="px-gutter-lg py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Description
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Category
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Member
                      </th>
                      <th className="px-gutter-lg py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {recentTransactions.map((tx) => {
                      const isPositive = tx.type === 'Income' || tx.type === 'Sale';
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
                              {tx.dateLabel} · {tx.scope === 'Shared household' ? 'Shared' : 'Personal'}
                            </p>
                          </td>
                          <td className="px-gutter-md py-gutter-md font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {tx.category}
                          </td>
                          <td className="px-gutter-md py-gutter-md font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {tx.memberName.split(' ')[0]}
                          </td>
                          <td
                            className={`px-gutter-lg py-gutter-md text-right font-label text-label-lg tabular-nums ${
                              isPositive ? 'text-success' : 'text-light-error dark:text-dark-error'
                            }`}
                          >
                            {formatRs(isPositive ? tx.amount : -tx.amount, true)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* Mobile List */}
                <ul className="md:hidden divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {recentTransactions.map((tx) => {
                    const isPositive = tx.type === 'Income' || tx.type === 'Sale';
                    return (
                      <li
                        key={tx.id}
                        onClick={() => setActiveView('transactions')}
                        className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md cursor-pointer active:bg-light-surface-container-low"
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                            {tx.description}
                          </span>
                          <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                            {tx.category} · {tx.memberName.split(' ')[0]} · {tx.dateLabel}
                          </span>
                        </div>
                        <span
                          className={`font-label text-label-lg tabular-nums shrink-0 ${
                            isPositive ? 'text-success' : 'text-light-error dark:text-dark-error'
                          }`}
                        >
                          {formatRs(isPositive ? tx.amount : -tx.amount, true)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </article>
        </div>

        {/* Right 5 Columns on Desktop: Shared Grocery List + Household Members */}
        <div className="lg:col-span-5 flex flex-col gap-gutter-xl order-1 lg:order-2">
          {/* Shared Grocery List Card */}
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Shared grocery list
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {pendingGroceries.length} pending · Est. {formatRs(pendingEstimated)}
                </p>
              </div>
              <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-warning-container text-on-warning-container shrink-0">
                <span className="font-label text-label-md">
                  {pendingGroceries.length > 0 ? `${pendingGroceries.length} pending` : 'All bought'}
                </span>
              </span>
            </header>

            {pendingGroceries.length === 0 ? (
              <div className="py-gutter-md text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Everything on the shared list has been picked up!
              </div>
            ) : (
              <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {pendingGroceries.slice(0, 4).map((item) => (
                  <li key={item.id} className="py-gutter-sm flex items-center justify-between gap-gutter-sm">
                    <button
                      type="button"
                      onClick={() => toggleGroceryPurchased(item.id)}
                      className="flex items-center gap-gutter-sm text-left flex-1 min-w-0 group"
                    >
                      <Icon
                        name="check_box_outline_blank"
                        className="text-[20px] text-light-outline group-hover:text-light-primary dark:group-hover:text-dark-primary shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                          {item.name}
                        </p>
                        <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {item.quantity} {item.unit} · {item.addedBy}
                        </p>
                      </div>
                    </button>
                    <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface tabular-nums shrink-0">
                      {formatRs(item.estimatedPrice)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
              <button
                type="button"
                onClick={() => setActiveView('grocery')}
                className="inline-flex items-center justify-center min-h-[44px] px-gutter-md py-gutter-sm rounded text-light-primary dark:text-dark-primary hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
              >
                <span className="font-label text-label-lg">Manage list</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('shopping')}
                className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container"
              >
                <Icon name="shopping_cart" className="text-[18px]" />
                <span className="font-label text-label-lg">Shopping mode</span>
              </button>
            </footer>
          </article>

          {/* Household Member Contributions */}
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between">
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Household members
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (activeWorkspace.joinCode && navigator.clipboard) {
                    navigator.clipboard.writeText(activeWorkspace.joinCode).catch(() => {});
                    showToast(`Invite code ${activeWorkspace.joinCode} copied`);
                  }
                  setActiveView('household');
                }}
                className="font-label text-label-lg text-light-primary dark:text-dark-primary hover:underline"
              >
                Invite
              </button>
            </header>
            <div className="flex flex-col gap-gutter-sm">
              {memberBreakdown.map((member, idx) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-high"
                >
                  <div className="flex items-center gap-gutter-sm">
                    <span
                      className={`w-9 h-9 rounded-full flex items-center justify-center font-label text-label-md shrink-0 ${
                        idx === 0
                          ? 'bg-light-primary text-light-on-primary'
                          : idx === 1
                          ? 'bg-light-secondary-container text-light-on-secondary-container'
                          : 'bg-light-surface-container-high dark:bg-dark-surface-variant text-light-on-surface dark:text-dark-on-surface'
                      }`}
                    >
                      {member.initials}
                    </span>
                    <div>
                      <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                        {member.name}
                      </p>
                      <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Spent {formatRs(member.spent)}
                      </p>
                    </div>
                  </div>
                  {member.income > 0 ? (
                    <span className="font-label text-label-lg text-success tabular-nums">
                      +{formatRs(member.income)}
                    </span>
                  ) : (
                    <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {member.role}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </article>
        </div>
      </div>
    </div>
  );
};
