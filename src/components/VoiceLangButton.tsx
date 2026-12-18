import React from 'react';
import type { VoiceLang } from '../lib/useVoiceInput.ts';

/** Small switch for the language the mic listens in. */
export const VoiceLangButton: React.FC<{
  lang: VoiceLang;
  onChange: (lang: VoiceLang) => void;
  disabled?: boolean;
  className?: string;
}> = ({ lang, onChange, disabled, className = '' }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={() => onChange(lang === 'ur-PK' ? 'en-PK' : 'ur-PK')}
    title={`Voice language: ${lang === 'ur-PK' ? 'Urdu' : 'English'} (tap to switch)`}
    aria-label={`Voice language ${lang === 'ur-PK' ? 'Urdu' : 'English'}, tap to switch`}
    className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-low disabled:opacity-60 ${className}`}
  >
    {lang === 'ur-PK' ? 'اردو' : 'EN'}
  </button>
);
