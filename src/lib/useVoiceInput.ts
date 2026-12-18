import { useCallback, useEffect, useRef, useState } from 'react';

/** Languages the mic can listen in. Urdu speech comes back in Urdu script, which the AI reads fine. */
export type VoiceLang = 'ur-PK' | 'en-PK';

const STORAGE_KEY = 'hisab.voiceLang';

interface RecognitionResultEvent {
  results: { [index: number]: { [index: number]: { transcript: string } } };
}
interface RecognitionErrorEvent {
  error?: string;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function getRecognition(): RecognitionCtor | undefined {
  const win = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return win.SpeechRecognition || win.webkitSpeechRecognition;
}

function savedLang(): VoiceLang {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'en-PK' ? 'en-PK' : 'ur-PK';
  } catch {
    return 'ur-PK';
  }
}

function errorText(code: string | undefined): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone is blocked. Allow microphone access for this site in the browser, then try again.';
    case 'no-speech':
      return "Didn't hear anything. Tap the mic and speak again.";
    case 'audio-capture':
      return 'No microphone found. Plug one in or type instead.';
    case 'network':
      return 'Voice typing needs an internet connection.';
    case 'language-not-supported':
      return 'This browser cannot listen in that language. Switch the voice language or type instead.';
    default:
      return 'Voice input stopped. Please try again or type instead.';
  }
}

/**
 * Browser speech-to-text (Chrome / Edge / Android). Tap once to start, tap
 * again to stop early. The spoken sentence is handed to onText.
 */
export function useVoiceInput(onText: (text: string) => void, onMessage: (message: string) => void) {
  const [listening, setListening] = useState(false);
  const [lang, setLangState] = useState<VoiceLang>(savedLang);
  const recRef = useRef<Recognition | null>(null);
  // Always call the latest callbacks without restarting the mic.
  const onTextRef = useRef(onText);
  const onMessageRef = useRef(onMessage);
  onTextRef.current = onText;
  onMessageRef.current = onMessage;

  const supported = typeof window !== 'undefined' && Boolean(getRecognition());

  useEffect(() => () => recRef.current?.abort(), []);

  const setLang = useCallback((next: VoiceLang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* private mode: just don't remember it */
    }
  }, []);

  const toggle = useCallback(() => {
    if (recRef.current) {
      recRef.current.stop(); // onresult/onend still fire with what was heard
      return;
    }
    const Ctor = getRecognition();
    if (!Ctor) {
      onMessageRef.current('Voice input works in Chrome or Edge. Please type instead.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = lang;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.continuous = false;
      rec.onresult = (event) => {
        const text = (event.results[0]?.[0]?.transcript || '').trim();
        if (text) onTextRef.current(text);
      };
      rec.onerror = (event) => {
        if (event.error !== 'aborted') onMessageRef.current(errorText(event.error));
      };
      rec.onend = () => {
        recRef.current = null;
        setListening(false);
      };
      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      recRef.current = null;
      setListening(false);
      onMessageRef.current('Could not start voice input. Please type instead.');
    }
  }, [lang]);

  return { supported, listening, lang, setLang, toggle };
}
