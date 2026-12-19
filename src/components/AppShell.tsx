import React, { useMemo, useState } from 'react';
import { MONTH_OPTIONS, shortDayLabel, todayISO } from '../lib/dates.ts';
import { useApp } from '../context/AppContext.tsx';
import type { AppView } from '../types.ts';
import { Icon } from './Icon.tsx';

interface AppShellProps {
  children: React.ReactNode;
}

const FOCUSED_MOBILE_VIEWS: AppView[] = [
  'add-transaction',
  'record-sale',
  'record-purchase',
  'daily-closing',
  'shopping',
  'workspace-switcher',
  'ai-assistant',
  'budget',
];

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const {
    state,
    activeWorkspace,
    products,
    toast,
    setActiveView,
    setSelectedMonth,
    toggleDarkMode,
    switchWorkspace,
    signOut,
    markNotificationsRead,
    refreshData,
    setAddTxInitialType,
  } = useApp();

  const [monthOpen, setMonthOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const isBusiness = activeWorkspace.mode === 'business';
  const pendingGroceryCount = useMemo(
    () =>
      state.groceryItems.filter(
        (g) => g.workspaceId === activeWorkspace.id && !g.purchased
      ).length,
    [state.groceryItems, activeWorkspace.id]
  );

  const isClosingDoneToday = useMemo(
    () =>
      state.closingRecords.some(
        (c) => c.workspaceId === activeWorkspace.id && c.dateISO === todayISO() && c.status === 'Closed'
      ),
    [state.closingRecords, activeWorkspace.id]
  );

  const attentionNotifications = useMemo(() => {
    const items: { id: string; title: string; body: string; time: string; unread: boolean; view: AppView }[] = [];
    if (isBusiness) {
      const lowStock = products.filter(
        (p) => p.workspaceId === activeWorkspace.id && p.currentQty <= p.reorderLevel
      );
      if (lowStock.length) {
        items.push({
          id: 'low-stock',
          title: 'Low stock needs attention',
          body: lowStock.length === 1
            ? `${lowStock[0].name}: ${lowStock[0].currentQty} ${lowStock[0].unit} left`
            : `${lowStock.length} products are at or below their reorder level.`,
          time: 'Current stock',
          unread: true,
          view: 'products',
        });
      }
      if (!isClosingDoneToday) {
        items.push({
          id: 'closing-due',
          title: 'Daily closing not completed',
          body: 'Review today’s cash records and complete the closing.',
          time: 'Today',
          unread: true,
          view: 'daily-closing',
        });
      }
    } else {
      for (const [category, limit] of Object.entries(activeWorkspace.categoryLimits ?? {})) {
        const spent = state.transactions
          .filter((tx) =>
            tx.workspaceId === activeWorkspace.id &&
            tx.monthKey === state.selectedMonth &&
            tx.type === 'Expense' &&
            tx.category === category
          )
          .reduce((sum, tx) => sum + tx.amount, 0);
        if (limit > 0 && spent > limit) {
          items.push({
            id: `budget-${category}`,
            title: `${category} budget exceeded`,
            body: `Spent Rs. ${spent.toLocaleString('en-US')} against Rs. ${limit.toLocaleString('en-US')} budget.`,
            time: 'This month',
            unread: true,
            view: 'budget',
          });
        }
      }
    }
    return items;
  }, [activeWorkspace.categoryLimits, activeWorkspace.id, isBusiness, isClosingDoneToday, products, state.selectedMonth, state.transactions]);

  const notifications = [...state.notifications, ...attentionNotifications];
  const unreadCount = notifications.filter((n) => n.unread).length;
  const otherWorkspace = state.workspaces.find((w) => w.mode !== activeWorkspace.mode);

  const homeNavItems: { view: AppView; label: string; icon: string; badge?: number }[] = [
    { view: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
    { view: 'transactions', label: 'Transactions', icon: 'receipt_long' },
    { view: 'grocery', label: 'Grocery list', icon: 'shopping_basket', badge: pendingGroceryCount },
    { view: 'budget', label: 'Family budget', icon: 'pie_chart' },
    { view: 'household', label: 'Household', icon: 'group' },
    { view: 'reports', label: 'Reports', icon: 'bar_chart' },
    { view: 'ai-assistant', label: 'AI assistant', icon: 'auto_awesome' },
  ];

  const businessNavItems: { view: AppView; label: string; icon: string; dueBadge?: boolean }[] = [
    { view: 'dashboard', label: 'Dashboard', icon: 'storefront' },
    { view: 'record-sale', label: 'Record sale', icon: 'point_of_sale' },
    { view: 'products', label: 'Products & stock', icon: 'inventory_2' },
    { view: 'transactions', label: 'Transactions', icon: 'receipt_long' },
    { view: 'daily-closing', label: 'Daily closing', icon: 'lock_clock', dueBadge: !isClosingDoneToday },
    { view: 'reports', label: 'Reports', icon: 'bar_chart' },
    { view: 'ai-assistant', label: 'AI assistant', icon: 'auto_awesome' },
  ];

  const activeMonthObj = MONTH_OPTIONS.find((m) => m.key === state.selectedMonth) || MONTH_OPTIONS[0];

  const headerInfo = useMemo(() => {
    const firstName = state.user.name.split(' ')[0];
    switch (state.activeView) {
      case 'grocery':
        return {
          title: 'Shared grocery list',
          subtitle: `${activeWorkspace.name} · Synced across ${activeWorkspace.members.length} family ${activeWorkspace.members.length === 1 ? 'phone' : 'phones'}`,
        };
      case 'shopping':
        return {
          title: 'Supermarket shopping mode',
          subtitle: `${activeWorkspace.name} · Tap items and enter actual paid prices`,
        };
      case 'ai-assistant':
        return {
          title: 'AI transaction assistant',
          subtitle: 'Enter expenses or sales in everyday English or Roman Urdu',
        };
      case 'transactions':
        return {
          title: 'Transactions',
          subtitle: `${activeWorkspace.name} · ${activeMonthObj.label}`,
        };
      case 'add-transaction':
        return {
          title: 'Add transaction',
          subtitle: `${activeWorkspace.name} · ${isBusiness ? 'Business Mode' : 'Home Mode'}`,
        };
      case 'record-sale':
        return {
          title: 'Record sale',
          subtitle: `${activeWorkspace.name} · Counter & digital register`,
        };
      case 'record-purchase':
        return {
          title: 'Record stock purchase',
          subtitle: `${activeWorkspace.name} · Goods bought to sell`,
        };
      case 'products':
        return {
          title: 'Products & stock',
          subtitle: `${activeWorkspace.name} · Live stock from purchases and sales`,
        };
      case 'daily-closing':
        return {
          title: 'Daily closing',
          subtitle: `${shortDayLabel(todayISO())} · ${activeWorkspace.shortName}`,
        };
      case 'budget':
        return {
          title: 'Family budget',
          subtitle: `${activeWorkspace.name} · ${activeMonthObj.label}`,
        };
      case 'household':
        return {
          title: 'Household members',
          subtitle: `${activeWorkspace.name} · Shared contributions & invite code`,
        };
      case 'reports':
        return {
          title: isBusiness ? 'Shop reports' : 'Family reports',
          subtitle: `${activeWorkspace.name} · Analytics & CSV export`,
        };
      case 'workspace-switcher':
        return {
          title: 'Switch workspace',
          subtitle: 'Use both Home & Business modes from one account',
        };
      default:
        return isBusiness
          ? {
              title: activeWorkspace.name,
              subtitle: `Business Mode · ${activeWorkspace.isSample ? 'Demonstration sample data' : 'Active shop register'}`,
            }
          : {
              title: `Assalam-o-Alaikum, ${firstName}`,
              subtitle: `${activeWorkspace.name} · ${activeWorkspace.isSample ? 'Demonstration sample data' : 'Shared family workspace'}`,
            };
    }
  }, [
    activeMonthObj.label,
    activeWorkspace.isSample,
    activeWorkspace.members.length,
    activeWorkspace.name,
    activeWorkspace.shortName,
    isBusiness,
    state.activeView,
    state.user.name,
  ]);

  const hideMobileChrome =
    FOCUSED_MOBILE_VIEWS.includes(state.activeView) ||
    (!isBusiness && state.activeView === 'reports');

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/85 backdrop-blur-md border-r border-light-outline-variant/60 dark:border-dark-outline-variant p-gutter-lg flex-col justify-between min-h-screen sticky top-0 h-screen overflow-y-auto">
        <div className="flex flex-col gap-gutter-xl">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className="flex items-center gap-gutter-sm px-gutter-xs text-left"
          >
            <div className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <Icon name="account_balance_wallet" className="text-[20px]" />
            </div>
            <div className="flex flex-col">
              <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                HisabSaathi
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Home &amp; Business
              </span>
            </div>
          </button>

          {/* Workspace Switcher Card */}
          <button
            type="button"
            onClick={() => setActiveView('workspace-switcher')}
            className={`w-full text-left p-gutter-md rounded-md transition-colors duration-150 flex items-center justify-between gap-gutter-sm ${
              isBusiness
                ? 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                : 'bg-light-surface-container-low/70 dark:bg-dark-surface-container backdrop-blur-sm border border-light-outline-variant/60 dark:border-dark-outline-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high'
            }`}
          >
            <div className="min-w-0">
              <p
                className={`font-label text-label-sm ${
                  isBusiness ? 'text-light-on-primary-container' : 'text-light-primary dark:text-dark-primary'
                }`}
              >
                {isBusiness ? 'BUSINESS MODE' : 'HOME MODE'}
              </p>
              <p
                className={`font-label text-label-lg truncate ${
                  isBusiness ? 'text-light-on-primary' : 'text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                {activeWorkspace.shortName}
              </p>
            </div>
            <Icon
              name="unfold_more"
              className={`text-[20px] shrink-0 ${
                isBusiness ? 'text-light-on-primary-container' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            />
          </button>

          {/* Primary Navigation */}
          <nav aria-label={isBusiness ? 'Business menu' : 'Main menu'}>
            <ul className="flex flex-col gap-gutter-xs">
              {(isBusiness ? businessNavItems : homeNavItems).map((item) => {
                const isActive =
                  state.activeView === item.view ||
                  (item.view === 'grocery' && state.activeView === 'shopping');
                return (
                  <li key={item.view}>
                    <button
                      type="button"
                      onClick={() => setActiveView(item.view)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center justify-between gap-gutter-md min-h-[44px] px-gutter-md py-gutter-sm rounded transition-colors duration-150 ${
                        isActive
                          ? 'bg-light-secondary-container text-light-on-secondary-container'
                          : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
                      }`}
                    >
                      <span className="flex items-center gap-gutter-md min-w-0">
                        <Icon name={item.icon} filled={isActive} className="text-[20px] shrink-0" />
                        <span className="font-label text-label-lg whitespace-nowrap truncate">{item.label}</span>
                      </span>
                      {'badge' in item && typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-gutter-xs rounded-full bg-warning-container text-on-warning-container font-label text-label-sm tabular-nums">
                          {item.badge}
                        </span>
                      )}
                      {'dueBadge' in item && item.dueBadge && (
                        <span className="inline-flex items-center px-gutter-xs py-0.5 rounded bg-warning-container text-on-warning-container font-label text-label-sm">
                          Due
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>

        {/* Bottom Mode Switch Shortcut */}
        {otherWorkspace && (
          <div className="pt-gutter-lg border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-sm">
            <button
              type="button"
              onClick={() => switchWorkspace(otherWorkspace.id)}
              className="w-full flex items-center justify-between gap-gutter-sm p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high text-left transition-colors duration-150"
            >
              <div className="flex items-center gap-gutter-sm min-w-0">
                <Icon
                  name={otherWorkspace.mode === 'business' ? 'storefront' : 'home'}
                  className="text-[20px] text-light-primary dark:text-dark-primary shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface truncate">
                    {otherWorkspace.shortName}
                  </p>
                  <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {otherWorkspace.mode === 'business' ? 'Switch to Business Mode' : 'Switch to Home Mode'}
                  </p>
                </div>
              </div>
              <Icon name="arrow_forward" className="text-[18px] text-light-on-surface-variant shrink-0" />
            </button>
          </div>
        )}
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Desktop Top Header */}
        <header className="hidden lg:flex bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-low/85 backdrop-blur-md border-b border-light-outline-variant/60 dark:border-dark-outline-variant px-page-margin-desktop py-gutter-md items-center justify-between gap-gutter-lg sticky top-0 z-40">
          <div className="min-w-0">
            <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface truncate">
              {headerInfo.title}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
              {headerInfo.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-gutter-md shrink-0 relative">
            {/* Month Picker */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setMonthOpen((v) => !v);
                  setNotifOpen(false);
                  setProfileOpen(false);
                }}
                className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md py-gutter-sm rounded bg-light-surface-container-low/70 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container whitespace-nowrap"
              >
                <Icon name="calendar_today" className="text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant" />
                <span className="font-label text-label-lg">
                  {isBusiness ? `Today, ${shortDayLabel(todayISO())}` : activeMonthObj.label}
                </span>
              </button>
              {monthOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant shadow-lg py-1 z-50">
                  {MONTH_OPTIONS.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => {
                        setSelectedMonth(m.key);
                        setMonthOpen(false);
                      }}
                      className={`w-full text-left px-gutter-md py-2 font-label text-label-md flex items-center justify-between hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container ${
                        state.selectedMonth === m.key
                          ? 'text-light-primary dark:text-dark-primary font-semibold'
                          : 'text-light-on-surface dark:text-dark-on-surface'
                      }`}
                    >
                      <span>{m.label}</span>
                      {state.selectedMonth === m.key && <Icon name="check" className="text-[16px]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Primary CTA */}
            <button
              type="button"
              onClick={() => {
                if (isBusiness) {
                  setActiveView('record-sale');
                } else {
                  setAddTxInitialType('Expense');
                  setActiveView('add-transaction');
                }
              }}
              className="inline-flex items-center justify-center gap-gutter-sm min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-150 whitespace-nowrap"
            >
              <Icon name={isBusiness ? 'point_of_sale' : 'add'} className="text-[18px]" />
              <span className="font-label text-label-lg">
                {isBusiness ? 'Record sale' : 'Add transaction'}
              </span>
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setMonthOpen(false);
                  setProfileOpen(false);
                  if (!notifOpen && unreadCount > 0) {
                    markNotificationsRead();
                  }
                }}
                className="relative inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low"
              >
                <Icon name="notifications" className="text-[20px]" />
                {unreadCount > 0 && (
                  <span className="absolute top-2.5 right-2.5 inline-block w-2 h-2 rounded-full bg-light-error" />
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant shadow-lg p-gutter-md z-50 flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between pb-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                      Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="font-label text-label-sm text-light-primary dark:text-dark-primary"
                    >
                      Close
                    </button>
                  </div>
                  {notifications.length === 0 && (
                    <p className="py-gutter-sm font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      No notifications yet.
                    </p>
                  )}
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        if (n.view) setActiveView(n.view);
                      }}
                      className="text-left p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-surface-container"
                    >
                      <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                        {n.title}
                      </p>
                      <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {n.body}
                      </p>
                      <p className="font-label text-label-sm text-light-outline mt-0.5">{n.time}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative">
              <button
                type="button"
                aria-label="Account profile"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                  setMonthOpen(false);
                }}
                className="w-10 h-10 rounded-full bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center font-label text-label-lg"
              >
                <span>{state.user.initials}</span>
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant shadow-lg p-gutter-md z-50 flex flex-col gap-gutter-sm">
                  <div className="pb-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                      {state.user.name}
                    </p>
                    <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {state.user.emailOrPhone}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      toggleDarkMode();
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-gutter-sm py-2 rounded hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                  >
                    <span className="flex items-center gap-2">
                      <Icon name={state.darkMode ? 'light_mode' : 'dark_mode'} className="text-[18px]" />
                      <span>{state.darkMode ? 'Light theme' : 'Dark theme'}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      refreshData();
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-gutter-sm py-2 rounded hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                  >
                    <Icon name="refresh" className="text-[18px]" />
                    <span>Refresh data</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      signOut();
                    }}
                    className="w-full flex items-center gap-2 px-gutter-sm py-2 rounded hover:bg-light-error-container/60 font-label text-label-md text-light-error"
                  >
                    <Icon name="logout" className="text-[18px]" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Top App Bar (only on main tab views) */}
        {!hideMobileChrome && (
          <header className="lg:hidden sticky top-0 z-40 bg-light-surface/85 dark:bg-dark-surface/85 backdrop-blur-md border-b border-light-outline-variant/60 dark:border-dark-outline-variant px-page-margin-mobile py-gutter-sm flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <div className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
                <Icon name={isBusiness ? 'storefront' : 'account_balance_wallet'} className="text-[20px]" />
              </div>
              <button
                type="button"
                aria-label="Switch workspace"
                onClick={() => setActiveView('workspace-switcher')}
                className="inline-flex items-center gap-gutter-xs min-h-[40px] px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-low/70 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container transition-colors min-w-0"
              >
                <span className="font-label text-label-lg truncate">{activeWorkspace.shortName}</span>
                <Icon name="expand_more" className="text-[18px] text-light-on-surface-variant shrink-0" />
              </button>
            </div>

            <div className="flex items-center gap-gutter-xs shrink-0 relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                  if (!notifOpen && unreadCount > 0) markNotificationsRead();
                }}
                className="relative inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface"
              >
                <Icon name="notifications" className="text-[20px]" />
                {unreadCount > 0 && (
                  <span className="absolute top-2.5 right-2.5 inline-block w-2 h-2 rounded-full bg-light-error" />
                )}
              </button>
              <button
                type="button"
                aria-label="Account profile"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="w-10 h-10 rounded-full bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center font-label text-label-lg"
              >
                <span>{state.user.initials}</span>
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-12 w-72 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant shadow-lg p-gutter-md z-50 flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between pb-gutter-xs border-b border-light-outline-variant">
                    <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                      Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="font-label text-label-sm text-light-primary dark:text-dark-primary"
                    >
                      Close
                    </button>
                  </div>
                  {state.notifications.length === 0 && (
                    <p className="py-gutter-sm font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      No notifications yet.
                    </p>
                  )}
                  {state.notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        if (n.view) setActiveView(n.view);
                      }}
                      className="text-left p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container"
                    >
                      <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                        {n.title}
                      </p>
                      <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {n.body}
                      </p>
                    </button>
                  ))}
                </div>
              )}

              {profileOpen && (
                <div className="absolute right-0 top-12 w-60 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant shadow-lg p-gutter-md z-50 flex flex-col gap-gutter-sm">
                  <div className="pb-gutter-xs border-b border-light-outline-variant">
                    <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                      {state.user.name}
                    </p>
                    <p className="font-label text-label-sm text-light-on-surface-variant truncate">
                      {state.user.emailOrPhone}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      toggleDarkMode();
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-gutter-sm py-2 rounded hover:bg-light-surface-container-low font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                  >
                    <Icon name={state.darkMode ? 'light_mode' : 'dark_mode'} className="text-[18px]" />
                    <span>{state.darkMode ? 'Light theme' : 'Dark theme'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      refreshData();
                      setProfileOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-gutter-sm py-2 rounded hover:bg-light-surface-container-low font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                  >
                    <Icon name="refresh" className="text-[18px]" />
                    <span>Refresh data</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      signOut();
                    }}
                    className="w-full flex items-center gap-2 px-gutter-sm py-2 rounded hover:bg-light-error-container/60 font-label text-label-md text-light-error"
                  >
                    <Icon name="logout" className="text-[18px]" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          </header>
        )}

        {/* Main Viewport */}
        <main className={`flex-1 w-full max-w-[1200px] mx-auto ${hideMobileChrome ? 'pb-8' : 'pb-24'} lg:pb-8 lg:p-page-margin-desktop`}>
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      {!hideMobileChrome && (
        <nav
          aria-label={isBusiness ? 'Business navigation' : 'Primary navigation'}
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/90 backdrop-blur-md border-t border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-sm py-gutter-xs grid grid-cols-5 items-center"
        >
          {isBusiness ? (
            <>
              <button
                type="button"
                onClick={() => setActiveView('dashboard')}
                className={`flex flex-col items-center justify-center min-h-[48px] ${
                  state.activeView === 'dashboard'
                    ? 'text-light-primary dark:text-dark-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <Icon name="storefront" filled={state.activeView === 'dashboard'} className="text-[22px]" />
                <span className="font-label text-label-sm">Shop</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('transactions')}
                className={`flex flex-col items-center justify-center min-h-[48px] ${
                  state.activeView === 'transactions'
                    ? 'text-light-primary dark:text-dark-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <Icon name="receipt_long" filled={state.activeView === 'transactions'} className="text-[22px]" />
                <span className="font-label text-label-sm">Records</span>
              </button>
              <div className="flex items-center justify-center">
                <button
                  type="button"
                  aria-label="Record sale"
                  onClick={() => setActiveView('record-sale')}
                  className="w-12 h-12 rounded-full bg-light-primary text-light-on-primary shadow-sm flex items-center justify-center hover:bg-light-primary-container active:scale-95 transition-transform"
                >
                  <Icon name="add" className="text-[26px]" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('products')}
                className={`flex flex-col items-center justify-center min-h-[48px] ${
                  state.activeView === 'products'
                    ? 'text-light-primary dark:text-dark-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <Icon name="inventory_2" filled={state.activeView === 'products'} className="text-[22px]" />
                <span className="font-label text-label-sm">Stock</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('reports')}
                className={`flex flex-col items-center justify-center min-h-[48px] ${
                  state.activeView === 'reports'
                    ? 'text-light-primary dark:text-dark-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <Icon name="bar_chart" filled={state.activeView === 'reports'} className="text-[22px]" />
                <span className="font-label text-label-sm">Reports</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setActiveView('dashboard')}
                className={`flex flex-col items-center justify-center min-h-[48px] ${
                  state.activeView === 'dashboard'
                    ? 'text-light-primary dark:text-dark-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <Icon name="home" filled={state.activeView === 'dashboard'} className="text-[22px]" />
                <span className="font-label text-label-sm">Home</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('transactions')}
                className={`flex flex-col items-center justify-center min-h-[48px] ${
                  state.activeView === 'transactions'
                    ? 'text-light-primary dark:text-dark-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <Icon name="receipt_long" filled={state.activeView === 'transactions'} className="text-[22px]" />
                <span className="font-label text-label-sm">History</span>
              </button>
              <div className="flex items-center justify-center">
                <button
                  type="button"
                  aria-label="Add transaction"
                  onClick={() => {
                    setAddTxInitialType('Expense');
                    setActiveView('add-transaction');
                  }}
                  className="w-12 h-12 rounded-full bg-light-primary text-light-on-primary shadow-sm flex items-center justify-center hover:bg-light-primary-container active:scale-95 transition-transform"
                >
                  <Icon name="add" className="text-[26px]" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('grocery')}
                className={`flex flex-col items-center justify-center min-h-[48px] ${
                  state.activeView === 'grocery'
                    ? 'text-light-primary dark:text-dark-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <Icon name="shopping_basket" filled={state.activeView === 'grocery'} className="text-[22px]" />
                <span className="font-label text-label-sm">Grocery</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('household')}
                className={`flex flex-col items-center justify-center min-h-[48px] ${
                  state.activeView === 'household'
                    ? 'text-light-primary dark:text-dark-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <Icon name="group" filled={state.activeView === 'household'} className="text-[22px]" />
                <span className="font-label text-label-sm">Family</span>
              </button>
            </>
          )}
        </nav>
      )}

      {/* Global Toast */}
      {toast.visible && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 lg:left-auto lg:translate-x-0 lg:right-6 z-50 w-[calc(100%-32px)] max-w-[358px] lg:w-auto px-gutter-lg py-gutter-md rounded-md bg-light-inverse-surface text-light-inverse-on-surface shadow-md flex items-center justify-between gap-gutter-sm"
        >
          <span className="font-label text-label-md">{toast.message}</span>
          {toast.kind === 'error' ? (
            <Icon name="error" className="text-[18px] text-light-error-container shrink-0" />
          ) : (
            <Icon name="check_circle" className="text-[18px] text-light-inverse-primary shrink-0" />
          )}
        </div>
      )}
    </div>
  );
};
