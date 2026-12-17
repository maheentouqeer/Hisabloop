import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { INITIAL_APP_STATE } from '../data/sampleData.ts';
import type {
  AppState,
  AppView,
  DailyClosingRecord,
  GroceryItem,
  Transaction,
  Workspace,
  WorkspaceMode,
} from '../types.ts';
import { getInitials } from '../utils/format.ts';

const STORAGE_KEY = 'hisabsaathi_state_v1';

interface ToastState {
  message: string;
  visible: boolean;
}

interface AppContextValue {
  state: AppState;
  activeWorkspace: Workspace;
  toast: ToastState;
  showToast: (message: string) => void;
  setActiveView: (view: AppView) => void;
  setSelectedMonth: (monthKey: string) => void;
  toggleDarkMode: () => void;
  signIn: (emailOrPhone: string, fullName?: string) => void;
  signOut: () => void;
  switchWorkspace: (workspaceId: string) => void;
  switchMode: (mode: WorkspaceMode) => void;
  createWorkspace: (name: string, mode: WorkspaceMode, initialAmount: number) => void;
  joinWorkspaceByCode: (code: string) => boolean;
  addTransaction: (tx: Omit<Transaction, 'id'>) => void;
  updateTransaction: (tx: Transaction) => void;
  deleteTransaction: (id: string) => void;
  addGroceryItem: (item: Omit<GroceryItem, 'id'>) => void;
  toggleGroceryPurchased: (id: string, actualPrice?: number) => void;
  updateGroceryActualPrice: (id: string, actualPrice: number) => void;
  deleteGroceryItem: (id: string) => void;
  convertPurchasedGroceriesToExpense: (itemIds?: string[]) => number;
  completeDailyClosing: (record: Omit<DailyClosingRecord, 'id'>) => void;
  updateBudgetLimit: (limit: number) => void;
  updateCategoryLimits: (limits: Record<string, number>) => void;
  addHouseholdMember: (name: string, role: 'Contributor' | 'Member') => void;
  markNotificationsRead: () => void;
  resetDemoData: () => void;
  aiDraftSentence: string;
  setAiDraftSentence: (sentence: string) => void;
  addTxInitialType: 'Expense' | 'Income' | 'Purchase';
  setAddTxInitialType: (t: 'Expense' | 'Income' | 'Purchase') => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadPersistedState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_APP_STATE;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      ...INITIAL_APP_STATE,
      ...parsed,
      workspaces: parsed.workspaces?.length ? parsed.workspaces : INITIAL_APP_STATE.workspaces,
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : INITIAL_APP_STATE.transactions,
      groceryItems: Array.isArray(parsed.groceryItems) ? parsed.groceryItems : INITIAL_APP_STATE.groceryItems,
      closingRecords: Array.isArray(parsed.closingRecords)
        ? parsed.closingRecords
        : INITIAL_APP_STATE.closingRecords,
      notifications: Array.isArray(parsed.notifications)
        ? parsed.notifications
        : INITIAL_APP_STATE.notifications,
    };
  } catch {
    return INITIAL_APP_STATE;
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppState>(loadPersistedState);
  const [toast, setToast] = useState<ToastState>({ message: '', visible: false });
  const [aiDraftSentence, setAiDraftSentence] = useState('Aaj 1200 ki bijli ka bill pay kiya.');
  const [addTxInitialType, setAddTxInitialType] = useState<'Expense' | 'Income' | 'Purchase'>('Expense');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  useEffect(() => {
    if (state.darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [state.darkMode]);

  const showToast = useCallback((message: string) => {
    setToast({ message, visible: true });
  }, []);

  useEffect(() => {
    if (!toast.visible) return;
    const timer = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [toast.visible, toast.message]);

  const activeWorkspace = useMemo(() => {
    return state.workspaces.find((w) => w.id === state.activeWorkspaceId) || state.workspaces[0];
  }, [state.workspaces, state.activeWorkspaceId]);

  const setActiveView = useCallback((view: AppView) => {
    setState((prev) => ({ ...prev, activeView: view }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const setSelectedMonth = useCallback((monthKey: string) => {
    setState((prev) => ({ ...prev, selectedMonth: monthKey }));
  }, []);

  const toggleDarkMode = useCallback(() => {
    setState((prev) => ({ ...prev, darkMode: !prev.darkMode }));
  }, []);

  const signIn = useCallback(
    (emailOrPhone: string, fullName?: string) => {
      setState((prev) => {
        const cleanIdentifier = emailOrPhone.trim() || prev.user.emailOrPhone;
        const derivedName =
          fullName?.trim() ||
          (cleanIdentifier.toLowerCase().includes('tariq')
            ? 'Tariq Khan'
            : cleanIdentifier.includes('@')
            ? cleanIdentifier.split('@')[0].replace(/[._]/g, ' ')
            : 'Tariq Khan');
        const formattedName = derivedName
          .split(' ')
          .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
          .join(' ');
        return {
          ...prev,
          isAuthenticated: true,
          activeView: 'dashboard',
          user: {
            id: prev.user.id,
            name: formattedName,
            emailOrPhone: cleanIdentifier,
            initials: getInitials(formattedName),
          },
        };
      });
      showToast('Signed in to Khan Family Home');
    },
    [showToast]
  );

  const signOut = useCallback(() => {
    setState((prev) => ({ ...prev, isAuthenticated: false }));
  }, []);

  const switchWorkspace = useCallback(
    (workspaceId: string) => {
      setState((prev) => {
        const target = prev.workspaces.find((w) => w.id === workspaceId);
        if (!target) return prev;
        return {
          ...prev,
          activeWorkspaceId: workspaceId,
          activeView: 'dashboard',
        };
      });
      const target = state.workspaces.find((w) => w.id === workspaceId);
      if (target) {
        showToast(`Switched to ${target.name}`);
      }
    },
    [state.workspaces, showToast]
  );

  const switchMode = useCallback(
    (mode: WorkspaceMode) => {
      const target = state.workspaces.find((w) => w.mode === mode);
      if (target) {
        switchWorkspace(target.id);
      }
    },
    [state.workspaces, switchWorkspace]
  );

  const createWorkspace = useCallback(
    (name: string, mode: WorkspaceMode, initialAmount: number) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      const newId = `ws-${mode}-${Date.now()}`;
      const codePrefix = cleanName.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'HOME';
      const codeNum = Math.floor(1000 + Math.random() * 9000);
      const newWs: Workspace = {
        id: newId,
        name: cleanName,
        shortName: cleanName.length > 18 ? cleanName.slice(0, 16) + '…' : cleanName,
        mode,
        joinCode: mode === 'home' ? `${codePrefix}-${codeNum}` : undefined,
        monthlyBudgetLimit: mode === 'home' ? initialAmount || 60000 : 0,
        openingCash: mode === 'business' ? initialAmount || 10000 : 0,
        members: [{ id: 'm-owner', name: state.user.name, initials: state.user.initials, role: 'Admin' }],
      };
      setState((prev) => ({
        ...prev,
        workspaces: [...prev.workspaces, newWs],
        activeWorkspaceId: newId,
        activeView: 'dashboard',
      }));
      showToast(`Created ${cleanName}`);
    },
    [state.user.initials, state.user.name, showToast]
  );

  const joinWorkspaceByCode = useCallback(
    (code: string) => {
      const cleanCode = code.trim().toUpperCase();
      if (!cleanCode || cleanCode.length < 4) return false;

      const existing = state.workspaces.find((w) => w.joinCode?.toUpperCase() === cleanCode);
      if (existing) {
        setState((prev) => ({
          ...prev,
          activeWorkspaceId: existing.id,
          activeView: 'dashboard',
        }));
        showToast(`Opened ${existing.name}`);
        return true;
      }

      const newId = `ws-joined-${Date.now()}`;
      const joinedName = cleanCode.startsWith('SHAH') ? 'Shah Family Home' : `Family Home (${cleanCode})`;
      const newWs: Workspace = {
        id: newId,
        name: joinedName,
        shortName: joinedName,
        mode: 'home',
        joinCode: cleanCode,
        monthlyBudgetLimit: 75000,
        openingCash: 0,
        members: [
          { id: 'm-host', name: 'Zainab Shah', initials: 'ZS', role: 'Admin' },
          { id: 'm-you', name: state.user.name, initials: state.user.initials, role: 'Contributor' },
        ],
      };
      setState((prev) => ({
        ...prev,
        workspaces: [...prev.workspaces, newWs],
        activeWorkspaceId: newId,
        activeView: 'dashboard',
      }));
      showToast(`Joined ${joinedName}`);
      return true;
    },
    [state.user.initials, state.user.name, state.workspaces, showToast]
  );

  const addTransaction = useCallback(
    (tx: Omit<Transaction, 'id'>) => {
      const newTx: Transaction = {
        ...tx,
        id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      setState((prev) => ({
        ...prev,
        transactions: [newTx, ...prev.transactions],
      }));
      showToast(`Saved ${tx.type.toLowerCase()} · Rs. ${tx.amount.toLocaleString('en-US')}`);
    },
    [showToast]
  );

  const updateTransaction = useCallback(
    (tx: Transaction) => {
      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((item) => (item.id === tx.id ? tx : item)),
      }));
      showToast('Transaction updated');
    },
    [showToast]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((item) => item.id !== id),
      }));
      showToast('Transaction deleted');
    },
    [showToast]
  );

  const addGroceryItem = useCallback(
    (item: Omit<GroceryItem, 'id'>) => {
      const newItem: GroceryItem = {
        ...item,
        id: `gr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      };
      setState((prev) => ({
        ...prev,
        groceryItems: [newItem, ...prev.groceryItems],
      }));
      showToast(`Added "${item.name}" to shared list`);
    },
    [showToast]
  );

  const toggleGroceryPurchased = useCallback(
    (id: string, actualPrice?: number) => {
      let toggledName = '';
      let nowPurchased = false;
      setState((prev) => ({
        ...prev,
        groceryItems: prev.groceryItems.map((item) => {
          if (item.id !== id) return item;
          toggledName = item.name;
          nowPurchased = !item.purchased;
          return {
            ...item,
            purchased: nowPurchased,
            actualPrice:
              typeof actualPrice === 'number'
                ? actualPrice
                : item.actualPrice || item.estimatedPrice,
            boughtBy: nowPurchased ? prev.user.name.split(' ')[0] : undefined,
          };
        }),
      }));
      if (toggledName) {
        showToast(nowPurchased ? `${toggledName} marked purchased` : `${toggledName} moved back to pending`);
      }
    },
    [showToast]
  );

  const updateGroceryActualPrice = useCallback((id: string, actualPrice: number) => {
    setState((prev) => ({
      ...prev,
      groceryItems: prev.groceryItems.map((item) =>
        item.id === id ? { ...item, actualPrice: Math.max(0, actualPrice) } : item
      ),
    }));
  }, []);

  const deleteGroceryItem = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        groceryItems: prev.groceryItems.filter((item) => item.id !== id),
      }));
      showToast('Item removed from grocery list');
    },
    [showToast]
  );

  const convertPurchasedGroceriesToExpense = useCallback(
    (itemIds?: string[]) => {
      const targetItems = state.groceryItems.filter(
        (g) =>
          g.workspaceId === state.activeWorkspaceId &&
          g.purchased &&
          !g.convertedToExpense &&
          (!itemIds || itemIds.includes(g.id))
      );
      if (targetItems.length === 0) return 0;

      const totalActual = targetItems.reduce((sum, item) => sum + (item.actualPrice || item.estimatedPrice), 0);
      const summaryNames = targetItems
        .slice(0, 2)
        .map((i) => i.name.split(' (')[0])
        .join(', ');
      const extraCount = targetItems.length > 2 ? ` +${targetItems.length - 2} more` : '';

      const newTx: Transaction = {
        id: `tx-groc-${Date.now()}`,
        workspaceId: state.activeWorkspaceId,
        type: 'Expense',
        amount: totalActual,
        category: 'Groceries',
        description: `Grocery Run (${summaryNames}${extraCount})`,
        dateISO: '2026-12-17',
        dateLabel: 'Today',
        memberName: state.user.name,
        scope: 'Shared household',
        paymentMethod: 'Cash',
        monthKey: state.selectedMonth,
      };

      const targetIdSet = new Set(targetItems.map((i) => i.id));
      setState((prev) => ({
        ...prev,
        transactions: [newTx, ...prev.transactions],
        groceryItems: prev.groceryItems.map((item) =>
          targetIdSet.has(item.id) ? { ...item, convertedToExpense: true } : item
        ),
      }));

      showToast(`Recorded Rs. ${totalActual.toLocaleString('en-US')} grocery expense`);
      return totalActual;
    },
    [state.activeWorkspaceId, state.groceryItems, state.selectedMonth, state.user.name, showToast]
  );

  const completeDailyClosing = useCallback(
    (record: Omit<DailyClosingRecord, 'id'>) => {
      const newRecord: DailyClosingRecord = {
        ...record,
        id: `close-${Date.now()}`,
      };
      setState((prev) => ({
        ...prev,
        closingRecords: [
          newRecord,
          ...prev.closingRecords.filter(
            (r) => !(r.workspaceId === record.workspaceId && r.dateISO === record.dateISO)
          ),
        ],
      }));
      showToast('Daily cash closing completed');
    },
    [showToast]
  );

  const updateBudgetLimit = useCallback(
    (limit: number) => {
      setState((prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((ws) =>
          ws.id === prev.activeWorkspaceId ? { ...ws, monthlyBudgetLimit: Math.max(0, limit) } : ws
        ),
      }));
      showToast(`Monthly budget updated to Rs. ${limit.toLocaleString('en-US')}`);
    },
    [showToast]
  );

  const updateCategoryLimits = useCallback(
    (limits: Record<string, number>) => {
      setState((prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((ws) =>
          ws.id === prev.activeWorkspaceId ? { ...ws, categoryLimits: limits } : ws
        ),
      }));
      showToast('Category budget limits updated');
    },
    [showToast]
  );

  const addHouseholdMember = useCallback(
    (name: string, role: 'Contributor' | 'Member') => {
      const cleanName = name.trim();
      if (!cleanName) return;
      setState((prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((ws) =>
          ws.id === prev.activeWorkspaceId
            ? {
                ...ws,
                members: [
                  ...ws.members,
                  {
                    id: `m-${Date.now()}`,
                    name: cleanName,
                    initials: getInitials(cleanName),
                    role,
                  },
                ],
              }
            : ws
        ),
      }));
      showToast(`Added ${cleanName} to household`);
    },
    [showToast]
  );

  const markNotificationsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, unread: false })),
    }));
  }, []);

  const resetDemoData = useCallback(() => {
    const fresh: AppState = {
      ...INITIAL_APP_STATE,
      isAuthenticated: true,
    };
    setState(fresh);
    showToast('Demonstration sample data restored');
  }, [showToast]);

  const value: AppContextValue = {
    state,
    activeWorkspace,
    toast,
    showToast,
    setActiveView,
    setSelectedMonth,
    toggleDarkMode,
    signIn,
    signOut,
    switchWorkspace,
    switchMode,
    createWorkspace,
    joinWorkspaceByCode,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    addGroceryItem,
    toggleGroceryPurchased,
    updateGroceryActualPrice,
    deleteGroceryItem,
    convertPurchasedGroceriesToExpense,
    completeDailyClosing,
    updateBudgetLimit,
    updateCategoryLimits,
    addHouseholdMember,
    markNotificationsRead,
    resetDemoData,
    aiDraftSentence,
    setAiDraftSentence,
    addTxInitialType,
    setAddTxInitialType,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
