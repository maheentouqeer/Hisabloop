import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';
import { selectOnFocus } from '../lib/selectOnFocus.ts';

export const SharedGroceryListView: React.FC = () => {
  const {
    state,
    activeWorkspace,
    setActiveView,
    addGroceryItem,
    toggleGroceryPurchased,
    deleteGroceryItem,
    convertPurchasedGroceriesToExpense,
    showToast,
  } = useApp();

  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('kg');
  const [estimatedPrice, setEstimatedPrice] = useState('');
  const [note, setNote] = useState('');
  const [priority, setPriority] = useState(false);

  const workspaceItems = useMemo(
    () => state.groceryItems.filter((g) => g.workspaceId === activeWorkspace.id),
    [state.groceryItems, activeWorkspace.id]
  );

  const pendingItems = useMemo(() => workspaceItems.filter((g) => !g.purchased), [workspaceItems]);
  const activePurchasedItems = useMemo(
    () => workspaceItems.filter((g) => g.purchased && !g.convertedToExpense),
    [workspaceItems]
  );
  const recordedItems = useMemo(
    () => workspaceItems.filter((g) => g.purchased && g.convertedToExpense),
    [workspaceItems]
  );

  const pendingEstTotal = useMemo(
    () => pendingItems.reduce((sum, item) => sum + item.estimatedPrice, 0),
    [pendingItems]
  );

  const purchasedEstTotal = useMemo(
    () => activePurchasedItems.reduce((sum, item) => sum + item.estimatedPrice, 0),
    [activePurchasedItems]
  );

  const purchasedActualTotal = useMemo(
    () => activePurchasedItems.reduce((sum, item) => sum + (item.actualPrice || item.estimatedPrice), 0),
    [activePurchasedItems]
  );

  const savedDelta = purchasedEstTotal - purchasedActualTotal;

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      showToast('Enter an item name first', 'error');
      return;
    }
    addGroceryItem({
      workspaceId: activeWorkspace.id,
      name: cleanName,
      quantity: quantity.trim() || '1',
      unit,
      estimatedPrice: Math.max(0, Number(estimatedPrice) || 0),
      actualPrice: Math.max(0, Number(estimatedPrice) || 0),
      note: note.trim() || undefined,
      priority,
      addedBy: state.user.name.split(' ')[0],
      purchased: false,
    });
    setName('');
    setQuantity('');
    setUnit('kg');
    setEstimatedPrice('');
    setNote('');
    setPriority(false);
  };

  const handleShareCode = () => {
    const codeText = activeWorkspace.joinCode
      ? `Join "${activeWorkspace.name}" grocery list on HisabSaathi using code: ${activeWorkspace.joinCode}`
      : `Shared grocery list for ${activeWorkspace.name}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(codeText).catch(() => {});
    }
    showToast(
      activeWorkspace.joinCode
        ? `Copied invite code ${activeWorkspace.joinCode}`
        : 'Shared grocery link copied'
    );
  };

  return (
    <div className="px-page-margin-mobile pt-gutter-lg lg:p-0 flex flex-col gap-gutter-xl">
      {/* Mobile Header Strip */}
      <div className="lg:hidden flex items-center justify-between gap-gutter-sm">
        <div>
          <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Shared grocery list
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {activeWorkspace.members.length} family members synced
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveView('shopping')}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container shrink-0"
        >
          <Icon name="shopping_cart" className="text-[18px]" />
          <span className="font-label text-label-md">Shop mode</span>
        </button>
      </div>

      {/* Top Summary Strip */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-stretch">
        <article className="md:col-span-4 bg-light-primary/90 backdrop-blur-md border border-light-on-primary/15 text-light-on-primary rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-primary-container">Estimated pending</span>
            <Icon name="shopping_basket" className="text-[20px] text-light-on-primary-container" />
          </div>
          <div>
            <p className="font-headline text-headline-lg text-light-on-primary tabular-nums">
              {formatRs(pendingEstTotal)}
            </p>
            <p className="font-label text-label-md text-light-on-primary-container mt-gutter-xs">
              {pendingItems.length} {pendingItems.length === 1 ? 'item' : 'items'} waiting to be bought
            </p>
          </div>
        </article>

        <article className="md:col-span-4 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Purchased so far
            </span>
            <Icon name="check_circle" className="text-[20px] text-success" />
          </div>
          <div>
            <p className="font-headline text-headline-lg text-success tabular-nums">
              {formatRs(purchasedActualTotal)}
            </p>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant mt-gutter-xs">
              {activePurchasedItems.length} {activePurchasedItems.length === 1 ? 'item' : 'items'} bought · Est. was{' '}
              {formatRs(purchasedEstTotal)}
            </p>
          </div>
        </article>

        <article className="md:col-span-4 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Share &amp; shop
            </span>
            <Icon name="devices" className="text-[20px] text-light-primary dark:text-dark-primary" />
          </div>
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={handleShareCode}
              className="flex-1 inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-md py-gutter-sm rounded bg-light-secondary-container text-light-on-secondary-container hover:bg-light-surface-variant transition-colors"
            >
              <Icon name="share" className="text-[18px]" />
              <span className="font-label text-label-lg">Copy household invite code</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('shopping')}
              className="flex-1 inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
            >
              <Icon name="shopping_cart" className="text-[18px]" />
              <span className="font-label text-label-lg">Shop mode</span>
            </button>
          </div>
        </article>
      </section>

      {/* Two-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        {/* Left 4 Columns: Add Grocery Item Form */}
        <div className="lg:col-span-4 flex flex-col gap-gutter-xl">
          <section className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Add grocery item
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Appears instantly on family phones
              </p>
            </header>

            <form onSubmit={handleAddItem} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Item name
                </span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Basmati rice"
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    Quantity
                  </span>
                  <input
                    type="text"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="e.g. 5"
                    className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    Unit / pack
                  </span>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                  >
                    <option value="kg">kg</option>
                    <option value="litres">litres</option>
                    <option value="packets">packets</option>
                    <option value="dozen">dozen</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Estimated price (Rs.)
                </span>
                <input
                  type="number"
                  onFocus={selectOnFocus}
                  inputMode="numeric"
                  min={0}
                  value={estimatedPrice}
                  onChange={(e) => setEstimatedPrice(e.target.value)}
                  placeholder="1800"
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Note (optional)
                </span>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Super Kernel brand"
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <label className="flex items-center gap-gutter-sm min-h-[36px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={priority}
                  onChange={(e) => setPriority(e.target.checked)}
                  className="w-4 h-4 rounded border-light-outline text-light-primary focus:ring-light-primary"
                />
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Mark as urgent / Priority item
                </span>
              </label>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
              >
                <Icon name="add" className="text-[18px]" />
                <span className="font-label text-label-lg">Add to shared list</span>
              </button>
            </form>
          </section>
        </div>

        {/* Right 8 Columns: Pending List + Purchased List */}
        <div className="lg:col-span-8 flex flex-col gap-gutter-xl">
          {/* Pending Items Table */}
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  To buy ({pendingItems.length} {pendingItems.length === 1 ? 'item' : 'items'})
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Check items off as you shop or open Shopping mode
                </p>
              </div>
              <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-warning-container text-on-warning-container shrink-0">
                <span className="font-label text-label-md tabular-nums">
                  Est. {formatRs(pendingEstTotal)}
                </span>
              </span>
            </header>

            {pendingItems.length === 0 ? (
              <div className="p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
                <Icon name={workspaceItems.length === 0 ? 'shopping_basket' : 'check_circle'} className="text-[36px] text-success" />
                <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  {workspaceItems.length === 0 ? 'Your grocery list is empty' : 'All pending items checked off!'}
                </p>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {workspaceItems.length === 0
                    ? 'Add your first grocery item to start a shared shopping list.'
                    : 'Add more items on the left or record your purchased items below as a household expense.'}
                </p>
              </div>
            ) : (
              <>
                <table className="hidden md:table w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-light-surface-container-low dark:bg-dark-surface-container-high border-b border-light-outline-variant dark:border-dark-outline-variant">
                      <th className="px-gutter-lg py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Item
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Qty / size
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Added by
                      </th>
                      <th className="px-gutter-lg py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
                        Est. price
                      </th>
                      <th className="px-gutter-sm py-gutter-sm w-12" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {pendingItems.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container-high/50 transition-colors"
                      >
                        <td className="px-gutter-lg py-gutter-md">
                          <div className="flex items-center gap-gutter-md">
                            <input
                              type="checkbox"
                              checked={false}
                              onChange={() => toggleGroceryPurchased(item.id)}
                              aria-label={`Mark ${item.name} as purchased`}
                              className="w-5 h-5 rounded border-light-outline text-light-primary focus:ring-light-primary cursor-pointer"
                            />
                            <div>
                              <div className="flex items-center gap-gutter-xs">
                                <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                                  {item.name}
                                </span>
                                {item.priority && (
                                  <span className="inline-flex items-center px-gutter-xs py-0.5 rounded bg-warning-container text-on-warning-container font-label text-label-sm">
                                    Priority
                                  </span>
                                )}
                              </div>
                              {item.note && (
                                <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  {item.note}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-gutter-md py-gutter-md font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="px-gutter-md py-gutter-md font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {item.addedBy}
                        </td>
                        <td className="px-gutter-lg py-gutter-md text-right font-label text-label-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                          {formatRs(item.estimatedPrice)}
                        </td>
                        <td className="px-gutter-sm py-gutter-md text-right">
                          <button
                            type="button"
                            onClick={() => deleteGroceryItem(item.id)}
                            aria-label={`Remove ${item.name}`}
                            className="p-2 rounded text-light-outline hover:text-light-error hover:bg-light-error-container/40"
                          >
                            <Icon name="delete_outline" className="text-[18px]" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Mobile List */}
                <ul className="md:hidden divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {pendingItems.map((item) => (
                    <li key={item.id} className="px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm">
                      <button
                        type="button"
                        onClick={() => toggleGroceryPurchased(item.id)}
                        className="flex items-center gap-gutter-md text-left flex-1 min-w-0"
                      >
                        <Icon name="check_box_outline_blank" className="text-[22px] text-light-outline shrink-0" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-gutter-xs flex-wrap">
                            <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                              {item.name}
                            </span>
                            {item.priority && (
                              <span className="inline-flex items-center px-gutter-xs py-0.5 rounded bg-warning-container text-on-warning-container font-label text-label-sm">
                                Priority
                              </span>
                            )}
                          </div>
                          <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {item.quantity} {item.unit} · Added by {item.addedBy}
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                          {formatRs(item.estimatedPrice)}
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteGroceryItem(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="p-2 text-light-outline hover:text-light-error"
                        >
                          <Icon name="delete_outline" className="text-[18px]" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </article>

          {/* Purchased Items & Expense Conversion */}
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Purchased items ({activePurchasedItems.length})
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {activePurchasedItems.length > 0
                    ? `Estimated ${formatRs(purchasedEstTotal)} vs. Actual ${formatRs(purchasedActualTotal)} (${
                        savedDelta >= 0 ? `Saved ${formatRs(savedDelta)}` : `Over by ${formatRs(-savedDelta)}`
                      })`
                    : 'Tick items above or use Shopping mode to bundle into an expense'}
                </p>
              </div>
              {activePurchasedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => convertPurchasedGroceriesToExpense()}
                  className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors shrink-0"
                >
                  <Icon name="receipt_long" className="text-[18px]" />
                  <span className="font-label text-label-lg">
                    Record {formatRs(purchasedActualTotal)} expense
                  </span>
                </button>
              )}
            </header>

            {activePurchasedItems.length === 0 ? (
              <div className="p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {recordedItems.length > 0
                  ? `${recordedItems.length} previously purchased items already recorded in household expenses.`
                  : 'No unrecorded purchased items right now.'}
              </div>
            ) : (
              <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {activePurchasedItems.map((item) => (
                  <li
                    key={item.id}
                    className="px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md bg-light-surface-container-low/50 dark:bg-dark-surface-container-high/40"
                  >
                    <button
                      type="button"
                      onClick={() => toggleGroceryPurchased(item.id)}
                      className="flex items-center gap-gutter-md text-left flex-1 min-w-0"
                      title="Click to move back to pending"
                    >
                      <span className="w-6 h-6 rounded bg-success text-on-success flex items-center justify-center shrink-0">
                        <Icon name="check" className="text-[16px]" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-light-on-surface-variant dark:text-dark-on-surface-variant line-through truncate">
                          {item.name}
                        </p>
                        <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Bought by {item.boughtBy || state.user.name.split(' ')[0]} · Est. {formatRs(item.estimatedPrice)}
                        </p>
                      </div>
                    </button>
                    <span className="font-label text-label-lg text-success tabular-nums shrink-0">
                      {formatRs(item.actualPrice || item.estimatedPrice)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        </div>
      </div>
    </div>
  );
};
