import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { authApi } from '../lib/api';
import type { AuthStatusResponse } from '../lib/types';
import { AuthModal } from '../components/AuthModal';

export interface AuthContextValue {
  authenticated: boolean;
  passwordConfigured: boolean;
  loading: boolean;
  statusUnavailable: boolean;
  modalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  login: (password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const requestId = useRef(0);
  const mutating = useRef(false);

  const authenticated = status?.authenticated ?? false;
  const passwordConfigured = status?.passwordConfigured ?? false;

  const closeAuthModal = useCallback(() => {
    setModalOpen(false);
  }, []);

  const openAuthModal = useCallback(() => {
    if (!authenticated) setModalOpen(true);
  }, [authenticated]);

  const refresh = useCallback(async (): Promise<void> => {
    if (mutating.current) return;

    const id = ++requestId.current;
    setLoading(true);

    try {
      const next = await authApi.me();
      if (id !== requestId.current) return;

      setStatus(next);
      if (next.authenticated) setModalOpen(false);
    } catch {
      if (id === requestId.current) {
        // A failed status check must never leave privileged controls visible.
        setStatus(null);
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  const changeSession = useCallback(
    async (
      operation: () => Promise<AuthStatusResponse>,
      expectedAuthenticated: boolean,
    ): Promise<void> => {
      if (mutating.current) {
        throw new Error('正在处理上一次请求，请稍候。');
      }

      mutating.current = true;
      const id = ++requestId.current;
      setLoading(true);

      try {
        const next = await operation();
        if (id !== requestId.current) return;

        setStatus(next);

        if (next.authenticated !== expectedAuthenticated) {
          throw new Error(
            expectedAuthenticated
              ? '口令未通过验证，请重新输入。'
              : '未能退出管理，请重试。',
          );
        }

        setModalOpen(false);
      } finally {
        if (id === requestId.current) {
          mutating.current = false;
          setLoading(false);
        }
      }
    },
    [],
  );

  const login = useCallback(
    (password: string) => changeSession(() => authApi.login({ password }), true),
    [changeSession],
  );

  const logout = useCallback(
    () => changeSession(() => authApi.logout(), false),
    [changeSession],
  );

  useEffect(() => {
    void refresh();

    return () => {
      // Ignore late responses, including the first mount in React Strict Mode.
      requestId.current += 1;
      mutating.current = false;
    };
  }, [refresh]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        !(event.metaKey || event.ctrlKey) ||
        !event.shiftKey ||
        (event.code !== 'KeyU' && event.key.toLowerCase() !== 'u')
      ) {
        return;
      }

      event.preventDefault();

      if (!event.repeat && !authenticated && !modalOpen) {
        openAuthModal();
      }
    };

    window.addEventListener('keydown', handleShortcut);

    return () => {
      window.removeEventListener('keydown', handleShortcut);
    };
  }, [authenticated, modalOpen, openAuthModal]);

  const value = useMemo<AuthContextValue>(
    () => ({
      authenticated,
      passwordConfigured,
      loading,
      statusUnavailable: !loading && status === null,
      modalOpen,
      openAuthModal,
      closeAuthModal,
      login,
      logout,
      refresh,
    }),
    [
      authenticated,
      passwordConfigured,
      loading,
      status,
      modalOpen,
      openAuthModal,
      closeAuthModal,
      login,
      logout,
      refresh,
    ],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      <AuthModal />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used within AuthProvider.');
  }

  return context;
}

export default AuthProvider;
