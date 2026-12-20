import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  KeyRound,
  LogOut,
  Package,
  Percent,
  RefreshCw,
  Shield,
  ShoppingCart,
  Tag,
  Truck,
  Users,
} from 'lucide-react';
import { EkagraLogo } from './EkagraLogo';
import type {
  AdminAnalytics,
  AdminCustomerSummary,
  Category,
  ContactMessage,
  Coupon,
  GstSettings,
  InventoryLog,
  NewsletterSubscriber,
  Order,
  PaymentTransaction,
  Product,
  ShippingZone,
} from '../types';
import { apiRequest } from '../lib/api';
import { formatINR } from '../lib/format';
import { AdminProductsTab } from './admin/AdminProductsTab';
import { AdminOrdersTab } from './admin/AdminOrdersTab';
import {
  AdminCouponsTab,
  AdminCustomersTab,
  AdminGstTab,
  AdminShippingTab,
} from './admin/AdminCommerceSettingsTabs';

interface AdminPanelProps {
  existingAdminToken: string | null;
  onStorefrontDataChanged: () => void;
}

type AdminTab = 'dashboard' | 'products' | 'orders' | 'coupons' | 'shipping' | 'gst' | 'customers';

export function AdminPanel({ existingAdminToken, onStorefrontDataChanged }: AdminPanelProps) {
  const [adminToken, setAdminToken] = useState<string | null>(existingAdminToken);
  const [adminEmail, setAdminEmail] = useState<string>('admin@ekagra.in');
  const [authStatus, setAuthStatus] = useState<{
    configuredViaEnv: boolean;
    claimed: boolean;
    needsFirstRunSetup: boolean;
  } | null>(null);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [loading, setLoading] = useState(false);

  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<InventoryLog[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [shippingZones, setShippingZones] = useState<ShippingZone[]>([]);
  const [gstSettings, setGstSettings] = useState<GstSettings | null>(null);
  const [customers, setCustomers] = useState<AdminCustomerSummary[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [inquiries, setInquiries] = useState<ContactMessage[]>([]);
  const [subscribers, setSubscribers] = useState<NewsletterSubscriber[]>([]);

  useEffect(() => {
    if (existingAdminToken && !adminToken) {
      setAdminToken(existingAdminToken);
    }
  }, [existingAdminToken, adminToken]);

  useEffect(() => {
    apiRequest<{ configuredViaEnv: boolean; claimed: boolean; needsFirstRunSetup: boolean }>(
      '/api/admin/auth/status',
    )
      .then(setAuthStatus)
      .catch(() => {});
  }, []);

  const loadAllAdminData = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const [
        anaRes,
        prodRes,
        catRes,
        invRes,
        ordRes,
        cpnRes,
        zoneRes,
        gstRes,
        custRes,
        txRes,
        inqRes,
      ] = await Promise.all([
        apiRequest<{ analytics: AdminAnalytics }>('/api/admin/analytics', { token: adminToken }),
        apiRequest<{ products: Product[] }>('/api/admin/products', { token: adminToken }),
        apiRequest<{ categories: Category[] }>('/api/admin/categories', { token: adminToken }),
        apiRequest<{ logs: InventoryLog[] }>('/api/admin/inventory-logs', { token: adminToken }),
        apiRequest<{ orders: Order[] }>('/api/admin/orders', { token: adminToken }),
        apiRequest<{ coupons: Coupon[] }>('/api/admin/coupons', { token: adminToken }),
        apiRequest<{ zones: ShippingZone[] }>('/api/admin/shipping-zones', { token: adminToken }),
        apiRequest<{ gstSettings: GstSettings }>('/api/admin/gst-settings', { token: adminToken }),
        apiRequest<{ customers: AdminCustomerSummary[] }>('/api/admin/customers', { token: adminToken }),
        apiRequest<{ transactions: PaymentTransaction[] }>('/api/admin/transactions', { token: adminToken }),
        apiRequest<{
          contactMessages: ContactMessage[];
          newsletterSubscribers: NewsletterSubscriber[];
        }>('/api/admin/inquiries', { token: adminToken }),
      ]);
      setAnalytics(anaRes.analytics);
      setProducts(prodRes.products);
      setCategories(catRes.categories);
      setInventoryLogs(invRes.logs);
      setOrders(ordRes.orders);
      setCoupons(cpnRes.coupons);
      setShippingZones(zoneRes.zones);
      setGstSettings(gstRes.gstSettings);
      setCustomers(custRes.customers);
      setTransactions(txRes.transactions);
      setInquiries(inqRes.contactMessages);
      setSubscribers(inqRes.newsletterSubscribers);
      onStorefrontDataChanged();
    } catch (err) {
      if (err instanceof Error && err.message.toLowerCase().includes('auth')) {
        setAdminToken(null);
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken, onStorefrontDataChanged]);

  useEffect(() => {
    if (adminToken) {
      loadAllAdminData();
    }
  }, [adminToken]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFirstRunClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await apiRequest<{ token: string; actor: { email: string } }>('/api/admin/auth/claim', {
        method: 'POST',
        body: { email: loginEmail || 'admin@ekagra.in', password: loginPassword },
      });
      setAdminToken(res.token);
      setAdminEmail(res.actor.email);
      setLoginPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to claim admin access.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await apiRequest<{ token: string; actor: { email: string } }>('/api/admin/auth/login', {
        method: 'POST',
        body: { email: loginEmail || undefined, password: loginPassword },
      });
      setAdminToken(res.token);
      setAdminEmail(res.actor.email);
      setLoginPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid admin credentials.');
    } finally {
      setAuthBusy(false);
    }
  };

  // Unauthenticated Admin Gate (First-Run Claim or Secure Passcode/User Login)
  if (!adminToken) {
    const needsSetup = authStatus?.needsFirstRunSetup === true;
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white/95 backdrop-blur-md border border-[#E4E4E7] rounded-lg p-7 space-y-5 shadow-xs">
          <EkagraLogo className="h-12 w-auto" />
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-md bg-[#18181B] text-white inline-flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-[#1E3A8A]">Ekagra Commerce Console</p>
              <h1 className="font-serif text-2xl font-semibold text-[#18181B]">
                {needsSetup ? 'Claim Admin Access' : 'Admin Sign In'}
              </h1>
            </div>
          </div>

          <p className="text-xs text-[#52525B] leading-relaxed">
            {needsSetup
              ? 'First-run security setup: choose a strong administrator password (min 8 characters). This setup locks permanently once claimed, or whenever ADMIN_PASSCODE is configured in server environment secrets.'
              : 'Sign in with your studio admin password or an authorized Admin/Manager account.'}
          </p>

          <form onSubmit={needsSetup ? handleFirstRunClaim : handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1">
                Admin Email {needsSetup ? '(for audit logs)' : '(optional for passcode login)'}
              </label>
              <input
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="ekagra530@gmail.com"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1">
                {needsSetup ? 'Set Admin Password (min 8 chars) *' : 'Admin Password / Passcode *'}
              </label>
              <input
                type="password"
                required
                minLength={needsSetup ? 8 : 1}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md"
              />
            </div>
            {authError && <p className="text-xs text-rose-600">{authError}</p>}
            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-3 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {authBusy ? 'Verifying...' : needsSetup ? 'Claim Admin Console' : 'Unlock Admin Panel'}
              </span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  const maxMonthlyRevenue = Math.max(
    1,
    ...(analytics?.monthlySales.map((m) => m.revenue) || [1]),
  );

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E4E4E7]">
        <div className="flex items-center gap-4">
          <EkagraLogo className="h-12 w-auto hidden sm:block" />
          <div>
            <p className="text-xs font-medium text-[#1E3A8A]">Ekagra Commerce Administration</p>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
              Store Admin Panel
            </h1>
            <p className="text-xs text-[#52525B] mt-0.5">Signed in as {adminEmail}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAllAdminData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:border-[#18181B] rounded-md"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setAdminToken(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded-md"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Lock Admin</span>
          </button>
        </div>
      </div>

      {/* Module Navigation */}
      <nav className="flex flex-wrap gap-2">
        {[
          { id: 'dashboard' as AdminTab, label: 'Dashboard', icon: BarChart3 },
          { id: 'products' as AdminTab, label: `Products (${products.length})`, icon: Package },
          { id: 'orders' as AdminTab, label: `Orders (${orders.length})`, icon: ShoppingCart },
          { id: 'coupons' as AdminTab, label: `Coupons (${coupons.length})`, icon: Tag },
          { id: 'shipping' as AdminTab, label: `Shipping (${shippingZones.length})`, icon: Truck },
          { id: 'gst' as AdminTab, label: 'GST & Tax', icon: Percent },
          { id: 'customers' as AdminTab, label: `Customers (${customers.length})`, icon: Users },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
                tab === item.id
                  ? 'bg-[#18181B] text-white'
                  : 'bg-white border border-[#E4E4E7] text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Tab 1: Dashboard & Analytics */}
      {tab === 'dashboard' && analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            {[
              { label: 'Net Revenue', value: formatINR(analytics.netRevenue), sub: `Gross ${formatINR(analytics.totalRevenue)}` },
              { label: 'Total Orders', value: String(analytics.totalOrders), sub: `${analytics.paidOrders} paid` },
              { label: 'Avg Order Value', value: formatINR(analytics.averageOrderValue), sub: 'Active orders' },
              { label: 'GST Collected', value: formatINR(analytics.totalGstCollected), sub: 'CGST+SGST & IGST' },
              { label: 'Customers', value: String(analytics.totalCustomers), sub: 'Accounts & buyers' },
              { label: 'Low Stock Alerts', value: String(analytics.lowStockProducts.length), sub: `${analytics.totalProducts} SKUs total` },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white border border-[#E4E4E7] rounded-lg p-4">
                <div className="text-[11px] font-medium text-[#71717A]">{kpi.label}</div>
                <div className="font-mono text-xl font-bold text-[#18181B] mt-1 tabular-nums">
                  {kpi.value}
                </div>
                <div className="text-[11px] text-[#52525B] mt-0.5">{kpi.sub}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Monthly Revenue Chart */}
            <div className="lg:col-span-7 bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-xl font-semibold text-[#18181B]">Monthly Revenue (6 Months)</h2>
                <span className="text-xs font-mono text-[#71717A]">INR</span>
              </div>
              <div className="grid grid-cols-6 gap-3 items-end h-44 pt-4">
                {analytics.monthlySales.map((m) => {
                  const pct = Math.max(6, Math.round((m.revenue / maxMonthlyRevenue) * 100));
                  return (
                    <div key={m.month} className="flex flex-col items-center gap-1.5 h-full justify-end">
                      <div className="text-[10px] font-mono text-[#52525B]">{formatINR(m.revenue)}</div>
                      <div
                        className="w-full max-w-[44px] bg-[#1E3A8A] rounded-t"
                        style={{ height: `${pct}%` }}
                        title={`${m.month}: ${formatINR(m.revenue)} (${m.orders} orders)`}
                      />
                      <div className="text-[11px] font-medium text-[#52525B]">{m.month}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Order Lifecycle Distribution */}
            <div className="lg:col-span-5 bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-3">
              <h2 className="font-serif text-xl font-semibold text-[#18181B]">Orders by Status</h2>
              <div className="space-y-2 text-xs">
                {Object.entries(analytics.ordersByStatus).map(([status, count]) => (
                  <div key={status} className="flex items-center justify-between py-1 border-b border-[#F4F4F5]">
                    <span className="text-[#52525B]">{status}</span>
                    <span className="font-mono font-semibold text-[#18181B]">{count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Low Stock Alerts */}
            <div className="lg:col-span-6 bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-xl font-semibold text-[#18181B] inline-flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>Low Stock Watchlist</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('products')}
                  className="text-xs font-semibold text-[#1E3A8A] hover:underline"
                >
                  Manage Stock
                </button>
              </div>
              {analytics.lowStockProducts.length === 0 ? (
                <p className="text-xs text-[#52525B]">All published SKUs are comfortably stocked above threshold.</p>
              ) : (
                <div className="divide-y divide-[#F4F4F5] text-xs">
                  {analytics.lowStockProducts.map((p) => (
                    <div key={p.id} className="py-2 flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-[#18181B]">{p.name}</span>
                        <span className="font-mono text-[#71717A] ml-2">{p.sku}</span>
                      </div>
                      <span className="font-mono font-bold text-rose-700">{p.stock} left</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Best Sellers */}
            <div className="lg:col-span-6 bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-3">
              <h2 className="font-serif text-xl font-semibold text-[#18181B]">Top Performing Products</h2>
              {analytics.bestSellers.length === 0 ? (
                <p className="text-xs text-[#52525B]">Sales rankings populate automatically as orders arrive.</p>
              ) : (
                <div className="divide-y divide-[#F4F4F5] text-xs">
                  {analytics.bestSellers.map((bs) => (
                    <div key={bs.productId} className="py-2 flex items-center justify-between gap-2">
                      <div className="truncate">
                        <span className="font-semibold text-[#18181B]">{bs.name}</span>
                        <span className="text-[#71717A] ml-2">{bs.unitsSold} sold</span>
                      </div>
                      <span className="font-mono font-semibold text-[#18181B] shrink-0">
                        {formatINR(bs.revenue)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Products & Inventory */}
      {tab === 'products' && (
        <AdminProductsTab
          token={adminToken}
          products={products}
          categories={categories}
          inventoryLogs={inventoryLogs}
          onRefresh={loadAllAdminData}
        />
      )}

      {/* Tab 3: Orders, Notes & Refunds */}
      {tab === 'orders' && (
        <AdminOrdersTab token={adminToken} orders={orders} onRefresh={loadAllAdminData} />
      )}

      {/* Tab 4: Coupons */}
      {tab === 'coupons' && (
        <AdminCouponsTab token={adminToken} coupons={coupons} onRefresh={loadAllAdminData} />
      )}

      {/* Tab 5: Shipping Zones */}
      {tab === 'shipping' && (
        <AdminShippingTab token={adminToken} zones={shippingZones} onRefresh={loadAllAdminData} />
      )}

      {/* Tab 6: GST Settings */}
      {tab === 'gst' && gstSettings && (
        <AdminGstTab token={adminToken} gstSettings={gstSettings} onRefresh={loadAllAdminData} />
      )}

      {/* Tab 7: Customers, RBAC & Transactions */}
      {tab === 'customers' && (
        <AdminCustomersTab
          token={adminToken}
          customers={customers}
          transactions={transactions}
          inquiries={inquiries}
          subscribers={subscribers}
          onRefresh={loadAllAdminData}
        />
      )}
    </div>
  );
}
