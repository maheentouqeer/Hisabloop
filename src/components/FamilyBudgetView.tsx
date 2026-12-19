import React, { useEffect, useMemo, useState } from 'react';
import { MONTH_OPTIONS } from '../lib/dates.ts';
import { useApp } from '../context/AppContext.tsx';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';
import { selectOnFocus } from '../lib/selectOnFocus.ts';

// Every home expense category from the backend, so each can get a budget.
// Unset categories show 0; real limits come from the budgets table.
const DEFAULT_CATEGORY_LIMITS: Record<string, number> = {
  Groceries: 0,
  Utilities: 0,
  Fuel: 0,
  Rent: 0,
  Education: 0,
  Transport: 0,
  Health: 0,
  Other: 0,
};

function getCategoryMeta(category: string): { icon: string; displayName: string } {
  const lower = category.toLowerCase();
  if (lower.includes('util') || lower.includes('electric')) {
    return { icon: 'bolt', displayName: category };
  }
  if (lower.includes('grocer')) {
    return { icon: 'shopping_basket', displayName: category };
  }
  if (lower.includes('educ')) {
    return { icon: 'school', displayName: category };
  }
  if (lower.includes('trans')) {
    return { icon: 'directions_car', displayName: category };
  }
  if (lower.includes('health')) {
    return { icon: 'medication', displayName: category };
  }
  return { icon: 'water_drop', displayName: category };
}

export const FamilyBudgetView: React.FC = () => {
  const {
    state,
    activeWorkspace,
    updateCategoryLimits,
    setActiveView,
    setAddTxInitialType,
  } = useApp();

  const mergedCategoryLimits = useMemo(
    () => ({
      ...DEFAULT_CATEGORY_LIMITS,
      ...(activeWorkspace.categoryLimits || {}),
    }),
    [activeWorkspace.categoryLimits]
  );

  const [isEditing, setIsEditing] = useState(false);
  const [catInputs, setCatInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(mergedCategoryLimits).map(([k, v]) => [k, String(v)]))
  );

  useEffect(() => {
    setCatInputs(
      Object.fromEntries(Object.entries(mergedCategoryLimits).map(([k, v]) => [k, String(v)]))
    );
  }, [activeWorkspace.id, mergedCategoryLimits]);

  // The monthly budget is the sum of the category budgets (how the backend stores it).
  const categoryTotal = Object.values(catInputs).reduce((sum, v) => sum + Math.max(0, Number(v) || 0), 0);

  const activeMonthObj = MONTH_OPTIONS.find((m) => m.key === state.selectedMonth) || MONTH_OPTIONS[0];

  const stats = useMemo(() => {
    const monthTx = state.transactions.filter(
      (t) => t.workspaceId === activeWorkspace.id && t.monthKey === state.selectedMonth
    );
    let spent = 0;
    let income = 0;
    const byCategory = new Map<string, number>();

    for (const tx of monthTx) {
      if (tx.type === 'Income') {
        income += tx.amount;
      } else if (tx.type === 'Expense' || tx.type === 'Purchase') {
        spent += tx.amount;
        byCategory.set(tx.category, (byCategory.get(tx.category) || 0) + tx.amount);
      }
    }

    const limit = activeWorkspace.monthlyBudgetLimit || 0;
    const remaining = limit - spent;
    const pctUsed = limit > 0 ? Math.round((spent / limit) * 100) : 0;

    const allCategoryNames = Array.from(
      new Set([...Object.keys(mergedCategoryLimits), ...Array.from(byCategory.keys())])
    );

    const categoryRows = allCategoryNames
      .map((name) => {
        const amount = byCategory.get(name) || 0;
        const catLimit = mergedCategoryLimits[name] ?? 0;
        const pct = catLimit > 0 ? Math.min(100, Math.round((amount / catLimit) * 100)) : 0;
        const isOver = catLimit > 0 && amount > catLimit;
        const isNear = !isOver && catLimit > 0 && amount / catLimit >= 0.8;
        return {
          name,
          amount,
          limit: catLimit,
          pct,
          isOver,
          isNear,
          overBy: Math.max(0, amount - catLimit),
          left: Math.max(0, catLimit - amount),
        };
      })
      .filter((row) => row.amount > 0 || row.limit > 0)
      .sort((a, b) => {
        if (a.isOver !== b.isOver) return a.isOver ? -1 : 1;
        if (a.isNear !== b.isNear) return a.isNear ? -1 : 1;
        return b.amount - a.amount;
      });

    return { spent, income, limit, remaining, pctUsed, categoryRows };
  }, [state.transactions, activeWorkspace.id, activeWorkspace.monthlyBudgetLimit, state.selectedMonth, mergedCategoryLimits]);

  const handleSaveAllLimits = (e: React.FormEvent) => {
    e.preventDefault();
    const nextCategoryLimits: Record<string, number> = {};
    for (const [key, val] of Object.entries(catInputs)) {
      nextCategoryLimits[key] = Math.max(0, Number(val) || 0);
    }
    updateCategoryLimits(nextCategoryLimits);
    setIsEditing(false);
  };

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Contextual Mobile Header (Shell Parity with Stitch FamilyBudgetMobile) */}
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
              Family budget
            </h1>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
              {activeMonthObj.label} · {activeWorkspace.shortName}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsEditing((prev) => !prev)}
          className="inline-flex items-center gap-1 min-h-[40px] px-gutter-md rounded bg-light-secondary-container text-light-on-secondary-container font-label text-label-md shrink-0"
        >
          <Icon name={isEditing ? 'close' : 'tune'} className="text-[16px]" />
          <span>{isEditing ? 'Close' : 'Edit'}</span>
        </button>
      </header>

      <div className="px-page-margin-mobile lg:p-0 flex flex-col gap-gutter-xl">
        {/* Mobile inline editor when Edit is active */}
        {isEditing && (
          <article className="lg:hidden bg-light-surface-container-lowest/90 dark:bg-dark-surface-container/90 backdrop-blur-md border border-light-primary/40 rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <div>
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Edit household &amp; category limits
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Adjust monthly targets for {activeWorkspace.shortName}.
              </p>
            </div>
            <form onSubmit={handleSaveAllLimits} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Monthly household budget (PKR) · total of categories
                </span>
                <input
                  type="number"
                  onFocus={selectOnFocus}
                  inputMode="numeric"
                  min={0}
                  value={categoryTotal}
                  readOnly
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-gutter-sm">
                {Object.keys(catInputs).map((cat) => (
                  <label key={cat} className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {cat}
                    </span>
                    <input
                      type="number"
                      onFocus={selectOnFocus}
                      inputMode="numeric"
                      min={0}
                      value={catInputs[cat]}
                      onChange={(e) => setCatInputs((prev) => ({ ...prev, [cat]: e.target.value }))}
                      className="min-h-[40px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-sm font-label text-label-md text-light-on-surface dark:text-dark-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                    />
                  </label>
                ))}
              </div>

              <button
                type="submit"
                className="min-h-[44px] w-full rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors"
              >
                Save budget limits
              </button>
            </form>
          </article>
        )}

        {/* Main Responsive Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          {/* Left Column: Hero Summary + Category Limits */}
          <div className="lg:col-span-7 flex flex-col gap-gutter-xl">
            {/* Monthly Household Budget Summary */}
            <article className="bg-light-primary/90 backdrop-blur-md border border-light-on-primary/15 text-light-on-primary rounded-md p-gutter-lg lg:p-gutter-xl shadow-sm flex flex-col gap-gutter-md">
              <div className="flex items-start justify-between gap-gutter-md">
                <div>
                  <p className="font-label text-label-md text-light-on-primary-container">
                    Monthly household budget
                  </p>
                  <p className="font-headline text-display-lg-mobile lg:text-display-lg text-light-on-primary tabular-nums mt-gutter-xs">
                    {formatRs(stats.limit)}
                  </p>
                </div>
                {stats.limit > 0 && (
                  <span className="px-gutter-sm py-gutter-xs rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-md tabular-nums shrink-0">
                    {stats.pctUsed}% spent
                  </span>
                )}
              </div>

              <div className="w-full h-2.5 rounded-full bg-light-primary-container overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    stats.spent > stats.limit ? 'bg-light-error-container' : 'bg-light-inverse-primary'
                  }`}
                  style={{ width: `${Math.min(100, stats.pctUsed)}%` }}
                />
              </div>

              <div className="grid grid-cols-2 gap-gutter-md pt-gutter-sm border-t border-light-primary-container">
                <div>
                  <span className="font-label text-label-sm text-light-on-primary-container">Spent so far</span>
                  <p className="font-title text-title-lg text-light-on-primary tabular-nums">
                    {formatRs(stats.spent)}
                  </p>
                </div>
                <div>
                  <span className="font-label text-label-sm text-light-on-primary-container">Remaining</span>
                  <p className="font-title text-title-lg text-light-on-primary tabular-nums">
                    {stats.limit > 0 ? formatRs(stats.remaining) : 'No budget set'}
                  </p>
                </div>
              </div>
            </article>

            {/* Category Limits */}
            <section className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Category limits
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setAddTxInitialType('Expense');
                    setActiveView('add-transaction');
                  }}
                  className="inline-flex items-center gap-1 min-h-[36px] px-gutter-md rounded bg-light-secondary-container text-light-on-secondary-container font-label text-label-md hover:opacity-90"
                >
                  <Icon name="add" className="text-[16px]" />
                  <span>Log expense</span>
                </button>
              </div>

              <div className="flex flex-col gap-gutter-md">
                {stats.categoryRows.map((cat) => {
                  const meta = getCategoryMeta(cat.name);
                  const borderClass = cat.isOver
                    ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-error/40'
                    : cat.isNear
                    ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container border border-warning/40'
                    : 'bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant';

                  const iconColor = cat.isOver
                    ? 'text-light-error dark:text-dark-error'
                    : cat.isNear
                    ? 'text-warning'
                    : 'text-light-primary dark:text-dark-primary';

                  const barColor = cat.isOver
                    ? 'bg-light-error'
                    : cat.isNear
                    ? 'bg-warning'
                    : 'bg-light-primary dark:bg-dark-primary';

                  const badgeClass = cat.isOver
                    ? 'bg-light-error-container text-light-on-error-container'
                    : cat.isNear
                    ? 'bg-warning-container text-on-warning-container'
                    : 'bg-success-container text-on-success-container';

                  const badgeText = cat.isOver
                    ? `Over by ${formatRs(cat.overBy)}`
                    : cat.isNear
                    ? 'Near limit'
                    : 'On track';

                  return (
                    <article
                      key={cat.name}
                      className={`${borderClass} rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-sm`}
                    >
                      <div className="flex items-center justify-between gap-gutter-sm">
                        <div className="flex items-center gap-gutter-sm min-w-0">
                          <Icon name={meta.icon} className={`text-[20px] shrink-0 ${iconColor}`} />
                          <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                            {meta.displayName}
                          </span>
                        </div>
                        <span className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm shrink-0 ${badgeClass}`}>
                          {badgeText}
                        </span>
                      </div>

                      <div className="w-full h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-variant overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                          style={{ width: `${cat.limit > 0 ? Math.min(100, Math.max(4, cat.pct)) : 0}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-gutter-sm">
                        <span
                          className={`font-label text-label-md tabular-nums ${
                            cat.isOver
                              ? 'text-light-error dark:text-dark-error'
                              : 'text-light-on-surface dark:text-dark-on-surface'
                          }`}
                        >
                          {formatRs(cat.amount)} spent
                        </span>
                        <span
                          className={`font-label text-label-md tabular-nums ${
                            cat.isOver
                              ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                              : 'text-success'
                          }`}
                        >
                          {cat.limit === 0
                            ? 'No cap'
                            : cat.isOver
                            ? `Budget ${formatRs(cat.limit)}`
                            : `${formatRs(cat.left)} left`}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right Column on Desktop: Limit Editor */}
          <article className="hidden lg:flex lg:col-span-5 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-xl shadow-sm flex-col gap-gutter-lg sticky top-24">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Edit household &amp; category limits
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Set monthly spending caps for {activeWorkspace.name}.
              </p>
            </div>
            <form onSubmit={handleSaveAllLimits} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Monthly household budget (PKR) · total of categories
                </span>
                <input
                  type="number"
                  onFocus={selectOnFocus}
                  inputMode="numeric"
                  min={0}
                  value={categoryTotal}
                  readOnly
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <div className="pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-sm">
                <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Category monthly targets
                </span>
                <div className="grid grid-cols-2 gap-gutter-sm">
                  {Object.keys(catInputs).map((cat) => (
                    <label key={cat} className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
                        {cat}
                      </span>
                      <input
                        type="number"
                        onFocus={selectOnFocus}
                        inputMode="numeric"
                        min={0}
                        value={catInputs[cat]}
                        onChange={(e) => setCatInputs((prev) => ({ ...prev, [cat]: e.target.value }))}
                        className="min-h-[40px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-sm font-label text-label-md text-light-on-surface dark:text-dark-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="min-h-[44px] w-full rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors"
              >
                Save budget limits
              </button>
            </form>
          </article>
        </div>
      </div>
    </div>
  );
};
