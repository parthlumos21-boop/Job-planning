import { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, X } from 'lucide-react';

const WmToastContext = createContext(null);

export function WmToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((message, type = 'success') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  return (
    <WmToastContext.Provider value={showToast}>
      {children}
      <div className="fixed bottom-4 right-4 z-[80] space-y-2 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 shadow-lg text-xs font-semibold ${
              t.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-white border-emerald-200 text-slate-900'
            }`}
          >
            {t.type === 'error' ? (
              <AlertTriangle size={15} className="text-red-600 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
            )}
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </WmToastContext.Provider>
  );
}

export function useWmToast() {
  const ctx = useContext(WmToastContext);
  return ctx || (() => {});
}
