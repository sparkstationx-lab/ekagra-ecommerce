import { useCallback, useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import type { CartItem, Category, Order, Product, Review, UserProfile } from './types';
import { apiRequest } from './lib/api';
import { updateSeoForPage } from './lib/format';
import {
  FRONTEND_CATEGORIES,
  FRONTEND_PRODUCTS,
  FRONTEND_REVIEWS,
} from './lib/frontendStore';
import { getSupabaseBrowserClient, isSupabaseBrowserConfigured } from './lib/supabase';
import { Header, type ActivePage } from './components/Header';
import { HomeView } from './components/HomeView';
import { ProductsView } from './components/ProductsView';
import { EditionDetailView } from './components/EditionDetailView';
import {
  CALENDAR_DIMENSIONS,
  CALENDAR_EDITION_PRICE,
  PRODUCT_SHOWCASE_EDITIONS,
  type ShowcaseEditionItem,
} from './components/ProductEditionGallery';
import { QrCatalogPage } from './components/QrCatalogPage';
import { QrPaymentPage } from './components/QrPaymentPage';
import { PurchaseFormPage } from './components/PurchaseFormPage';
import { CatalogView } from './components/CatalogView';
import { ProductDetailView } from './components/ProductDetailView';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { AccountView } from './components/AccountView';
import { AdminPanel } from './components/AdminPanel';
import { InfoCenterView } from './components/TrackAndInfoViews';
import { Footer } from './components/Footer';
import { ThemeBackground } from './components/ThemeBackground';

const CART_STORAGE_KEY = 'kalendaria_cart_v1';
const WISHLIST_STORAGE_KEY = 'kalendaria_wishlist_v1';

function resolveInitialRoute(): { page: ActivePage; edition: ShowcaseEditionItem | null; qty: number } {
  try {
    const params = new URLSearchParams(window.location.search);
    const productParam = params.get('product');
    const matched = productParam
      ? PRODUCT_SHOWCASE_EDITIONS.find((e) => e.id === productParam) ?? null
      : null;
    const rawQty = Number(params.get('qty') || 1);
    const qty = Number.isFinite(rawQty) && rawQty >= 1 ? Math.min(100, Math.floor(rawQty)) : 1;
    const pageParam = params.get('page');

    if (pageParam === 'pay-qr' || pageParam === 'purchase-form') {
      return { page: pageParam, edition: matched, qty };
    }
    if (matched) {
      return { page: 'edition', edition: matched, qty };
    }
    if (
      pageParam === 'products' ||
      pageParam === 'qr' ||
      pageParam === 'info' ||
      pageParam === 'catalog' ||
      pageParam === 'checkout' ||
      pageParam === 'account' ||
      pageParam === 'admin'
    ) {
      return { page: pageParam, edition: null, qty: 1 };
    }
  } catch {}
  return { page: 'home', edition: null, qty: 1 };
}

export default function App() {
  const [initialRoute] = useState(resolveInitialRoute);
  const [page, setPage] = useState<ActivePage>(initialRoute.page);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [infoTab, setInfoTab] = useState<string>('faq');

  const [categories, setCategories] = useState<Category[]>(FRONTEND_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(FRONTEND_PRODUCTS);
  const [reviews, setReviews] = useState<Review[]>(FRONTEND_REVIEWS);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedEdition, setSelectedEdition] = useState<ShowcaseEditionItem | null>(initialRoute.edition);
  const [purchaseQty, setPurchaseQty] = useState<number>(initialRoute.qty);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  // Auth tokens are intentionally kept strictly in React memory (never persisted to localStorage).
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);

  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(WISHLIST_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const fetchStoreData = useCallback(async () => {
    try {
      const [catRes, prodRes, revRes] = await Promise.all([
        apiRequest<{ categories: Category[] }>('/api/categories'),
        apiRequest<{ products: Product[] }>('/api/products'),
        apiRequest<{ reviews: Review[] }>('/api/reviews'),
      ]);
      if (Array.isArray(catRes.categories) && catRes.categories.length > 0) {
        setCategories(catRes.categories);
      }
      if (Array.isArray(prodRes.products) && prodRes.products.length > 0) {
        setProducts(prodRes.products);
      }
      if (Array.isArray(revRes.reviews) && revRes.reviews.length > 0) {
        setReviews(revRes.reviews);
      }
    } catch {
      // Frontend-first catalog remains active when backend API is unavailable
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    fetchStoreData();
  }, [fetchStoreData]);

  // Persist guest cart in localStorage and sync to backend when signed in
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {}
    if (authToken) {
      apiRequest('/api/account/cart', {
        method: 'PUT',
        token: authToken,
        body: JSON.stringify({ items: cart }),
      }).catch(() => {});
    }
  }, [cart, authToken]);

  useEffect(() => {
    try {
      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
    } catch {}
  }, [wishlist]);

  // Sync browser Back/Forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const resolved = resolveInitialRoute();
      setPage(resolved.page);
      setSelectedEdition(resolved.edition);
      setPurchaseQty(resolved.qty);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Dynamic SEO per active page
  useEffect(() => {
    if (page === 'product' && selectedProduct) return; // handled by ProductDetailView
    if (page === 'edition' && selectedEdition) return; // handled by EditionDetailView
    const metaMap: Record<ActivePage, [string, string]> = {
      home: [
        'Ekagra — Fine Calendar Publishing & Online Store',
        'Make every month special with Ekagra. Create and order archival custom calendars online in India.',
      ],
      products: [
        'Products — Ekagra',
        'Browse all published calendar editions in the dedicated Ekagra products column.',
      ],
      edition: [
        '2027 Calendar Edition — Ekagra',
        'Archival 14-page 2027 devotional calendar edition printed in Gwalior.',
      ],
      qr: [
        'Scan Catalog QR Code — Ekagra',
        'Scan the Ekagra product QR code for 2027 calendar pricing and direct ordering.',
      ],
      'pay-qr': [
        'Scan and Continue to Pay — Ekagra',
        'Scan the Ekagra QR code and continue to your purchase.',
      ],
      'purchase-form': [
        'Complete Purchase — Ekagra',
        'Enter your name, delivery address, and phone number to send your order.',
      ],
      catalog: [
        'Calendar Store — Ekagra',
        'Browse published calendar editions available in the Ekagra online store.',
      ],
      product: ['Calendar Edition — Ekagra', 'Archival calendar edition printed in Gwalior.'],
      checkout: ['Secure Checkout — Ekagra', 'Pay via Razorpay UPI, Cards, Net Banking, Wallets, or COD.'],
      account: ['My Account & Order History — Ekagra', 'Sign in to manage addresses, track orders, and download GST invoices.'],
      admin: ['Store Admin Console — Ekagra', 'Manage products, inventory, orders, refunds, coupons, shipping, and GST.'],
      info: ['Customer Care, FAQ & Studio Contact — Ekagra', 'Frequently asked questions, shipping policy, and studio contact.'],
    };
    const [t, d] = metaMap[page];
    updateSeoForPage(t, d);
  }, [page, selectedProduct, selectedEdition]);

  const syncUrl = (nextUrl: string) => {
    try {
      window.history.pushState({}, '', nextUrl);
    } catch {}
  };

  const handleNavigate = (
    nextPage: ActivePage,
    params?: { category?: string; search?: string; infoTab?: string },
  ) => {
    if (params?.category !== undefined) setSelectedCategory(params.category);
    if (params?.search !== undefined) setSearchQuery(params.search);
    if (params?.infoTab !== undefined) setInfoTab(params.infoTab);
    setPage(nextPage);
    if (nextPage === 'home') syncUrl(window.location.pathname);
    else if (nextPage !== 'edition' && nextPage !== 'pay-qr' && nextPage !== 'purchase-form') {
      syncUrl(`${window.location.pathname}?page=${nextPage}`);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthSuccess = async (token: string, loggedInUser: UserProfile) => {
    setAuthToken(token);
    setUser(loggedInUser);
    if (Array.isArray(loggedInUser.wishlist) && loggedInUser.wishlist.length > 0) {
      setWishlist((prev) => Array.from(new Set([...prev, ...loggedInUser.wishlist])));
    }
    // Load persisted server cart and merge any local items
    try {
      const serverCart = await apiRequest<{ items: CartItem[] }>('/api/account/cart', { token });
      if (Array.isArray(serverCart.items) && serverCart.items.length > 0) {
        setCart((localCart) => {
          if (localCart.length === 0) return serverCart.items;
          const merged = [...localCart];
          for (const srvItem of serverCart.items) {
            if (!merged.some((it) => it.productId === srvItem.productId && it.selectedSize === srvItem.selectedSize)) {
              merged.push(srvItem);
            }
          }
          return merged;
        });
      }
    } catch {}
    showToast(`Welcome back, ${loggedInUser.name}!`);
  };

  const handleLogout = async () => {
    setAuthToken(null);
    setUser(null);
    if (isSupabaseBrowserConfigured) {
      try {
        await getSupabaseBrowserClient()?.auth.signOut();
      } catch {}
    }
    showToast('Signed out cleanly.');
  };

  const handleScanAndPay = (edition: ShowcaseEditionItem, quantity: number) => {
    setSelectedEdition(edition);
    setPurchaseQty(quantity);
    setPage('pay-qr');
    syncUrl(
      `${window.location.pathname}?page=pay-qr&product=${encodeURIComponent(edition.id)}&qty=${quantity}`,
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleContinueToPurchaseForm = () => {
    setPage('purchase-form');
    const productQuery = selectedEdition ? `&product=${encodeURIComponent(selectedEdition.id)}` : '';
    syncUrl(`${window.location.pathname}?page=purchase-form${productQuery}&qty=${purchaseQty}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectEdition = (edition: ShowcaseEditionItem) => {
    setSelectedEdition(edition);
    setPage('edition');
    syncUrl(`${window.location.pathname}?product=${encodeURIComponent(edition.id)}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectProduct = (product: Product) => {
    setSelectedProduct(product);
    setPage('product');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const addItemToCart = (newItem: CartItem, openDrawer = true) => {
    setCart((prev) => {
      const existing = prev.find(
        (it) =>
          it.productId === newItem.productId &&
          it.selectedSize === newItem.selectedSize &&
          it.selectedPaper === newItem.selectedPaper &&
          it.selectedDesign === newItem.selectedDesign &&
          !newItem.customConfig,
      );
      if (existing) {
        return prev.map((it) =>
          it.id === existing.id ? { ...it, quantity: it.quantity + newItem.quantity } : it,
        );
      }
      return [...prev, newItem];
    });
    if (openDrawer) {
      setCartOpen(true);
    }
    showToast(`Added "${newItem.name}" to your bag.`);
  };

  const handleAddEditionToCart = (
    edition: ShowcaseEditionItem,
    quantity: number,
    buyNow = false,
  ) => {
    const matchedProduct = products.find((p) => p.id === edition.id || p.slug === edition.id);
    addItemToCart(
      {
        id: `${edition.id}-${Date.now()}`,
        productId: matchedProduct?.id || edition.id,
        slug: matchedProduct?.slug || edition.id,
        name: matchedProduct?.name || edition.title,
        image: matchedProduct?.images[0] || edition.imageUrl,
        artworkVariant: matchedProduct?.artworkVariant || 'festival-heritage',
        unitPrice: matchedProduct?.price ?? CALENDAR_EDITION_PRICE,
        quantity: Math.max(1, Math.floor(quantity)),
        selectedSize: matchedProduct?.sizes[0] || CALENDAR_DIMENSIONS,
        selectedPaper: matchedProduct?.paperQualities[0] || '300 GSM Archival Matte',
        selectedDesign: matchedProduct?.designs[0]?.name || edition.code,
      },
      !buyNow,
    );
    if (buyNow) {
      handleNavigate('checkout');
    }
  };

  const handleQuickAdd = (product: Product) => {
    addItemToCart({
      id: `${product.id}-${Date.now()}`,
      productId: product.id,
      slug: product.slug,
      name: product.name,
      image: product.images[0],
      artworkVariant: product.artworkVariant,
      unitPrice: product.price,
      quantity: 1,
      selectedSize: product.sizes[0] || product.dimensions,
      selectedPaper: product.paperQualities[0] || '300 GSM Archival Matte',
      selectedDesign: product.designs[0]?.name || 'Standard',
    });
  };

  const handleDetailedAdd = (opts: {
    product: Product;
    quantity: number;
    selectedSize: string;
    selectedPaper: string;
    selectedDesign: string;
  }) => {
    addItemToCart({
      id: `${opts.product.id}-${Date.now()}`,
      productId: opts.product.id,
      slug: opts.product.slug,
      name: opts.product.name,
      image: opts.product.images[0],
      artworkVariant: opts.product.artworkVariant,
      unitPrice: opts.product.price,
      quantity: opts.quantity,
      selectedSize: opts.selectedSize,
      selectedPaper: opts.selectedPaper,
      selectedDesign: opts.selectedDesign,
    });
  };

  const handleBuyNow = (opts: {
    product: Product;
    quantity: number;
    selectedSize: string;
    selectedPaper: string;
    selectedDesign: string;
  }) => {
    addItemToCart(
      {
        id: `${opts.product.id}-${Date.now()}`,
        productId: opts.product.id,
        slug: opts.product.slug,
        name: opts.product.name,
        image: opts.product.images[0],
        artworkVariant: opts.product.artworkVariant,
        unitPrice: opts.product.price,
        quantity: opts.quantity,
        selectedSize: opts.selectedSize,
        selectedPaper: opts.selectedPaper,
        selectedDesign: opts.selectedDesign,
      },
      false,
    );
    handleNavigate('checkout');
  };

  const handleToggleWishlist = (productId: string) => {
    const exists = wishlist.includes(productId);
    const next = exists ? wishlist.filter((id) => id !== productId) : [...wishlist, productId];
    setWishlist(next);
    if (authToken) {
      apiRequest<{ wishlist: string[] }>('/api/account/wishlist/toggle', {
        method: 'POST',
        token: authToken,
        body: JSON.stringify({ productId }),
      }).catch(() => {});
    }
    showToast(exists ? 'Removed from wishlist.' : 'Saved to your wishlist.');
  };

  const handleUpdateQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((it) => (it.id === itemId ? { ...it, quantity: it.quantity + delta } : it))
        .filter((it) => it.quantity > 0),
    );
  };

  const handleRemoveCartItem = (itemId: string) => {
    setCart((prev) => prev.filter((it) => it.id !== itemId));
  };

  const handleOrderSuccess = (order: Order) => {
    setCart([]);
    showToast(`Order ${order.orderNumber} confirmed!`);
  };

  const totalCartItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="min-h-screen flex flex-col text-[#18181B] relative">
      <ThemeBackground />

      <div className="relative z-10 min-h-screen flex flex-col">
        <Header
          activePage={page}
          cartCount={totalCartItems}
          user={user}
          onOpenCart={() => setCartOpen(true)}
          onNavigate={handleNavigate}
        />

        <main className="flex-1">
          {loadingCatalog ? (
            <div className="max-w-[1320px] mx-auto px-6 py-24 text-center">
              <div className="font-serif text-2xl text-[#18181B]">Preparing the Ekagra Press...</div>
            </div>
          ) : (
            <>
              {page === 'home' && (
                <HomeView
                  categories={categories}
                  products={products}
                  reviews={reviews}
                  wishlist={wishlist}
                  onNavigate={handleNavigate}
                  onSelectProduct={handleSelectProduct}
                  onSelectEdition={handleSelectEdition}
                  onAddEditionToCart={handleAddEditionToCart}
                  onQuickAdd={handleQuickAdd}
                  onToggleWishlist={handleToggleWishlist}
                />
              )}

              {page === 'products' && (
                <ProductsView
                  products={products}
                  wishlist={wishlist}
                  onNavigate={handleNavigate}
                  onSelectProduct={handleSelectProduct}
                  onSelectEdition={handleSelectEdition}
                  onAddEditionToCart={handleAddEditionToCart}
                  onQuickAdd={handleQuickAdd}
                  onToggleWishlist={handleToggleWishlist}
                />
              )}

              {page === 'edition' && selectedEdition && (
                <EditionDetailView
                  edition={selectedEdition}
                  onBack={() => handleNavigate('products')}
                  onSelectEdition={handleSelectEdition}
                  onScanAndPay={handleScanAndPay}
                  onAddEditionToCart={handleAddEditionToCart}
                  onNavigate={handleNavigate}
                />
              )}

              {page === 'pay-qr' && (
                <QrPaymentPage
                  edition={selectedEdition}
                  quantity={purchaseQty}
                  onBack={() =>
                    selectedEdition ? handleSelectEdition(selectedEdition) : handleNavigate('products')
                  }
                  onContinueToPurchase={handleContinueToPurchaseForm}
                />
              )}

              {page === 'purchase-form' && (
                <PurchaseFormPage
                  edition={selectedEdition}
                  quantity={purchaseQty}
                  onBack={() =>
                    selectedEdition
                      ? handleScanAndPay(selectedEdition, purchaseQty)
                      : handleNavigate('products')
                  }
                />
              )}

              {page === 'qr' && <QrCatalogPage onNavigate={handleNavigate} />}

              {page === 'catalog' && (
                <CatalogView
                  categories={categories}
                  products={products}
                  initialCategory={selectedCategory}
                  initialSearch={searchQuery}
                  wishlist={wishlist}
                  onCategoryChange={(slug) => setSelectedCategory(slug)}
                  onSelectProduct={handleSelectProduct}
                  onQuickAdd={handleQuickAdd}
                  onToggleWishlist={handleToggleWishlist}
                />
              )}

              {page === 'product' && selectedProduct && (
                <ProductDetailView
                  product={selectedProduct}
                  relatedProducts={products.filter(
                    (p) =>
                      p.id !== selectedProduct.id &&
                      (p.categorySlug === selectedProduct.categorySlug || p.isBestSeller),
                  )}
                  isWished={wishlist.includes(selectedProduct.id)}
                  userName={user?.name}
                  authToken={authToken}
                  onBack={() => handleNavigate('catalog')}
                  onSelectProduct={handleSelectProduct}
                  onAddToCart={handleDetailedAdd}
                  onBuyNow={handleBuyNow}
                  onToggleWishlist={handleToggleWishlist}
                  onProductUpdated={(updated) => {
                    setSelectedProduct(updated);
                    setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                  }}
                />
              )}

              {page === 'checkout' && (
                <CheckoutView
                  items={cart}
                  user={user}
                  authToken={authToken}
                  onOrderSuccess={handleOrderSuccess}
                  onBackToShop={() => handleNavigate('products')}
                  onUpdateQty={handleUpdateQty}
                  onRemoveItem={handleRemoveCartItem}
                  onViewOrders={() => handleNavigate('account')}
                />
              )}

              {page === 'account' && (
                <AccountView
                  user={user}
                  authToken={authToken}
                  products={products}
                  wishlist={wishlist}
                  onAuthSuccess={handleAuthSuccess}
                  onUserUpdated={(updated) => setUser(updated)}
                  onLogout={handleLogout}
                  onSelectProduct={handleSelectProduct}
                  onQuickAdd={handleQuickAdd}
                  onToggleWishlist={handleToggleWishlist}
                  onOpenAdmin={() => handleNavigate('admin')}
                />
              )}

              {page === 'admin' && (
                <AdminPanel
                  existingAdminToken={
                    user && (user.role === 'admin' || user.role === 'manager') ? authToken : null
                  }
                  onStorefrontDataChanged={fetchStoreData}
                />
              )}

              {page === 'info' && <InfoCenterView initialTab={infoTab} />}
            </>
          )}
        </main>

        <Footer categories={categories} onNavigate={handleNavigate} />
      </div>

      <CartDrawer
        open={cartOpen}
        items={cart}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveCartItem}
        onCheckout={() => handleNavigate('checkout')}
        onBrowseCatalog={() => handleNavigate('catalog', { category: 'all' })}
      />

      {/* Subtle Bottom-Right Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 right-5 z-50 bg-[#18181B] text-white px-4 py-3 rounded-md shadow-lg text-xs font-medium flex items-center gap-2 no-print"
        >
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
