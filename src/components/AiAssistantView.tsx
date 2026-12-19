import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { longDayLabel, monthKeyOf, todayISO } from '../lib/dates.ts';
import type { AiEntry, AiSaveEntry, PaymentMethod, Product, TransactionScope, TransactionType } from '../types.ts';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';
import { selectOnFocus } from '../lib/selectOnFocus.ts';
import { useVoiceInput } from '../lib/useVoiceInput.ts';
import { VoiceLangButton } from './VoiceLangButton.tsx';

const HOME_EXAMPLES = [
  'Kal 1500 ki sabzi aur 800 ka petrol dalwaya',
  'Salary aayi 85000 bank mein',
  'Aaj 3200 ka bijli ka bill JazzCash se diya',
];
const SHOP_EXAMPLES = [
  '2 kg cheeni 180 per kg becha',
  'Haji Traders se 10 kg chawal 250 per kg khareeda',
  'Aaj 2000 dukaan ka kiraya diya',
];

const UNITS = ['pcs', 'kg', 'g', 'litre', 'ml', 'dozen', 'pack', 'box', 'bag'];
const NEW_PRODUCT = '__new__';

const inputClass =
  'min-h-[40px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-sm py-1 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none';
const labelClass = 'font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant';

/**
 * Shrink a photo to at most 1600px on its longest side and re-encode it as
 * JPEG, so phone pictures (often 4-10 MB) upload quickly.
 */
async function photoToJpeg(file: File): Promise<{ mimeType: string; data: string; previewUrl: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('That file is not a picture we can read. Try a JPG or PNG photo.'));
      el.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare the photo.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    return { mimeType: 'image/jpeg', data: dataUrl.split(',')[1] ?? '', previewUrl: dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** One entry on the review screen, as the user edits it. */
interface Draft {
  key: number;
  include: boolean;
  type: TransactionType;
  amount: string;
  category: string;
  date: string;
  description: string;
  paymentMethod: PaymentMethod;
  scope: TransactionScope;
  /** Shop sale/purchase: a product id, NEW_PRODUCT, or '' (not picked). */
  productId: string;
  newProductName: string;
  newProductUnit: string;
  quantity: string;
  unitPrice: string;
  partyName: string;
  confidence: AiEntry['confidence'];
  otherMode: boolean;
  /** What the AI called the product, to explain an unmatched one. */
  aiProductName: string;
}

const isStock = (d: Draft) => d.type === 'Sale' || d.type === 'Purchase';
const num = (v: string) => Math.max(0, Number(v) || 0);
const draftTotal = (d: Draft) => (isStock(d) ? num(d.quantity) * num(d.unitPrice) : num(d.amount));
const fmtQty = (n: number) => String(Number(n.toFixed(3)));

function titleCase(s: string): string {
  return s.trim().replace(/\s+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** The shop product a name refers to: exact name first, then a partial match. */
function findProduct(products: Product[], name: string): Product | undefined {
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  return (
    products.find((p) => p.name.toLowerCase() === n) ??
    products.find((p) => p.name.toLowerCase().includes(n) || n.includes(p.name.toLowerCase()))
  );
}

export const AiAssistantView: React.FC = () => {
  const {
    state,
    activeWorkspace,
    products,
    setActiveView,
    showToast,
    aiDraftSentence,
    setAiDraftSentence,
    categoryOptions,
    matchCategory,
    saveAiEntries,
  } = useApp();

  const isShop = activeWorkspace.mode === 'business';
  const examples = isShop ? SHOP_EXAMPLES : HOME_EXAMPLES;

  const [sentence, setSentence] = useState(aiDraftSentence);
  const [submittedSentence, setSubmittedSentence] = useState('');
  // Thumbnail of the receipt photo the current entries came from.
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  // Camera opens the phone camera; gallery picks a saved photo (desktop: file picker).
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saveErrors, setSaveErrors] = useState<string[]>([]);
  // null = nothing read yet; [] = the AI found no money entry.
  const [drafts, setDrafts] = useState<Draft[] | null>(null);

  // Entries belong to one workspace: start over if the user switches.
  const workspaceRef = useRef(activeWorkspace.id);
  useEffect(() => {
    if (workspaceRef.current !== activeWorkspace.id) {
      workspaceRef.current = activeWorkspace.id;
      setDrafts(null);
      setSaveErrors([]);
    }
  }, [activeWorkspace.id]);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // ---- AI entry -> editable draft ----------------------------------------

  const toDraft = (e: AiEntry, key: number): Draft => {
    const allowed: TransactionType[] = isShop ? ['Sale', 'Purchase', 'Expense'] : ['Expense', 'Income'];
    const type: TransactionType = allowed.includes(e.type) ? e.type : 'Expense';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(e.date ?? '') && e.date <= todayISO() ? e.date : todayISO();
    const base: Draft = {
      key,
      include: !e.otherMode,
      type,
      amount: e.amount > 0 ? String(e.amount) : '',
      category: '',
      date,
      description: (e.description ?? '').trim(),
      paymentMethod: ['Cash', 'Bank / Card', 'JazzCash'].includes(e.paymentMethod) ? e.paymentMethod : 'Cash',
      scope: 'Shared household',
      productId: '',
      newProductName: '',
      newProductUnit: 'pcs',
      quantity: '',
      unitPrice: '',
      partyName: (e.partyName ?? '').trim(),
      confidence: e.confidence ?? 'Medium',
      otherMode: Boolean(e.otherMode),
      aiProductName: (e.productName ?? '').trim(),
    };

    if (type === 'Sale' || type === 'Purchase') {
      const match = findProduct(products, base.aiProductName);
      const qty = e.quantity > 0 ? e.quantity : 0;
      let price = e.unitPrice > 0 ? e.unitPrice : qty > 0 && e.amount > 0 ? e.amount / qty : 0;
      if (!price && match) price = type === 'Sale' ? match.sellingPrice : match.avgUnitCost;
      const unit = (e.unit ?? '').trim().toLowerCase();
      return {
        ...base,
        productId: match ? match.id : type === 'Purchase' && base.aiProductName ? NEW_PRODUCT : '',
        newProductName: match ? '' : titleCase(base.aiProductName),
        newProductUnit: UNITS.includes(unit) ? unit : unit === 'liter' || unit === 'ltr' ? 'litre' : 'pcs',
        quantity: qty ? fmtQty(qty) : '',
        unitPrice: price ? String(Math.round(price * 100) / 100) : '',
      };
    }

    const options = categoryOptions(type);
    const category = options.includes(e.category) ? e.category : matchCategory(type, e.category || base.description);
    return { ...base, category };
  };

  // ---- Read a sentence ----------------------------------------------------

  const runExtraction = async (inputText: string, image?: { mimeType: string; data: string }) => {
    const clean = inputText.trim();
    if (!clean && !image) {
      setErrorMessage('Type what happened first, e.g. "Kal 500 ki sabzi li".');
      return;
    }
    setErrorMessage(null);
    setSaveErrors([]);
    setSubmittedSentence(clean);
    if (!image) setPhotoPreview(null);
    setIsExtracting(true);

    try {
      const res = await fetch('/api/ai/extract-transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sentence: clean,
          activeMode: activeWorkspace.mode,
          today: todayISO(),
          categories: isShop
            ? { expense: categoryOptions('Expense') }
            : { expense: categoryOptions('Expense'), income: categoryOptions('Income') },
          products: isShop ? products.map((p) => ({ name: p.name, unit: p.unit })) : [],
          image,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { items?: AiEntry[]; error?: string };
      if (!res.ok || !Array.isArray(payload.items)) {
        throw new Error(payload.error || 'The AI could not read that. Please try again.');
      }
      setDrafts(payload.items.map((e, i) => toDraft(e, Date.now() + i)));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'The AI could not read that. Please try again.');
    } finally {
      setIsExtracting(false);
    }
  };

  // A sentence handed over from another screen is read straight away (once).
  const handedOver = useRef(false);
  useEffect(() => {
    if (handedOver.current || !aiDraftSentence) return;
    handedOver.current = true;
    setAiDraftSentence('');
    runExtraction(aiDraftSentence);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePhoto = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Please choose a photo (JPG or PNG) of the receipt.');
      return;
    }
    try {
      const photo = await photoToJpeg(file);
      setPhotoPreview(photo.previewUrl);
      // Any typed text goes along as a note, e.g. "JazzCash se diya".
      runExtraction(sentence, { mimeType: photo.mimeType, data: photo.data });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not read that photo.');
    }
  };

  const openPhotoPicker = () => {
    setPhotoMenuOpen(false);
    photoInputRef.current?.click();
  };
  const openCamera = () => {
    setPhotoMenuOpen(false);
    cameraInputRef.current?.click();
  };

  const voice = useVoiceInput(
    (text) => {
      setSentence(text);
      runExtraction(text);
    },
    showToast
  );
  const isListening = voice.listening;
  const handleVoiceInput = voice.toggle;

  // ---- Edit, check and save ----------------------------------------------

  const update = (key: number, patch: Partial<Draft>) =>
    setDrafts((prev) => (prev ? prev.map((d) => (d.key === key ? { ...d, ...patch } : d)) : prev));

  const changeType = (d: Draft, type: TransactionType) => {
    const patch: Partial<Draft> = { type };
    if (type === 'Sale' || type === 'Purchase') {
      if (!isStock(d)) {
        patch.quantity = d.amount ? '1' : '';
        patch.unitPrice = d.amount;
      }
      if (type === 'Sale' && d.productId === NEW_PRODUCT) patch.productId = '';
    } else {
      if (isStock(d)) patch.amount = draftTotal(d) ? String(draftTotal(d)) : '';
      const options = categoryOptions(type);
      patch.category = options.includes(d.category) ? d.category : matchCategory(type, d.category || d.description);
    }
    update(d.key, patch);
  };

  const chooseProduct = (d: Draft, productId: string) => {
    const p = productById.get(productId);
    const patch: Partial<Draft> = { productId };
    if (p && !num(d.unitPrice)) {
      const price = d.type === 'Sale' ? p.sellingPrice : p.avgUnitCost;
      if (price > 0) patch.unitPrice = String(price);
    }
    if (productId === NEW_PRODUCT && !d.newProductName) patch.newProductName = titleCase(d.aiProductName);
    update(d.key, patch);
  };

  const included = (drafts ?? []).filter((d) => d.include);

  // Stock asked for across all included sale entries, per product.
  const saleQty = new Map<string, number>();
  for (const d of included) {
    if (d.type === 'Sale' && productById.has(d.productId)) {
      saleQty.set(d.productId, (saleQty.get(d.productId) ?? 0) + num(d.quantity));
    }
  }

  const problemOf = (d: Draft): string | null => {
    if (isStock(d)) {
      if (!d.productId) return d.type === 'Sale' ? 'Pick the product you sold' : 'Pick or add the product you bought';
      if (d.productId === NEW_PRODUCT && !d.newProductName.trim()) return 'Enter the new product’s name';
      if (num(d.quantity) <= 0) return 'Enter the quantity';
      if (num(d.unitPrice) <= 0) return d.type === 'Sale' ? 'Enter the selling price' : 'Enter the cost per unit';
      const p = productById.get(d.productId);
      if (d.type === 'Sale' && p && (saleQty.get(p.id) ?? 0) > p.currentQty) {
        return `Only ${fmtQty(p.currentQty)} ${p.unit} of ${p.name} in stock`;
      }
      return null;
    }
    if (num(d.amount) <= 0) return 'Enter the amount';
    if (!d.category) return 'Pick a category';
    return null;
  };

  // A warning, not a problem: selling below cost is allowed but usually a mistake.
  const belowCostOf = (d: Draft): string | null => {
    if (d.type !== 'Sale' || !d.productId) return null;
    const p = productById.get(d.productId);
    const price = num(d.unitPrice);
    if (!p || p.avgUnitCost <= 0 || price <= 0 || price >= p.avgUnitCost) return null;
    return `Selling below cost: costs ${formatRs(p.avgUnitCost)}, selling at ${formatRs(price)} (loss ${formatRs(p.avgUnitCost - price)} each)`;
  };

  const problems = included.filter((d) => problemOf(d));
  const grandTotal = included.reduce((s, d) => s + draftTotal(d), 0);

  const labelOf = (d: Draft) => {
    if (isStock(d)) {
      const name = d.productId === NEW_PRODUCT ? d.newProductName : productById.get(d.productId)?.name ?? 'Product';
      return `${d.type} ${name}`;
    }
    return `${d.type} ${d.category}`;
  };

  const handleSave = async () => {
    if (!drafts || included.length === 0) return;
    if (problems.length > 0) {
      showToast('Fix the entries marked in red first', 'error');
      return;
    }
    const batch: { draft: Draft; entry: AiSaveEntry }[] = included.map((d) => {
      const description = d.description.trim() || submittedSentence || 'From receipt photo';
      if (isStock(d)) {
        return {
          draft: d,
          entry: {
            kind: 'stock',
            label: labelOf(d),
            stockKind: d.type === 'Sale' ? 'sale' : 'purchase',
            productId: d.productId === NEW_PRODUCT ? undefined : d.productId,
            newProduct:
              d.productId === NEW_PRODUCT ? { name: titleCase(d.newProductName), unit: d.newProductUnit } : undefined,
            quantity: num(d.quantity),
            unitPrice: num(d.unitPrice),
            paymentMethod: d.paymentMethod,
            partyName: d.partyName,
            description,
            dateISO: d.date,
          },
        };
      }
      return {
        draft: d,
        entry: {
          kind: 'tx',
          label: labelOf(d),
          tx: {
            workspaceId: activeWorkspace.id,
            type: d.type,
            amount: num(d.amount),
            category: d.category,
            description,
            dateISO: d.date,
            dateLabel: longDayLabel(d.date),
            memberName: state.user.name,
            scope: isShop ? 'Shop register' : d.scope,
            paymentMethod: isShop ? d.paymentMethod : 'Cash',
            monthKey: monthKeyOf(d.date),
          },
        },
      };
    });

    setIsSaving(true);
    const result = await saveAiEntries(batch.map((b) => b.entry));
    setIsSaving(false);

    if (result.failed.length === 0) {
      showToast(`Saved ${result.saved} ${result.saved === 1 ? 'entry' : 'entries'}`);
      setDrafts(null);
      setSentence('');
      setPhotoPreview(null);
      setActiveView('dashboard');
      return;
    }
    // Keep only what failed (plus anything left unticked) so it can be fixed.
    const failedKeys = new Set(result.failed.map((i) => batch[i].draft.key));
    setDrafts((prev) => (prev ? prev.filter((d) => !d.include || failedKeys.has(d.key)) : prev));
    setSaveErrors(result.errors);
    if (result.saved > 0) showToast(`Saved ${result.saved}, ${result.failed.length} could not be saved`, 'error');
  };

  // ---- Rendering -----------------------------------------------------------

  const typeOptions: TransactionType[] = isShop ? ['Sale', 'Purchase', 'Expense'] : ['Expense', 'Income'];

  const renderDraft = (d: Draft, idx: number) => {
    const problem = d.include ? problemOf(d) : null;
    const product = productById.get(d.productId);
    const total = draftTotal(d);
    const typeColor =
      d.type === 'Income' || d.type === 'Sale'
        ? 'bg-success-container text-on-success-container'
        : d.type === 'Purchase'
        ? 'bg-warning-container text-on-warning-container'
        : 'bg-light-error-container text-light-on-error-container';
    return (
      <li
        key={d.key}
        className={`rounded-md border p-gutter-md flex flex-col gap-gutter-sm transition-opacity ${
          problem ? 'border-light-error/60' : 'border-light-outline-variant/60 dark:border-dark-outline-variant'
        } ${d.include ? '' : 'opacity-55'} bg-light-surface-container-lowest/80 dark:bg-dark-surface-container/80`}
      >
        <div className="flex items-center justify-between gap-gutter-sm">
          <label className="flex items-center gap-gutter-sm cursor-pointer">
            <input
              type="checkbox"
              checked={d.include}
              onChange={(e) => update(d.key, { include: e.target.checked })}
              aria-label={`Include entry ${idx + 1}`}
              className="w-5 h-5 accent-light-primary"
            />
            <span className={`px-gutter-sm py-0.5 rounded-full font-label text-label-md ${typeColor}`}>
              <select
                value={d.type}
                onChange={(e) => changeType(d, e.target.value as TransactionType)}
                aria-label={`Type of entry ${idx + 1}`}
                className="bg-transparent border-0 p-0 pr-1 font-label text-label-md focus:outline-none cursor-pointer"
              >
                {typeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </span>
            {d.confidence !== 'High' && (
              <span className="font-label text-label-sm text-on-warning-container bg-warning-container/70 px-gutter-xs rounded">
                Check this
              </span>
            )}
          </label>
          <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {formatRs(total)}
          </span>
        </div>

        {d.otherMode && (
          <p className="font-label text-label-sm text-on-warning-container bg-warning-container/50 rounded px-gutter-sm py-1">
            This looks like a {isShop ? 'household' : 'shop'} entry. Switch to your {isShop ? 'Home' : 'Shop'} workspace to
            save it there, or tick it to save it here.
          </p>
        )}

        {isStock(d) ? (
          <div className="grid grid-cols-6 gap-gutter-sm">
            <label className="col-span-6 flex flex-col gap-1">
              <span className={labelClass}>Product</span>
              <select value={d.productId} onChange={(e) => chooseProduct(d, e.target.value)} className={inputClass}>
                <option value="">Select a product…</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({fmtQty(p.currentQty)} {p.unit} in stock)
                  </option>
                ))}
                {d.type === 'Purchase' && (
                  <option value={NEW_PRODUCT}>
                    + New product{d.newProductName ? `: ${d.newProductName}` : '…'}
                  </option>
                )}
              </select>
              {!d.productId && d.aiProductName && (
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  The AI heard “{d.aiProductName}”, which is not in your products.
                </span>
              )}
            </label>
            {d.productId === NEW_PRODUCT && (
              <>
                <label className="col-span-4 flex flex-col gap-1">
                  <span className={labelClass}>New product name</span>
                  <input
                    type="text"
                    value={d.newProductName}
                    onChange={(e) => update(d.key, { newProductName: e.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="col-span-2 flex flex-col gap-1">
                  <span className={labelClass}>Unit</span>
                  <select
                    value={d.newProductUnit}
                    onChange={(e) => update(d.key, { newProductUnit: e.target.value })}
                    className={inputClass}
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label className="col-span-3 flex flex-col gap-1">
              <span className={labelClass}>
                Quantity{product ? ` (${product.unit})` : d.productId === NEW_PRODUCT ? ` (${d.newProductUnit})` : ''}
              </span>
              <input
                type="number"
                onFocus={selectOnFocus}
                inputMode="decimal"
                min={0}
                step="any"
                value={d.quantity}
                onChange={(e) => update(d.key, { quantity: e.target.value })}
                className={`${inputClass} tabular-nums`}
              />
            </label>
            <label className="col-span-3 flex flex-col gap-1">
              <span className={labelClass}>{d.type === 'Sale' ? 'Selling price' : 'Cost'} per unit (Rs.)</span>
              <input
                type="number"
                onFocus={selectOnFocus}
                inputMode="decimal"
                min={0}
                step="any"
                value={d.unitPrice}
                onChange={(e) => update(d.key, { unitPrice: e.target.value })}
                className={`${inputClass} tabular-nums`}
              />
            </label>
            <label className="col-span-3 flex flex-col gap-1">
              <span className={labelClass}>{d.type === 'Sale' ? 'Customer' : 'Supplier'} (optional)</span>
              <input
                type="text"
                value={d.partyName}
                onChange={(e) => update(d.key, { partyName: e.target.value })}
                className={inputClass}
              />
            </label>
            <label className="col-span-3 flex flex-col gap-1">
              <span className={labelClass}>Paid with</span>
              <select
                value={d.paymentMethod}
                onChange={(e) => update(d.key, { paymentMethod: e.target.value as PaymentMethod })}
                className={inputClass}
              >
                <option value="Cash">Cash</option>
                <option value="Bank / Card">Bank / Card</option>
                <option value="JazzCash">JazzCash</option>
              </select>
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-6 gap-gutter-sm">
            <label className="col-span-3 flex flex-col gap-1">
              <span className={labelClass}>Amount (Rs.)</span>
              <input
                type="number"
                onFocus={selectOnFocus}
                inputMode="decimal"
                min={0}
                step="any"
                value={d.amount}
                onChange={(e) => update(d.key, { amount: e.target.value })}
                className={`${inputClass} tabular-nums`}
              />
            </label>
            <label className="col-span-3 flex flex-col gap-1">
              <span className={labelClass}>Category</span>
              <select
                value={d.category}
                onChange={(e) => update(d.key, { category: e.target.value })}
                className={inputClass}
              >
                {categoryOptions(d.type).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            {isShop ? (
              <label className="col-span-3 flex flex-col gap-1">
                <span className={labelClass}>Paid with</span>
                <select
                  value={d.paymentMethod}
                  onChange={(e) => update(d.key, { paymentMethod: e.target.value as PaymentMethod })}
                  className={inputClass}
                >
                  <option value="Cash">Cash</option>
                  <option value="Bank / Card">Bank / Card</option>
                  <option value="JazzCash">JazzCash</option>
                </select>
              </label>
            ) : (
              <label className="col-span-3 flex flex-col gap-1">
                <span className={labelClass}>Visible to</span>
                <select
                  value={d.scope}
                  onChange={(e) => update(d.key, { scope: e.target.value as TransactionScope })}
                  className={inputClass}
                >
                  <option value="Shared household">Whole household</option>
                  <option value="Personal only">Only me</option>
                </select>
              </label>
            )}
            <label className="col-span-3 flex flex-col gap-1">
              <span className={labelClass}>Date</span>
              <input
                type="date"
                value={d.date}
                max={todayISO()}
                onChange={(e) => update(d.key, { date: e.target.value || todayISO() })}
                className={inputClass}
              />
            </label>
          </div>
        )}

        <div className="grid grid-cols-6 gap-gutter-sm">
          <label className={`${isStock(d) ? 'col-span-4' : 'col-span-6'} flex flex-col gap-1`}>
            <span className={labelClass}>Description</span>
            <input
              type="text"
              value={d.description}
              onChange={(e) => update(d.key, { description: e.target.value })}
              className={inputClass}
            />
          </label>
          {isStock(d) && (
            <label className="col-span-2 flex flex-col gap-1">
              <span className={labelClass}>Date</span>
              <input
                type="date"
                value={d.date}
                max={todayISO()}
                onChange={(e) => update(d.key, { date: e.target.value || todayISO() })}
                className={inputClass}
              />
            </label>
          )}
        </div>

        {problem && (
          <p className="font-label text-label-md text-light-error dark:text-dark-error flex items-center gap-1">
            <Icon name="error_outline" className="text-[16px]" />
            {problem}
          </p>
        )}
        {!problem && d.include && belowCostOf(d) && (
          <p className="font-label text-label-md text-light-error dark:text-dark-error flex items-center gap-1">
            <Icon name="warning" className="text-[16px]" />
            {belowCostOf(d)}
          </p>
        )}
      </li>
    );
  };

  return (
    <div className="w-full flex flex-col pb-24 lg:pb-0">
      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-light-surface-container-lowest/85 dark:bg-dark-surface-container/85 backdrop-blur-md border-b border-light-outline-variant/60 dark:border-dark-outline-variant px-page-margin-mobile py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            aria-label="Close assistant"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low/70 dark:bg-dark-surface-container-high border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container"
          >
            <Icon name="arrow_back" className="text-[22px]" />
          </button>
          <div>
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">AI entry assistant</h1>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {activeWorkspace.name}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded-full bg-light-secondary-container text-light-on-secondary-container">
          <Icon name="auto_awesome" className="text-[16px]" />
          <span className="font-label text-label-md">Smart</span>
        </span>
      </header>

      <div className="px-page-margin-mobile lg:px-0 pt-gutter-lg lg:pt-0 grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        {/* Left: what happened */}
        <section className="lg:col-span-5 flex flex-col gap-gutter-lg">
          <article className="hidden lg:flex bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-xl shadow-sm flex-col gap-gutter-md">
            <header>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                What happened?
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Type or say it in English or Roman Urdu, or take a photo of a receipt. Several things become separate
                entries for {activeWorkspace.name}.
              </p>
            </header>
            <textarea
              rows={3}
              aria-label="What happened" dir="auto"
              value={sentence}
              onChange={(e) => setSentence(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  runExtraction(sentence);
                }
              }}
              placeholder={`e.g. ${examples[0]}`}
              className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md font-body text-body-lg text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label="Receipt photo"
              onChange={(e) => {
                handlePhoto(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              aria-label="Take a receipt photo"
              onChange={(e) => {
                handlePhoto(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <button
                type="button"
                onClick={handleVoiceInput}
                className={`inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md py-gutter-sm rounded transition-colors ${
                  isListening
                    ? 'bg-light-error text-light-on-error'
                    : 'bg-light-secondary-container text-light-on-secondary-container hover:bg-light-surface-variant'
                }`}
              >
                <Icon name={isListening ? 'graphic_eq' : 'mic'} className="text-[18px]" />
                <span className="font-label text-label-lg">{isListening ? 'Listening… tap to stop' : 'Voice input'}</span>
              </button>
              <VoiceLangButton lang={voice.lang} onChange={voice.setLang} disabled={isListening} />
              <button
                type="button"
                disabled={isExtracting}
                onClick={openPhotoPicker}
                className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md py-gutter-sm rounded bg-light-secondary-container text-light-on-secondary-container hover:bg-light-surface-variant disabled:opacity-60 transition-colors"
              >
                <Icon name="photo_camera" className="text-[18px]" />
                <span className="font-label text-label-lg">Receipt photo</span>
              </button>
              <button
                type="button"
                disabled={isExtracting}
                onClick={() => runExtraction(sentence)}
                className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 transition-colors"
              >
                <Icon name="auto_awesome" className="text-[18px]" />
                <span className="font-label text-label-lg">{isExtracting ? 'Reading…' : 'Read entries'}</span>
              </button>
            </div>
          </article>

          {/* Examples */}
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-sm">
            <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Try an example</h3>
            {examples.map((ex) => (
              <button
                key={ex}
                type="button"
                disabled={isExtracting}
                onClick={() => {
                  setSentence(ex);
                  runExtraction(ex);
                }}
                className="w-full text-left p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-high hover:bg-light-surface-container dark:hover:bg-dark-surface-variant transition-colors font-body text-body-md text-light-on-surface dark:text-dark-on-surface disabled:opacity-60"
              >
                &ldquo;{ex}&rdquo;
              </button>
            ))}
          </article>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-md bg-light-error-container text-light-on-error-container px-gutter-lg py-gutter-md flex items-start gap-gutter-sm"
            >
              <Icon name="error_outline" className="text-[20px] shrink-0 mt-0.5" />
              <p className="font-body text-body-md">{errorMessage}</p>
            </div>
          )}
        </section>

        {/* Right: check before saving */}
        <section className="lg:col-span-7">
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg lg:p-gutter-xl shadow-sm flex flex-col gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-md pb-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
              <div className="min-w-0">
                <p className="font-label text-label-md text-light-primary dark:text-dark-primary">Check before saving</p>
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  {isExtracting
                    ? 'Reading…'
                    : drafts && drafts.length > 0
                    ? `${drafts.length} ${drafts.length === 1 ? 'entry' : 'entries'} found`
                    : 'Your entries'}
                </h2>
                {(submittedSentence || photoPreview) && (
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    From: {photoPreview ? 'receipt photo' : ''}
                    {photoPreview && submittedSentence ? ' + note ' : ''}
                    {submittedSentence ? <>&ldquo;{submittedSentence}&rdquo;</> : null}
                  </p>
                )}
              </div>
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt="Receipt photo"
                  className="w-14 h-14 object-cover rounded border border-light-outline-variant dark:border-dark-outline-variant shrink-0"
                />
              ) : (
                <Icon name="fact_check" className="text-[28px] text-light-primary dark:text-dark-primary shrink-0" />
              )}
            </header>

            {isExtracting ? (
              <div className="py-gutter-xl flex flex-col items-center gap-gutter-sm text-light-on-surface-variant">
                <Icon name="hourglass_top" className="text-[28px] animate-pulse" />
                <p className="font-body text-body-md">
                  {photoPreview ? 'The AI is reading your receipt… (a few seconds)' : 'The AI is reading your sentence…'}
                </p>
              </div>
            ) : drafts === null ? (
              <p className="py-gutter-lg font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Type what happened and press <strong>Read entries</strong>, or take a <strong>Receipt photo</strong>. Each
                thing shows up here as a separate entry. Nothing is saved until you press Save.
              </p>
            ) : drafts.length === 0 ? (
              <p className="py-gutter-lg font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {photoPreview
                  ? 'The AI could not find any amounts on that photo. Try a clearer, closer picture of the receipt.'
                  : <>The AI found no money entry in that sentence. Try mentioning an amount, e.g. &ldquo;{examples[0]}&rdquo;.</>}
              </p>
            ) : (
              <>
                <ul className="flex flex-col gap-gutter-md">{drafts.map(renderDraft)}</ul>

                {saveErrors.length > 0 && (
                  <div role="alert" className="rounded bg-light-error-container text-light-on-error-container p-gutter-md">
                    <p className="font-label text-label-lg">These could not be saved:</p>
                    <ul className="list-disc pl-5 font-body text-body-md">
                      {saveErrors.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <footer className="flex flex-wrap items-center justify-end gap-gutter-md pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant">
                  <button
                    type="button"
                    onClick={() => {
                      setDrafts(null);
                      setSaveErrors([]);
                    }}
                    className="inline-flex items-center justify-center min-h-[44px] px-gutter-lg py-gutter-sm rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
                  >
                    <span className="font-label text-label-lg">Discard</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={isSaving || included.length === 0}
                    className="inline-flex items-center justify-center gap-gutter-sm min-h-[44px] px-gutter-xl py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors disabled:opacity-60"
                  >
                    <Icon name="check_circle" className="text-[18px]" />
                    <span className="font-label text-label-lg">
                      {isSaving
                        ? 'Saving…'
                        : included.length === 0
                        ? 'Nothing ticked'
                        : `Save ${included.length} ${included.length === 1 ? 'entry' : 'entries'} · ${formatRs(grandTotal)}`}
                    </span>
                  </button>
                </footer>
              </>
            )}
          </article>
        </section>
      </div>

      {/* Mobile Bottom Entry Bar */}
      <footer className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/90 backdrop-blur-md border-t border-light-outline-variant/60 dark:border-dark-outline-variant px-page-margin-mobile py-gutter-md flex items-center gap-gutter-sm">
        <input
          type="text"
          value={sentence}
          onChange={(e) => setSentence(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              runExtraction(sentence);
            }
          }}
          placeholder={`e.g. ${examples[0]}`}
          aria-label="What happened" dir="auto"
          className="min-h-[44px] flex-1 min-w-0 rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-lg py-gutter-xs font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
        />
        <div className="relative shrink-0">
          <button
            type="button"
            disabled={isExtracting}
            onClick={() => setPhotoMenuOpen((open) => !open)}
            aria-label="Receipt photo"
            aria-expanded={photoMenuOpen}
            className="w-11 h-11 rounded-full flex items-center justify-center bg-light-secondary-container text-light-on-secondary-container disabled:opacity-60"
          >
            <Icon name="photo_camera" className="text-[20px]" />
          </button>
          {photoMenuOpen && (
            <div className="absolute bottom-full left-0 mb-gutter-sm w-52 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant shadow-lg overflow-hidden">
              <button
                type="button"
                onClick={openCamera}
                className="w-full flex items-center gap-gutter-sm min-h-[44px] px-gutter-md text-left font-label text-label-lg text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant"
              >
                <Icon name="photo_camera" className="text-[20px]" />
                Take photo
              </button>
              <button
                type="button"
                onClick={openPhotoPicker}
                className="w-full flex items-center gap-gutter-sm min-h-[44px] px-gutter-md text-left font-label text-label-lg text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant border-t border-light-outline-variant/60 dark:border-dark-outline-variant"
              >
                <Icon name="photo_library" className="text-[20px]" />
                Choose from gallery
              </button>
            </div>
          )}
        </div>
        <VoiceLangButton
          lang={voice.lang}
          onChange={voice.setLang}
          disabled={isListening}
          className="!rounded-full !min-w-[44px] !px-1 shrink-0"
        />
        <button
          type="button"
          onClick={handleVoiceInput}
          aria-label="Speak instead of typing"
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
            isListening ? 'bg-light-error text-light-on-error' : 'bg-light-secondary-container text-light-on-secondary-container'
          }`}
        >
          <Icon name={isListening ? 'graphic_eq' : 'mic'} className="text-[20px]" />
        </button>
        <button
          type="button"
          disabled={isExtracting}
          onClick={() => runExtraction(sentence)}
          aria-label="Read entries"
          className="w-11 h-11 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center shrink-0 hover:bg-light-primary-container disabled:opacity-60"
        >
          <Icon name={isExtracting ? 'hourglass_top' : 'arrow_upward'} className="text-[20px]" />
        </button>
      </footer>
    </div>
  );
};
