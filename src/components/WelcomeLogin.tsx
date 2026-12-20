import React, { useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { Icon } from './Icon.tsx';

export const WelcomeLogin: React.FC = () => {
  const { signIn, signUp, toast, showToast } = useApp();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(identifier.trim())) {
      showToast('Enter a valid email address', 'error');
      return;
    }
    if (password.length < 6) {
      showToast('Password must be at least 6 characters', 'error');
      return;
    }
    if (mode === 'signup' && !fullName.trim()) {
      showToast('Enter your full name to create an account', 'error');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') await signUp(identifier, password, fullName);
      else await signIn(identifier, password);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not sign in. Please try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-[1200px] mx-auto px-page-margin-mobile lg:px-page-margin-desktop py-gutter-xl lg:py-section flex flex-col justify-between lg:grid lg:grid-cols-12 lg:gap-gutter-xl lg:items-center">
      {/* Left 6 Columns (Desktop) / Top Hero (Mobile) */}
      <section className="lg:col-span-6 flex flex-col gap-gutter-md lg:gap-gutter-xl lg:pr-gutter-xl pt-gutter-sm lg:pt-0">
        <div className="flex items-center gap-gutter-sm lg:gap-gutter-md">
          <div className="w-11 h-11 lg:w-12 lg:h-12 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
            <Icon name="account_balance_wallet" className="text-[24px] lg:text-[26px]" />
          </div>
          <div>
            <span className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface block">
              HisabSaathi
            </span>
            <p className="font-label text-label-md text-light-primary dark:text-dark-primary">
              Home &amp; Business Financial Platform
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-gutter-xs lg:gap-gutter-md">
          <h1 className="font-headline text-headline-lg lg:text-display-lg text-light-on-surface dark:text-dark-on-surface text-balance">
            Ghar ka hisaab, business ka hisaab — sab aik jagah.
          </h1>
          <p className="font-body text-body-md lg:text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-prose text-pretty">
            Built for everyday families and small shopkeepers. Switch seamlessly between your shared household budget and your daily shop register from one account.
          </p>
        </div>

        {/* Desktop Mode Summary Cards */}
        <div className="hidden lg:grid grid-cols-2 gap-gutter-md">
          <article className="p-gutter-lg rounded-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant flex flex-col gap-gutter-xs">
            <Icon name="home" className="text-[24px] text-light-primary dark:text-dark-primary" />
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Home Mode</h2>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Shared family budgets, expenses, and live grocery shopping lists.
            </p>
          </article>
          <article className="p-gutter-lg rounded-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant flex flex-col gap-gutter-xs">
            <Icon name="storefront" className="text-[24px] text-light-primary dark:text-dark-primary" />
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Business Mode</h2>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Daily shop sales, stock purchases, and end-of-day cash closing.
            </p>
          </article>
        </div>
      </section>

      {/* Right 6 Columns: Auth Card */}
      <section className="lg:col-span-6 flex justify-center my-gutter-lg lg:my-0">
        <article className="w-full max-w-md bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/85 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant rounded-md p-gutter-lg lg:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
          <header className="hidden lg:block">
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              {mode === 'signin' ? 'Welcome back' : 'Create your account'}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {mode === 'signin'
                ? 'Sign in to access your Home and Business workspaces.'
                : 'Start managing your household and shop in one place.'}
            </p>
          </header>

          <div className="grid grid-cols-2 gap-gutter-xs p-1 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              onClick={() => setMode('signin')}
              className={`min-h-[44px] rounded font-label text-label-lg transition-colors duration-150 whitespace-nowrap ${
                mode === 'signin'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`min-h-[44px] rounded font-label text-label-lg transition-colors duration-150 whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            {mode === 'signup' && (
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Full name
                </span>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Tariq Khan"
                  className="min-h-[48px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
              </label>
            )}

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                Email
              </span>
              <input
                type="email"
                autoComplete="email"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you@email.com"
                className="min-h-[48px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                Password
              </span>
              <div className="relative flex items-center">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  className="min-h-[48px] w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant pl-gutter-md pr-12 py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? 'Hide password' : 'Show password'}
                  className="absolute right-2 w-10 h-10 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface"
                >
                  <Icon name={showPwd ? 'visibility_off' : 'visibility'} className="text-[20px]" />
                </button>
              </div>
            </label>

            {mode === 'signin' && (
              <div className="flex justify-end -mt-gutter-xs">
                <button
                  type="button"
                  onClick={() => showToast('Password reset is coming soon. Ask your workspace owner for help.')}
                  className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline"
                >
                  Forgot password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="disabled:opacity-60 w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-xl py-gutter-md rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-150 mt-gutter-xs"
            >
              <span className="font-label text-label-lg whitespace-nowrap">
                {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in to HisabSaathi' : 'Create HisabSaathi account'}
              </span>
              <Icon name="arrow_forward" className="text-[20px]" />
            </button>
          </form>

          <p className="hidden lg:block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-center">
            English UI by default · Built for future Urdu &amp; Roman Urdu support.
          </p>
        </article>
      </section>

      {/* Mobile Footer Value Note */}
      <footer className="flex lg:hidden flex-col gap-gutter-sm text-center pb-gutter-md">
        <div className="grid grid-cols-2 gap-gutter-sm">
          <div className="p-gutter-sm rounded bg-light-surface-container-low/70 backdrop-blur-sm border border-light-outline-variant/60 flex items-center justify-center gap-gutter-xs">
            <Icon name="home" className="text-[18px] text-light-primary" />
            <span className="font-label text-label-md text-light-on-surface">Home Mode</span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low/70 backdrop-blur-sm border border-light-outline-variant/60 flex items-center justify-center gap-gutter-xs">
            <Icon name="storefront" className="text-[18px] text-light-primary" />
            <span className="font-label text-label-md text-light-on-surface">Business Mode</span>
          </div>
        </div>
        <p className="font-label text-label-sm text-light-on-surface-variant">
          One account works on phone, tablet, and desktop.
        </p>
      </footer>

      {toast.visible && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 px-gutter-lg py-gutter-sm rounded-full bg-light-on-surface/90 backdrop-blur-md text-light-surface font-label text-label-md shadow-md"
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};
