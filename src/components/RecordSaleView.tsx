import React, { useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { monthKeyOf, resolveDateISO } from '../lib/dates.ts';
import type { PaymentMethod } from '../types.ts';
import { formatRs } from '../utils/format.ts';
import { Icon } from './Icon.tsx';

export const RecordSaleView: React.FC = () => {
  const { state, activeWorkspace, setActiveView, addTransaction, showToast } = useApp();

  const [amount, setAmount] = useState('');
  const [costAmount, setCostAmount] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('');
  const [dateTimeLabel, setDateTimeLabel] = useState('Today');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');

  const numericAmount = Math.max(0, Number(amount) || 0);
  const numericCost = costAmount.trim() ? Math.max(0, Number(costAmount) || 0) : undefined;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (numericAmount <= 0) {
      showToast('Enter a sale amount greater than Rs. 0');
      return;
    }
    addTransaction({
      workspaceId: activeWorkspace.id,
      type: 'Sale',
      amount: numericAmount,
      costAmount: numericCost,
      category: 'Sales',
      description: description.trim() || 'Counter sale',
      dateISO: resolveDateISO(dateTimeLabel),
      dateLabel: dateTimeLabel.trim() || 'Today',
      timeLabel: dateTimeLabel.includes(',') ? dateTimeLabel.split(',')[1]?.trim() : 'Now',
      memberName: state.user.name,
      scope: 'Shop register',
      paymentMethod,
      quantity: quantity.trim() || undefined,
      monthKey: monthKeyOf(resolveDateISO(dateTimeLabel)),
    });
    setActiveView('dashboard');
  };

  const methods: { label: string; value: PaymentMethod; icon: string }[] = [
    { label: 'Cash', value: 'Cash', icon: 'payments' },
    { label: 'JazzCash', value: 'JazzCash', icon: 'smartphone' },
    { label: 'Bank', value: 'Bank / Card', icon: 'account_balance' },
  ];

  return (
    <div className="w-full max-w-[480px] mx-auto flex flex-col">
      {/* Task Flow Header */}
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
            <h1 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Record sale
            </h1>
            <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {activeWorkspace.name}
            </p>
          </div>
        </div>

        <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container">
          <span className="font-label text-label-md">Business</span>
        </span>
      </header>

      {/* Focused Single-Column Form */}
      <form
        onSubmit={handleSave}
        className="px-page-margin-mobile lg:px-0 pt-gutter-xl pb-gutter-xl flex flex-col gap-gutter-lg"
      >
        {/* Prominent PKR Amount Input */}
        <label className="bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Sale amount (PKR)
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

        {/* Description / Item */}
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
            Item or description
          </span>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Counter sale, 5 kg flour"
            className="min-h-[48px] w-full rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-lg text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
          />
        </label>

        {/* Quantity & Cost of goods */}
        <div className="grid grid-cols-2 gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Quantity (optional)
            </span>
            <input
              type="text"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="e.g. 3 packs"
              className="min-h-[48px] w-full rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Cost of goods (optional)
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={costAmount}
              onChange={(e) => setCostAmount(e.target.value)}
              placeholder="For profit est."
              className="min-h-[48px] w-full rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
            />
          </label>
        </div>

        {/* Date & time */}
        <label className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
            Date &amp; time
          </span>
          <input
            type="text"
            value={dateTimeLabel}
            onChange={(e) => setDateTimeLabel(e.target.value)}
            className="min-h-[48px] w-full rounded bg-light-surface-container-lowest/75 dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
          />
        </label>

        {/* Payment Method */}
        <fieldset className="flex flex-col gap-gutter-sm">
          <legend className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface mb-gutter-xs">
            Payment method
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

        {typeof numericCost === 'number' && numericAmount > 0 && (
          <div className="px-gutter-md py-gutter-sm rounded bg-success-container/35 dark:bg-success-container/15 border border-success/30 flex items-center justify-between">
            <span className="font-label text-label-md text-on-success-container dark:text-success">
              Estimated gross profit on this sale
            </span>
            <span className="font-title text-title-md text-success tabular-nums">
              {formatRs(Math.max(0, numericAmount - numericCost))}
            </span>
          </div>
        )}

        {/* Save Action */}
        <div className="pt-gutter-sm">
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-xl py-gutter-md rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
          >
            <Icon name="check_circle" className="text-[20px]" />
            <span className="font-label text-label-lg">Save {formatRs(numericAmount)} sale</span>
          </button>
        </div>
      </form>
    </div>
  );
};
