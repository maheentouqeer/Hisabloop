import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type {
  AiSaveEntry,
  AppState,
  AppView,
  BusinessSummary,
  DailyClosingRecord,
  GroceryItem,
  Product,
  Transaction,
  TransactionType,
  Workspace,
  WorkspaceMode,
} from '../types.ts';
import type { Database } from '../../docs/database.types.ts';
import { getInitials } from '../utils/format.ts';
import { MONTH_OPTIONS } from '../lib/dates.ts';
import { supabase } from '../lib/supabase.ts';
import * as backend from '../lib/backend.ts';

type CategoryRow = Database['public']['Tables']['categories']['Row'];

// Only UI preferences live in the browser; all records live in Supabase.
const PREFS_KEY = 'hisabsaathi_prefs_v2';

export type ToastKind = 'success' | 'error';

interface ToastState {
  message: string;
  visible: boolean;
  kind: ToastKind;
}

interface AppContextValue {
  state: AppState;
  activeWorkspace: Workspace;
  /** False until the session check (and, when signed in, the first load) finishes. */
  ready: boolean;
  /** True while a workspace's records are being (re)loaded. */
  loading: boolean;
  toast: ToastState;
  /** kind 'error' shows a warning icon instead of the green tick. */
  showToast: (message: string, kind?: ToastKind) => void;
  setActiveView: (view: AppView) => void;
  setSelectedMonth: (monthKey: string) => void;
  toggleDarkMode: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<void>;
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
  updateCategoryLimits: (limits: Record<string, number>) => void;
  markNotificationsRead: () => void;
  refreshData: () => void;
  /** Backend category names for an entry type in the active workspace. */
  categoryOptions: (type: TransactionType) => string[];
  /** Active shop's products with live stock (empty for a Home). */
  products: Product[];
  /** Increases after every reload of the active workspace's records. */
  dataVersion: number;
  addProduct: (input: backend.ProductInput) => Promise<string | null>;
  updateProduct: (productId: string, input: backend.ProductInput) => Promise<boolean>;
  /** Record a product sale or stock purchase; resolves true when saved. */
  recordStockEntry: (kind: 'sale' | 'purchase', entry: Omit<backend.StockEntry, 'workspaceId'>) => Promise<boolean>;
  /** Save the entries confirmed on the AI review screen; reloads once at the end. */
  saveAiEntries: (entries: AiSaveEntry[]) => Promise<{ saved: number; errors: string[]; failed: number[] }>;
  /** Backend-calculated shop totals (incl. real profit) for the active shop. */
  getBusinessSummary: (from: string, to: string) => Promise<BusinessSummary | null>;
  /** Map free text (e.g. an AI suggestion) to the closest backend category name. */
  matchCategory: (type: TransactionType, name: string) => string;
  aiDraftSentence: string;
  setAiDraftSentence: (sentence: string) => void;
  addTxInitialType: 'Expense' | 'Income' | 'Purchase';
  setAddTxInitialType: (t: 'Expense' | 'Income' | 'Purchase') => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const EMPTY_WORKSPACE: Workspace = {
  id: '',
  name: '',
  shortName: '',
  mode: 'home',
  monthlyBudgetLimit: 0,
  openingCash: 0,
  members: [],
};

const VIEWS: AppView[] = [
  'dashboard', 'transactions', 'grocery', 'shopping', 'budget', 'household', 'reports', 'ai-assistant',
  'add-transaction', 'record-sale', 'record-purchase', 'products', 'daily-closing', 'workspace-switcher',
];

function loadPrefs(): { darkMode: boolean; activeWorkspaceId: string; activeView: AppView } {
  // Demo data from the early mock-up; the app now reads everything from Supabase.
  try {
    localStorage.removeItem('hisabsaathi_state_v1');
  } catch {
    // Ignore storage errors.
  }
  const prefs = { darkMode: false, activeWorkspaceId: '', activeView: 'dashboard' as AppView };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (typeof saved.darkMode === 'boolean') prefs.darkMode = saved.darkMode;
      if (typeof saved.activeWorkspaceId === 'string') prefs.activeWorkspaceId = saved.activeWorkspaceId;
      if (VIEWS.includes(saved.activeView)) prefs.activeView = saved.activeView;
    }
  } catch {
    // Ignore unreadable preferences.
  }
  return prefs;
}

function initialState(): AppState {
  const prefs = loadPrefs();
  return {
    isAuthenticated: false,
    user: { id: '', name: '', emailOrPhone: '', initials: '' },
    workspaces: [],
    activeWorkspaceId: prefs.activeWorkspaceId,
    // Reopen the page you were on (falls back to the dashboard if the workspace changed).
    activeView: prefs.activeView,
    selectedMonth: MONTH_OPTIONS[0].key,
    darkMode: prefs.darkMode,
    transactions: [],
    groceryItems: [],
    closingRecords: [],
    notifications: [],
  };
}

function errorMessage(err: unknown): string {
  if (!(err instanceof Error)) return 'Something went wrong. Please try again.';
  // The backend says "Voiding"; on screen the button is "Delete".
  return err.message.replace(/^Voiding would reduce stock below zero for (.+?)\.?$/, 'Deleting this would make $1 stock go below zero.');
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppState>(initialState);
  const [session, setSession] = useState<Session | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [workspacesLoaded, setWorkspacesLoaded] = useState(false);
  // Bumped on every workspace-list load, so the active records reload too.
  const [workspacesVersion, setWorkspacesVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<Map<string, backend.WorkspaceMeta>>(new Map());
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [dataVersion, setDataVersion] = useState(0);
  const [toast, setToast] = useState<ToastState>({ message: '', visible: false, kind: 'success' });
  // A sentence handed to the AI screen to read straight away ('' = none).
  const [aiDraftSentence, setAiDraftSentence] = useState('');
  const [addTxInitialType, setAddTxInitialType] = useState<'Expense' | 'Income' | 'Purchase'>('Expense');
  // Ignores results of a load that a newer load has replaced.
  const loadSeq = useRef(0);
  // First-login setup must run once even if loads overlap (React dev mode
  // runs effects twice), or a new user would get two Homes and two Shops.
  const starterSetup = useRef<Promise<void> | null>(null);

  const userId = session?.user.id ?? '';

  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ darkMode: state.darkMode, activeWorkspaceId: state.activeWorkspaceId, activeView: state.activeView })
      );
    } catch {
      // Ignore storage quota errors.
    }
  }, [state.darkMode, state.activeWorkspaceId, state.activeView]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', state.darkMode);
  }, [state.darkMode]);

  const showToast = useCallback((message: string, kind: ToastKind = 'success') => {
    setToast({ message, visible: true, kind });
  }, []);

  useEffect(() => {
    if (!toast.visible) return;
    const timer = window.setTimeout(() => setToast((prev) => ({ ...prev, visible: false })), 2600);
    return () => window.clearTimeout(timer);
  }, [toast.visible, toast.message]);

  // ---- Session -----------------------------------------------------------

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionChecked(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  // ---- Loading -----------------------------------------------------------

  /** Load the user's workspaces; give a brand-new user a Home and a Shop. */
  const loadWorkspaces = useCallback(async (): Promise<void> => {
    if (!session) return;
    const user = session.user;
    const [{ data: profile }, cats] = await Promise.all([
      supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
      backend.loadCategories(),
    ]);
    const name = profile?.display_name || user.email?.split('@')[0] || 'You';
    let loaded = await backend.loadWorkspaces(user.id, state.selectedMonth);
    if (loaded.workspaces.length === 0) {
      const first = name.split(' ')[0];
      starterSetup.current ??= (async () => {
        await backend.createWorkspace(`${first}'s Home`, 'home');
        await backend.createWorkspace(`${first}'s Shop`, 'business');
      })();
      await starterSetup.current;
      loaded = await backend.loadWorkspaces(user.id, state.selectedMonth);
    }
    setCategories(cats);
    setMeta(loaded.meta);
    setState((prev) => ({
      ...prev,
      isAuthenticated: true,
      user: { id: user.id, name, emailOrPhone: user.email ?? '', initials: getInitials(name) },
      workspaces: loaded.workspaces,
      activeWorkspaceId: loaded.workspaces.some((w) => w.id === prev.activeWorkspaceId)
        ? prev.activeWorkspaceId
        : loaded.workspaces[0]?.id ?? '',
      // A saved page belongs to the saved workspace; with another one, start on its dashboard.
      activeView: loaded.workspaces.some((w) => w.id === prev.activeWorkspaceId) ? prev.activeView : 'dashboard',
    }));
    setWorkspacesLoaded(true);
    setWorkspacesVersion((v) => v + 1);
    // session and month are the only inputs; the state setter is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, state.selectedMonth]);

  /** Load the active workspace's records. */
  const loadActiveData = useCallback(async (): Promise<void> => {
    const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
    const wsMeta = ws && meta.get(ws.id);
    if (!ws || !wsMeta) return;
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const [transactions, groceryItems, closingRecords, openingCash, shopProducts] = await Promise.all([
        backend.loadTransactions(ws, wsMeta),
        ws.mode === 'home' ? backend.loadGroceryItems(ws.id, wsMeta) : Promise.resolve([]),
        ws.mode === 'business' ? backend.loadClosings(ws.id) : Promise.resolve([]),
        ws.mode === 'business' ? backend.loadCashOpening(wsMeta) : Promise.resolve(ws.openingCash),
        ws.mode === 'business' ? backend.loadProducts(ws.id) : Promise.resolve([]),
      ]);
      if (seq !== loadSeq.current) return;
      setProducts(shopProducts);
      setDataVersion((v) => v + 1);
      setState((prev) => ({
        ...prev,
        transactions,
        groceryItems,
        closingRecords,
        workspaces: prev.workspaces.map((w) => (w.id === ws.id ? { ...w, openingCash } : w)),
      }));
    } catch (err) {
      if (seq === loadSeq.current) showToast(errorMessage(err), 'error');
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [state.workspaces, state.activeWorkspaceId, meta, showToast]);

  useEffect(() => {
    if (!sessionChecked) return;
    if (!session) {
      setWorkspacesLoaded(false);
      setMeta(new Map());
      setState((prev) => ({
        ...initialState(),
        darkMode: prev.darkMode,
        activeWorkspaceId: prev.activeWorkspaceId,
      }));
      return;
    }
    loadWorkspaces().catch((err) => {
      showToast(errorMessage(err), 'error');
      setWorkspacesLoaded(true);
    });
  }, [sessionChecked, session, loadWorkspaces, showToast]);

  // Reload records when the active workspace changes (not on every workspace
  // list update, which would loop: loading records updates openingCash).
  const activeKey = `${state.activeWorkspaceId}|${workspacesVersion}`;
  useEffect(() => {
    if (workspacesLoaded) loadActiveData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, workspacesLoaded]);

  const refreshData = useCallback(() => {
    loadWorkspaces()
      .then(() => loadActiveData())
      .catch((err) => showToast(errorMessage(err), 'error'));
  }, [loadWorkspaces, loadActiveData, showToast]);

  // ---- Derived -----------------------------------------------------------

  const activeWorkspace = useMemo(
    () => state.workspaces.find((w) => w.id === state.activeWorkspaceId) || state.workspaces[0] || EMPTY_WORKSPACE,
    [state.workspaces, state.activeWorkspaceId]
  );
  const activeMeta = meta.get(activeWorkspace.id);

  const categoryOptions = useCallback(
    (type: TransactionType) => backend.categoryNames(categories, activeWorkspace.id, activeWorkspace.mode, type),
    [categories, activeWorkspace.id, activeWorkspace.mode]
  );

  const matchCategory = useCallback(
    (type: TransactionType, name: string) =>
      backend.matchCategoryName(categories, activeWorkspace.id, activeWorkspace.mode, type, name),
    [categories, activeWorkspace.id, activeWorkspace.mode]
  );

  /** Run a write, then reload the active workspace's records. */
  const mutate = useCallback(
    async (work: () => Promise<unknown>, successMessage?: string) => {
      try {
        await work();
        if (successMessage) showToast(successMessage);
        await loadActiveData();
      } catch (err) {
        showToast(errorMessage(err), 'error');
      }
    },
    [loadActiveData, showToast]
  );

  // ---- UI state ----------------------------------------------------------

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

  const markNotificationsRead = useCallback(() => {
    setState((prev) => ({ ...prev, notifications: prev.notifications.map((n) => ({ ...n, unread: false })) }));
  }, []);

  // ---- Auth --------------------------------------------------------------

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
  }, []);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: fullName.trim() } },
    });
    if (error) throw error;
    if (!data.session) {
      throw new Error('Account created. Check your email to confirm it, then sign in.');
    }
  }, []);

  const signOut = useCallback(() => {
    supabase.auth.signOut().catch((err) => showToast(errorMessage(err), 'error'));
  }, [showToast]);

  // ---- Workspaces --------------------------------------------------------

  const switchWorkspace = useCallback(
    (workspaceId: string) => {
      const target = state.workspaces.find((w) => w.id === workspaceId);
      if (!target) return;
      setState((prev) => ({ ...prev, activeWorkspaceId: workspaceId, activeView: 'dashboard' }));
      showToast(`Switched to ${target.name}`);
    },
    [state.workspaces, showToast]
  );

  const switchMode = useCallback(
    (mode: WorkspaceMode) => {
      const target = state.workspaces.find((w) => w.mode === mode);
      if (target) switchWorkspace(target.id);
    },
    [state.workspaces, switchWorkspace]
  );

  const openWorkspace = useCallback(
    async (workspaceId: string) => {
      await loadWorkspaces();
      setState((prev) => ({ ...prev, activeWorkspaceId: workspaceId, activeView: 'dashboard' }));
    },
    [loadWorkspaces]
  );

  const createWorkspace = useCallback(
    (name: string, mode: WorkspaceMode, initialAmount: number) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      // For a shop the amount is the cash drawer's starting balance. Home
      // budgets are set per category on the budget screen.
      backend
        .createWorkspace(cleanName, mode, mode === 'business' ? initialAmount : 0)
        .then(openWorkspace)
        .then(() => showToast(`Created ${cleanName}`))
        .catch((err) => showToast(errorMessage(err), 'error'));
    },
    [openWorkspace, showToast]
  );

  const joinWorkspaceByCode = useCallback(
    (code: string) => {
      // Real codes are 8 letters/digits; ignore spaces or dashes people add.
      const cleanCode = code.replace(/[\s-]/g, '').toUpperCase();
      if (cleanCode.length !== 8) return false;
      backend
        .joinWorkspace(cleanCode)
        .then(openWorkspace)
        .then(() => showToast('Joined workspace'))
        .catch((err) => showToast(errorMessage(err), 'error'));
      return true;
    },
    [openWorkspace, showToast]
  );

  // ---- Transactions ------------------------------------------------------

  const addTransaction = useCallback(
    (tx: Omit<Transaction, 'id'>) => {
      const ws = state.workspaces.find((w) => w.id === tx.workspaceId);
      const wsMeta = meta.get(tx.workspaceId);
      if (!ws || !wsMeta) return;
      mutate(
        () => backend.createTransaction(tx, ws.mode, wsMeta, categories, userId),
        `Saved ${tx.type.toLowerCase()} · Rs. ${tx.amount.toLocaleString('en-US')}`
      );
    },
    [state.workspaces, meta, categories, userId, mutate]
  );

  const updateTransaction = useCallback(
    (tx: Transaction) => {
      mutate(() => backend.updateTransaction(tx, activeWorkspace.mode, categories), 'Transaction updated');
    },
    [activeWorkspace.mode, categories, mutate]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      const tx = state.transactions.find((t) => t.id === id);
      if (!tx) return;
      mutate(() => backend.voidTransaction(tx, activeWorkspace.mode), 'Transaction deleted');
    },
    [state.transactions, activeWorkspace.mode, mutate]
  );

  // ---- Grocery -----------------------------------------------------------

  const addGroceryItem = useCallback(
    (item: Omit<GroceryItem, 'id'>) => {
      mutate(() => backend.addGroceryItem(item, userId), `Added "${item.name}" to shared list`);
    },
    [userId, mutate]
  );

  const toggleGroceryPurchased = useCallback(
    (id: string, actualPrice?: number) => {
      const item = state.groceryItems.find((g) => g.id === id);
      if (!item) return;
      const purchased = !item.purchased;
      mutate(
        () =>
          backend.updateGroceryItem(item, {
            purchased,
            actualPrice: purchased ? actualPrice ?? (item.actualPrice || item.estimatedPrice) : undefined,
          }),
        purchased ? `${item.name} marked purchased` : `${item.name} moved back to pending`
      );
    },
    [state.groceryItems, mutate]
  );

  const updateGroceryActualPrice = useCallback(
    (id: string, actualPrice: number) => {
      const item = state.groceryItems.find((g) => g.id === id);
      if (!item) return;
      const price = Math.max(0, actualPrice);
      // Update the screen at once (this fires on every keystroke), then save.
      setState((prev) => ({
        ...prev,
        groceryItems: prev.groceryItems.map((g) => (g.id === id ? { ...g, actualPrice: price } : g)),
      }));
      backend.updateGroceryItem(item, { actualPrice: price }).catch((err) => showToast(errorMessage(err), 'error'));
    },
    [state.groceryItems, showToast]
  );

  const deleteGroceryItem = useCallback(
    (id: string) => {
      const item = state.groceryItems.find((g) => g.id === id);
      if (!item) return;
      mutate(() => backend.updateGroceryItem(item, { removed: true }), 'Item removed from grocery list');
    },
    [state.groceryItems, mutate]
  );

  const convertPurchasedGroceriesToExpense = useCallback(
    (itemIds?: string[]) => {
      const items = state.groceryItems.filter(
        (g) =>
          g.workspaceId === activeWorkspace.id &&
          g.purchased &&
          !g.convertedToExpense &&
          (!itemIds || itemIds.includes(g.id))
      );
      if (items.length === 0 || !activeMeta) return 0;
      const total = items.reduce((sum, i) => sum + (i.actualPrice || i.estimatedPrice), 0);
      mutate(
        () => backend.completeShoppingTrip(activeWorkspace.id, items, activeMeta, userId),
        `Recorded Rs. ${total.toLocaleString('en-US')} grocery expense`
      );
      return total;
    },
    [state.groceryItems, activeWorkspace.id, activeMeta, userId, mutate]
  );

  // ---- Shop and budgets --------------------------------------------------

  /** Run a write that a form waits on; reload on success, toast on failure. */
  const submit = useCallback(
    async (work: () => Promise<unknown>, successMessage: string): Promise<boolean> => {
      try {
        await work();
        showToast(successMessage);
        await loadActiveData();
        return true;
      } catch (err) {
        showToast(errorMessage(err), 'error');
        return false;
      }
    },
    [loadActiveData, showToast]
  );

  // Products cannot be deleted, so two with the same name would stay forever.
  const sameNameProduct = useCallback(
    (name: string, exceptId?: string) => {
      const key = name.trim().toLowerCase();
      return products.find((p) => p.id !== exceptId && p.name.trim().toLowerCase() === key);
    },
    [products]
  );

  const addProduct = useCallback(
    async (input: backend.ProductInput) => {
      if (sameNameProduct(input.name)) {
        showToast(`You already have a product called ${input.name.trim()}`, 'error');
        return null;
      }
      try {
        const id = await backend.createProduct(activeWorkspace.id, input);
        setProducts(await backend.loadProducts(activeWorkspace.id));
        showToast(`Added product ${input.name.trim()}`);
        return id;
      } catch (err) {
        showToast(errorMessage(err), 'error');
        return null;
      }
    },
    [activeWorkspace.id, showToast, sameNameProduct]
  );

  const updateProduct = useCallback(
    async (productId: string, input: backend.ProductInput) => {
      if (sameNameProduct(input.name, productId)) {
        showToast(`You already have a product called ${input.name.trim()}`, 'error');
        return false;
      }
      return submit(() => backend.updateProduct(productId, input), 'Product updated');
    },
    [submit, sameNameProduct, showToast]
  );

  const recordStockEntry = useCallback(
    (kind: 'sale' | 'purchase', entry: Omit<backend.StockEntry, 'workspaceId'>) => {
      if (!activeMeta) return Promise.resolve(false);
      const total = entry.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
      return submit(
        () => backend.recordStockEntry(kind, { ...entry, workspaceId: activeWorkspace.id }, activeMeta),
        `Saved ${kind} · Rs. ${total.toLocaleString('en-US')}`
      );
    },
    [activeMeta, activeWorkspace.id, submit]
  );

  const saveAiEntries = useCallback(
    async (entries: AiSaveEntry[]) => {
      const errors: string[] = [];
      const failed: number[] = [];
      let saved = 0;
      if (!activeMeta) {
        return { saved, errors: ['This workspace is still loading. Try again.'], failed: entries.map((_, i) => i) };
      }
      // A new product named twice in one batch is created only once.
      const createdProducts = new Map<string, string>();
      for (const [index, entry] of entries.entries()) {
        try {
          if (entry.kind === 'tx') {
            await backend.createTransaction(entry.tx, activeWorkspace.mode, activeMeta, categories, userId);
          } else {
            let productId = entry.productId;
            if (!productId && entry.newProduct) {
              const key = entry.newProduct.name.trim().toLowerCase();
              productId =
                createdProducts.get(key) ??
                sameNameProduct(entry.newProduct.name)?.id ??
                (await backend.createProduct(activeWorkspace.id, { name: entry.newProduct.name, unit: entry.newProduct.unit }));
              createdProducts.set(key, productId);
            }
            if (!productId) throw new Error('Pick a product');
            await backend.recordStockEntry(
              entry.stockKind,
              {
                workspaceId: activeWorkspace.id,
                lines: [{ productId, quantity: entry.quantity, unitPrice: entry.unitPrice }],
                paymentMethod: entry.paymentMethod,
                partyName: entry.partyName,
                description: entry.description,
                dateISO: entry.dateISO,
              },
              activeMeta
            );
          }
          saved += 1;
        } catch (err) {
          errors.push(`${entry.label}: ${errorMessage(err)}`);
          failed.push(index);
        }
      }
      await loadActiveData();
      return { saved, errors, failed };
    },
    [activeMeta, activeWorkspace.id, activeWorkspace.mode, categories, userId, loadActiveData, sameNameProduct]
  );

  const getBusinessSummary = useCallback(
    async (from: string, to: string) => {
      if (activeWorkspace.mode !== 'business' || !activeWorkspace.id) return null;
      try {
        return await backend.loadBusinessSummary(activeWorkspace.id, from, to);
      } catch {
        return null;
      }
    },
    [activeWorkspace.id, activeWorkspace.mode]
  );

  const completeDailyClosing = useCallback(
    (record: Omit<DailyClosingRecord, 'id'>) => {
      if (!activeMeta) return;
      mutate(() => backend.saveClosing(activeMeta, record.actualClosingCash), 'Daily cash closing completed');
    },
    [activeMeta, mutate]
  );

  const updateCategoryLimits = useCallback(
    (limits: Record<string, number>) => {
      mutate(async () => {
        await backend.saveCategoryBudgets(activeWorkspace.id, state.selectedMonth, limits, categories, userId);
        await loadWorkspaces();
      }, 'Category budget limits updated');
    },
    [activeWorkspace.id, state.selectedMonth, categories, userId, loadWorkspaces, mutate]
  );

  const value: AppContextValue = {
    state,
    activeWorkspace,
    ready: sessionChecked && (!session || workspacesLoaded),
    loading,
    toast,
    showToast,
    setActiveView,
    setSelectedMonth,
    toggleDarkMode,
    signIn,
    signUp,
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
    updateCategoryLimits,
    markNotificationsRead,
    refreshData,
    categoryOptions,
    products,
    dataVersion,
    addProduct,
    updateProduct,
    recordStockEntry,
    saveAiEntries,
    getBusinessSummary,
    matchCategory,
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
