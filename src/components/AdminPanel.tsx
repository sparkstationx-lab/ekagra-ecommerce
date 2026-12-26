import { useCallback, useEffect, useState } from 'react';
import { Loader2, LogOut, Package, RefreshCw, Shield, ShoppingBag } from 'lucide-react';
import type { Order, Product } from '../types';
import { apiRequest } from '../lib/api';
import { AdminOrdersTab, type AdminOrdersSummary } from './admin/AdminOrdersTab';
import { AdminProductsTab } from './admin/AdminProductsTab';

interface AdminPanelProps {
  onProductsChanged: () => void;
}

interface AuthStatus {
  configuredViaEnv: boolean;
  claimed: boolean;
  needsFirstRunSetup: boolean;
}

export function AdminPanel({ onProductsChanged }: AdminPanelProps) {
  // Keep admin token strictly in React memory (never persisted to localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<'orders' | 'products'>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [summary, setSummary] = useState<AdminOrdersSummary | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<AuthStatus>('/api/admin/auth/status')
      .then(setAuthStatus)
      .catch(() => setAuthError('Unable to check admin status.'));
  }, []);

  const loadAdminData = useCallback(
    async (authToken: string) => {
      setLoadingData(true);
      setDataError(null);
      try {
        const [ordersRes, productsRes] = await Promise.all([
          apiRequest<{ orders: Order[]; summary: AdminOrdersSummary }>('/api/admin/orders', {
            token: authToken,
          }),
          apiRequest<{ products: Product[] }>('/api/admin/products', {
            token: authToken,
          }),
        ]);
        setOrders(ordersRes.orders);
        setSummary(ordersRes.summary);
        setProducts(productsRes.products);
      } catch (err) {
        setDataError(err instanceof Error ? err.message : 'Unable to load admin data.');
      } finally {
        setLoadingData(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (token) {
      void loadAdminData(token);
    }
  }, [token, loadAdminData]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const endpoint = authStatus?.needsFirstRunSetup
        ? '/api/admin/auth/claim'
        : '/api/admin/auth/login';
      const res = await apiRequest<{ token: string }>(endpoint, {
        method: 'POST',
        body: { password },
      });
      setToken(res.token);
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white border border-[#E4E4E7] rounded-xl p-6 sm:p-8 shadow-xs space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] text-[#1E3A8A] flex items-center justify-center">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold text-[#18181B]">
                {authStatus?.needsFirstRunSetup ? 'Set Admin Password' : 'Admin Sign In'}
              </h1>
              <p className="text-xs text-[#71717A]">
                {authStatus?.needsFirstRunSetup
                  ? 'First-time setup: create a strong password (min 8 characters).'
                  : 'Enter your store admin password to manage orders.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <input
              type="password"
              required
              minLength={authStatus?.needsFirstRunSetup ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                authStatus?.needsFirstRunSetup ? 'Choose admin password' : 'Admin password'
              }
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#1E3A8A]"
            />

            {authError && <p className="text-xs text-rose-700">{authError}</p>}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-2.5 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md disabled:opacity-60"
            >
              {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {authStatus?.needsFirstRunSetup ? 'Save & Open Dashboard' : 'Sign In'}
              </span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E4E4E7]">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-[#18181B]">Admin Dashboard</h1>
          <p className="text-xs text-[#71717A] mt-0.5">
            View customer orders, update status &amp; tracking, and manage stock.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loadingData}
            onClick={() => void loadAdminData(token)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181B] bg-white border border-[#D4D4D8] hover:border-[#18181B] rounded-md"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setToken(null);
              setOrders([]);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#52525B] hover:text-rose-700"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 border-b border-[#E4E4E7]">
        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'orders'
              ? 'border-[#1E3A8A] text-[#18181B]'
              : 'border-transparent text-[#71717A] hover:text-[#18181B]'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Orders ({orders.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('products')}
          className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'products'
              ? 'border-[#1E3A8A] text-[#18181B]'
              : 'border-transparent text-[#71717A] hover:text-[#18181B]'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Products &amp; Stock ({products.length})</span>
        </button>
      </div>

      {dataError && (
        <div className="p-4 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {dataError}
        </div>
      )}

      {activeTab === 'orders' ? (
        <AdminOrdersTab
          token={token}
          orders={orders}
          summary={summary}
          onRefresh={() => {
            void loadAdminData(token);
            onProductsChanged();
          }}
        />
      ) : (
        <AdminProductsTab
          token={token}
          products={products}
          onRefresh={() => {
            void loadAdminData(token);
            onProductsChanged();
          }}
        />
      )}
    </div>
  );
}
