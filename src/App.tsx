/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React from 'react';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { WelcomeLogin } from './components/WelcomeLogin.tsx';
import { AppShell } from './components/AppShell.tsx';
import { HomeDashboard } from './components/HomeDashboard.tsx';
import { BusinessDashboard } from './components/BusinessDashboard.tsx';
import { SharedGroceryListView } from './components/SharedGroceryListView.tsx';
import { ShoppingModeView } from './components/ShoppingModeView.tsx';
import { AiAssistantView } from './components/AiAssistantView.tsx';
import { AddTransactionView } from './components/AddTransactionView.tsx';
import { RecordSaleView } from './components/RecordSaleView.tsx';
import { RecordPurchaseView } from './components/RecordPurchaseView.tsx';
import { ProductsView } from './components/ProductsView.tsx';
import { DailyClosingView } from './components/DailyClosingView.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { WorkspaceSwitcherView } from './components/WorkspaceSwitcherView.tsx';
import { FamilyBudgetView } from './components/FamilyBudgetView.tsx';
import { HouseholdView } from './components/HouseholdView.tsx';
import { ReportsView } from './components/ReportsView.tsx';

const AppRouter: React.FC = () => {
  const { state, activeWorkspace, ready } = useApp();

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
        Loading HisabSaathi…
      </div>
    );
  }

  if (!state.isAuthenticated || !activeWorkspace.id) {
    return <WelcomeLogin />;
  }

  const renderActiveView = () => {
    switch (state.activeView) {
      case 'transactions':
        return <TransactionsView />;
      case 'grocery':
        return <SharedGroceryListView />;
      case 'shopping':
        return <ShoppingModeView />;
      case 'ai-assistant':
        return <AiAssistantView />;
      case 'add-transaction':
        return <AddTransactionView />;
      case 'record-sale':
        return <RecordSaleView />;
      case 'record-purchase':
        return <RecordPurchaseView />;
      case 'products':
        return <ProductsView />;
      case 'daily-closing':
        return <DailyClosingView />;
      case 'workspace-switcher':
        return <WorkspaceSwitcherView />;
      case 'budget':
        return <FamilyBudgetView />;
      case 'household':
        return <HouseholdView />;
      case 'reports':
        return <ReportsView />;
      case 'dashboard':
      default:
        return activeWorkspace.mode === 'business' ? <BusinessDashboard /> : <HomeDashboard />;
    }
  };

  return <AppShell>{renderActiveView()}</AppShell>;
};

export default function App() {
  return (
    <AppProvider>
      <AppRouter />
    </AppProvider>
  );
}
