import React, { useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { longDayLabel, monthKeyOf, resolveDateISO, todayISO } from '../lib/dates.ts';
import type { ExtractedTransaction, PaymentMethod, TransactionType, WorkspaceMode } from '../types.ts';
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
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

const EXAMPLE_PROMPTS: { text: string; modeLabel: string }[] = [
  { text: 'Aaj 1200 ki bijli ka bill pay kiya.', modeLabel: 'Home' },
  { text: 'Shop ki sale 8500 hui.', modeLabel: 'Business' },
  { text: 'Kal 500 ki sabzi li thi.', modeLabel: 'Home' },
  { text: 'Bought 3 bags of rice for Rs. 5,400.', modeLabel: 'Home' },
];

export const AiAssistantView: React.FC = () => {
  const {
    state,
    activeWorkspace,
    setActiveView,
    addTransaction,
    switchWorkspace,
    showToast,
    aiDraftSentence,
    setAiDraftSentence,
    matchCategory,
  } = useApp();

  const [sentence, setSentence] = useState(aiDraftSentence || 'Aaj 1200 ki bijli ka bill pay kiya.');
  const [submittedSentence, setSubmittedSentence] = useState('Aaj 1200 ki bijli ka bill pay kiya.');
  const [isExtracting, setIsExtracting] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [amount, setAmount] = useState('1200');
  const [txType, setTxType] = useState<TransactionType>('Expense');
  const [category, setCategory] = useState('Electricity & utilities');
  const [dateLabel, setDateLabel] = useState('Today');
  const [description, setDescription] = useState('Bijli ka bill (Electricity bill)');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [confidence, setConfidence] = useState<'High' | 'Medium' | 'Low'>('High');
  const [targetWorkspaceId, setTargetWorkspaceId] = useState<string>(
    state.workspaces.find((w) => w.mode === 'home')?.id || activeWorkspace.id
  );

  const numericAmount = Math.max(0, Number(amount) || 0);

  const runExtraction = async (inputText: string) => {
    const clean = inputText.trim();
    if (!clean) {
      setErrorMessage('Please enter a sentence in English or Roman Urdu.');
      return;
    }

    setErrorMessage(null);
    setSubmittedSentence(clean);
    setAiDraftSentence(clean);
    setIsExtracting(true);

    try {
      const res = await fetch('/api/ai/extract-transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sentence: clean,
          activeMode: activeWorkspace.mode,
          currentDate: longDayLabel(todayISO()),
        }),
      });

      const payload = (await res.json()) as { extracted?: ExtractedTransaction; error?: string };
      if (!res.ok || !payload.extracted) {
        throw new Error(payload.error || 'Could not extract transaction details.');
      }

      const ext = payload.extracted;
      setAmount(String(ext.amount ?? 0));
      const validTypes: TransactionType[] = ['Expense', 'Income', 'Sale', 'Purchase'];
      setTxType(validTypes.includes(ext.type) ? ext.type : 'Expense');
      setCategory(ext.category || 'Other');
      setDateLabel(ext.dateLabel || 'Today');
      setDescription(ext.description || clean);
      const validMethods: PaymentMethod[] = ['Cash', 'Bank / Card', 'JazzCash'];
      setPaymentMethod(validMethods.includes(ext.paymentMethod) ? ext.paymentMethod : 'Cash');
      setConfidence(ext.confidence === 'Low' || ext.confidence === 'Medium' ? ext.confidence : 'High');

      const desiredMode: WorkspaceMode = ext.targetMode === 'business' ? 'business' : 'home';
      const matchingWs = state.workspaces.find((w) => w.mode === desiredMode);
      if (matchingWs) {
        setTargetWorkspaceId(matchingWs.id);
      }

      showToast('AI extracted details — review and confirm');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Extraction failed. Please try again.');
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
      showToast('Voice dictation is not supported in this browser — type your entry instead.');
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = 'en-PK';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      setIsListening(true);
      recognition.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript || '';
        if (transcript) {
          setSentence(transcript);
          runExtraction(transcript);
        }
      };
      recognition.onerror = () => {
        setIsListening(false);
        showToast('Microphone unavailable — please type your entry.');
      };
      recognition.onend = () => {
        setIsListening(false);
      };
      recognition.start();
    } catch {
      setIsListening(false);
      showToast('Could not start voice input.');
    }
  };

  const handleConfirmSave = () => {
    if (numericAmount <= 0) {
      setErrorMessage('Amount must be greater than Rs. 0 before saving.');
      return;
    }

    const targetWs = state.workspaces.find((w) => w.id === targetWorkspaceId) || activeWorkspace;
    const dateISO = resolveDateISO(dateLabel);

    addTransaction({
      workspaceId: targetWs.id,
      type: txType,
      amount: numericAmount,
      // Map the AI's wording ("Electricity & utilities") to a real backend category.
      category: matchCategory(txType, category.trim() || 'Other'),
      description: description.trim() || submittedSentence,
      dateISO,
      dateLabel: dateLabel.trim() || 'Today',
      memberName: state.user.name,
      scope: targetWs.mode === 'business' ? 'Shop register' : 'Shared household',
      paymentMethod,
      monthKey: monthKeyOf(dateISO),
    });

    if (targetWs.id !== activeWorkspace.id) {
      switchWorkspace(targetWs.id);
    } else {
      setActiveView('dashboard');
    }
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
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              AI entry assistant
            </h1>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Type or speak naturally
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded-full bg-light-secondary-container text-light-on-secondary-container">
          <Icon name="auto_awesome" className="text-[16px]" />
          <span className="font-label text-label-md">Smart</span>
        </span>
      </header>

      {/* Main Content */}
      <div className="px-page-margin-mobile lg:px-0 pt-gutter-lg lg:pt-0 grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        {/* Left 6 Columns: Prompt Input & Example Sentences */}
        <section className="lg:col-span-6 flex flex-col gap-gutter-lg">
          {/* Desktop Prompt Card */}
          <article className="hidden lg:flex bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-xl shadow-sm flex-col gap-gutter-md">
            <header>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Describe your transaction
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                HisabSaathi extracts the amount, category, date, and workspace for your review.
              </p>
            </header>

            <div className="flex flex-col gap-gutter-sm">
              <textarea
                rows={3}
                aria-label="Transaction description sentence"
                value={sentence}
                onChange={(e) => setSentence(e.target.value)}
                placeholder="e.g. Aaj 1200 ki bijli ka bill pay kiya."
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md font-body text-body-lg text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
              <div className="flex items-center justify-between gap-gutter-sm">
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
                  <span className="font-label text-label-lg">
                    {isListening ? 'Listening...' : 'Voice input'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isExtracting}
                  onClick={() => runExtraction(sentence)}
                  className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 transition-colors"
                >
                  <Icon name="auto_awesome" className="text-[18px]" />
                  <span className="font-label text-label-lg">
                    {isExtracting ? 'Extracting...' : 'Extract details'}
                  </span>
                </button>
              </div>
            </div>
          </article>

          {/* Mobile Prompt Chips + Bubble */}
          <div className="lg:hidden flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Try saying or tapping:
              </span>
              <div className="flex flex-wrap gap-gutter-xs">
                {EXAMPLE_PROMPTS.slice(0, 3).map((ex) => (
                  <button
                    key={ex.text}
                    type="button"
                    onClick={() => {
                      setSentence(ex.text);
                      runExtraction(ex.text);
                    }}
                    className="px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant font-body text-body-md text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low text-left"
                  >
                    &ldquo;{ex.text}&rdquo;
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-md rounded-tr-sm bg-light-primary text-light-on-primary px-gutter-lg py-gutter-md">
                <p className="font-body text-body-lg">&ldquo;{submittedSentence}&rdquo;</p>
              </div>
            </div>
          </div>

          {/* Desktop Example Sentences */}
          <article className="hidden lg:flex bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex-col gap-gutter-md">
            <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              Example sentences
            </h3>
            <div className="flex flex-col gap-gutter-sm">
              {EXAMPLE_PROMPTS.map((ex) => (
                <button
                  key={ex.text}
                  type="button"
                  onClick={() => {
                    setSentence(ex.text);
                    runExtraction(ex.text);
                  }}
                  className="w-full text-left p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-high hover:bg-light-surface-container dark:hover:bg-dark-surface-variant flex items-center justify-between gap-gutter-sm transition-colors"
                >
                  <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                    &ldquo;{ex.text}&rdquo;
                  </span>
                  <span className="font-label text-label-sm text-light-primary dark:text-dark-primary shrink-0">
                    {ex.modeLabel}
                  </span>
                </button>
              ))}
            </div>
          </article>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-md bg-light-error-container text-light-on-error-container px-gutter-lg py-gutter-md flex items-start gap-gutter-sm"
            >
              <Icon name="error_outline" className="text-[20px] shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-label text-label-lg">Could not extract automatically</p>
                <p className="font-body text-body-md">{errorMessage}</p>
              </div>
            </div>
          )}
        </section>

        {/* Right 6 Columns: Editable Extraction Confirmation Card */}
        <section className="lg:col-span-6">
          <article className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg lg:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
            <header className="flex items-start justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant">
              <div>
                <p className="font-label text-label-md text-light-primary dark:text-dark-primary">
                  AI extraction review
                </p>
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  Confirm transaction
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container shrink-0">
                <Icon name="verified" className="text-[16px]" />
                <span className="font-label text-label-md">
                  {isExtracting ? 'Analyzing...' : `${confidence} confidence`}
                </span>
              </span>
            </header>

            <div className="grid grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Amount (PKR)
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-title text-title-lg text-light-on-surface dark:text-dark-on-surface tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Transaction type
                </span>
                <select
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as TransactionType)}
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="Expense">Expense</option>
                  <option value="Income">Income</option>
                  <option value="Sale">Sale</option>
                  <option value="Purchase">Purchase</option>
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Category
                </span>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Date
                </span>
                <input
                  type="text"
                  value={dateLabel}
                  onChange={(e) => setDateLabel(e.target.value)}
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <label className="col-span-2 flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Description
                </span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Payment method
                </span>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  <option value="Cash">Cash</option>
                  <option value="Bank / Card">Bank / Card</option>
                  <option value="JazzCash">JazzCash</option>
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Target workspace
                </span>
                <select
                  value={targetWorkspaceId}
                  onChange={(e) => setTargetWorkspaceId(e.target.value)}
                  className="min-h-[44px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                >
                  {state.workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name} ({ws.mode === 'business' ? 'Business Mode' : 'Home Mode'})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <footer className="flex items-center justify-end gap-gutter-md pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant">
              <button
                type="button"
                onClick={() => setActiveView('dashboard')}
                className="inline-flex items-center justify-center min-h-[44px] px-gutter-lg py-gutter-sm rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
              >
                <span className="font-label text-label-lg">Discard</span>
              </button>
              <button
                type="button"
                onClick={handleConfirmSave}
                className="inline-flex items-center justify-center gap-gutter-sm min-h-[44px] px-gutter-xl py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
              >
                <Icon name="check_circle" className="text-[18px]" />
                <span className="font-label text-label-lg">
                  Confirm &amp; save {formatRs(numericAmount)}
                </span>
              </button>
            </footer>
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
          placeholder="Type e.g. 'Bought 3 bags of rice for Rs. 5,400'"
          aria-label="Enter transaction sentence"
          className="min-h-[44px] flex-1 rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-lg py-gutter-xs font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
        />
        <button
          type="button"
          onClick={handleVoiceInput}
          aria-label="Dictate with microphone"
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
            isListening
              ? 'bg-light-error text-light-on-error'
              : 'bg-light-secondary-container text-light-on-secondary-container'
          }`}
        >
          <Icon name={isListening ? 'graphic_eq' : 'mic'} className="text-[20px]" />
        </button>
        <button
          type="button"
          disabled={isExtracting}
          onClick={() => runExtraction(sentence)}
          aria-label="Extract transaction"
          className="w-11 h-11 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center shrink-0 hover:bg-light-primary-container disabled:opacity-60"
        >
          <Icon name={isExtracting ? 'hourglass_top' : 'arrow_upward'} className="text-[20px]" />
        </button>
      </footer>
    </div>
  );
};
