export type WorkspaceMode = 'home' | 'business';

export type TransactionType = 'Expense' | 'Income' | 'Sale' | 'Purchase';

export type PaymentMethod = 'Cash' | 'Bank / Card' | 'JazzCash';

export type TransactionScope = 'Shared household' | 'Personal only' | 'Shop register';

export type AppView =
  | 'dashboard'
  | 'transactions'
  | 'grocery'
  | 'shopping'
  | 'budget'
  | 'household'
  | 'reports'
  | 'ai-assistant'
  | 'add-transaction'
  | 'record-sale'
  | 'record-purchase'
  | 'products'
  | 'daily-closing'
  | 'workspace-switcher';

export interface UserProfile {
  id: string;
  name: string;
  emailOrPhone: string;
  initials: string;
}

export interface HouseholdMember {
  id: string;
  name: string;
  initials: string;
  role: 'Admin' | 'Contributor' | 'Member';
}

export interface Workspace {
  id: string;
  name: string;
  shortName: string;
  mode: WorkspaceMode;
  joinCode?: string;
  monthlyBudgetLimit: number;
  categoryLimits?: Record<string, number>;
  openingCash: number;
  members: HouseholdMember[];
  isSample?: boolean;
}

export interface Transaction {
  id: string;
  workspaceId: string;
  type: TransactionType;
  amount: number;
  costAmount?: number;
  category: string;
  description: string;
  dateISO: string; // YYYY-MM-DD
  dateLabel: string;
  timeLabel?: string;
  memberName: string;
  scope: TransactionScope;
  paymentMethod: PaymentMethod;
  quantity?: string;
  partyName?: string; // shop customer or supplier
  monthKey: string; // e.g. '2026-12'
}

export interface GroceryItem {
  id: string;
  workspaceId: string;
  name: string;
  quantity: string;
  unit: string;
  estimatedPrice: number;
  actualPrice: number;
  note?: string;
  priority?: boolean;
  addedBy: string;
  purchased: boolean;
  boughtBy?: string;
  convertedToExpense?: boolean;
}

export interface DailyClosingRecord {
  id: string;
  workspaceId: string;
  dateISO: string;
  dateLabel: string;
  openingCash: number;
  cashSales: number;
  cashExpenses: number;
  cashPurchases: number;
  nonCashExcluded: number;
  expectedClosingCash: number;
  actualClosingCash: number;
  difference: number;
  closedAt: string;
  status: 'Open' | 'Closed';
}

/** One entry the AI read from a sentence (POST /api/ai/extract-transaction). */
export interface AiEntry {
  type: TransactionType;
  amount: number;
  /** A category name from the list the app sent; '' for shop sales/purchases. */
  category: string;
  date: string; // YYYY-MM-DD
  description: string;
  paymentMethod: PaymentMethod;
  /** Shop sales/purchases: product name (matched to the shop's list when possible). */
  productName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  /** Customer or supplier, if mentioned. */
  partyName: string;
  confidence: 'High' | 'Medium' | 'Low';
  /** The entry looks like it belongs to the other kind of workspace. */
  otherMode: boolean;
}

/** An entry the user confirmed on the AI review screen, ready to save. */
export type AiSaveEntry =
  | { kind: 'tx'; label: string; tx: Omit<Transaction, 'id'> }
  | {
      kind: 'stock';
      label: string;
      stockKind: 'sale' | 'purchase';
      /** An existing product, or a new one to create first (purchases only). */
      productId?: string;
      newProduct?: { name: string; unit: string };
      quantity: number;
      unitPrice: number;
      paymentMethod: PaymentMethod;
      partyName: string;
      description: string;
      dateISO: string;
    };

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  time: string;
  unread: boolean;
  view?: AppView;
  mode?: WorkspaceMode;
}

export interface AppState {
  isAuthenticated: boolean;
  user: UserProfile;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  activeView: AppView;
  selectedMonth: string; // '2026-12' | '2026-11' | '2026-10'
  darkMode: boolean;
  transactions: Transaction[];
  groceryItems: GroceryItem[];
  closingRecords: DailyClosingRecord[];
  notifications: AppNotification[];
}

/** A shop product with its live stock, as the backend tracks it. */
export interface Product {
  id: string;
  workspaceId: string;
  name: string;
  unit: string;
  /** Stock on hand. */
  currentQty: number;
  /** Weighted-average purchase cost per unit; 0 until first bought. */
  avgUnitCost: number;
  /** Usual selling price per unit; 0 if not set. */
  sellingPrice: number;
  /** Warn when stock falls to this level. */
  reorderLevel: number;
}

/** One line of a sale or purchase: which product, how many, at what price each. */
export interface StockLine {
  productId: string;
  quantity: number;
  unitPrice: number;
}

/** Shop totals for a date range, calculated by the backend (get_business_summary). */
export interface BusinessSummary {
  revenue: number;
  purchases: number;
  operatingExpenses: number;
  /** Cost of the goods sold; null when some sale has no known cost. */
  cogs: number | null;
  /** Revenue minus cost of goods sold; null when data is incomplete. */
  grossProfit: number | null;
  /** Gross profit minus shop expenses; null when data is incomplete. */
  operatingProfit: number | null;
  /** False when a sale in the range has no product cost (e.g. an older free-text sale). */
  dataComplete: boolean;
  lowStock: { productId: string; name: string; unit: string; currentQty: number; reorderLevel: number }[];
}
