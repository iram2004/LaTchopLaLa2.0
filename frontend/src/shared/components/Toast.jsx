import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatedCheck } from './AnimatedCheck.jsx';
import { Icon } from './Icon.jsx';

// Toasts de confirmation : glissent, disparaissent seuls (pause au survol ou au focus),
// annonces par aria-live (role alert pour les erreurs).
const ToastContext = createContext(null);
const DURATIONS = { success: 4000, info: 4500, error: 6500 };
const EXIT_MS = 200;

function ToastItem({ toast, onDismiss }) {
  const timer = useRef(null);
  const start = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onDismiss(toast.id), DURATIONS[toast.kind]);
  }, [onDismiss, toast.id, toast.kind]);
  const pause = () => clearTimeout(timer.current);

  useEffect(() => {
    start();
    return () => clearTimeout(timer.current);
  }, [start]);

  return (
    <div
      className={`lt-toast lt-toast--${toast.kind}${toast.leaving ? ' is-leaving' : ''}`}
      onBlur={start}
      onFocus={pause}
      onMouseEnter={pause}
      onMouseLeave={start}
      role={toast.kind === 'error' ? 'alert' : 'status'}
    >
      <span className="lt-toast__icon">
        {toast.kind === 'success' ? (
          <AnimatedCheck size={16} />
        ) : (
          <Icon name={toast.kind === 'error' ? 'alert' : 'info'} size={16} />
        )}
      </span>
      <p className="lt-toast__text">{toast.message}</p>
      <button
        aria-label="Fermer la notification"
        className="lt-toast__close"
        onClick={() => onDismiss(toast.id)}
        type="button"
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), EXIT_MS);
  }, []);

  const push = useCallback((kind, message) => {
    nextId.current += 1;
    const id = nextId.current;
    // 4 toasts visibles au plus : les plus anciens disparaissent.
    setToasts((list) => [...list.slice(-3), { id, kind, message, leaving: false }]);
    return id;
  }, []);

  const api = useMemo(
    () => ({
      success: (message) => push('success', message),
      error: (message) => push('error', message),
      info: (message) => push('info', message),
      dismiss,
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div aria-live="polite" className="lt-toast-region">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} onDismiss={dismiss} toast={toast} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast doit etre utilise dans <ToastProvider>.');
  return context;
}
