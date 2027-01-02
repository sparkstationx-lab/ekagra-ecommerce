import { useCallback, useEffect, useState } from 'react';
import type { CartItem, Product } from './types';
import { apiRequest } from './lib/api';
import { updateSeoForPage } from './lib/format';
import { FRONTEND_PRODUCTS, syncCartPricesWithProducts } from './lib/frontendStore';
import { Header, type ActivePage } from './components/Header';
import { Footer } from './components/Footer';
import { HomeView } from './components/HomeView';
import { ProductsView } from './components/ProductsView';
import { ProductDetailView } from './components/ProductDetailView';
import { CheckoutView } from './components/CheckoutView';
import { TrackOrderView } from './components/TrackOrderView';
import { CartDrawer } from './components/CartDrawer';
import { AdminPanel } from './components/AdminPanel';
import { ThemeBackground } from './components/ThemeBackground';
import { BackgroundAudioPlayer } from './components/BackgroundAudioPlayer';
import type { ShowcaseEditionItem } from './components/ProductEditionGallery';

const CART_STORAGE_KEY = 'ekagra_guest_cart_v1';

function loadSavedCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? syncCartPricesWithProducts(parsed, FRONTEND_PRODUCTS) : [];
  } catch {
    return [];
  }
}

export function App() {
  const [activePage, setActivePage] = useState<ActivePage>(() => {
    if (typeof window === 'undefined') return 'home';
    if (window.location.pathname === '/admin') return 'admin';
    if (window.location.pathname === '/track') return 'track';
    return 'home';
  });
  const [products, setProducts] = useState<Product[]>(FRONTEND_PRODUCTS);
  const [selectedProductSlug, setSelectedProductSlug] = useState<string>(
    FRONTEND_PRODUCTS[0]?.slug || '',
  );
  const [cart, setCart] = useState<CartItem[]>(loadSavedCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [trackPrefill, setTrackPrefill] = useState<{ orderNumber: string; phone: string }>({
    orderNumber: '',
    phone: '',
  });

  const fetchProducts = useCallback(async () => {
    try {
      const res = await apiRequest<{ products: Product[] }>('/api/products');
      if (Array.isArray(res.products) && res.products.length > 0) {
        setProducts(res.products);
        setCart((prev) => syncCartPricesWithProducts(prev, res.products));
      }
    } catch {
      // Keep bundled product display if API is briefly unreachable; checkout still requires live server
    }
  }, []);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  const selectedProduct =
    products.find((p) => p.slug === selectedProductSlug || p.id === selectedProductSlug) ||
    products[0];

  useEffect(() => {
    if (activePage === 'product' && selectedProduct) {
      updateSeoForPage(
        `${selectedProduct.name} — Ekagra`,
        selectedProduct.shortDescription,
        selectedProduct,
      );
    } else if (activePage === 'checkout') {
      updateSeoForPage('Checkout — Ekagra', 'Simple guest checkout with Razorpay or Cash on Delivery.');
    } else if (activePage === 'track') {
      updateSeoForPage('Track Order — Ekagra', 'Check live shipping and delivery status for your Ekagra calendar order.');
    } else if (activePage === 'admin') {
      updateSeoForPage('Admin Orders — Ekagra', 'Ekagra order and stock management.');
    } else {
      updateSeoForPage(
        'Ekagra — 2027 Radha Naam Wall & Desk Calendars',
        'Order January 2027 Radha Naam Wall and Spiral Desk Calendars crafted in Gwalior. Pay via Razorpay or Cash on Delivery.',
      );
    }
  }, [activePage, selectedProduct]);

  const navigate = (page: ActivePage) => {
    setActivePage(page);
    if (typeof window !== 'undefined') {
      const targetPath = page === 'admin' ? '/admin' : page === 'track' ? '/track' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSelectProduct = (product: Product) => {
    setSelectedProductSlug(product.slug);
    navigate('product');
  };

  const addItemToCart = (
    product: Product,
    options: { size: string; paper: string; design: string; quantity: number },
    buyNow = false,
  ) => {
    if (product.stock <= 0) return;
    const itemId = `${product.id}|${options.size}|${options.paper}|${options.design}`;
    setCart((prev) => {
      const existing = prev.find((i) => i.id === itemId);
      if (existing) {
        const nextQty = Math.min(product.stock, existing.quantity + options.quantity);
        return prev.map((i) =>
          i.id === itemId ? { ...i, quantity: nextQty, unitPrice: product.price } : i,
        );
      }
      return [
        ...prev,
        {
          id: itemId,
          productId: product.id,
          slug: product.slug,
          name: product.name,
          image: product.images[0],
          artworkVariant: product.artworkVariant,
          unitPrice: product.price,
          quantity: Math.min(product.stock, options.quantity),
          selectedSize: options.size,
          selectedPaper: options.paper,
          selectedDesign: options.design,
        },
      ];
    });
    if (buyNow) {
      navigate('checkout');
    } else {
      setCartOpen(true);
    }
  };

  const handleAddEditionToCart = (
    edition: ShowcaseEditionItem,
    quantity: number,
    buyNow = false,
  ) => {
    const product = products.find((p) => p.id === edition.id) || products[0];
    if (!product) return;
    addItemToCart(
      product,
      {
        size: product.sizes[0] || '',
        paper: product.paperQualities[0] || '',
        design: product.designs[0]?.name || '',
        quantity,
      },
      buyNow,
    );
  };

  const handleUpdateQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id !== itemId) return item;
          const product = products.find((p) => p.id === item.productId);
          const maxQty = product ? Math.max(1, product.stock) : 50;
          return { ...item, quantity: Math.min(maxQty, item.quantity + delta) };
        })
        .filter((item) => item.quantity > 0),
    );
  };

  const handleRemoveItem = (itemId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== itemId));
  };

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="relative min-h-screen flex flex-col text-[#18181B]">
      <ThemeBackground />

      <div className="relative z-10 flex flex-col min-h-screen">
        <Header
          activePage={activePage}
          cartCount={cartCount}
          onOpenCart={() => setCartOpen(true)}
          onNavigate={navigate}
        />

        <main className="flex-1">
          {activePage === 'home' && (
            <HomeView
              products={products}
              onNavigate={navigate}
              onSelectProduct={handleSelectProduct}
              onAddEditionToCart={handleAddEditionToCart}
            />
          )}

          {activePage === 'products' && (
            <ProductsView
              products={products}
              onSelectProduct={handleSelectProduct}
              onAddEditionToCart={handleAddEditionToCart}
            />
          )}

          {activePage === 'product' && selectedProduct && (
            <ProductDetailView
              product={selectedProduct}
              onBack={() => navigate('products')}
              onAddToCart={addItemToCart}
            />
          )}

          {activePage === 'checkout' && (
            <CheckoutView
              items={cart}
              onUpdateQty={handleUpdateQty}
              onRemoveItem={handleRemoveItem}
              onOrderComplete={() => {
                setCart([]);
                void fetchProducts();
              }}
              onContinueShopping={() => navigate('products')}
              onTrackOrder={(orderNumber, phone) => {
                setTrackPrefill({ orderNumber, phone });
                navigate('track');
              }}
            />
          )}

          {activePage === 'track' && (
            <TrackOrderView
              key={`${trackPrefill.orderNumber}-${trackPrefill.phone}`}
              initialOrderNumber={trackPrefill.orderNumber}
              initialPhone={trackPrefill.phone}
              onContinueShopping={() => navigate('products')}
            />
          )}

          {activePage === 'admin' && <AdminPanel onProductsChanged={() => void fetchProducts()} />}
        </main>

        <Footer onNavigate={navigate} />
      </div>

      <CartDrawer
        open={cartOpen}
        items={cart}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onCheckout={() => navigate('checkout')}
        onBrowseCatalog={() => navigate('products')}
      />

      <BackgroundAudioPlayer />
    </div>
  );
}

export default App;
