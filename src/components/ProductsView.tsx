import React, { useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import type { Product } from '../types.ts';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';
import { selectOnFocus } from '../lib/selectOnFocus.ts';

const UNITS = ['pcs', 'kg', 'g', 'litre', 'ml', 'dozen', 'pack', 'box', 'bag'];

const inputClass =
  'min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none';

function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

interface Draft {
  name: string;
  unit: string;
  sellingPrice: string;
  reorderLevel: string;
}

const EMPTY: Draft = { name: '', unit: 'kg', sellingPrice: '', reorderLevel: '' };

/**
 * The shop's products and live stock. Stock only changes through purchases
 * (in) and sales (out), so it always matches the records.
 */
export const ProductsView: React.FC = () => {
  const { products, addProduct, updateProduct, setActiveView, showToast } = useApp();
  const [search, setSearch] = useState('');
  // null = form closed, 'new' = adding, otherwise the product id being edited.
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);

  const q = search.trim().toLowerCase();
  const shown = products.filter((p) => !q || p.name.toLowerCase().includes(q));
  const stockValue = products.reduce((s, p) => s + p.currentQty * p.avgUnitCost, 0);
  const lowCount = products.filter((p) => p.currentQty <= p.reorderLevel).length;

  const openNew = () => {
    setDraft(EMPTY);
    setEditing('new');
  };

  const openEdit = (p: Product) => {
    setDraft({
      name: p.name,
      unit: p.unit,
      sellingPrice: p.sellingPrice > 0 ? String(p.sellingPrice) : '',
      reorderLevel: p.reorderLevel > 0 ? String(p.reorderLevel) : '',
    });
    setEditing(p.id);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) {
      showToast('Enter the product name', 'error');
      return;
    }
    const input = {
      name: draft.name,
      unit: draft.unit,
      sellingPrice: Number(draft.sellingPrice) || 0,
      reorderLevel: Number(draft.reorderLevel) || 0,
    };
    setBusy(true);
    const ok = editing === 'new' ? Boolean(await addProduct(input)) : await updateProduct(editing!, input);
    setBusy(false);
    if (ok) setEditing(null);
  };

  const unitOptions = UNITS.includes(draft.unit) ? UNITS : [draft.unit, ...UNITS];

  return (
    <div className="w-full max-w-[880px] mx-auto px-page-margin-mobile lg:px-0 pb-12 flex flex-col gap-gutter-lg">
      {/* Summary + actions */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg">
          <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Products</p>
          <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {products.length}
          </p>
        </article>
        <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg">
          <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Stock value (at cost)
          </p>
          <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {formatRs(stockValue)}
          </p>
        </article>
        <article
          className={`border rounded-md p-gutter-lg ${
            lowCount > 0
              ? 'bg-warning-container/40 border-warning/40'
              : 'bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 border-light-outline-variant/60 dark:border-dark-outline-variant'
          }`}
        >
          <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Low or out of stock
          </p>
          <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {lowCount}
          </p>
        </article>
      </section>

      <section className="flex flex-col sm:flex-row gap-gutter-sm">
        <div className="relative flex-1">
          <Icon
            name="search"
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-light-on-surface-variant pointer-events-none"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products…"
            aria-label="Search products"
            className={`${inputClass} pl-10`}
          />
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-lg rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low"
        >
          <Icon name="add" className="text-[18px]" />
          New product
        </button>
        <button
          type="button"
          onClick={() => setActiveView('record-purchase')}
          className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container"
        >
          <Icon name="add_shopping_cart" className="text-[18px]" />
          Buy stock
        </button>
      </section>

      {/* Add / edit form */}
      {editing && (
        <form
          onSubmit={handleSave}
          className="bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low/90 border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg grid grid-cols-1 sm:grid-cols-12 gap-gutter-md items-end"
        >
          <h2 className="sm:col-span-12 font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            {editing === 'new' ? 'New product' : 'Edit product'}
          </h2>
          <label className="sm:col-span-5 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">Name</span>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="e.g. Wheat flour"
              className={inputClass}
            />
          </label>
          <label className="sm:col-span-2 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">Unit</span>
            <select value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} className={inputClass}>
              {unitOptions.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-3 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Selling price / unit
            </span>
            <input
              type="number"
              onFocus={selectOnFocus}
              inputMode="decimal"
              min={0}
              step="any"
              value={draft.sellingPrice}
              onChange={(e) => setDraft({ ...draft, sellingPrice: e.target.value })}
              placeholder="Optional"
              className={`${inputClass} tabular-nums`}
            />
          </label>
          <label className="sm:col-span-2 flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">Warn below</span>
            <input
              type="number"
              onFocus={selectOnFocus}
              inputMode="decimal"
              min={0}
              step="any"
              value={draft.reorderLevel}
              onChange={(e) => setDraft({ ...draft, reorderLevel: e.target.value })}
              placeholder="0"
              className={`${inputClass} tabular-nums`}
            />
          </label>
          <p className="sm:col-span-8 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Stock and cost are not typed here: they come from your purchases and sales.
          </p>
          <div className="sm:col-span-4 sticky bottom-0 z-20 -mx-gutter-lg px-gutter-lg py-gutter-sm bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 backdrop-blur border-t border-light-outline-variant dark:border-dark-outline-variant flex gap-gutter-sm justify-end">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="min-h-[44px] px-gutter-lg rounded font-label text-label-lg text-light-on-surface-variant"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-60"
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      )}

      {/* Product list */}
      {products.length === 0 ? (
        <section className="p-gutter-xl rounded-md border border-light-outline-variant/60 dark:border-dark-outline-variant bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 flex flex-col items-center gap-gutter-sm text-center">
          <Icon name="inventory_2" className="text-[32px] text-light-on-surface-variant" />
          <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">No products yet</p>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-prose">
            Tap <strong>Buy stock</strong> to record your first purchase. You can create products right there, and
            their stock and cost are tracked from then on.
          </p>
        </section>
      ) : (
        <ul className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant overflow-hidden">
          {shown.map((p) => {
            const out = p.currentQty <= 0;
            const low = !out && p.currentQty <= p.reorderLevel;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => openEdit(p)}
                  className="w-full text-left px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
                >
                  <div className="min-w-0">
                    <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">{p.name}</p>
                    <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Cost {p.avgUnitCost > 0 ? `${formatRs(p.avgUnitCost)} / ${p.unit}` : 'not bought yet'}
                      {p.sellingPrice > 0 ? ` · Sells at ${formatRs(p.sellingPrice)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-col items-end shrink-0">
                    <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                      {formatQty(p.currentQty)} {p.unit}
                    </span>
                    {(out || low) && (
                      <span
                        className={`font-label text-label-sm px-gutter-xs rounded ${
                          out ? 'bg-light-error-container text-light-on-error-container' : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {out ? 'Out of stock' : 'Low stock'}
                      </span>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
          {shown.length === 0 && (
            <li className="px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface-variant">
              No product matches "{search}".
            </li>
          )}
        </ul>
      )}
    </div>
  );
};
