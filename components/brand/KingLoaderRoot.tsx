"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

type KingLoaderHandle = {
  mount: (el?: HTMLElement) => KingLoaderHandle;
  hide: () => KingLoaderHandle;
};

function ensureKingLoader(): Promise<void> {
  if (typeof window === "undefined" || window.KingLoader) return Promise.resolve();
  const pending = document.querySelector<HTMLScriptElement>(
    "script[data-king-loader], script[src='/king-loader.js']",
  );
  if (pending) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        if (!window.KingLoader) return;
        settled = true;
        resolve();
      };
      const fail = () => {
        if (settled) return;
        settled = true;
        reject(new Error("King loader failed to load"));
      };
      pending.addEventListener("load", finish, { once: true });
      pending.addEventListener("error", fail, { once: true });
      finish();
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/king-loader.js";
    script.async = false;
    script.dataset.kingLoader = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("King loader failed to load"));
    document.head.appendChild(script);
  });
}

declare global {
  interface Window {
    KingLoader?: KingLoaderHandle;
  }
}

type KingLoaderContextValue = {
  acquire: () => () => void;
};

const KingLoaderContext = createContext<KingLoaderContextValue | null>(null);

export function KingLoaderRoot({ children }: { children: ReactNode }) {
  const depthRef = useRef(0);
  const hideTimerRef = useRef<number | null>(null);

  const acquire = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    depthRef.current += 1;
    if (depthRef.current === 1) {
      void ensureKingLoader().then(() => {
        if (depthRef.current > 0) window.KingLoader?.mount();
      });
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      depthRef.current = Math.max(0, depthRef.current - 1);
      if (depthRef.current === 0) {
        hideTimerRef.current = window.setTimeout(() => {
          hideTimerRef.current = null;
          if (depthRef.current !== 0) return;
          window.KingLoader?.hide();
        }, 0);
      }
    };
  }, []);

  const value = useMemo(() => ({ acquire }), [acquire]);

  return (
    <KingLoaderContext.Provider value={value}>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </KingLoaderContext.Provider>
  );
}

export function useKingLoader(active: boolean) {
  const ctx = useContext(KingLoaderContext);
  useLayoutEffect(() => {
    if (!active || !ctx) return;
    return ctx.acquire();
  }, [active, ctx]);
}
