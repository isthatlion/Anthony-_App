import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

interface HCaptchaApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
}
declare global {
  interface Window {
    hcaptcha?: HCaptchaApi;
    __hcaptchaLoaded?: () => void;
  }
}

const SITE_KEY: string | undefined = import.meta.env.VITE_HCAPTCHA_SITE_KEY;
let loading: Promise<HCaptchaApi> | null = null;

function loadScript(): Promise<HCaptchaApi> {
  if (window.hcaptcha) return Promise.resolve(window.hcaptcha);
  loading ??= new Promise((resolve, reject) => {
    window.__hcaptchaLoaded = () => resolve(window.hcaptcha!);
    const s = document.createElement('script');
    s.src = 'https://js.hcaptcha.com/1/api.js?render=explicit&onload=__hcaptchaLoaded';
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error('The “I am human” check couldn’t load. Check your connection and reload the page.'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export interface CaptchaHandle {
  /** Each token works once: call after every attempt. */
  reset: () => void;
}

/**
 * The hCaptcha "I am human" check. Supabase Auth refuses sign-up, sign-in and password resets
 * without a fresh token from it. Without a site key configured (e.g. a local setup without
 * captcha), it renders nothing and reports no token.
 */
export const Captcha = forwardRef<CaptchaHandle, { onToken: (token: string | null) => void; onError?: (message: string) => void }>(
  function Captcha({ onToken, onError }, ref) {
    const box = useRef<HTMLDivElement>(null);
    const widget = useRef<string | null>(null);
    const handlers = useRef({ onToken, onError });
    handlers.current = { onToken, onError };

    useImperativeHandle(ref, () => ({
      reset: () => {
        if (widget.current && window.hcaptcha) window.hcaptcha.reset(widget.current);
        handlers.current.onToken(null);
      },
    }));

    useEffect(() => {
      if (!SITE_KEY) return;
      let gone = false;
      loadScript()
        .then((api) => {
          if (gone || !box.current) return;
          widget.current = api.render(box.current, {
            sitekey: SITE_KEY,
            theme: window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
            callback: (t: string) => handlers.current.onToken(t),
            'expired-callback': () => handlers.current.onToken(null),
            'error-callback': () => handlers.current.onToken(null),
          });
        })
        .catch((e: Error) => handlers.current.onError?.(e.message));
      return () => {
        gone = true;
        if (widget.current && window.hcaptcha) window.hcaptcha.remove(widget.current);
        widget.current = null;
      };
    }, []);

    if (!SITE_KEY) return null;
    return <div ref={box} className="captcha" />;
  },
);

/** True when this site asks for the captcha (a site key is configured). */
export const captchaRequired = !!SITE_KEY;
