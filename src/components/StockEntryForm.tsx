import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { longDayLabel, resolveDateISO, todayISO } from '../lib/dates.ts';
import type { PaymentMethod, Product } from '../types.ts';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';
import { selectOnFocus } from '../lib/selectOnFocus.ts';

type Kind = 'sale' | 'purchase';

interface Line {
  key: number;
  productId: string;
  quantity: string;
  unitPrice: string;
}

const NEW_PRODUCT = '__new__';
const UNITS = ['pcs', 'kg', 'g', 'litre', 'ml', 'dozen', 'pack', 'box', 'bag'];

const inputClass =
  'min-h-[44px] w-full rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none';

function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * Sale or stock-purchase form built from product lines. A sale can only use
 * products that are in stock, so every sale carries its cost and profit is
 * always known. A purchase can add a new product on the spot.
 */
export const StockEntryForm: React.FC<{ kind: Kind }> = ({ kind }) => {
  const { activeWorkspace, products, setActiveView, showToast, recordStockEntry, addProduct } = useApp();
  const isSale = kind === 'sale';

  const [lines, setLines] = useState<Line[]>([{ key: 1, productId: '', quantity: '', unitPrice: '' }]);
  const [nextKey, setNextKey] = useState(2);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [partyName, setPartyName] = useState('');
  const [description, setDescription] = useState('');
  const [dateLabel, setDateLabel] = useState(longDayLabel(todayISO()));
  const [busy, setBusy] = useState(false);
  // Inline "new product" form (purchases only), opened from a line's dropdown.
  const [newProductFor, setNewProductFor] = useState<number | null>(null);
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('kg');

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const pickable = isSale ? products.filter((p) => p.currentQty > 0) : products;

  const parsed = lines.map((l) => {
    const product = byId.get(l.productId);
    const quantity = Math.max(0, Number(l.quantity) || 0);
    const unitPrice = Math.max(0, Number(l.unitPrice) || 0);
    return { ...l, product, qty: quantity, price: unitPrice, total: quantity * unitPrice };
  });
  const grandTotal = parsed.reduce((s, l) => s + l.total, 0);

  // Quantity asked per product across all lines (the same product may appear twice).
  const askedQty = new Map<string, number>();
  for (const l of parsed) if (l.product) askedQty.set(l.product.id, (askedQty.get(l.product.id) ?? 0) + l.qty);

  const estProfit = isSale
    ? parsed.reduce((s, l) => s + (l.product && l.product.avgUnitCost > 0 ? (l.price - l.product.avgUnitCost) * l.qty : 0), 0)
    : 0;

  const updateLine = (key: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const defaultPrice = (p: Product) => {
    const v = isSale ? p.sellingPrice : p.avgUnitCost;
    return v > 0 ? String(v) : '';
  };

  const chooseProduct = (key: number, productId: string) => {
    if (productId === NEW_PRODUCT) {
      setNewProductFor(key);
      setNewName('');
      setNewUnit('kg');
      return;
    }
    const p = byId.get(productId);
    updateLine(key, { productId, unitPrice: p ? defaultPrice(p) : '' });
  };

  const createInlineProduct = async () => {
    if (!newName.trim() || newProductFor === null) {
      showToast('Enter the product name', 'error');
      return;
    }
    const id = await addProduct({ name: newName, unit: newUnit });
    if (id) updateLine(newProductFor, { productId: id, unitPrice: '' });
    setNewProductFor(null);
  };

  const addLine = () => {
    setLines((prev) => [...prev, { key: nextKey, productId: '', quantity: '', unitPrice: '' }]);
    setNextKey((k) => k + 1);
  };

  const removeLine = (key: number) => setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const l of parsed) {
      if (!l.product) return showToast('Pick a product on every line', 'error');
      if (l.qty <= 0) return showToast(`Enter a quantity for ${l.product.name}`, 'error');
      if (isSale && l.price <= 0) return showToast(`Enter a selling price for ${l.product.name}`, 'error');
    }
    if (isSale) {
      for (const [id, qty] of askedQty) {
        const p = byId.get(id)!;
        if (qty > p.currentQty) {
          return showToast(`Only ${formatQty(p.currentQty)} ${p.unit} of ${p.name} in stock`, 'error');
        }
      }
    }
    if (grandTotal <= 0) return showToast('The total must be greater than Rs. 0', 'error');
    const dateISO = resolveDateISO(dateLabel);
    if (dateISO > todayISO()) return showToast('Choose a date that is not in the future', 'error');

    setBusy(true);
    const ok = await recordStockEntry(kind, {
      lines: parsed.map((l) => ({ productId: l.productId, quantity: l.qty, unitPrice: l.price })),
      paymentMethod,
      partyName,
      description:
        description.trim() || parsed.map((l) => `${l.product!.name} ${formatQty(l.qty)} ${l.product!.unit}`).join(', '),
      dateISO,
    });
    setBusy(false);
    if (ok) setActiveView('dashboard');
  };

  const methods: { label: string; value: PaymentMethod; icon: string }[] = [
    { label: 'Cash', value: 'Cash', icon: 'payments' },
    { label: 'JazzCash', value: 'JazzCash', icon: 'smartphone' },
    { label: 'Bank', value: 'Bank / Card', icon: 'account_balance' },
  ];

  const title = isSale ? 'Record sale' : 'Record stock purchase';

  return (
    <div className="w-full max-w-[560px] mx-auto flex flex-col">
      <header className="sticky top-0 lg:static z-30 bg-light-surface-container-lowest/85 dark:bg-dark-surface-container/85 backdrop-blur-md border-b lg:border lg:rounded-md border-light-outline-variant/60 dark:border-dark-outline-variant px-page-margin-mobile lg:px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            aria-label="Back to business dashboard"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low/70 dark:bg-dark-surface-container-high border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container"
          >
            <Icon name="arrow_back" className="text-[22px]" />
          </button>
          <div>
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">{title}</h1>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {isSale ? 'Pick what you sold from your stock' : 'Goods bought to sell — adds to stock'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container">
          <span className="font-label text-label-md">{activeWorkspace.shortName}</span>
        </span>
      </header>

      {isSale && pickable.length === 0 ? (
        <section className="mx-page-margin-mobile lg:mx-0 mt-gutter-xl p-gutter-lg rounded-md border border-light-outline-variant/60 dark:border-dark-outline-variant bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 flex flex-col items-center gap-gutter-md text-center">
          <Icon name="inventory_2" className="text-[32px] text-light-on-surface-variant" />
          <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Nothing in stock to sell</p>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Record a stock purchase first. Every sale is picked from your stock, so the app always knows your cost and
            profit.
          </p>
          <button
            type="button"
            onClick={() => setActiveView('record-purchase')}
            className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-label text-label-lg"
          >
            <Icon name="add_shopping_cart" className="text-[18px]" />
            Record stock purchase
          </button>
        </section>
      ) : (
        <form
          onSubmit={handleSave}
          className="px-page-margin-mobile lg:px-0 pt-gutter-xl pb-gutter-xl flex flex-col gap-gutter-lg"
        >
          {/* Product lines */}
          <section className="flex flex-col gap-gutter-md">
            {parsed.map((l, idx) => {
              const overStock = isSale && l.product && (askedQty.get(l.product.id) ?? 0) > l.product.currentQty;
              return (
                <article
                  key={l.key}
                  className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Item {idx + 1}
                    </span>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLine(l.key)}
                        aria-label={`Remove item ${idx + 1}`}
                        className="text-light-on-surface-variant hover:text-light-error"
                      >
                        <Icon name="close" className="text-[20px]" />
                      </button>
                    )}
                  </div>

                  <select
                    value={l.productId}
                    onChange={(e) => chooseProduct(l.key, e.target.value)}
                    aria-label={`Product for item ${idx + 1}`}
                    className={inputClass}
                  >
                    <option value="">Select a product…</option>
                    {pickable.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatQty(p.currentQty)} {p.unit} in stock)
                      </option>
                    ))}
                    {!isSale && <option value={NEW_PRODUCT}>+ New product…</option>}
                  </select>

                  {newProductFor === l.key && (
                    <div className="grid grid-cols-12 gap-gutter-sm items-end p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container-high">
                      <label className="col-span-7 flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-sm text-light-on-surface-variant">New product name</span>
                        <input
                          type="text"
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          placeholder="e.g. Wheat flour"
                          className={inputClass}
                        />
                      </label>
                      <label className="col-span-5 flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-sm text-light-on-surface-variant">Unit</span>
                        <select value={newUnit} onChange={(e) => setNewUnit(e.target.value)} className={inputClass}>
                          {UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="col-span-12 flex gap-gutter-sm justify-end">
                        <button
                          type="button"
                          onClick={() => setNewProductFor(null)}
                          className="min-h-[40px] px-gutter-md rounded font-label text-label-md text-light-on-surface-variant"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={createInlineProduct}
                          className="min-h-[40px] px-gutter-md rounded bg-light-primary text-light-on-primary font-label text-label-md"
                        >
                          Add product
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-gutter-sm">
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Quantity{l.product ? ` (${l.product.unit})` : ''}
                      </span>
                      <input
                        type="number"
                        onFocus={selectOnFocus}
                        inputMode="decimal"
                        min={0}
                        step="any"
                        value={l.quantity}
                        onChange={(e) => updateLine(l.key, { quantity: e.target.value })}
                        className={`${inputClass} tabular-nums`}
                      />
                    </label>
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        {isSale ? 'Selling price' : 'Cost'} per {l.product?.unit ?? 'unit'} (Rs.)
                      </span>
                      <input
                        type="number"
                        onFocus={selectOnFocus}
                        inputMode="decimal"
                        min={0}
                        step="any"
                        value={l.unitPrice}
                        onChange={(e) => updateLine(l.key, { unitPrice: e.target.value })}
                        className={`${inputClass} tabular-nums`}
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between font-label text-label-md">
                    <span className={overStock ? 'text-light-error' : 'text-light-on-surface-variant'}>
                      {overStock && l.product
                        ? `Only ${formatQty(l.product.currentQty)} ${l.product.unit} in stock`
                        : isSale && l.product && l.product.avgUnitCost > 0
                        ? `Cost ${formatRs(l.product.avgUnitCost)} / ${l.product.unit}`
                        : ''}
                    </span>
                    <span className="text-light-on-surface dark:text-dark-on-surface tabular-nums">{formatRs(l.total)}</span>
                  </div>
                  {isSale && l.product && l.product.avgUnitCost > 0 && l.price < l.product.avgUnitCost && (
                    <p className="mt-1 rounded bg-warning-container/70 px-gutter-sm py-gutter-xs font-label text-label-sm text-on-warning-container">
                      Below cost: selling at {formatRs(l.price)} per {l.product.unit}, while average cost is {formatRs(l.product.avgUnitCost)}. Estimated loss on this line: {formatRs((l.product.avgUnitCost - l.price) * l.qty)}.
                    </p>
                  )}
                </article>
              );
            })}

            <button
              type="button"
              onClick={addLine}
              className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] rounded border border-dashed border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-light-primary dark:text-dark-primary hover:bg-light-surface-container-low"
            >
              <Icon name="add" className="text-[18px]" />
              Add another item
            </button>
          </section>

          {/* Customer / supplier, note, date */}
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                {isSale ? 'Customer' : 'Supplier'} (optional)
              </span>
              <input
                type="text"
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder={isSale ? 'e.g. Walk-in' : 'e.g. Haji Traders'}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">Date</span>
              <input
                type="date"
                value={resolveDateISO(dateLabel)}
                max={todayISO()}
                onChange={(e) => e.target.value && setDateLabel(longDayLabel(e.target.value))}
                className={inputClass}
              />
            </label>
          </div>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">Note (optional)</span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Leave empty to use the item names"
              className={inputClass}
            />
          </label>

          <fieldset className="flex flex-col gap-gutter-sm">
            <legend className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface mb-gutter-xs">
              {isSale ? 'Paid by customer with' : 'Paid to supplier with'}
            </legend>
            <div className="grid grid-cols-3 gap-gutter-sm">
              {methods.map((m) => {
                const active = paymentMethod === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setPaymentMethod(m.value)}
                    className={`min-h-[48px] px-gutter-sm py-gutter-sm rounded-md font-label text-label-md flex items-center justify-center gap-1 transition-colors ${
                      active
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low'
                    }`}
                  >
                    <Icon name={m.icon} className="text-[18px]" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {isSale && grandTotal > 0 && (
            <div className="px-gutter-md py-gutter-sm rounded bg-success-container/35 dark:bg-success-container/15 border border-success/30 flex items-center justify-between">
              <span className="font-label text-label-md text-on-success-container dark:text-success">
                Profit on this sale (selling price − stock cost)
              </span>
              <span className={`font-title text-title-md tabular-nums ${estProfit < 0 ? 'text-light-error' : 'text-success'}`}>
                {formatRs(estProfit, estProfit < 0)}
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-xl py-gutter-md rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors disabled:opacity-60"
          >
            <Icon name="check_circle" className="text-[20px]" />
            <span className="font-label text-label-lg">
              {busy ? 'Saving…' : `Save ${formatRs(grandTotal)} ${isSale ? 'sale' : 'purchase'}`}
            </span>
          </button>
        </form>
      )}
    </div>
  );
};
