import ReactDOM from 'react-dom/client';
import { CustomAuthProvider } from './hooks/useCustomAuth';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initBackendConfig } from './lib/backendConfig';
import { getActiveCacheScope, getQueryCache, putQueryCache } from './lib/offlineCache';
import App from './App';
import './index.css';

// Intercept global unhandled network rejections when maintenance is reported
window.addEventListener('unhandledrejection', (event) => {
    const msg = String(event?.reason?.message || event?.reason || '').toLowerCase();
    if (msg.includes('server under maintenance') || msg.includes('maintenance')) {
        window.dispatchEvent(new CustomEvent('server-maintenance'));
    }
});

const __origConsoleError = console.error;
console.error = (...args) => {
    const first = args[0];
    const str = args.map(a => {
        try { return typeof a === 'string' ? a : JSON.stringify(a); } catch { return String(a); }
    }).join(' ');
    if (str.includes('net::ERR_ABORTED') || str.includes('AbortError')) {
        return;
    }
    __origConsoleError(...args);
};

const queryClient = new QueryClient({
    logger: {
        log: () => {},
        warn: () => {},
        error: () => {}
    },
    defaultOptions: {
        queries: {
            retry: 0,
            gcTime: 1000 * 60 * 60 * 24,
            networkMode: 'offlineFirst',
            refetchOnWindowFocus: false,
            refetchOnReconnect: true
        },
        mutations: {
            networkMode: 'online'
        }
    }
});

// Persist successful React Query snapshots per user+company in IndexedDB
// and hydrate cached queries when offline or on startup.
const PERSIST_EXCLUDE_PREFIXES = ['dm-messages', 'messages'];
queryClient.getQueryCache().subscribe((event) => {
    const query = event?.query;
    if (!query) return;
    const scope = getActiveCacheScope();
    if (!scope) return;
    const keyArr = query.queryKey;
    if (!Array.isArray(keyArr) || keyArr.length === 0) return;
    if (PERSIST_EXCLUDE_PREFIXES.includes(String(keyArr[0]))) return;

    if (event.type === 'updated' && query.state?.status === 'success' && query.state.data !== undefined) {
        try {
            const keyStr = JSON.stringify(keyArr);
            void putQueryCache(scope, keyStr, query.state.data);
        } catch {}
    } else if (event.type === 'added' && query.state?.data === undefined) {
        try {
            const keyStr = JSON.stringify(keyArr);
            void getQueryCache(scope, keyStr).then((cached) => {
                if (cached && cached.data !== undefined && query.state.data === undefined) {
                    queryClient.setQueryData(keyArr, cached.data, { updatedAt: cached.updatedAt });
                }
            });
        } catch {}
    }
});

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
}

initBackendConfig().finally(() => {
    ReactDOM.createRoot(document.getElementById('root')).render(
        <ErrorBoundary>
            <QueryClientProvider client={queryClient}>
                <CustomAuthProvider>
                    <App />
                </CustomAuthProvider>
            </QueryClientProvider>
        </ErrorBoundary>
    );
});
