import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { longDayLabel, monthKeyOf, resolveDateISO, todayISO } from '../lib/dates.ts';
import type {
  AiEntry,
  PaymentMethod,
  TransactionScope,
  TransactionType,
} from '../types.ts';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      [index: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export const AddTransactionView: React.FC = () => {
  const {
    state,
    activeWorkspace,
    setActiveView,
    addTransaction,
    addTxInitialType,
    showToast,
    categoryOptions,
    matchCategory,
    products,
    setAiDraftSentence,
  } = useApp();

  const isBusiness = activeWorkspace.mode === 'business';
  const [txType, setTxType] = useState<'Expense' | 'Income' | 'Purchase'>(
    isBusiness && addTxInitialType === 'Income' ? 'Expense' : addTxInitialType
  );
  const [sentence, setSentence] = useState('');
  const [extractStatus, setExtractStatus] = useState<string | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(
    addTxInitialType === 'Purchase'
      ? 'Stock purchases'
      : addTxInitialType === 'Income'
      ? 'Income'
      : isBusiness
      ? 'Shop utilities'
      : 'Groceries'
  );
  const [dateLabel, setDateLabel] = useState(longDayLabel(todayISO()));
  const [description, setDescription] = useState('');
  const memberName = state.user.name;
  const [scope, setScope] = useState<TransactionScope>(
    isBusiness ? 'Shop register' : 'Shared household'
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');

  // Categories come from the backend; the dropdown shows (and we save) a
  // valid one even if the current text is not in the list.
  const categories = categoryOptions(txType);
  const selectedCategory = categories.includes(category) ? category : categories[0] ?? 'Other';

  useEffect(() => {
    if (isBusiness && addTxInitialType === 'Purchase') {
      setActiveView('record-purchase');
      return;
    }
    setTxType(addTxInitialType);
    if (addTxInitialType === 'Purchase') setCategory('Stock purchases');
    else if (addTxInitialType === 'Income') setCategory('Income');
    else setCategory(isBusiness ? 'Shop utilities' : 'Groceries');
  }, [addTxInitialType, isBusiness]);

  const numericAmount = Math.max(0, Number(amount) || 0);

  const handleQuickExtract = async (inputText: string) => {
    const clean = inputText.trim();
    if (!clean) {
      setExtractError('Type what happened first, e.g. "Kal 500 ki sabzi li".');
      return;
    }
    setIsExtracting(true);
    setExtractError(null);
    setExtractStatus(null);

    try {
      const res = await fetch('/api/ai/extract-transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sentence: clean,
          activeMode: activeWorkspace.mode,
          today: todayISO(),
          categories: isBusiness
            ? { expense: categoryOptions('Expense') }
            : { expense: categoryOptions('Expense'), income: categoryOptions('Income') },
          products: isBusiness ? products.map((p) => ({ name: p.name, unit: p.unit })) : [],
        }),
      });
      const data = (await res.json()) as { items?: AiEntry[]; error?: string };
      if (!res.ok || !Array.isArray(data.items)) {
        throw new Error(data.error || 'The AI could not read that. Please try again.');
      }
      const items = data.items;
      if (items.length === 0) {
        setExtractError('No amount found in that sentence. Try e.g. "Kal 500 ki sabzi li".');
        return;
      }
      // Several entries, or a shop sale/purchase (needs products): use the review screen.
      if (items.length > 1 || items[0].type === 'Sale' || items[0].type === 'Purchase') {
        setAiDraftSentence(clean);
        setActiveView('ai-assistant');
        return;
      }

      const ext = items[0];
      const type = ext.type === 'Income' && !isBusiness ? 'Income' : 'Expense';
      setTxType(type);
      setAmount(ext.amount > 0 ? String(ext.amount) : '');
      const options = categoryOptions(type);
      const cat = options.includes(ext.category) ? ext.category : matchCategory(type, ext.category || ext.description);
      setCategory(cat);
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(ext.date) && ext.date <= todayISO() ? ext.date : todayISO();
      setDateLabel(longDayLabel(iso));
      if (ext.description) setDescription(ext.description);
      if (isBusiness && ext.paymentMethod) setPaymentMethod(ext.paymentMethod);

      setExtractStatus(`Filled: ${formatRs(ext.amount)} · ${cat} · ${longDayLabel(iso)}`);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'The AI could not read that. Please try again.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Voice input is not available in this browser.');
      return;
    }
    try {
      const recognition = new SpeechRec();
      recognition.lang = 'en-PK';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      setIsListening(true);
      recognition.onresult = (ev) => {
        const transcript = ev.results[0]?.[0]?.transcript || '';
        if (transcript) {
          setSentence(transcript);
          handleQuickExtract(transcript);
        }
      };
      recognition.onerror = () => {
        setIsListening(false);
        showToast('Microphone unavailable.');
      };
      recognition.onend = () => setIsListening(false);
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (numericAmount <= 0) {
      showToast('Enter an amount greater than Rs. 0');
      return;
    }

    const finalType: TransactionType = txType;
    const dateISO = resolveDateISO(dateLabel);

    addTransaction({
      workspaceId: activeWorkspace.id,
      type: finalType,
      amount: numericAmount,
      category: selectedCategory,
      description: description.trim() || selectedCategory,
      dateISO,
      dateLabel: dateLabel.trim() || 'Today',
      memberName,
      scope: isBusiness ? 'Shop register' : scope,
      paymentMethod,
      monthKey: monthKeyOf(dateISO),
    });
    setActiveView('dashboard');
  };

  return (
    <div className="w-full max-w-[520px] mx-auto flex flex-col pb-12">
      {/* Task Flow Header */}
      <header className="sticky top-0 lg:static z-30 bg-light-surface-container-lowest/85 dark:bg-dark-surface-container/85 backdrop-blur-md border-b lg:border lg:rounded-md border-light-outline-variant/60 dark:border-dark-outline-variant px-page-margin-mobile lg:px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            aria-label="Back to dashboard"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low/70 dark:bg-dark-surface-container-high border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container"
          >
            <Icon name="arrow_back" className="text-[22px]" />
          </button>
          <div>
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Add transaction
            </h1>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {activeWorkspace.name}
            </p>
          </div>
        </div>

        <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-light-secondary-container text-light-on-secondary-container">
          <span className="font-label text-label-md">{isBusiness ? 'Business Mode' : 'Home Mode'}</span>
        </span>
      </header>

      {/* Main Form */}
      <form
        onSubmit={handleSubmit}
        className="px-page-margin-mobile lg:px-0 pt-gutter-lg flex flex-col gap-gutter-lg"
      >
        {/* Natural Language Quick Entry + Microphone */}
        <section className="bg-light-secondary-container/45 dark:bg-dark-secondary-container/35 border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 font-label text-label-md text-light-primary dark:text-dark-primary">
              <Icon name="auto_awesome" className="text-[18px]" />
              <span>Quick sentence entry</span>
            </span>
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              English or Roman Urdu
            </span>
          </div>

          <div className="flex items-center gap-gutter-xs">
            <input
              type="text"
              value={sentence}
              onChange={(e) => setSentence(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleQuickExtract(sentence);
                }
              }}
              placeholder={isBusiness ? 'e.g. Aaj 2000 dukaan ka kiraya diya' : 'e.g. Kal 2500 ki grocery li'}
              aria-label="Describe transaction in everyday language"
              className="min-h-[44px] flex-1 rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-xs font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleVoiceInput}
              aria-label="Voice input"
              className={`w-11 h-11 rounded flex items-center justify-center shrink-0 transition-colors ${
                isListening
                  ? 'bg-light-error text-light-on-error'
                  : 'bg-light-secondary-container text-light-on-secondary-container hover:bg-light-surface-variant'
              }`}
            >
              <Icon name={isListening ? 'graphic_eq' : 'mic'} className="text-[20px]" />
            </button>
            <button
              type="button"
              disabled={isExtracting}
              onClick={() => handleQuickExtract(sentence)}
              className="min-h-[44px] px-gutter-md rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-60 shrink-0"
            >
              {isExtracting ? 'Parsing...' : 'Fill'}
            </button>
          </div>

          {extractStatus && (
            <div className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant rounded p-gutter-sm flex items-center justify-between gap-gutter-sm">
              <div className="min-w-0">
                <p className="font-label text-label-md text-success">{extractStatus}</p>
                <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Verify fields below before saving
                </p>
              </div>
              <Icon name="verified" className="text-[20px] text-success shrink-0" />
            </div>
          )}

          {extractError && (
            <p className="font-label text-label-sm text-light-error dark:text-dark-error">{extractError}</p>
          )}
        </section>

        {/* Transaction Type Toggle */}
        <div className={`grid ${isBusiness ? 'grid-cols-3' : 'grid-cols-2'} gap-gutter-xs p-1 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant`}>
          <button
            type="button"
            onClick={() => {
              setTxType('Expense');
              if (category === 'Income' || category === 'Stock purchases') {
                setCategory(isBusiness ? 'Shop utilities' : 'Groceries');
              }
            }}
            className={`min-h-[44px] rounded font-label text-label-lg flex items-center justify-center gap-1 transition-colors ${
              txType === 'Expense'
                ? 'bg-light-error text-light-on-error'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high'
            }`}
          >
            <Icon name="remove_circle" className="text-[18px]" />
            <span>Expense</span>
          </button>

          {isBusiness && (
            <button
              type="button"
              onClick={() => setActiveView('record-purchase')}
              className={`min-h-[44px] rounded font-label text-label-lg flex items-center justify-center gap-1 transition-colors ${
                txType === 'Purchase'
                  ? 'bg-warning text-on-warning'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high'
              }`}
            >
              <Icon name="inventory_2" className="text-[18px]" />
              <span>Purchase</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (isBusiness) {
                setActiveView('record-sale');
                return;
              }
              setTxType('Income');
              setCategory('Income');
            }}
            className={`min-h-[44px] rounded font-label text-label-lg flex items-center justify-center gap-1 transition-colors ${
              txType === 'Income'
                ? 'bg-success text-on-success'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high'
            }`}
          >
            <Icon name="add_circle" className="text-[18px]" />
            <span>Income</span>
          </button>
        </div>

        {/* Amount Card */}
        <label className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Amount (PKR)
          </span>
          <div className="flex items-baseline gap-gutter-sm">
            <span className="font-headline text-headline-md text-light-primary dark:text-dark-primary">Rs.</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full border-0 bg-transparent p-0 font-headline text-display-lg-mobile text-light-on-surface dark:text-dark-on-surface tabular-nums focus:ring-0 focus:outline-none"
            />
          </div>
        </label>

        {/* Category & Date */}
        <div className="grid grid-cols-2 gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Category
            </span>
            <select
              value={selectedCategory}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-[44px] w-full rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Date
            </span>
            <input
              type="text"
              value={dateLabel}
              onChange={(e) => setDateLabel(e.target.value)}
              className="min-h-[44px] w-full rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </label>
        </div>

        {/* Description */}
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
            Description
          </span>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What was this for?"
            className="min-h-[44px] w-full rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
          />
        </label>

        {/* Paid by & Scope */}
        <div className="grid grid-cols-2 gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Added by
            </span>
            {/* The backend records whoever is signed in; it can't be someone else. */}
            <span className="min-h-[44px] w-full rounded bg-light-surface-container-low/60 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface flex items-center">
              {state.user.name} (you)
            </span>
          </label>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Scope
            </span>
            <select
              value={isBusiness ? 'Shop register' : scope}
              disabled={isBusiness}
              onChange={(e) => setScope(e.target.value as TransactionScope)}
              className="min-h-[44px] w-full rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            >
              {isBusiness ? (
                <option value="Shop register">Shop register</option>
              ) : (
                <>
                  <option value="Shared household">Shared household</option>
                  <option value="Personal only">Personal only</option>
                </>
              )}
            </select>
          </label>
        </div>

        {/* Payment Method (shop only: Home records are kept per household/personal pot) */}
        {isBusiness && (
        <fieldset className="flex flex-col gap-gutter-xs">
          <legend className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface mb-gutter-xs">
            Payment method
          </legend>
          <div className="grid grid-cols-3 gap-gutter-sm">
            {(['Cash', 'Bank / Card', 'JazzCash'] as PaymentMethod[]).map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setPaymentMethod(method)}
                className={`min-h-[44px] px-gutter-sm rounded font-label text-label-md transition-colors ${
                  paymentMethod === method
                    ? 'bg-light-secondary-container text-light-on-secondary-container font-semibold'
                    : 'bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {method}
              </button>
            ))}
          </div>
        </fieldset>
        )}

        {/* Primary Save CTA */}
        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-xl py-gutter-md rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors mt-gutter-sm"
        >
          <Icon name="check_circle" className="text-[20px]" />
          <span className="font-label text-label-lg">
            Save {formatRs(numericAmount)} transaction
          </span>
        </button>
      </form>
    </div>
  );
};
