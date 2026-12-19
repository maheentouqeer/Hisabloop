import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';
import { selectOnFocus } from '../lib/selectOnFocus.ts';

export const ShoppingModeView: React.FC = () => {
  const {
    state,
    activeWorkspace,
    setActiveView,
    toggleGroceryPurchased,
    updateGroceryActualPrice,
    convertPurchasedGroceriesToExpense,
    showToast,
  } = useApp();

  const workspaceItems = useMemo(
    () => state.groceryItems.filter((g) => g.workspaceId === activeWorkspace.id && !g.convertedToExpense),
    [state.groceryItems, activeWorkspace.id]
  );

  const remainingItems = useMemo(() => workspaceItems.filter((g) => !g.purchased), [workspaceItems]);
  const inCartItems = useMemo(() => workspaceItems.filter((g) => g.purchased), [workspaceItems]);

  const runningActualTotal = useMemo(
    () => inCartItems.reduce((sum, item) => sum + (item.actualPrice || item.estimatedPrice), 0),
    [inCartItems]
  );

  const cartEstTotal = useMemo(
    () => inCartItems.reduce((sum, item) => sum + item.estimatedPrice, 0),
    [inCartItems]
  );

  const delta = runningActualTotal - cartEstTotal;

  const handleConfirmExpense = () => {
    if (inCartItems.length === 0) {
      showToast('Pick at least one item into your cart first', 'error');
      return;
    }
    convertPurchasedGroceriesToExpense(inCartItems.map((i) => i.id));
    setActiveView('grocery');
  };

  return (
    <div className="w-full max-w-[540px] mx-auto flex flex-col pb-40 lg:pb-12">
      {/* Contextual Task Flow Header */}
      <header className="sticky top-0 lg:static z-30 bg-light-surface-container-lowest/85 dark:bg-dark-surface-container/85 backdrop-blur-md border-b lg:border lg:rounded-md border-light-outline-variant/60 dark:border-dark-outline-variant px-page-margin-mobile lg:px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setActiveView('grocery')}
            aria-label="Back to grocery list"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low/70 dark:bg-dark-surface-container-high border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container"
          >
            <Icon name="arrow_back" className="text-[22px]" />
          </button>
          <div>
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Shopping mode
            </h1>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {inCartItems.length} of {workspaceItems.length} items in cart
            </p>
          </div>
        </div>

        <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container">
          <span className="font-label text-label-md">Live sync</span>
        </span>
      </header>

      {/* Main Shopping Checklist */}
      <div className="px-page-margin-mobile lg:px-0 pt-gutter-lg flex flex-col gap-gutter-lg">
        {/* Helper Banner */}
        <div className="px-gutter-md py-gutter-sm rounded-md bg-light-secondary-container/50 dark:bg-dark-secondary-container/40 border border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-gutter-sm">
          <Icon name="touch_app" className="text-[20px] text-light-primary dark:text-dark-primary shrink-0" />
          <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
            Tap an item as you pick it up and adjust the actual price.
          </p>
        </div>

        {/* Remaining Items */}
        <section aria-label="Items to pick up" className="flex flex-col gap-gutter-md">
          <h2 className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Remaining ({remainingItems.length})
          </h2>

          {remainingItems.length === 0 ? (
            <div className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              All items are in your cart! Review actual prices below and confirm your expense.
            </div>
          ) : (
            remainingItems.map((item) => (
              <article
                key={item.id}
                className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
              >
                <div className="flex items-center justify-between gap-gutter-md">
                  <button
                    type="button"
                    onClick={() => toggleGroceryPurchased(item.id, item.estimatedPrice)}
                    aria-label={`Mark ${item.name} as purchased`}
                    className="flex items-center gap-gutter-md text-left flex-1 min-h-[48px]"
                  >
                    <span className="w-9 h-9 rounded border-2 border-light-primary dark:border-dark-primary flex items-center justify-center shrink-0 bg-light-surface dark:bg-dark-surface" />
                    <div>
                      <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                        {item.name}
                      </p>
                      <p className="font-title text-title-md text-light-primary dark:text-dark-primary">
                        {item.quantity} {item.unit}
                      </p>
                    </div>
                  </button>
                  <div className="text-right shrink-0">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Estimated
                    </span>
                    <p className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                      {formatRs(item.estimatedPrice)}
                    </p>
                  </div>
                </div>
              </article>
            ))
          )}
        </section>

        {/* In Cart / Purchased Items */}
        <section aria-label="Items in cart" className="flex flex-col gap-gutter-md">
          <h2 className="font-label text-label-lg text-success">In cart ({inCartItems.length})</h2>

          {inCartItems.length === 0 ? (
            <div className="bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Tap items above to move them into your cart.
            </div>
          ) : (
            inCartItems.map((item) => (
              <article
                key={item.id}
                className="bg-success-container/35 dark:bg-success-container/15 border border-success/40 rounded-md p-gutter-lg flex flex-col gap-gutter-md"
              >
                <div className="flex items-center justify-between gap-gutter-md">
                  <button
                    type="button"
                    onClick={() => toggleGroceryPurchased(item.id)}
                    className="flex items-center gap-gutter-md flex-1 text-left"
                    title="Tap to remove from cart"
                  >
                    <span className="w-9 h-9 rounded bg-success text-on-success flex items-center justify-center shrink-0">
                      <Icon name="check" className="text-[24px]" />
                    </span>
                    <div>
                      <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                        {item.name}
                      </p>
                      <p className="font-title text-title-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {item.quantity} {item.unit} · Est. {formatRs(item.estimatedPrice)}
                      </p>
                    </div>
                  </button>
                </div>
                <label className="flex items-center justify-between gap-gutter-md pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
                  <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    Actual paid (Rs.)
                  </span>
                  <input
                    type="number"
                    onFocus={selectOnFocus}
                    inputMode="numeric"
                    min={0}
                    value={item.actualPrice}
                    onChange={(e) => updateGroceryActualPrice(item.id, Number(e.target.value) || 0)}
                    className="w-32 min-h-[44px] rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-xs text-right font-title text-title-lg text-light-on-surface dark:text-dark-on-surface tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>
              </article>
            ))
          )}
        </section>

        {/* Desktop Inline Checkout Footer */}
        <footer className="hidden lg:flex bg-light-surface-container-lowest/85 dark:bg-dark-surface-container/90 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Running actual total
              </p>
              <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatRs(runningActualTotal)}
              </p>
            </div>
            <div className="text-right">
              <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Est. for cart
              </p>
              <p
                className={`font-title text-title-md tabular-nums ${
                  delta <= 0 ? 'text-success' : 'text-light-error'
                }`}
              >
                {formatRs(cartEstTotal)} ({formatRs(delta, true)})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleConfirmExpense}
            disabled={inCartItems.length === 0}
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-xl py-gutter-md rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-50 transition-colors"
          >
            <Icon name="check_circle" className="text-[20px]" />
            <span className="font-label text-label-lg">
              Confirm {formatRs(runningActualTotal)} household expense
            </span>
          </button>
        </footer>
      </div>

      {/* Mobile Sticky Running Total & Expense Confirmation Dock */}
      <footer className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/90 backdrop-blur-md border-t border-light-outline-variant/60 dark:border-dark-outline-variant p-page-margin-mobile shadow-sm flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Running actual total
            </p>
            <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {formatRs(runningActualTotal)}
            </p>
          </div>
          <div className="text-right">
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Est. for cart
            </p>
            <p className={`font-title text-title-md tabular-nums ${delta <= 0 ? 'text-success' : 'text-light-error'}`}>
              {formatRs(cartEstTotal)} ({formatRs(delta, true)})
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleConfirmExpense}
          disabled={inCartItems.length === 0}
          className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-xl py-gutter-md rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-50 transition-colors"
        >
          <Icon name="check_circle" className="text-[20px]" />
          <span className="font-label text-label-lg">
            Confirm {formatRs(runningActualTotal)} household expense
          </span>
        </button>
      </footer>
    </div>
  );
};
