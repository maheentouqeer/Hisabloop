import React, { useMemo, useState } from 'react';
import { longDayLabel, MONTH_OPTIONS, monthKeyOf, todayISO } from '../lib/dates.ts';
import { useApp } from '../context/AppContext.tsx';
import type { PaymentMethod, Transaction, TransactionType } from '../types.ts';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';
import { selectOnFocus } from '../lib/selectOnFocus.ts';

function getCategoryIcon(category: string, type: TransactionType): { icon: string; badgeClass: string } {
  if (type === 'Income' || type === 'Sale') {
    return { icon: 'trending_up', badgeClass: 'bg-success-container text-on-success-container' };
  }
  const c = category.toLowerCase();
  if (c.includes('grocer')) return { icon: 'shopping_basket', badgeClass: 'bg-light-secondary-container text-light-on-secondary-container' };
  if (c.includes('util') || c.includes('electric')) return { icon: 'bolt', badgeClass: 'bg-warning-container text-on-warning-container' };
  if (c.includes('health')) return { icon: 'medication', badgeClass: 'bg-light-error-container text-light-on-error-container' };
  if (c.includes('educ')) return { icon: 'school', badgeClass: 'bg-light-secondary-container text-light-on-secondary-container' };
  if (c.includes('stock') || c.includes('purchas')) return { icon: 'inventory_2', badgeClass: 'bg-warning-container text-on-warning-container' };
  return { icon: 'receipt_long', badgeClass: 'bg-light-surface-container-high text-light-on-surface' };
}

function getBusinessBadgeClass(type: TransactionType): string {
  if (type === 'Sale') return 'bg-success-container text-on-success-container';
  if (type === 'Purchase') return 'bg-warning-container text-on-warning-container';
  return 'bg-light-error-container text-light-on-error-container';
}

export const TransactionsView: React.FC = () => {
  const {
    state,
    activeWorkspace,
    setSelectedMonth,
    updateTransaction,
    deleteTransaction,
    setActiveView,
    setAddTxInitialType,
    categoryOptions,
    showToast,
  } = useApp();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | TransactionType>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [memberFilter, setMemberFilter] = useState<string>('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Id of the record whose Delete was pressed and now awaits "Yes, delete".
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const isBusiness = activeWorkspace.mode === 'business';
  const activeMonthObj = MONTH_OPTIONS.find((m) => m.key === state.selectedMonth) || MONTH_OPTIONS[0];

  const workspaceTx = useMemo(
    () =>
      state.transactions.filter(
        (t) =>
          t.workspaceId === activeWorkspace.id &&
          (isBusiness || t.monthKey === state.selectedMonth)
      ),
    [state.transactions, activeWorkspace.id, isBusiness, state.selectedMonth]
  );

  const availableCategories = useMemo(
    () => Array.from(new Set(workspaceTx.map((t) => t.category))),
    [workspaceTx]
  );

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspaceTx.filter((tx) => {
      if (typeFilter !== 'All' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'All' && tx.category !== categoryFilter) return false;
      if (memberFilter !== 'All' && tx.memberName !== memberFilter) return false;
      if (!q) return true;
      return (
        tx.description.toLowerCase().includes(q) ||
        tx.category.toLowerCase().includes(q) ||
        tx.memberName.toLowerCase().includes(q) ||
        tx.paymentMethod.toLowerCase().includes(q) ||
        (tx.quantity && tx.quantity.toLowerCase().includes(q)) ||
        (tx.partyName && tx.partyName.toLowerCase().includes(q))
      );
    });
  }, [workspaceTx, typeFilter, categoryFilter, memberFilter, search]);

  const selectedTx = useMemo(() => {
    if (selectedId) {
      const found = filteredTx.find((t) => t.id === selectedId);
      if (found) return found;
    }
    return filteredTx[0] || null;
  }, [filteredTx, selectedId]);

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(editingTx.dateISO) || editingTx.dateISO > todayISO()) {
      showToast('Choose a valid date that is not in the future', 'error');
      return;
    }
    const updated = {
      ...editingTx,
      dateLabel: longDayLabel(editingTx.dateISO),
      monthKey: monthKeyOf(editingTx.dateISO),
    };
    updateTransaction(updated);
    setSelectedId(updated.id);
    setEditingTx(null);
  };

  const hasActiveFilters =
    search.trim().length > 0 || typeFilter !== 'All' || categoryFilter !== 'All' || memberFilter !== 'All';

  const businessFilterTabs: { label: string; value: 'All' | TransactionType }[] = [
    { label: 'All', value: 'All' },
    { label: 'Sales', value: 'Sale' },
    { label: 'Expenses', value: 'Expense' },
    { label: 'Purchases', value: 'Purchase' },
  ];

  return (
    <div className="px-page-margin-mobile pt-gutter-lg lg:p-0 flex flex-col gap-gutter-lg">
      {/* Header & Search */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <h1 className="lg:hidden font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            {isBusiness ? 'Shop records' : 'Transactions'}
          </h1>
          {!isBusiness && (
            <button
              type="button"
              onClick={() => {
                setAddTxInitialType('Expense');
                setActiveView('add-transaction');
              }}
              className="lg:hidden inline-flex items-center gap-1 min-h-[40px] px-gutter-md rounded bg-light-primary text-light-on-primary font-label text-label-md"
            >
              <Icon name="add" className="text-[18px]" />
              <span>Add</span>
            </button>
          )}
        </div>

        <div className="flex flex-col md:flex-row md:items-center gap-gutter-md">
          <div className="relative flex-1 flex items-center">
            <Icon
              name="search"
              className="absolute left-3 text-light-on-surface-variant text-[20px] pointer-events-none"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isBusiness
                  ? 'Search sales, supplier, or bill...'
                  : 'Search grocery, bill, sale, or member...'
              }
              aria-label={isBusiness ? 'Search shop records' : 'Search transactions'}
              className="min-h-[44px] w-full rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant pl-10 pr-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </div>

          {/* Filter Controls */}
          {isBusiness ? (
            <div className="grid grid-cols-4 gap-gutter-xs md:w-[360px] shrink-0">
              {businessFilterTabs.map((tab) => {
                const active = typeFilter === tab.value;
                return (
                  <button
                    key={tab.label}
                    type="button"
                    onClick={() => setTypeFilter(tab.value)}
                    className={`min-h-[40px] rounded-full font-label text-label-md transition-colors ${
                      active
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-gutter-xs overflow-x-auto pb-gutter-xs md:pb-0">
              <select
                aria-label="Filter by month"
                value={state.selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="min-h-[40px] px-gutter-md rounded-full bg-light-primary text-light-on-primary font-label text-label-md border-0 cursor-pointer shrink-0"
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.key} value={m.key} className="bg-light-surface text-light-on-surface">
                    {m.shortLabel} {m.key.slice(0, 4)}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by transaction type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'All' | TransactionType)}
                className="min-h-[40px] px-gutter-md rounded-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-md shrink-0"
              >
                <option value="All">All types</option>
                <option value="Expense">Expense</option>
                <option value="Income">Income</option>
              </select>

              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="min-h-[40px] px-gutter-md rounded-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-md shrink-0"
              >
                <option value="All">All categories</option>
                {availableCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              {activeWorkspace.members.length > 1 && (
                <select
                  aria-label="Filter by member"
                  value={memberFilter}
                  onChange={(e) => setMemberFilter(e.target.value)}
                  className="min-h-[40px] px-gutter-md rounded-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-md shrink-0"
                >
                  <option value="All">All members</option>
                  {activeWorkspace.members.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name.split(' ')[0]}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Responsive Split: Selected Record Detail + Transaction List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        {/* Selected Detail Card (Top on Mobile, Right Column on Desktop) */}
        {selectedTx && (
          <div className="lg:col-span-5 lg:order-2">
            {editingTx ? (
              <form
                onSubmit={handleSaveEdit}
                className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-primary/50 rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
              >
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                    EDIT {editingTx.type.toUpperCase()}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingTx(null)}
                    className="font-label text-label-md text-light-on-surface-variant"
                  >
                    Cancel
                  </button>
                </div>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Description</span>
                  <input
                    type="text"
                    value={editingTx.description}
                    onChange={(e) => setEditingTx({ ...editingTx, description: e.target.value })}
                    className="min-h-[42px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant px-gutter-md font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
                  />
                </label>

                <div className="grid grid-cols-2 gap-gutter-sm">
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-light-on-surface-variant">Amount (Rs.)</span>
                    <input
                      type="number"
                      onFocus={selectOnFocus}
                      min={1}
                      value={editingTx.amount}
                      onChange={(e) =>
                        setEditingTx({ ...editingTx, amount: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="min-h-[42px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant px-gutter-md font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-light-on-surface-variant">Category</span>
                    {/* Only real categories, so the saved category is the one shown. */}
                    <select
                      value={editingTx.category}
                      onChange={(e) => setEditingTx({ ...editingTx, category: e.target.value })}
                      className="min-h-[42px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant px-gutter-md font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
                    >
                      {(() => {
                        const opts = categoryOptions(editingTx.type);
                        return (opts.includes(editingTx.category) ? opts : [editingTx.category, ...opts]).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ));
                      })()}
                    </select>
                  </label>
                </div>

                {!isBusiness && (
                  <div className="grid grid-cols-2 gap-gutter-sm">
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm text-light-on-surface-variant">Date</span>
                      <input
                        type="date"
                        value={editingTx.dateISO}
                        max={todayISO()}
                        onChange={(e) => setEditingTx({ ...editingTx, dateISO: e.target.value })}
                        className="min-h-[42px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant px-gutter-md font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
                      />
                    </label>
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm text-light-on-surface-variant">Visibility</span>
                      <select
                        value={editingTx.scope === 'Personal only' ? 'Personal only' : 'Shared household'}
                        onChange={(e) => setEditingTx({ ...editingTx, scope: e.target.value as Transaction['scope'] })}
                        className="min-h-[42px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant px-gutter-md font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
                      >
                        <option value="Shared household">Shared household</option>
                        <option value="Personal only">Personal only</option>
                      </select>
                    </label>
                  </div>
                )}

                {/* Shop payment method remains editable only for supported business records. */}
                {isBusiness && (
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Payment method</span>
                  <select
                    value={editingTx.paymentMethod}
                    onChange={(e) =>
                      setEditingTx({ ...editingTx, paymentMethod: e.target.value as PaymentMethod })
                    }
                    className="min-h-[42px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant px-gutter-md font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank / Card">Bank / Card</option>
                    <option value="JazzCash">JazzCash</option>
                  </select>
                </label>
                )}

                <button
                  type="submit"
                  className="min-h-[44px] rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container"
                >
                  Save changes
                </button>
              </form>
            ) : (
              <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-primary/40 rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md lg:sticky lg:top-24">
                <header className="flex items-start justify-between gap-gutter-sm">
                  <div className="min-w-0">
                    <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                      SELECTED RECORD · {selectedTx.type.toUpperCase()}
                    </span>
                    <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                      {selectedTx.description}
                    </h2>
                    <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {isBusiness
                        ? [selectedTx.partyName, selectedTx.paymentMethod, selectedTx.dateLabel].filter(Boolean).join(' · ')
                        : `${selectedTx.category} · ${selectedTx.scope} · ${selectedTx.memberName.split(' ')[0]}`}
                    </p>
                  </div>
                  <span
                    className={`font-title text-title-lg tabular-nums shrink-0 ${
                      selectedTx.type === 'Income' || selectedTx.type === 'Sale'
                        ? 'text-success'
                        : 'text-light-error dark:text-dark-error'
                    }`}
                  >
                    {formatRs(
                      selectedTx.type === 'Income' || selectedTx.type === 'Sale'
                        ? selectedTx.amount
                        : -selectedTx.amount,
                      true
                    )}
                  </span>
                </header>

                <div className="flex items-center justify-between text-light-on-surface-variant dark:text-dark-on-surface-variant pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                  <span className="font-label text-label-md">
                    {isBusiness ? selectedTx.category : `${selectedTx.dateLabel} · ${selectedTx.scope}`}
                  </span>
                  {confirmDeleteId === selectedTx.id ? (
                  <div className="flex flex-wrap items-center justify-end gap-gutter-xs">
                    <span className="font-label text-label-md text-light-error dark:text-dark-error">
                      {isBusiness && (selectedTx.type === 'Sale' || selectedTx.type === 'Purchase')
                        ? 'Delete this record? Its stock change will be undone.'
                        : 'Delete this record?'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="inline-flex items-center min-h-[40px] px-gutter-md rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteTransaction(selectedTx.id);
                        setConfirmDeleteId(null);
                        setSelectedId(null);
                      }}
                      className="inline-flex items-center gap-1 min-h-[40px] px-gutter-md rounded bg-light-error text-light-on-error font-label text-label-md hover:opacity-90"
                    >
                      <Icon name="delete" className="text-[16px]" />
                      <span>Yes, delete</span>
                    </button>
                  </div>
                  ) : (
                  <div className="flex items-center gap-gutter-xs">
                    {/* Shop records can't be edited (stock and cash depend on them): delete and record again. */}
                    {isBusiness ? (
                      <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-[160px] text-right">
                        To correct it, delete and record again
                      </span>
                    ) : (
                    <button
                      type="button"
                      onClick={() => setEditingTx(selectedTx)}
                      className="inline-flex items-center gap-1 min-h-[40px] px-gutter-md rounded bg-light-secondary-container text-light-on-secondary-container font-label text-label-md hover:bg-light-surface-variant"
                    >
                      <Icon name="edit" className="text-[16px]" />
                      <span>Edit</span>
                    </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedTx.id)}
                      className="inline-flex items-center gap-1 min-h-[40px] px-gutter-md rounded bg-light-error-container text-light-on-error-container font-label text-label-md hover:opacity-90"
                    >
                      <Icon name="delete" className="text-[16px]" />
                      <span>Delete</span>
                    </button>
                  </div>
                  )}
                </div>
              </article>
            )}
          </div>
        )}

        {/* Transaction List */}
        <section className={`${selectedTx ? 'lg:col-span-7' : 'lg:col-span-12'} lg:order-1 flex flex-col gap-gutter-sm`}>
          <h2 className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {isBusiness ? `Recent activity (${filteredTx.length})` : `${activeMonthObj.label} (${filteredTx.length})`}
          </h2>

          {filteredTx.length === 0 ? (
            <div className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {hasActiveFilters
                ? 'No matching records found. Try clearing your filters or search text.'
                : isBusiness
                ? 'No shop records yet. Record your first sale, purchase, or expense.'
                : `No records for ${activeMonthObj.label} yet. Add an income or expense to get started.`}
            </div>
          ) : isBusiness ? (
            <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md overflow-hidden">
              {filteredTx.map((tx) => {
                const isPositive = tx.type === 'Sale' || tx.type === 'Income';
                const isSelected = selectedTx?.id === tx.id;
                const subDetail =
                  tx.type === 'Purchase' && tx.quantity
                    ? tx.quantity
                    : tx.type === 'Sale'
                    ? tx.paymentMethod === 'Cash'
                      ? 'Cash'
                      : 'Digital'
                    : tx.category;
                const subLine = tx.partyName ? `${tx.partyName} · ${subDetail}` : subDetail;

                return (
                  <li key={tx.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(tx.id);
                        setEditingTx(null);
                      }}
                      className={`w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md transition-colors ${
                        isSelected
                          ? 'bg-light-secondary-container/40 dark:bg-dark-secondary-container/30'
                          : 'hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container-high/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-gutter-xs flex-wrap">
                          <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                            {tx.description}
                          </p>
                          <span
                            className={`px-gutter-xs py-0.5 rounded font-label text-label-sm shrink-0 ${getBusinessBadgeClass(
                              tx.type
                            )}`}
                          >
                            {tx.type}
                          </span>
                        </div>
                        <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                          {subLine} · {tx.dateLabel}
                        </p>
                      </div>
                      <span
                        className={`font-label text-label-lg tabular-nums shrink-0 ${
                          isPositive ? 'text-success' : 'text-light-error dark:text-dark-error'
                        }`}
                      >
                        {formatRs(isPositive ? tx.amount : -tx.amount, true)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md overflow-hidden">
              {filteredTx.map((tx) => {
                const { icon, badgeClass } = getCategoryIcon(tx.category, tx.type);
                const isPositive = tx.type === 'Income' || tx.type === 'Sale';
                const isSelected = selectedTx?.id === tx.id;
                return (
                  <li key={tx.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(tx.id);
                        setEditingTx(null);
                      }}
                      className={`w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md transition-colors ${
                        isSelected
                          ? 'bg-light-secondary-container/40 dark:bg-dark-secondary-container/30'
                          : 'hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container-high/50'
                      }`}
                    >
                      <div className="flex items-center gap-gutter-sm min-w-0">
                        <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${badgeClass}`}>
                          <Icon name={icon} className="text-[20px]" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                            {tx.description}
                          </p>
                          <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                            {tx.category} · {tx.memberName.split(' ')[0]} · {tx.dateLabel}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-label text-label-lg tabular-nums shrink-0 ${
                          isPositive ? 'text-success' : 'text-light-error dark:text-dark-error'
                        }`}
                      >
                        {formatRs(isPositive ? tx.amount : -tx.amount, true)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
