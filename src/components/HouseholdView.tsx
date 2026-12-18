import React, { useMemo, useState } from 'react';
import { MONTH_OPTIONS } from '../lib/dates.ts';
import { useApp } from '../context/AppContext.tsx';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';

export const HouseholdView: React.FC = () => {
  const { state, activeWorkspace, addHouseholdMember, showToast } = useApp();
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<'Contributor' | 'Member'>('Contributor');
  const [showInviteForm, setShowInviteForm] = useState(false);

  const activeMonthObj = MONTH_OPTIONS.find((m) => m.key === state.selectedMonth) || MONTH_OPTIONS[0];

  const { memberStats, sharedExpenses, personalExpenses } = useMemo(() => {
    const monthTx = state.transactions.filter(
      (t) => t.workspaceId === activeWorkspace.id && t.monthKey === state.selectedMonth
    );

    let sharedTotal = 0;
    let personalTotal = 0;

    for (const tx of monthTx) {
      if (tx.type === 'Expense' || tx.type === 'Purchase') {
        if (tx.scope === 'Personal only') {
          personalTotal += tx.amount;
        } else {
          sharedTotal += tx.amount;
        }
      }
    }

    const perMember = activeWorkspace.members.map((m) => {
      let sharedSpent = 0;
      let totalSpent = 0;
      let income = 0;
      let txCount = 0;
      for (const tx of monthTx) {
        if (tx.memberName !== m.name) continue;
        txCount += 1;
        if (tx.type === 'Income') {
          income += tx.amount;
        } else if (tx.type === 'Expense' || tx.type === 'Purchase') {
          totalSpent += tx.amount;
          if (tx.scope !== 'Personal only') {
            sharedSpent += tx.amount;
          }
        }
      }
      return { ...m, sharedSpent, totalSpent, income, txCount };
    });

    return {
      memberStats: perMember,
      sharedExpenses: sharedTotal,
      personalExpenses: personalTotal,
    };
  }, [activeWorkspace.members, activeWorkspace.id, state.transactions, state.selectedMonth]);

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim()) {
      showToast('Enter a family member name first');
      return;
    }
    addHouseholdMember(memberName, memberRole);
    setMemberName('');
    setShowInviteForm(false);
  };

  const handleCopyCode = () => {
    if (!activeWorkspace.joinCode) return;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(activeWorkspace.joinCode).catch(() => {});
    }
    showToast(`Copied join code ${activeWorkspace.joinCode}`);
  };

  return (
    <div className="px-page-margin-mobile pt-gutter-lg lg:p-0 flex flex-col gap-gutter-xl">
      {/* Household Header */}
      <section className="flex items-start justify-between gap-gutter-sm">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            {activeWorkspace.name}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {activeWorkspace.members.length} {activeWorkspace.members.length === 1 ? 'member' : 'members'} · Shared household · {activeMonthObj.shortLabel} {activeMonthObj.key.slice(0, 4)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowInviteForm((prev) => !prev)}
          className="inline-flex items-center gap-1 min-h-[40px] px-gutter-md rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md shrink-0 transition-colors"
        >
          <Icon name={showInviteForm ? 'close' : 'person_add'} className="text-[18px]" />
          <span>{showInviteForm ? 'Close' : 'Invite'}</span>
        </button>
      </section>

      {/* Expandable Add Member Form on Mobile (or toggled anywhere) */}
      {showInviteForm && (
        <article className="bg-light-surface-container-lowest/90 dark:bg-dark-surface-container/90 backdrop-blur-md border border-light-primary/40 rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              Add family member
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Include a spouse, parent, or child to track individual contributions and shared spending.
            </p>
          </div>
          <form onSubmit={handleInvite} className="grid grid-cols-1 md:grid-cols-12 gap-gutter-md items-end">
            <label className="md:col-span-5 flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                Full name
              </span>
              <input
                type="text"
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="e.g. Sara Khan"
                className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <label className="md:col-span-4 flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                Role
              </span>
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as 'Contributor' | 'Member')}
                className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
              >
                <option value="Contributor">Contributor (Income &amp; Expenses)</option>
                <option value="Member">Member (Expenses &amp; Groceries)</option>
              </select>
            </label>

            <button
              type="submit"
              className="md:col-span-3 min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg inline-flex items-center justify-center gap-gutter-xs"
            >
              <Icon name="person_add" className="text-[18px]" />
              <span>Add member</span>
            </button>
          </form>
        </article>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        <div className="lg:col-span-8 flex flex-col gap-gutter-xl">
          {/* Shared vs Personal Spending Breakdown */}
          <section className="grid grid-cols-2 gap-gutter-md">
            <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                Shared expenses
              </span>
              <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatRs(sharedExpenses)}
              </p>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Visible to all members
              </span>
            </article>
            <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Personal expenses
              </span>
              <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatRs(personalExpenses)}
              </p>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Private to each member
              </span>
            </article>
          </section>

          {/* Member Contributions & Spending */}
          <section className="flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Members ({memberStats.length})
            </h2>

            <div className="flex flex-col gap-gutter-md">
              {memberStats.map((m, idx) => {
                const isOwner = m.role === 'Admin';
                return (
                  <article
                    key={m.id}
                    className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-sm"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <div className="flex items-center gap-gutter-sm min-w-0">
                        <span
                          className={`w-11 h-11 rounded-full flex items-center justify-center font-label text-label-lg shrink-0 ${
                            idx === 0
                              ? 'bg-light-primary text-light-on-primary'
                              : idx === 1
                              ? 'bg-light-secondary-container text-light-on-secondary-container'
                              : 'bg-light-surface-container-high dark:bg-dark-surface-variant text-light-on-surface dark:text-dark-on-surface'
                          }`}
                        >
                          {m.initials}
                        </span>
                        <div className="min-w-0">
                          <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                            {m.name}
                          </p>
                          <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                            {m.income > 0 ? `Contributed ${formatRs(m.income)}` : 'Grocery & errands'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm shrink-0 ${
                          isOwner
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-light-surface-container dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        {isOwner ? 'Owner' : 'Member'}
                      </span>
                    </div>

                    <div className="pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
                      <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Shared spending this month
                      </span>
                      <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                        {formatRs(m.sharedSpent)}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Invite / Join Code Card (shown inline below members on mobile) */}
          {activeWorkspace.joinCode && (
            <article className="lg:hidden bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 backdrop-blur-sm border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg flex items-center justify-between gap-gutter-md">
              <div>
                <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Household join code
                </p>
                <p className="font-mono text-title-lg text-light-primary dark:text-dark-primary">
                  {activeWorkspace.joinCode}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 min-h-[44px] px-gutter-lg rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-high backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-lg hover:bg-light-surface-container"
              >
                <Icon name="content_copy" className="text-[18px]" />
                <span>Copy</span>
              </button>
            </article>
          )}
        </div>

        {/* Desktop Right Sidebar: Join Code + Persistent Add Member Card */}
        <div className="hidden lg:flex lg:col-span-4 flex-col gap-gutter-lg sticky top-24">
          {activeWorkspace.joinCode && (
            <article className="bg-light-surface-container-low/70 dark:bg-dark-surface-container/80 backdrop-blur-sm border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-xl shadow-sm flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Household join code
                </span>
                <Icon name="qr_code_2" className="text-[22px] text-light-primary dark:text-dark-primary" />
              </div>
              <p className="font-mono text-headline-md text-light-primary dark:text-dark-primary tracking-wider">
                {activeWorkspace.joinCode}
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Share this code so family members can join from their phones and sync expenses and groceries.
              </p>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-lg rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-lg hover:bg-light-surface-container"
              >
                <Icon name="content_copy" className="text-[18px]" />
                <span>Copy code</span>
              </button>
            </article>
          )}

          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-xl shadow-sm flex flex-col gap-gutter-md">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Add family member
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Include a spouse, parent, or child to track spending.
              </p>
            </div>
            <form onSubmit={handleInvite} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Full name
                </span>
                <input
                  type="text"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  placeholder="e.g. Sara Khan"
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Role
                </span>
                <select
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value as 'Contributor' | 'Member')}
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
                >
                  <option value="Contributor">Contributor (Income &amp; Expenses)</option>
                  <option value="Member">Member (Expenses &amp; Groceries)</option>
                </select>
              </label>

              <button
                type="submit"
                className="min-h-[44px] rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg inline-flex items-center justify-center gap-gutter-xs"
              >
                <Icon name="person_add" className="text-[18px]" />
                <span>Add to household</span>
              </button>
            </form>
          </article>
        </div>
      </div>
    </div>
  );
};
