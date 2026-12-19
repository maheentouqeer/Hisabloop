import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { loadWorkspaceCardStats } from '../lib/backend.ts';
import type { WorkspaceMode } from '../types.ts';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';
import { selectOnFocus } from '../lib/selectOnFocus.ts';

export const WorkspaceSwitcherView: React.FC = () => {
  const {
    state,
    activeWorkspace,
    switchWorkspace,
    setActiveView,
    joinWorkspaceByCode,
    createWorkspace,
    showToast,
  } = useApp();

  const [joinCode, setJoinCode] = useState('');
  const [creatingMode, setCreatingMode] = useState<WorkspaceMode | null>(null);
  const [newName, setNewName] = useState('');
  const [newInitialAmount, setNewInitialAmount] = useState('');
  // Card numbers for every workspace, not just the open one.
  const [cardStats, setCardStats] = useState<Record<string, number>>({});

  useEffect(() => {
    let cancelled = false;
    loadWorkspaceCardStats(state.workspaces, state.selectedMonth)
      .then((stats) => !cancelled && setCardStats(stats))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [state.workspaces, state.selectedMonth, state.transactions]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) {
      showToast('Enter the 8-character join code', 'error');
      return;
    }
    const ok = joinWorkspaceByCode(joinCode);
    if (!ok) {
      showToast('A join code has 8 letters and numbers, like K7P2QX9M', 'error');
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatingMode) return;
    if (!newName.trim()) {
      showToast('Enter a workspace name', 'error');
      return;
    }
    // Only a shop takes an amount (cash already in the drawer); empty means 0.
    const amt = creatingMode === 'business' ? Math.max(0, parseInt(newInitialAmount || '0', 10) || 0) : 0;
    createWorkspace(newName, creatingMode, amt);
    setCreatingMode(null);
    setNewName('');
    setNewInitialAmount('');
  };

  const getWorkspaceMeta = (wsId: string, mode: WorkspaceMode, budgetLimit: number, memberCount: number) => {
    const members = `${memberCount} member${memberCount === 1 ? '' : 's'}`;
    if (mode === 'home') {
      if (budgetLimit <= 0) return `${members} · No budget set`;
      const remaining = budgetLimit - (cardStats[wsId] ?? 0);
      if (remaining < 0) return `${members} · Over budget by ${formatRs(-remaining)}`;
      return `${members} · Budget ${formatRs(remaining)} left`;
    }
    return `${members} · Today's sales ${formatRs(cardStats[wsId] ?? 0)}`;
  };

  return (
    <div className="w-full max-w-[680px] mx-auto px-page-margin-mobile lg:px-page-margin-desktop pb-12 flex flex-col">
      {/* Contextual Header on Mobile */}
      <header className="lg:hidden sticky top-0 z-30 -mx-page-margin-mobile bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low/85 backdrop-blur-md border-b border-light-outline-variant/60 dark:border-dark-outline-variant px-page-margin-mobile py-gutter-md flex items-center justify-between gap-gutter-sm mb-gutter-lg">
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            aria-label="Close workspace switcher"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low/70 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container"
          >
            <Icon name="close" className="text-[22px]" />
          </button>
          <div>
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Switch workspace
            </h1>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Use both Home &amp; Business modes
            </p>
          </div>
        </div>
      </header>

      <div className="flex flex-col gap-gutter-xl pt-gutter-sm lg:pt-0">
        {/* Existing Workspaces */}
        <section className="flex flex-col gap-gutter-md">
          <h2 className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Your workspaces
          </h2>

          {state.workspaces.map((ws) => {
            const isActive = ws.id === activeWorkspace.id;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => switchWorkspace(ws.id)}
                className={`w-full text-left rounded-md p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md transition-colors duration-150 ${
                  isActive
                    ? 'bg-light-primary/95 border border-light-on-primary/15 text-light-on-primary'
                    : 'bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                }`}
              >
                <div className="flex items-center gap-gutter-md min-w-0">
                  <div
                    className={`w-11 h-11 rounded flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-light-primary-container text-light-on-primary-container'
                        : 'bg-light-secondary-container text-light-on-secondary-container'
                    }`}
                  >
                    <Icon name={ws.mode === 'home' ? 'home' : 'storefront'} className="text-[24px]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-gutter-xs">
                      <span
                        className={`font-label text-label-sm uppercase ${
                          isActive ? 'text-light-on-primary-container' : 'text-light-primary dark:text-dark-primary'
                        }`}
                      >
                        {ws.mode === 'home' ? 'HOME MODE' : 'BUSINESS MODE'}
                      </span>
                      {isActive && (
                        <span className="px-gutter-xs py-0.5 rounded bg-light-inverse-primary text-light-primary font-label text-label-sm">
                          Active
                        </span>
                      )}
                    </div>
                    <p
                      className={`font-title text-title-lg truncate ${
                        isActive ? 'text-light-on-primary' : 'text-light-on-surface dark:text-dark-on-surface'
                      }`}
                    >
                      {ws.name}
                    </p>
                    <p
                      className={`font-label text-label-md ${
                        isActive
                          ? 'text-light-on-primary-container'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                      }`}
                    >
                      {(() => {
                        const meta = getWorkspaceMeta(ws.id, ws.mode, ws.monthlyBudgetLimit, ws.members.length);
                        const [count, rest] = meta.split(' · ');
                        return rest?.startsWith('Over budget') ? (
                          <>
                            {count} ·{' '}
                            <span className="text-light-error dark:text-dark-error font-semibold">{rest}</span>
                          </>
                        ) : (
                          meta
                        );
                      })()}
                    </p>
                  </div>
                </div>
                <Icon
                  name={isActive ? 'check_circle' : 'arrow_forward'}
                  className={`text-[22px] shrink-0 ${
                    isActive
                      ? 'text-light-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                />
              </button>
            );
          })}
        </section>

        {/* Join Existing Household */}
        <section className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              Join a family household
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Enter the 8-character code a family member or shop owner shared with you (e.g. K7P2QX9M).
            </p>
          </div>
          <form onSubmit={handleJoin} className="flex items-center gap-gutter-sm">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="e.g. K7P2QX9M"
              aria-label="Household join code"
              className="min-h-[44px] flex-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface uppercase focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-secondary-container text-light-on-secondary-container font-label text-label-lg hover:bg-light-surface-variant shrink-0"
            >
              Join
            </button>
          </form>
        </section>

        {/* Create New Workspace */}
        <section className="flex flex-col gap-gutter-sm">
          <h2 className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Start a new workspace
          </h2>

          {creatingMode ? (
            <form
              onSubmit={handleCreate}
              className="bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low/90 border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  {creatingMode === 'home' ? 'New household workspace' : 'New business workspace'}
                </h3>
                <button
                  type="button"
                  onClick={() => setCreatingMode(null)}
                  className="font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
                >
                  Cancel
                </button>
              </div>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  {creatingMode === 'home' ? 'Household name' : 'Shop or business name'}
                </span>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={creatingMode === 'home' ? 'e.g. Tariq Villa Home' : 'e.g. Madina Electronics'}
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>
              {creatingMode === 'business' ? (
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Cash already in the drawer (Rs.) · optional
                </span>
                <input
                  type="number"
                  onFocus={selectOnFocus}
                  inputMode="numeric"
                  value={newInitialAmount}
                  onChange={(e) => setNewInitialAmount(e.target.value)}
                  min={0}
                  placeholder="0"
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>
              ) : (
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Set this household's budget per category on the Family budget screen after creating it.
                </p>
              )}
              <button
                type="submit"
                className="min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container"
              >
                Create workspace
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setCreatingMode('home')}
                className="w-full min-h-[48px] px-gutter-lg py-gutter-md rounded-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between"
              >
                <span className="flex items-center gap-gutter-sm">
                  <Icon name="add_home" className="text-[20px] text-light-primary dark:text-dark-primary" />
                  <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    Create a household
                  </span>
                </span>
                <Icon name="chevron_right" className="text-[20px] text-light-on-surface-variant" />
              </button>
              <button
                type="button"
                onClick={() => setCreatingMode('business')}
                className="w-full min-h-[48px] px-gutter-lg py-gutter-md rounded-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between"
              >
                <span className="flex items-center gap-gutter-sm">
                  <Icon name="add_business" className="text-[20px] text-light-primary dark:text-dark-primary" />
                  <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    Create a business workspace
                  </span>
                </span>
                <Icon name="chevron_right" className="text-[20px] text-light-on-surface-variant" />
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
