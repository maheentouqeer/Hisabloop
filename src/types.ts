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

export interface ExtractedTransaction {
  amount: number;
  type: TransactionType;
  category: string;
  dateLabel: string;
  description: string;
  targetMode: WorkspaceMode;
  paymentMethod: PaymentMethod;
  confidence: 'High' | 'Medium' | 'Low';
}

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
