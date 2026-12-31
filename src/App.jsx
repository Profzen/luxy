import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { RealtimeProvider, useLiveQuery } from '@neon/realtime-react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  Feather,
  Footprints,
  Headphones,
  Heart,
  LogOut,
  Maximize2,
  Menu,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Truck,
  User,
  UserCog,
  Watch,
  X,
} from 'lucide-react';
import OrganicSculpture3D from './components/OrganicSculpture3D';
import AdminPanel from './components/AdminPanel';
import { authClient, getAuthHeaders, realtimeClient } from './lib/neonClient';
import { formatFCFA } from './lib/formatPrice';
import { getProductColors } from './lib/colors';

const WHATSAPP_NUMBER = '22892026792';
const ADMIN_PATH = import.meta.env.VITE_ADMIN_PATH || '/luxy-atelier-console';
const LS_CART = 'luxy_guest_cart_v1';
const LS_WISH = 'luxy_guest_wishlist_v1';
const LS_ORDERS = 'luxy_guest_orders_v1';

function readLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function buildWhatsAppUrl({ whatsappNumber, orderNumber, customerName, phone, address, city, note, items, total }) {
  const targetNum = (whatsappNumber || WHATSAPP_NUMBER).replace(/[^0-9]/g, '') || WHATSAPP_NUMBER;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const lines = [
    `Bonjour LUXY ! Je souhaite confirmer ma commande *${orderNumber}* :`,
    '',
    ...items.map((it, idx) => {
      const imgLink = it.image_url?.startsWith('http') ? it.image_url : `${origin}${it.image_url}`;
      return `${idx + 1}. *${it.name}* (${it.variant || 'Standard'}) × ${it.qty} — ${formatFCFA(it.price * it.qty)}\n   Photo : ${imgLink}`;
    }),
    '',
    `*Total : ${formatFCFA(total)}*`,
    `Client : ${customerName}${phone ? ` (${phone})` : ''}`,
    `Livraison : ${address}, ${city}`,
  ];
  if (note?.trim()) {
    lines.push(`Message : ${note.trim()}`);
  }
  return `https://wa.me/${targetNum}?text=${encodeURIComponent(lines.join('\n'))}`;
}

const HERO_SLIDES = [
  {
    tag: 'Collection Signature LUXY',
    title: 'Nouvelle Collection Montres & Souliers!',
    desc: 'L’alliance de la précision horlogère et du confort sculptural. Deux univers pensés pour cohabiter avec douceur, équilibre et allure.',
    shoeImg: '/images/karma-shoe-hero.png',
    watchImg: '/images/watch-cutout.png',
    watchLabel: 'Luxy Smart Pulse',
    watchPrice: '38 000 FCFA',
  },
  {
    tag: 'Édition Atelier Organique',
    title: 'Daim Sable & Or Champagne!',
    desc: 'Des matières naturelles et des lignes fluides : associez nos souliers cousus main à nos garde-temps automatiques 72h.',
    shoeImg: '/images/shoe-sand.jpg',
    watchImg: '/images/watch-ivory.jpg',
    watchLabel: 'Luxy Solis 39',
    watchPrice: '45 000 FCFA',
  },
];

function useCountdown(targetIso) {
  const [left, setLeft] = useState({ days: 6, hours: 18, mins: 42, secs: 15 });
  useEffect(() => {
    const target = targetIso ? new Date(targetIso).getTime() : Date.now() + 6 * 86400000;
    const tick = () => {
      const diff = Math.max(0, target - Date.now());
      setLeft({
        days: Math.floor(diff / 86400000),
        hours: Math.floor((diff % 86400000) / 3600000),
        mins: Math.floor((diff % 3600000) / 60000),
        secs: Math.floor((diff % 60000) / 1000),
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [targetIso]);
  return left;
}

// Live Neon Realtime wrapper for products
function LiveProductsBridge({ sealedQuery, refreshQuery, onSync }) {
  const { data, status } = useLiveQuery(sealedQuery, { refreshQuery });
  useEffect(() => {
    if (Array.isArray(data)) {
      onSync(data, status);
    }
  }, [data, status, onSync]);
  return null;
}

const COLLECTION_PAGES = {
  'sneakers-souliers': {
    title: 'Sneakers & Souliers',
    eyebrow: 'Collection Souliers',
    desc: 'Des silhouettes sculptées en daim italien et caoutchouc naturel, pensées pour un confort organique au quotidien.',
    filter: (p) => p.category === 'chaussures',
  },
  'montres-atelier': {
    title: 'Montres Atelier',
    eyebrow: 'Collection Horlogerie',
    desc: 'Garde-temps automatiques 72h et hybrides aux finitions satinées, verre saphir bombé et bracelets cousus main.',
    filter: (p) => p.category === 'montres',
  },
  'titane-obsidienne': {
    title: 'Titane & Obsidienne',
    eyebrow: 'Série Limitée',
    desc: 'Nos pièces sombres et minérales aux reflets bronze et titane brossé, disponibles en séries numérotées.',
    filter: (p) =>
      p.category === 'montres' &&
      (p.name.toLowerCase().includes('titane') ||
        p.name.toLowerCase().includes('noctis') ||
        (p.tag || '').toLowerCase().includes('limit')),
    fallback: (p) => p.category === 'montres',
  },
  'cuirs-cousus-main': {
    title: 'Cuirs Cousus Main',
    eyebrow: 'Savoir-Faire Italien',
    desc: 'Daim pleine fleur, tannage végétal et montages souples qui épousent le pied dès le premier pas.',
    filter: (p) =>
      p.category === 'chaussures' &&
      (p.name.toLowerCase().includes('espresso') ||
        p.name.toLowerCase().includes('dune') ||
        (p.description || '').toLowerCase().includes('daim')),
    fallback: (p) => p.category === 'chaussures',
  },
};

function Storefront({ activePath, onNavigate }) {
  const [sticky, setSticky] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [heroIdx, setHeroIdx] = useState(0);
  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [duoPage, setDuoPage] = useState(1);
  const [duoSizes, setDuoSizes] = useState({});
  const [cardSizes, setCardSizes] = useState({});
  const [cardColors, setCardColors] = useState({});
  const [selectedColor, setSelectedColor] = useState('');
  const [dbDuoPacks, setDbDuoPacks] = useState([]);
  const PAGE_SIZE = 4;
  const [focus3DMode, setFocus3DMode] = useState('watch');

  const [products, setProducts] = useState([]);
  const [sealedProducts, setSealedProducts] = useState(null);
  const [realtimeStatus, setRealtimeStatus] = useState('connecting');
  const [meta, setMeta] = useState({ reviews: [], faqs: [], settings: {} });

  const [wishlist, setWishlist] = useState(() => readLS(LS_WISH, []));
  const [compareIds, setCompareIds] = useState([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [quickView, setQuickView] = useState(null);
  const [selectedSize, setSelectedSize] = useState('42');

  const [cart, setCart] = useState(() => readLS(LS_CART, []));
  const [guestOrders, setGuestOrders] = useState(() => readLS(LS_ORDERS, []));
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [orderForm, setOrderForm] = useState({
    customer_name: '',
    customer_email: '',
    customer_phone: '',
    shipping_address: '',
    city: '',
    customer_note: '',
  });
  const [orderResult, setOrderResult] = useState(null);
  const [whatsappUrl, setWhatsappUrl] = useState('');
  const [orderSubmitting, setOrderSubmitting] = useState(false);

  // Optional Customer Account (Neon Auth)
  const [customerSession, setCustomerSession] = useState(null);
  const [accountOrders, setAccountOrders] = useState([]);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accMode, setAccMode] = useState('signin');
  const [accEmail, setAccEmail] = useState('');
  const [accPassword, setAccPassword] = useState('');
  const [accConfirmPassword, setAccConfirmPassword] = useState('');
  const [accName, setAccName] = useState('');
  const [accError, setAccError] = useState('');
  const [stateHydrated, setStateHydrated] = useState(false);

  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterDone, setNewsletterDone] = useState(false);

  const siteCfg = meta.settings?.site || {};
  const activeWhatsapp = siteCfg.whatsappNumber || WHATSAPP_NUMBER;
  const countdown = useCountdown(siteCfg.dealEndsAt || meta.settings?.hero?.dealEndsAt);

  useEffect(() => {
    const onScroll = () => setSticky(window.scrollY > 45);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Lock background scroll whenever any modal or drawer is open (fixes mobile scroll bleed)
  useEffect(() => {
    const anyModalOpen = Boolean(
      quickView || cartOpen || checkoutOpen || compareOpen || accountOpen || mobileMenuOpen
    );
    document.body.style.overflow = anyModalOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [quickView, cartOpen, checkoutOpen, compareOpen, accountOpen, mobileMenuOpen]);

  // Reset pagination when changing dedicated page
  useEffect(() => {
    setPage(1);
    setDuoPage(1);
    setMobileMenuOpen(false);
  }, [activePath]);

  const fetchSealedProducts = useCallback(async () => {
    const res = await fetch('/api/realtime/products', { method: 'POST' });
    if (!res.ok) throw new Error('Seal failed');
    return res.json();
  }, []);

  // Load initial catalog from Neon Postgres + seal Neon Realtime live query
  useEffect(() => {
    fetch('/api/products')
      .then((r) => r.json())
      .then((rows) => {
        if (Array.isArray(rows)) setProducts(rows);
      })
      .catch(() => {});

    fetch('/api/storefront-meta')
      .then((r) => r.json())
      .then((d) => setMeta(d))
      .catch(() => {});

    fetch('/api/duo-packs')
      .then((r) => r.json())
      .then((rows) => {
        if (Array.isArray(rows)) setDbDuoPacks(rows);
      })
      .catch(() => {});

    if (realtimeClient) {
      fetchSealedProducts()
        .then(setSealedProducts)
        .catch(() => setRealtimeStatus('fallback'));
    }
  }, [fetchSealedProducts]);

  const handleRealtimeSync = useCallback((rows, status) => {
    setProducts(rows);
    setRealtimeStatus(status || 'live');
  }, []);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const catOk = categoryFilter === 'all' || p.category === categoryFilter;
      const q = searchTerm.trim().toLowerCase();
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [products, categoryFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, safePage]);

  useEffect(() => {
    setPage(1);
  }, [categoryFilter, searchTerm]);

  const dealProducts = useMemo(() => {
    const deals = products.filter((p) => p.is_deal);
    return deals.length ? deals : products.slice(0, 6);
  }, [products]);

  const addToCart = (product, variant = '', colorObj = null) => {
    const chosenVariant =
      variant || (product.category === 'chaussures' ? 'Pointure 42' : product.specs?.diameter || 'Standard');
    const chosenImg = colorObj?.image_url || product.image_url;
    setCart((prev) => {
      const key = `${product.id}-${chosenVariant}`;
      const exists = prev.find((i) => i.key === key);
      if (exists) {
        return prev.map((i) => (i.key === key ? { ...i, qty: i.qty + 1 } : i));
      }
      return [
        ...prev,
        {
          key,
          id: product.id,
          duo_pack_id: product.duo_pack_id || null,
          name: product.name,
          price: Number(product.price),
          image_url: chosenImg,
          variant: chosenVariant,
          color_name: colorObj?.name || '',
          color_hex: colorObj?.hex || '',
          qty: 1,
        },
      ];
    });
    setCartOpen(true);
  };

  const updateCartQty = (key, delta) => {
    setCart((prev) =>
      prev.map((i) => (i.key === key ? { ...i, qty: i.qty + delta } : i)).filter((i) => i.qty > 0)
    );
  };

  const toggleWish = (id) => {
    setWishlist((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleCompare = (id) => {
    setCompareIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-2), id];
      if (next.length > 0) setCompareOpen(true);
      return next;
    });
  };

  const removeFromCart = (key) => {
    setCart((prev) => prev.filter((i) => i.key !== key));
  };

  const cartCount = cart.reduce((s, i) => s + i.qty, 0);
  const cartTotal = cart.reduce((s, i) => s + i.price * i.qty, 0);

  // Always persist guest state in localStorage (works offline / without account)
  useEffect(() => {
    try {
      localStorage.setItem(LS_CART, JSON.stringify(cart));
    } catch {
      // ignore storage quota
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_WISH, JSON.stringify(wishlist));
    } catch {
      // ignore
    }
  }, [wishlist]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_ORDERS, JSON.stringify(guestOrders));
    } catch {
      // ignore
    }
  }, [guestOrders]);

  // Restore optional customer Neon Auth session & hydrate synced state from Neon Postgres
  const syncCustomerAccount = useCallback(async (sess) => {
    if (!sess?.user) {
      setStateHydrated(true);
      return;
    }
    const headers = await getAuthHeaders();
    try {
      const [stRes, ordRes] = await Promise.all([
        fetch('/api/me/state', { headers }),
        fetch('/api/me/orders', { headers }),
      ]);
      if (stRes.ok) {
        const remote = await stRes.json();
        const localCart = readLS(LS_CART, []);
        const mergedCart = [...(Array.isArray(remote.cart) ? remote.cart : [])];
        for (const item of localCart) {
          if (!mergedCart.some((x) => x.key === item.key)) mergedCart.push(item);
        }
        const localWish = readLS(LS_WISH, []);
        const mergedWish = Array.from(
          new Set([...(Array.isArray(remote.wishlist) ? remote.wishlist : []), ...localWish])
        );
        setCart(mergedCart);
        setWishlist(mergedWish);
      }
      if (ordRes.ok) {
        setAccountOrders(await ordRes.json());
      }
    } finally {
      setStateHydrated(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initCustomerAuth() {
      if (!authClient) {
        setStateHydrated(true);
        return;
      }
      try {
        const res = await authClient.getSession();
        if (active && res?.data?.user) {
          setCustomerSession(res.data);
          setOrderForm((f) => ({
            ...f,
            customer_name: f.customer_name || res.data.user.name || '',
            customer_email: f.customer_email || res.data.user.email || '',
          }));
          await syncCustomerAccount(res.data);
          return;
        }
      } catch {
        // guest mode
      }
      if (active) setStateHydrated(true);
    }
    initCustomerAuth();
    return () => {
      active = false;
    };
  }, [syncCustomerAccount]);

  // Sync cart & wishlist to Neon Postgres whenever logged in
  useEffect(() => {
    if (!customerSession?.user || !stateHydrated) return;
    const timer = setTimeout(async () => {
      const headers = { 'Content-Type': 'application/json', ...(await getAuthHeaders()) };
      fetch('/api/me/state', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ cart, wishlist }),
      }).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [cart, wishlist, customerSession, stateHydrated]);

  const handleCustomerAuth = async (e) => {
    e.preventDefault();
    setAccError('');
    if (!authClient) return;
    try {
      if (accMode === 'signup') {
        if (accPassword !== accConfirmPassword) {
          setAccError('Les deux mots de passe ne correspondent pas.');
          return;
        }
        const res = await authClient.signUp.email({
          email: accEmail,
          password: accPassword,
          name: accName || accEmail.split('@')[0],
        });
        if (res.error) throw new Error(res.error.message || 'Erreur création compte');
      } else {
        const res = await authClient.signIn.email({ email: accEmail, password: accPassword });
        if (res.error) throw new Error(res.error.message || 'Identifiants invalides');
      }
      const next = await authClient.getSession();
      if (next?.data?.user) {
        setCustomerSession(next.data);
        setOrderForm((f) => ({
          ...f,
          customer_name: f.customer_name || next.data.user.name || '',
          customer_email: f.customer_email || next.data.user.email || '',
        }));
        await syncCustomerAccount(next.data);
      }
    } catch (err) {
      setAccError(err.message);
    }
  };

  const handleCustomerSignOut = async () => {
    if (authClient) await authClient.signOut();
    setCustomerSession(null);
    setAccountOrders([]);
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    setOrderSubmitting(true);
    try {
      const itemsSnapshot = [...cart];
      const totalSnapshot = cartTotal;
      const headers = { 'Content-Type': 'application/json', ...(await getAuthHeaders()) };
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...orderForm, items: itemsSnapshot }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erreur commande');

      const waLink = buildWhatsAppUrl({
        whatsappNumber: activeWhatsapp,
        orderNumber: data.order_number,
        customerName: orderForm.customer_name,
        phone: orderForm.customer_phone,
        address: orderForm.shipping_address,
        city: orderForm.city,
        note: orderForm.customer_note,
        items: itemsSnapshot,
        total: totalSnapshot,
      });

      setWhatsappUrl(waLink);
      setOrderResult(data);
      setCart([]);

      // Persist order locally for guest mode + refresh Neon account orders if logged in
      const localRecord = {
        id: data.id,
        order_number: data.order_number,
        total_amount: totalSnapshot,
        status: data.status || 'en_attente',
        created_at: data.created_at || new Date().toISOString(),
        items: itemsSnapshot.map((i) => ({
          product_name: i.name,
          variant: i.variant,
          quantity: i.qty,
          unit_price: i.price,
        })),
      };
      setGuestOrders((prev) => [localRecord, ...prev].slice(0, 30));
      if (customerSession?.user) {
        const ordRes = await fetch('/api/me/orders', { headers: await getAuthHeaders() });
        if (ordRes.ok) setAccountOrders(await ordRes.json());
      }

      // Open pre-filled WhatsApp message directly
      window.open(waLink, '_blank', 'noopener,noreferrer');
    } catch (err) {
      alert(err.message);
    } finally {
      setOrderSubmitting(false);
    }
  };

  const handleNewsletter = async (e) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    const res = await fetch('/api/newsletter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: newsletterEmail }),
    });
    if (res.ok) {
      setNewsletterDone(true);
      setNewsletterEmail('');
    }
  };

  const searchSuggestions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return products.slice(0, 5);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.tag || '').toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [products, searchTerm]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setSearchOpen(false);
    if (activePath !== '/') {
      onNavigate('/');
      setTimeout(() => document.getElementById('boutique')?.scrollIntoView({ behavior: 'smooth' }), 120);
    } else {
      document.getElementById('boutique')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const dynamicSlides = useMemo(() => {
    const first = {
      ...HERO_SLIDES[0],
      tag: siteCfg.heroTag || HERO_SLIDES[0].tag,
      title: siteCfg.heroTitle || HERO_SLIDES[0].title,
      desc: siteCfg.heroDesc || HERO_SLIDES[0].desc,
      shoeImg: siteCfg.heroShoeImage || HERO_SLIDES[0].shoeImg,
      watchImg: siteCfg.heroWatchImage || HERO_SLIDES[0].watchImg,
    };
    return [first, HERO_SLIDES[1]];
  }, [siteCfg]);

  const slide = dynamicSlides[heroIdx] || dynamicSlides[0];
  const featuredDeal = dealProducts[0] || products[0];

  // Active subpage detection
  const isPacksDuoPage = activePath === '/packs-duo';
  const collectionSlug = activePath.startsWith('/collection/')
    ? activePath.replace('/collection/', '').replace(/\/$/, '')
    : null;
  const activeCollection = collectionSlug ? COLLECTION_PAGES[collectionSlug] || null : null;

  const collectionProducts = useMemo(() => {
    if (!activeCollection) return [];
    const matched = products.filter(activeCollection.filter);
    if (matched.length > 0) return matched;
    return activeCollection.fallback ? products.filter(activeCollection.fallback) : products;
  }, [products, activeCollection]);

  const colTotalPages = Math.max(1, Math.ceil(collectionProducts.length / PAGE_SIZE));
  const safeColPage = Math.min(page, colTotalPages);
  const paginatedCollection = collectionProducts.slice(
    (safeColPage - 1) * PAGE_SIZE,
    safeColPage * PAGE_SIZE
  );

  // Use live admin-managed Duo Packs from database (fallback to curated pairs if none yet)
  const duoPacks = useMemo(() => {
    if (dbDuoPacks.length > 0) {
      return dbDuoPacks.map((dp) => {
        const regular = Number(dp.watch?.price || 0) + Number(dp.shoe?.price || 0);
        const packPrice = dp.custom_price
          ? Number(dp.custom_price)
          : Math.round(regular * (1 - (dp.discount_percent || 15) / 100));
        return {
          id: `db-duo-${dp.id}`,
          dbId: dp.id,
          title: dp.title,
          badge: dp.badge || `Offre Duo -${dp.discount_percent || 15}%`,
          watch: dp.watch,
          shoe: dp.shoe,
          regularPrice: regular,
          packPrice,
        };
      });
    }
    const watches = products.filter((p) => p.category === 'montres');
    const shoes = products.filter((p) => p.category === 'chaussures');
    const pairs = [];
    watches.forEach((w, wi) => {
      shoes.forEach((s, si) => {
        const regular = Number(w.price) + Number(s.price);
        const packPrice = Math.round(regular * 0.85);
        pairs.push({
          id: `duo-${w.id}-${s.id}`,
          title: `Pack Duo : ${w.name.split(' ').slice(0, 2).join(' ')} × ${s.name.split(' ').slice(0, 2).join(' ')}`,
          badge: wi === 0 && si === 0 ? 'Best-Seller Duo -15%' : 'Offre Pack -15%',
          watch: w,
          shoe: s,
          regularPrice: regular,
          packPrice,
        });
      });
    });
    return pairs;
  }, [dbDuoPacks, products]);

  const DUO_PAGE_SIZE = 4;
  const duoTotalPages = Math.max(1, Math.ceil(duoPacks.length / DUO_PAGE_SIZE));
  const safeDuoPage = Math.min(duoPage, duoTotalPages);
  const paginatedDuos = duoPacks.slice(
    (safeDuoPage - 1) * DUO_PAGE_SIZE,
    safeDuoPage * DUO_PAGE_SIZE
  );

  const addDuoToCart = (pack) => {
    const sz = duoSizes[pack.id] || '42';
    addToCart(
      {
        id: pack.watch.id,
        duo_pack_id: pack.dbId || null,
        name: pack.title,
        price: pack.packPrice,
        image_url: pack.watch.image_url,
      },
      `Montre + Pointure ${sz}`
    );
  };

  const getShoeSizes = (p) =>
    Array.isArray(p?.specs?.sizes) && p.specs.sizes.length > 0
      ? p.specs.sizes
      : ['39', '40', '41', '42', '43', '44'];

  const getChosenSize = (p) => cardSizes[p.id] || getShoeSizes(p)[2] || getShoeSizes(p)[0] || '42';
  const getChosenColor = (p) => cardColors[p.id] || getProductColors(p)[0];

  const formatVariantLabel = (p, customSize, customColorName) => {
    const colorName = customColorName || getChosenColor(p)?.name || '';
    if (p.category === 'chaussures') {
      const sz = customSize || getChosenSize(p);
      return colorName ? `Pointure ${sz} · ${colorName}` : `Pointure ${sz}`;
    }
    const base = p.specs?.diameter || 'Standard';
    return colorName ? `${base} · ${colorName}` : base;
  };

  const getProductImageForColor = (p, colorObj) => colorObj?.image_url || p?.image_url;

  const renderProductCard = (p) => {
    const liked = wishlist.includes(p.id);
    const compared = compareIds.includes(p.id);
    const isShoe = p.category === 'chaussures';
    const sizes = isShoe ? getShoeSizes(p) : [];
    const activeSz = isShoe ? getChosenSize(p) : '';
    const colors = getProductColors(p);
    const activeColor = getChosenColor(p);
    const activeImage = getProductImageForColor(p, activeColor);
    const isCutout = (activeImage || '').endsWith('.png');
    return (
      <div key={p.id} className="product-card">
        <div className={`product-media ${isCutout ? 'is-cutout' : ''}`}>
          {p.tag && <span className="product-pill-tag">{p.tag}</span>}

          <button
            type="button"
            className={`bloom-wish-btn ${liked ? 'is-liked' : ''}`}
            onClick={() => toggleWish(p.id)}
            aria-label="Favoris"
          >
            <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
          </button>

          <img src={activeImage} alt={`${p.name} - ${activeColor?.name || ''}`} />

          <div className="stylish-cart-concern">
            <button
              type="button"
              className="stylish-circle-btn"
              onClick={() =>
                addToCart(p, formatVariantLabel(p, activeSz, activeColor?.name), activeColor)
              }
              title="Ajouter au panier"
              aria-label="Ajouter au panier"
            >
              <ShoppingBag size={19} />
            </button>
            <button
              type="button"
              className="stylish-circle-btn"
              onClick={() => {
                setQuickView(p);
                setSelectedSize(activeSz || '42');
                setSelectedColor(activeColor?.name || colors[0]?.name || '');
              }}
              title="Aperçu rapide"
              aria-label="Aperçu rapide"
            >
              <Search size={19} />
            </button>
            <button
              type="button"
              className="stylish-circle-btn"
              style={compared ? { background: 'var(--karma-grad)', color: '#fff' } : undefined}
              onClick={() => toggleCompare(p.id)}
              title="Comparer"
              aria-label="Comparer"
            >
              <RefreshCw size={18} />
            </button>
          </div>
        </div>

        <div className="product-info">
          <div className="product-info-top">
            <h6>
              <button
                type="button"
                className="text-hover-link"
                style={{ textAlign: 'left', fontWeight: 600, fontSize: 14, textTransform: 'uppercase' }}
                onClick={() => {
                  setQuickView(p);
                  setSelectedSize(activeSz || '42');
                  setSelectedColor(activeColor?.name || colors[0]?.name || '');
                }}
              >
                {p.name}
              </button>
            </h6>
          </div>
          <div className="product-price-row">
            <span className="product-price-now">{formatFCFA(p.price)}</span>
            {p.old_price && (
              <span className="product-price-old">{formatFCFA(p.old_price)}</span>
            )}
          </div>
          {isShoe && (
            <div className="card-sizes-row" aria-label="Choisir la pointure">
              {sizes.slice(0, 6).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`card-size-pill ${activeSz === sz ? 'is-selected' : ''}`}
                  onClick={() => setCardSizes((prev) => ({ ...prev, [p.id]: sz }))}
                >
                  {sz}
                </button>
              ))}
            </div>
          )}
          {/* 6-color square palette row on BOTH Shoes (below sizes) and Watches */}
          <div className="card-colors-row" aria-label="Choisir la couleur">
            {colors.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                aria-label={`Couleur ${c.name}`}
                className={`color-swatch-btn ${activeColor?.hex === c.hex ? 'is-selected' : ''}`}
                style={{ backgroundColor: c.hex }}
                onClick={() => setCardColors((prev) => ({ ...prev, [p.id]: c }))}
              />
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div id="home">
      {realtimeClient && sealedProducts && (
        <LiveProductsBridge
          sealedQuery={sealedProducts}
          refreshQuery={fetchSealedProducts}
          onSync={handleRealtimeSync}
        />
      )}

      {/* 1. KARMA FLOATING / STICKY NAVBAR */}
      <div className={`karma-header-wrap ${sticky ? 'is-sticky' : ''}`}>
        <header className="karma-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="nav-icon-btn mobile-nav-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir le menu"
            >
              <Menu size={21} />
            </button>
            <a
              href="/"
              className="karma-brand"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/');
              }}
            >
              <img src="/favicon.svg" alt="LUXY" style={{ width: 36, height: 36 }} />
              LUXY<span className="accent">.</span>
            </a>
          </div>

          <nav className="karma-nav" aria-label="Navigation">
            <button
              type="button"
              className={!isPacksDuoPage && !activeCollection ? 'is-active' : ''}
              onClick={() => onNavigate('/')}
            >
              Accueil
            </button>
            <button
              type="button"
              className={collectionSlug === 'montres-atelier' ? 'is-active' : ''}
              onClick={() => onNavigate('/collection/montres-atelier')}
            >
              Montres
            </button>
            <button
              type="button"
              className={collectionSlug === 'sneakers-souliers' ? 'is-active' : ''}
              onClick={() => onNavigate('/collection/sneakers-souliers')}
            >
              Chaussures
            </button>
            <button
              type="button"
              className={isPacksDuoPage ? 'is-active' : ''}
              onClick={() => onNavigate('/packs-duo')}
              style={{ color: isPacksDuoPage ? 'var(--karma-orange)' : undefined }}
            >
              Packs Duo
            </button>
            <a
              href="#focus-3d"
              onClick={(e) => {
                if (activePath !== '/') {
                  e.preventDefault();
                  onNavigate('/');
                }
              }}
            >
              Atelier 3D
            </a>
          </nav>

          <div className="karma-nav-utils">
            <button
              type="button"
              className="nav-icon-btn"
              onClick={() => setCartOpen(true)}
              aria-label="Panier"
            >
              <ShoppingBag size={19} />
              <span className="nav-badge">{cartCount}</span>
            </button>
            <button
              type="button"
              className="nav-icon-btn"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Rechercher"
            >
              <Search size={19} />
            </button>
            <button
              type="button"
              className="nav-icon-btn"
              onClick={() => setAccountOpen(true)}
              title={customerSession?.user ? `Compte (${customerSession.user.email})` : 'Mon compte / Historique'}
              aria-label="Mon compte"
            >
              <User size={19} color={customerSession?.user ? '#ff6c00' : undefined} />
            </button>
          </div>
        </header>

        {/* Karma Signature Slide-Down Orange-Gold Search Bar + Live Autocomplete */}
        <AnimatePresence>
          {searchOpen && (
            <motion.form
              onSubmit={handleSearchSubmit}
              className="karma-search-bar"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
            >
              <Search size={16} color="#fff" />
              <input
                autoFocus
                placeholder="Rechercher une montre, sneaker, daim, titane..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSearchOpen(false);
                }}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: 600 }}
                >
                  Effacer
                </button>
              )}
              <button type="button" onClick={() => setSearchOpen(false)} aria-label="Fermer recherche">
                <X size={18} color="#fff" />
              </button>

              {/* Live Autocomplete Results Dropdown */}
              <div className="search-autocomplete">
                {searchSuggestions.length === 0 ? (
                  <div style={{ padding: '16px 20px', fontSize: 13, color: '#888' }}>
                    Aucun produit trouvé pour « {searchTerm} ».
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        padding: '8px 20px',
                        fontSize: 11,
                        fontWeight: 600,
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        color: '#888',
                        background: '#fafbfe',
                        borderBottom: '1px solid #f0f1f6',
                      }}
                    >
                      {searchTerm.trim()
                        ? `${searchSuggestions.length} suggestion(s) en direct`
                        : 'Suggestions populaires'}
                    </div>
                    {searchSuggestions.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="search-ac-item"
                        onClick={() => {
                          setSearchOpen(false);
                          setQuickView(item);
                          setSelectedSize(item.specs?.sizes?.[2] || '42');
                        }}
                      >
                        <img
                          src={item.image_url}
                          alt={item.name}
                          className="search-ac-thumb"
                          style={{
                            objectFit: (item.image_url || '').endsWith('.png') ? 'contain' : 'cover',
                            padding: (item.image_url || '').endsWith('.png') ? 4 : 0,
                          }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600, color: '#222', fontSize: 14 }}>
                            {item.name}
                          </div>
                          <div style={{ fontSize: 11, color: '#888', textTransform: 'capitalize' }}>
                            {item.category} · {item.tag || 'Collection'}
                          </div>
                        </div>
                        <strong style={{ color: 'var(--karma-orange)', fontSize: 14 }}>
                          {formatFCFA(item.price)}
                        </strong>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile Public Navigation Drawer */}
      {mobileMenuOpen && (
        <>
          <div className="backdrop" onClick={() => setMobileMenuOpen(false)} />
          <div className="mobile-nav-drawer">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span className="karma-brand" style={{ fontSize: 18 }}>
                <img src="/favicon.svg" alt="LUXY" style={{ width: 28, height: 28 }} />
                LUXY<span className="accent">.</span>
              </span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Fermer menu">
                <X size={20} />
              </button>
            </div>
            <button type="button" onClick={() => onNavigate('/')}>Accueil</button>
            <button type="button" onClick={() => onNavigate('/collection/montres-atelier')}>Montres Atelier</button>
            <button type="button" onClick={() => onNavigate('/collection/sneakers-souliers')}>Sneakers &amp; Souliers</button>
            <button type="button" onClick={() => onNavigate('/collection/titane-obsidienne')}>Titane &amp; Obsidienne</button>
            <button type="button" onClick={() => onNavigate('/collection/cuirs-cousus-main')}>Cuirs Cousus Main</button>
            <button type="button" style={{ color: 'var(--karma-orange)', fontWeight: 600 }} onClick={() => onNavigate('/packs-duo')}>
              Packs Duo (-15%)
            </button>
          </div>
        </>
      )}

      {/* DEDICATED PACKS DUO PAGE (/packs-duo) */}
      {isPacksDuoPage ? (
        <>
          <section className="subpage-hero">
            <div className="container">
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 8 }}>
                <button type="button" style={{ color: '#ffba00' }} onClick={() => onNavigate('/')}>
                  Accueil
                </button>{' '}
                / Packs Duo
              </div>
              <span className="hero-tag" style={{ background: 'rgba(255,186,0,0.2)', color: '#ffba00' }}>
                Offre Spéciale -15%
              </span>
              <h1>Packs Duo Montre + Chaussure</h1>
              <p>
                Composez votre allure complète avec nos duos assortis (1 montre + 1 paire de souliers)
                à tarif préférentiel atelier, livraison express offerte.
              </p>
            </div>
          </section>

          <section className="section-gap" style={{ paddingTop: 56 }}>
            <div className="container">
              <div className="duo-pack-grid">
                {paginatedDuos.map((pack) => {
                  const chosenSz = duoSizes[pack.id] || '42';
                  return (
                    <div key={pack.id} className="duo-pack-card">
                      <div className="duo-pack-media">
                        <img src={pack.watch.image_url} alt={pack.watch.name} />
                        <img src={pack.shoe.image_url} alt={pack.shoe.name} />
                        <span className="duo-pack-plus">+</span>
                        <span className="product-pill-tag">{pack.badge}</span>
                      </div>
                      <div className="duo-pack-body">
                        <h4 style={{ fontSize: 18, fontWeight: 600 }}>{pack.title}</h4>
                        <div style={{ fontSize: 13, color: 'var(--karma-body)' }}>
                          <div>• <strong>Montre :</strong> {pack.watch.name} ({formatFCFA(pack.watch.price)})</div>
                          <div>• <strong>Soulier :</strong> {pack.shoe.name} ({formatFCFA(pack.shoe.price)})</div>
                        </div>

                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Pointure de la chaussure :</div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {(pack.shoe.specs?.sizes || ['39', '40', '41', '42', '43', '44']).map((sz) => (
                              <button
                                key={sz}
                                type="button"
                                className={`size-chip ${chosenSz === sz ? 'is-selected' : ''}`}
                                onClick={() => setDuoSizes((prev) => ({ ...prev, [pack.id]: sz }))}
                              >
                                {sz}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 10 }}>
                          <div>
                            <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--karma-ink)' }}>
                              {formatFCFA(pack.packPrice)}
                            </span>
                            <span style={{ marginLeft: 8, fontSize: 14, color: '#bbb', textDecoration: 'line-through' }}>
                              {formatFCFA(pack.regularPrice)}
                            </span>
                          </div>
                          <button type="button" className="primary-btn" style={{ height: 42, padding: '0 20px' }} onClick={() => addDuoToCart(pack)}>
                            <ShoppingBag size={15} /> Ajouter le Duo
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {duoPacks.length > 0 && (
                <div className="pagination-bar">
                  <span className="pagination-info">
                    Affichage {(safeDuoPage - 1) * DUO_PAGE_SIZE + 1}–
                    {Math.min(safeDuoPage * DUO_PAGE_SIZE, duoPacks.length)} sur {duoPacks.length} packs duo
                  </span>
                  <div className="pagination-controls">
                    <button type="button" className="page-btn" disabled={safeDuoPage <= 1} onClick={() => setDuoPage((n) => n - 1)}>
                      Précédent
                    </button>
                    {Array.from({ length: duoTotalPages }, (_, i) => i + 1).map((num) => (
                      <button key={num} type="button" className={`page-btn ${safeDuoPage === num ? 'is-active' : ''}`} onClick={() => setDuoPage(num)}>
                        {num}
                      </button>
                    ))}
                    <button type="button" className="page-btn" disabled={safeDuoPage >= duoTotalPages} onClick={() => setDuoPage((n) => n + 1)}>
                      Suivant
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </>
      ) : activeCollection ? (
        /* DEDICATED COLLECTION PAGE (/collection/:slug) */
        <>
          <section className="subpage-hero">
            <div className="container">
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 8 }}>
                <button type="button" style={{ color: '#ffba00' }} onClick={() => onNavigate('/')}>
                  Accueil
                </button>{' '}
                / Collections / {activeCollection.title}
              </div>
              <span className="hero-tag" style={{ background: 'rgba(255,186,0,0.2)', color: '#ffba00' }}>
                {activeCollection.eyebrow}
              </span>
              <h1>{activeCollection.title}</h1>
              <p>{activeCollection.desc}</p>
            </div>
          </section>

          <section className="section-gap" style={{ paddingTop: 56 }}>
            <div className="container">
              <div className="catalog-controls">
                <div className="catalog-tabs" style={{ flexWrap: 'wrap' }}>
                  {Object.entries(COLLECTION_PAGES).map(([slug, col]) => (
                    <button
                      key={slug}
                      type="button"
                      className={`catalog-tab ${collectionSlug === slug ? 'is-active' : ''}`}
                      onClick={() => onNavigate(`/collection/${slug}`)}
                    >
                      {col.title}
                    </button>
                  ))}
                  <button type="button" className="catalog-tab" onClick={() => onNavigate('/packs-duo')}>
                    Packs Duo
                  </button>
                </div>
              </div>

              <div className="karma-product-grid">
                {paginatedCollection.map(renderProductCard)}
              </div>

              {collectionProducts.length > 0 && (
                <div className="pagination-bar">
                  <span className="pagination-info">
                    Affichage {(safeColPage - 1) * PAGE_SIZE + 1}–
                    {Math.min(safeColPage * PAGE_SIZE, collectionProducts.length)} sur {collectionProducts.length} pièces
                  </span>
                  <div className="pagination-controls">
                    <button type="button" className="page-btn" disabled={safeColPage <= 1} onClick={() => setPage((n) => n - 1)}>
                      Précédent
                    </button>
                    {Array.from({ length: colTotalPages }, (_, i) => i + 1).map((num) => (
                      <button key={num} type="button" className={`page-btn ${safeColPage === num ? 'is-active' : ''}`} onClick={() => setPage(num)}>
                        {num}
                      </button>
                    ))}
                    <button type="button" className="page-btn" disabled={safeColPage >= colTotalPages} onClick={() => setPage((n) => n + 1)}>
                      Suivant
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </>
      ) : (
        <>
      {/* 2. KARMA HERO BANNER (EXACT CAPTURE 1 GEOMETRY + TRANSPARENT WATCH) */}
      <section
        className="karma-hero"
        style={
          siteCfg.heroBgImage
            ? { backgroundImage: `url('${siteCfg.heroBgImage}')` }
            : undefined
        }
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMouseOffset({
            x: ((e.clientX - r.left) / r.width - 0.5) * 26,
            y: ((e.clientY - r.top) / r.height - 0.5) * 18,
          });
        }}
        onMouseLeave={() => setMouseOffset({ x: 0, y: 0 })}
      >
        <div className="container karma-hero-grid">
          <motion.div
            key={`text-${heroIdx}`}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
          >
            <span className="hero-tag">{slide.tag}</span>
            <h1>{slide.title}</h1>
            <p>{slide.desc}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 22 }}>
              <button
                type="button"
                className="karma-add-bag"
                onClick={() => {
                  if (products[0]) addToCart(products[0]);
                }}
              >
                <span className="karma-add-bag-circle">
                  <Plus size={20} />
                </span>
                Ajouter au panier
              </button>
              <a href="#boutique" className="outline-btn">
                Explorer le catalogue
              </a>
            </div>
          </motion.div>

          {/* Dual-Layer Soft 3D Shoe + 100% Transparent Watch (No white box, no price) */}
          <div className="duo-stage">
            <motion.img
              key={`shoe-${heroIdx}`}
              src={slide.shoeImg}
              alt="Sneaker phare LUXY"
              className="duo-shoe-layer"
              style={{
                borderRadius: heroIdx === 1 ? 26 : 0,
                transform: `translate3d(${mouseOffset.x * 0.7}px, ${mouseOffset.y * 0.7}px, 0)`,
              }}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6 }}
            />
            <motion.div
              key={`watch-${heroIdx}`}
              className="duo-watch-layer"
              style={{
                transform: `translate3d(${-mouseOffset.x * 0.95}px, ${-mouseOffset.y * 0.95}px, 40px)`,
              }}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.1 }}
            >
              <img
                src={slide.watchImg || '/images/watch-cutout.png'}
                alt="Montre Luxy"
              />
            </motion.div>
          </div>
        </div>

        <div className="hero-slider-controls">
          <button
            type="button"
            className="hero-slide-btn"
            onClick={() => setHeroIdx((i) => (i - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
          >
            <ArrowLeft size={15} /> PREV
          </button>
          <button
            type="button"
            className="hero-slide-btn"
            onClick={() => setHeroIdx((i) => (i + 1) % HERO_SLIDES.length)}
          >
            NEXT <ArrowRight size={15} />
          </button>
        </div>
      </section>

      {/* 3. KARMA FLOATING 4-FEATURE STRIP */}
      <section className="features-strip-wrap">
        <div className="container">
          <div className="features-inner">
            <div className="single-feature">
              <div className="feature-icon">
                <Truck size={30} strokeWidth={1.6} />
              </div>
              <h6>Livraison Offerte</h6>
              <p>Expédition express sur toute commande</p>
            </div>
            <div className="single-feature">
              <div className="feature-icon">
                <RefreshCw size={30} strokeWidth={1.6} />
              </div>
              <h6>Retours 30 Jours</h6>
              <p>Échange pointure &amp; retour simplifié</p>
            </div>
            <div className="single-feature">
              <div className="feature-icon">
                <Headphones size={30} strokeWidth={1.6} />
              </div>
              <h6>Support 24/7</h6>
              <p>Conseillers horlogers &amp; bottiers</p>
            </div>
            <div className="single-feature">
              <div className="feature-icon">
                <ShieldCheck size={30} strokeWidth={1.6} />
              </div>
              <h6>Paiement Sécurisé</h6>
              <p>Garantie atelier jusqu’à 5 ans</p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. KARMA CATEGORY MOSAIC GRID (LINKS TO DEDICATED COLLECTION & PACK DUO PAGES) */}
      <section style={{ padding: '36px 0 64px' }}>
        <div className="container">
          <div className="mosaic-grid">
            <div className="mosaic-left">
              <div
                className="mosaic-tile"
                onClick={() => onNavigate('/collection/sneakers-souliers')}
              >
                <img src="/images/shoe-sand.jpg" alt="Sneakers organiques" />
                <div className="mosaic-overlay">
                  <h5>Sneakers &amp; Souliers</h5>
                  <span>Voir la collection</span>
                </div>
              </div>
              <div
                className="mosaic-tile"
                onClick={() => onNavigate('/collection/montres-atelier')}
              >
                <img src="/images/watch-ivory.jpg" alt="Montres Champagne" />
                <div className="mosaic-overlay">
                  <h5>Montres Atelier</h5>
                  <span>Automatique 72h</span>
                </div>
              </div>
              <div
                className="mosaic-tile"
                onClick={() => onNavigate('/collection/titane-obsidienne')}
              >
                <img src="/images/watch-obsidian.jpg" alt="Montres Titane" />
                <div className="mosaic-overlay">
                  <h5>Titane &amp; Obsidienne</h5>
                  <span>Série limitée</span>
                </div>
              </div>
              <div
                className="mosaic-tile"
                onClick={() => onNavigate('/collection/cuirs-cousus-main')}
              >
                <img src="/images/shoe-espresso.jpg" alt="Souliers Espresso" />
                <div className="mosaic-overlay">
                  <h5>Cuirs Cousus Main</h5>
                  <span>Confort absolu</span>
                </div>
              </div>
            </div>

            <div
              className="mosaic-tile mosaic-tile--tall"
              onClick={() => onNavigate('/packs-duo')}
            >
              <img src="/images/watch-hero-bg.png" alt="Offre Duo Luxy" style={{ opacity: 0.35 }} />
              <div className="mosaic-overlay" style={{ background: 'transparent' }}>
                <span style={{ color: '#fff', fontWeight: 600 }}>Offre Duo</span>
                <h5 style={{ fontSize: 28, marginTop: 8 }}>Montre + Chaussure</h5>
                <p style={{ color: 'rgba(255,255,255,0.9)', fontSize: 13, margin: '8px 0 18px' }}>
                  Composez votre duo signature et profitez de nos prix ateliers (-15%).
                </p>
                <span className="primary-btn" style={{ background: '#222', color: '#fff', height: 42 }}>
                  Découvrir les duos
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. KARMA + BLOOM LIVE PRODUCT CATALOG (NEON POSTGRES + REALTIME) */}
      <section id="boutique" className="section-gap" style={{ paddingTop: 48 }}>
        <div className="container">
          <div className="section-title-box">
            <h2>Dernières Arrivées</h2>
            <p>
              Découvrez nos montres et souliers disponibles en séries choisies, avec aperçu rapide
              et sélection instantanée.
            </p>
          </div>

          <div className="catalog-controls">
            <div className="catalog-tabs">
              {[
                { id: 'all', label: `Tout (${products.length})` },
                { id: 'montres', label: 'Montres' },
                { id: 'chaussures', label: 'Chaussures' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`catalog-tab ${categoryFilter === t.id ? 'is-active' : ''}`}
                  onClick={() => setCategoryFilter(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="live-indicator">
              <span className="live-dot" />
              Stocks mis à jour en temps réel
            </div>
          </div>

          <div className="karma-product-grid">
            {paginatedProducts.map(renderProductCard)}
          </div>

          {/* Public Catalog Pagination */}
          {filteredProducts.length > 0 && (
            <div className="pagination-bar" aria-label="Pagination catalogue">
              <span className="pagination-info">
                Affichage {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredProducts.length)} sur {filteredProducts.length} pièces
              </span>
              <div className="pagination-controls">
                <button
                  type="button"
                  className="page-btn"
                  disabled={safePage <= 1}
                  onClick={() => setPage((n) => Math.max(1, n - 1))}
                >
                  Précédent
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
                  <button
                    key={num}
                    type="button"
                    className={`page-btn ${safePage === num ? 'is-active' : ''}`}
                    onClick={() => setPage(num)}
                  >
                    {num}
                  </button>
                ))}
                <button
                  type="button"
                  className="page-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((n) => Math.min(totalPages, n + 1))}
                >
                  Suivant
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 6. WATCH TEMPLATE SIGNATURE 3-COLUMN 3D FOCUS */}
      <section id="focus-3d" className="section-gap watch-focus-section">
        <div className="container">
          <div className="section-title-box">
            <h2>Rendu 3D Doux &amp; Organique</h2>
            <p>
              Faites pivoter nos silhouettes 3D en temps réel et basculez entre l’univers Horlogerie
              et Souliers.
            </p>
          </div>

          <div className="watch-focus-grid">
            <div>
              <div className="focus-card">
                <Clock size={24} color="#ff6c00" />
                <h5>Précision Silencieuse</h5>
                <p>Calibres automatiques réglés avec soin et verre saphir anti-reflet bombé.</p>
              </div>
              <div className="focus-card">
                <Feather size={24} color="#ff6c00" />
                <h5>Matières Organiques</h5>
                <p>Cuirs pleine fleur italiens et finitions satinées douces au toucher.</p>
              </div>
            </div>

            <div className="focus-3d-box">
              <OrganicSculpture3D mode={focus3DMode} scrollSpin />
              <div className="focus-toggle">
                <button
                  type="button"
                  className={focus3DMode === 'watch' ? 'is-active' : ''}
                  onClick={() => setFocus3DMode('watch')}
                >
                  <Watch size={12} style={{ marginRight: 5, verticalAlign: 'middle' }} />
                  Montre 3D
                </button>
                <button
                  type="button"
                  className={focus3DMode === 'shoe' ? 'is-active' : ''}
                  onClick={() => setFocus3DMode('shoe')}
                >
                  <Footprints size={12} style={{ marginRight: 5, verticalAlign: 'middle' }} />
                  Soulier 3D
                </button>
              </div>
            </div>

            <div>
              <div className="focus-card">
                <Footprints size={24} color="#ff6c00" />
                <h5>Semelle Anatomique</h5>
                <p>Amorti naturel sculpté qui accompagne chaque mouvement sans fatigue.</p>
              </div>
              <div className="focus-card">
                <Award size={24} color="#ff6c00" />
                <h5>Garantie Atelier 5 Ans</h5>
                <p>Entretien, polissage et ressemelage assurés directement par la maison.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. KARMA EXCLUSIVE HOT DEAL 50/50 SPLIT + LIVE COUNTDOWN */}
      <section id="offre-exclusive" className="exclusive-split">
        <div
          className="exclusive-left"
          style={
            siteCfg.dealBgImage
              ? {
                  backgroundImage: `linear-gradient(rgba(18, 20, 26, 0.72), rgba(18, 20, 26, 0.78)), url('${siteCfg.dealBgImage}')`,
                }
              : undefined
          }
        >
          <h2>{siteCfg.dealTitle || 'Offre Exclusive Duo — Bientôt Terminée !'}</h2>
          <p>{siteCfg.dealSubtitle || 'Profitez de tarifs atelier sur notre sélection Montres & Chaussures de la semaine.'}</p>
          <div className="countdown-box">
            <div className="countdown-cell">
              <strong>{String(countdown.days).padStart(2, '0')}</strong>
              <span>Jours</span>
            </div>
            <div className="countdown-cell">
              <strong>{String(countdown.hours).padStart(2, '0')}</strong>
              <span>Heures</span>
            </div>
            <div className="countdown-cell">
              <strong>{String(countdown.mins).padStart(2, '0')}</strong>
              <span>Mins</span>
            </div>
            <div className="countdown-cell">
              <strong>{String(countdown.secs).padStart(2, '0')}</strong>
              <span>Secs</span>
            </div>
          </div>
          <a href="#boutique" className="primary-btn">
            Profiter de l’offre
          </a>
        </div>

        <div className="exclusive-right">
          {featuredDeal && (
            <>
              <img
                src={featuredDeal.image_url}
                alt={featuredDeal.name}
                className="exclusive-featured-img"
                style={{ borderRadius: 16 }}
              />
              <div className="product-price-row" style={{ justifyContent: 'center' }}>
                <span className="product-price-now" style={{ fontSize: 22 }}>
                  {formatFCFA(featuredDeal.price)}
                </span>
                {featuredDeal.old_price && (
                  <span className="product-price-old" style={{ fontSize: 16 }}>
                    {formatFCFA(featuredDeal.old_price)}
                  </span>
                )}
              </div>
              <h4 style={{ fontSize: 20, marginBottom: 14, textTransform: 'uppercase' }}>
                {featuredDeal.name}
              </h4>
              {featuredDeal.category === 'chaussures' && (
                <div className="card-sizes-row" style={{ justifyContent: 'center', marginBottom: 18 }}>
                  {getShoeSizes(featuredDeal).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className={`card-size-pill ${getChosenSize(featuredDeal) === sz ? 'is-selected' : ''}`}
                      onClick={() => setCardSizes((prev) => ({ ...prev, [featuredDeal.id]: sz }))}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                className="karma-add-bag"
                onClick={() =>
                  addToCart(
                    featuredDeal,
                    featuredDeal.category === 'chaussures'
                      ? `Pointure ${getChosenSize(featuredDeal)}`
                      : ''
                  )
                }
              >
                <span className="karma-add-bag-circle">
                  <ShoppingBag size={18} />
                </span>
                Ajouter au panier
              </button>
            </>
          )}
        </div>
      </section>

      {/* 8. KARMA DEALS OF THE WEEK */}
      <section className="section-gap">
        <div className="container">
          <div className="section-title-box">
            <h2>Offres de la Semaine</h2>
            <p>Sélection rapide de nos meilleures pièces horlogères et souliers disponibles immédiatement.</p>
          </div>

          <div className="deals-layout">
            <div className="deals-mini-grid">
              {dealProducts.slice(0, 6).map((p) => (
                <div
                  key={p.id}
                  className="deal-mini-card"
                  onClick={() => {
                    setQuickView(p);
                    setSelectedSize(p.specs?.sizes?.[2] || '42');
                  }}
                >
                  <img src={p.image_url} alt={p.name} />
                  <div>
                    <h6>{p.name}</h6>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                      <strong style={{ color: 'var(--karma-ink)' }}>{formatFCFA(p.price)}</strong>
                      {p.old_price && (
                        <span style={{ fontSize: 12, color: '#bbb', textDecoration: 'line-through' }}>
                          {formatFCFA(p.old_price)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="deal-banner-promo">
              <span style={{ fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase' }}>
                Édition Limitée
              </span>
              <h4>{siteCfg.duoBannerTitle || 'Pack Duo Luxy'}</h4>
              <p style={{ color: 'rgba(255,255,255,0.9)', fontSize: 13 }}>
                {siteCfg.duoBannerText || '1 Montre + 1 Paire de Souliers = -15% + Livraison Express & Écrin offerts.'}
              </p>
              <button
                type="button"
                className="primary-btn"
                style={{ background: '#222', height: 42 }}
                onClick={() => onNavigate('/packs-duo')}
              >
                Voir les duos
              </button>
            </div>
          </div>
        </div>
      </section>
      </>
      )}

      {/* 9. KARMA DARK FOOTER */}
      <footer className="karma-footer">
        <div className="container">
          <div className="karma-footer-grid">
            <div>
              <h6>À propos de LUXY</h6>
              <p>
                Maison indépendante dédiée aux montres de caractère et aux souliers organiques,
                conçus avec exigence pour traverser les saisons.
              </p>
            </div>

            <div>
              <h6>Newsletter</h6>
              <p>Restez informé de nos nouvelles arrivées Montres &amp; Chaussures.</p>
              <form className="footer-nl-form" onSubmit={handleNewsletter}>
                <input
                  type="email"
                  required
                  placeholder="Votre adresse email"
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                />
                <button type="submit" aria-label="S'inscrire">
                  <ArrowRight size={16} />
                </button>
              </form>
              {newsletterDone && (
                <p style={{ color: '#ffba00', fontSize: 12, marginTop: 8 }}>
                  Merci ! Vous êtes bien inscrit à nos avant-premières.
                </p>
              )}
            </div>

            <div>
              <h6>Catégories</h6>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <a href="#boutique" onClick={() => setCategoryFilter('montres')}>Montres Automatiques</a>
                <a href="#boutique" onClick={() => setCategoryFilter('chaussures')}>Sneakers &amp; Souliers</a>
                <a href="#focus-3d">Atelier 3D</a>
                <a href="#offre-exclusive">Offres de la semaine</a>
              </div>
            </div>

            <div>
              <h6>Contact WhatsApp</h6>
              <p style={{ marginBottom: 12 }}>Besoin d’un conseil sur une montre ou une pointure ?</p>
              <a
                href={`https://wa.me/${WHATSAPP_NUMBER}`}
                target="_blank"
                rel="noreferrer"
                className="primary-btn"
                style={{ height: 38, padding: '0 18px', fontSize: 11, background: '#25D366' }}
              >
                +228 92 02 67 92
              </a>
            </div>
          </div>

          <div className="footer-bottom">
            © {new Date().getFullYear()} LUXY — Montres &amp; Chaussures · Tous droits réservés.
          </div>
        </div>
      </footer>

      {/* QUICK VIEW MODAL (Dynamic Per-Color Photo + Size & Color Selection) */}
      {quickView && (() => {
        const qvColors = getProductColors(quickView);
        const qvActiveColor =
          qvColors.find((c) => c.name === selectedColor) || qvColors[0];
        const qvImage = getProductImageForColor(quickView, qvActiveColor);
        return (
        <>
          <div className="backdrop" onClick={() => setQuickView(null)} />
          <div className="modal-box">
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
              <button type="button" onClick={() => setQuickView(null)} aria-label="Fermer">
                <X size={20} />
              </button>
            </div>
            <div className="quickview-grid">
              <img
                src={qvImage}
                alt={quickView.name}
                style={{
                  width: '100%',
                  maxHeight: 320,
                  aspectRatio: '1/1',
                  objectFit: (qvImage || '').endsWith('.png') ? 'contain' : 'cover',
                  borderRadius: 12,
                  background: '#828bb2',
                }}
              />
              <div>
                <span className="hero-tag" style={{ marginBottom: 10 }}>
                  {quickView.category === 'montres' ? 'Horlogerie' : 'Souliers'}
                </span>
                <h3 style={{ fontSize: 26, marginBottom: 10 }}>{quickView.name}</h3>
                <div className="product-price-row">
                  <span className="product-price-now" style={{ fontSize: 22 }}>
                    {formatFCFA(quickView.price)}
                  </span>
                  {quickView.old_price && (
                    <span className="product-price-old">{formatFCFA(quickView.old_price)}</span>
                  )}
                </div>
                <p style={{ marginBottom: 18 }}>{quickView.description}</p>

                {quickView.category === 'chaussures' ? (
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>Choisir la pointure :</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {(quickView.specs?.sizes || ['39', '40', '41', '42', '43', '44']).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          className={`size-chip ${selectedSize === sz ? 'is-selected' : ''}`}
                          onClick={() => setSelectedSize(sz)}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div style={{ marginBottom: 20, fontSize: 13, background: '#f9f9ff', padding: 12, borderRadius: 8 }}>
                    <div><strong>Diamètre :</strong> {quickView.specs?.diameter || '40 mm'}</div>
                    <div><strong>Mouvement :</strong> {quickView.specs?.movement || 'Automatique'}</div>
                    <div><strong>Étanchéité :</strong> {quickView.specs?.waterResistance || '5 ATM'}</div>
                    <div><strong>Bracelet :</strong> {quickView.specs?.strap || 'Cuir'}</div>
                  </div>
                )}

                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                    Couleur : <span style={{ color: 'var(--karma-orange)' }}>{qvActiveColor?.name}</span>
                  </div>
                  <div className="card-colors-row" style={{ marginTop: 0 }}>
                    {qvColors.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.name}
                        className={`color-swatch-btn ${qvActiveColor?.hex === c.hex ? 'is-selected' : ''}`}
                        style={{ backgroundColor: c.hex, width: 28, height: 28 }}
                        onClick={() => {
                          setSelectedColor(c.name);
                          setCardColors((prev) => ({ ...prev, [quickView.id]: c }));
                        }}
                      />
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className="primary-btn"
                  style={{ width: '100%' }}
                  onClick={() => {
                    addToCart(
                      quickView,
                      formatVariantLabel(quickView, selectedSize, qvActiveColor?.name),
                      qvActiveColor
                    );
                    setQuickView(null);
                  }}
                >
                  <ShoppingBag size={16} /> Ajouter au panier
                </button>
              </div>
            </div>
          </div>
        </>
        );
      })()}

      {/* CENTERED CART MODAL (Matching Reference Screenshot 1) */}
      <AnimatePresence>
        {cartOpen && (
          <>
            <motion.div
              className="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCartOpen(false)}
            />
            <motion.div
              className="cart-modal"
              role="dialog"
              aria-label="Panier"
              initial={{ opacity: 0, scale: 0.95, x: '-50%', y: '-48%' }}
              animate={{ opacity: 1, scale: 1, x: '-50%', y: '-50%' }}
              exit={{ opacity: 0, scale: 0.96, x: '-50%', y: '-48%' }}
              transition={{ duration: 0.25 }}
            >
              <div className="cart-modal-head">
                <h3>Panier ({cartCount})</h3>
                <button type="button" onClick={() => setCartOpen(false)} aria-label="Fermer le panier">
                  <X size={20} color="#666" />
                </button>
              </div>

              <div className="cart-modal-body">
                {cart.length === 0 ? (
                  <p style={{ padding: '32px 0', textAlign: 'center', color: '#888' }}>
                    Votre panier est vide. Ajoutez une montre ou une paire de chaussures !
                  </p>
                ) : (
                  cart.map((item) => (
                    <div key={item.key} className="cart-modal-row">
                      <img src={item.image_url} alt={item.name} className="cart-modal-thumb" />
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--karma-ink)', fontSize: 15 }}>
                          {item.name}
                        </div>
                        <div style={{ fontSize: 12, color: '#666', marginTop: 3, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {item.color_hex && (
                            <span
                              style={{
                                width: 12,
                                height: 12,
                                borderRadius: 3,
                                background: item.color_hex,
                                border: '1px solid rgba(0,0,0,0.22)',
                                display: 'inline-block',
                              }}
                              title={item.color_name}
                            />
                          )}
                          <span>{item.variant}</span>
                        </div>
                        <div className="cart-qty-box">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.key, -1)}
                            aria-label="Diminuer quantité"
                          >
                            <Minus size={13} />
                          </button>
                          <span>{item.qty}</span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.key, 1)}
                            aria-label="Augmenter quantité"
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>
                      <div className="cart-modal-right">
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.key)}
                          aria-label="Supprimer article"
                          style={{ color: '#444' }}
                        >
                          <X size={16} />
                        </button>
                        <strong style={{ fontSize: 15, color: 'var(--karma-ink)' }}>
                          {formatFCFA(item.price * item.qty)}
                        </strong>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="cart-modal-subtotal">
                <span>Sous-total :</span>
                <strong>{formatFCFA(cartTotal)}</strong>
              </div>

              <div className="cart-modal-foot">
                <button
                  type="button"
                  className="cart-btn-view hvr-sweep"
                  onClick={() => setCartOpen(false)}
                >
                  Continuer mes achats
                </button>
                <button
                  type="button"
                  className="cart-btn-checkout hvr-sweep"
                  disabled={cart.length === 0}
                  onClick={() => {
                    setCartOpen(false);
                    setOrderResult(null);
                    setCheckoutOpen(true);
                  }}
                >
                  Commander
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* COMPARE MODAL (Triggered by Karma 3rd circular icon) */}
      {compareOpen && compareIds.length > 0 && (
        <>
          <div className="backdrop" onClick={() => setCompareOpen(false)} />
          <div className="modal-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <h3 style={{ fontSize: 20 }}>Comparateur ({compareIds.length})</h3>
              <button type="button" onClick={() => setCompareOpen(false)}>
                <X size={20} />
              </button>
            </div>
            <div className="compare-grid">
              {compareIds.map((cid) => {
                const cp = products.find((x) => x.id === cid);
                if (!cp) return null;
                return (
                  <div key={cp.id} style={{ border: '1px solid #eee', borderRadius: 10, padding: 14 }}>
                    <img
                      src={cp.image_url}
                      alt={cp.name}
                      style={{ width: '100%', aspectRatio: '1/1', objectFit: 'cover', borderRadius: 8, marginBottom: 10 }}
                    />
                    <h6 style={{ fontSize: 14, marginBottom: 4 }}>{cp.name}</h6>
                    <div style={{ fontWeight: 600, color: 'var(--karma-orange)', marginBottom: 8 }}>
                      {formatFCFA(cp.price)}
                    </div>
                    <p style={{ fontSize: 12, marginBottom: 10 }}>{cp.description}</p>
                    {cp.category === 'chaussures' && (
                      <div className="card-sizes-row" style={{ marginBottom: 12 }}>
                        {getShoeSizes(cp).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            className={`card-size-pill ${getChosenSize(cp) === sz ? 'is-selected' : ''}`}
                            onClick={() => setCardSizes((prev) => ({ ...prev, [cp.id]: sz }))}
                          >
                            {sz}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      className="primary-btn"
                      style={{ width: '100%', height: 36, fontSize: 11 }}
                      onClick={() => {
                        setCompareOpen(false);
                        addToCart(
                          cp,
                          cp.category === 'chaussures' ? `Pointure ${getChosenSize(cp)}` : ''
                        );
                      }}
                    >
                      Ajouter au panier
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* REAL CHECKOUT + WHATSAPP CONFIRMATION MODAL */}
      {checkoutOpen && (
        <>
          <div className="backdrop" onClick={() => setCheckoutOpen(false)} />
          <div className="modal-box" style={{ width: 'min(560px, 94vw)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ fontSize: 21 }}>Commander via WhatsApp</h3>
              <button type="button" onClick={() => setCheckoutOpen(false)}>
                <X size={20} />
              </button>
            </div>

            {orderResult ? (
              <div style={{ textAlign: 'center', padding: '14px 0' }}>
                <CheckCircle2 size={46} color="#16a34a" style={{ margin: '0 auto 10px' }} />
                <h4 style={{ fontSize: 20, marginBottom: 6 }}>Commande enregistrée !</h4>
                <p style={{ marginBottom: 16, fontSize: 13 }}>
                  Référence : <strong>{orderResult.order_number}</strong>. Envoyez maintenant le
                  message pré-rempli sur WhatsApp pour finaliser avec notre équipe.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="primary-btn"
                    style={{ background: '#25D366', boxShadow: '0 10px 24px rgba(37,211,102,0.35)' }}
                  >
                    <MessageCircle size={18} /> Envoyer sur WhatsApp (+228 92 02 67 92)
                  </a>
                  <button type="button" className="outline-btn" onClick={() => setCheckoutOpen(false)}>
                    Retour à la boutique
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCheckout} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* Cart summary preview with thumbnails */}
                <div
                  style={{
                    background: '#f9f9ff',
                    borderRadius: 8,
                    padding: 12,
                    maxHeight: 150,
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {cart.map((item) => (
                    <div key={item.key} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
                      <img src={item.image_url} alt={item.name} style={{ width: 38, height: 38, borderRadius: 6, objectFit: 'cover' }} />
                      <div style={{ flex: 1 }}>
                        <strong style={{ color: '#222' }}>{item.name}</strong> ({item.variant}) × {item.qty}
                      </div>
                      <strong>{formatFCFA(item.price * item.qty)}</strong>
                    </div>
                  ))}
                </div>

                <input
                  required
                  className="admin-input"
                  placeholder="Votre nom complet *"
                  value={orderForm.customer_name}
                  onChange={(e) => setOrderForm((f) => ({ ...f, customer_name: e.target.value }))}
                />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <input
                    required
                    className="admin-input"
                    placeholder="Téléphone WhatsApp *"
                    value={orderForm.customer_phone}
                    onChange={(e) => setOrderForm((f) => ({ ...f, customer_phone: e.target.value }))}
                  />
                  <input
                    type="email"
                    className="admin-input"
                    placeholder="Email (optionnel)"
                    value={orderForm.customer_email}
                    onChange={(e) => setOrderForm((f) => ({ ...f, customer_email: e.target.value }))}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 10 }}>
                  <input
                    required
                    className="admin-input"
                    placeholder="Quartier / Adresse de livraison *"
                    value={orderForm.shipping_address}
                    onChange={(e) => setOrderForm((f) => ({ ...f, shipping_address: e.target.value }))}
                  />
                  <input
                    required
                    className="admin-input"
                    placeholder="Ville *"
                    value={orderForm.city}
                    onChange={(e) => setOrderForm((f) => ({ ...f, city: e.target.value }))}
                  />
                </div>
                <textarea
                  rows={2}
                  className="admin-textarea"
                  placeholder="Message pour le vendeur (ex. heure de livraison, couleur souhaitée...)"
                  value={orderForm.customer_note}
                  onChange={(e) => setOrderForm((f) => ({ ...f, customer_note: e.target.value }))}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontWeight: 600 }}>
                  <span>Total à confirmer sur WhatsApp</span>
                  <span>{formatFCFA(cartTotal)}</span>
                </div>
                <button
                  type="submit"
                  className="primary-btn"
                  disabled={orderSubmitting}
                  style={{ background: '#25D366', boxShadow: '0 10px 24px rgba(37,211,102,0.35)' }}
                >
                  <MessageCircle size={17} />
                  {orderSubmitting ? 'Préparation…' : 'Valider & Envoyer sur WhatsApp'}
                </button>
              </form>
            )}
          </div>
        </>
      )}

      {/* OPTIONAL CUSTOMER ACCOUNT & ORDER HISTORY MODAL (GUEST localStorage + NEON AUTH) */}
      {accountOpen && (
        <>
          <div className="backdrop" onClick={() => setAccountOpen(false)} />
          <div className="modal-box" style={{ width: 'min(580px, 94vw)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ fontSize: 21 }}>
                {customerSession?.user ? 'Mon Compte LUXY' : 'Mon Espace & Historique'}
              </h3>
              <button type="button" onClick={() => setAccountOpen(false)}>
                <X size={20} />
              </button>
            </div>

            {customerSession?.user ? (
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 14px',
                    borderRadius: 8,
                    background: '#f4f9f4',
                    border: '1px solid #d7ebd7',
                    marginBottom: 18,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, color: '#166534', fontSize: 13 }}>
                      Compte connecté · Historique synchronisé
                    </div>
                    <div style={{ fontSize: 12, color: '#555' }}>{customerSession.user.email}</div>
                  </div>
                  <button type="button" className="outline-btn" style={{ height: 32, padding: '0 12px' }} onClick={handleCustomerSignOut}>
                    <LogOut size={13} /> Déconnexion
                  </button>
                </div>

                <h5 style={{ fontSize: 15, marginBottom: 10 }}>Mes commandes ({accountOrders.length})</h5>
                {accountOrders.length === 0 ? (
                  <p style={{ fontSize: 13, color: '#888' }}>Aucune commande enregistrée sur ce compte.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 260, overflowY: 'auto' }}>
                    {accountOrders.map((o) => (
                      <div key={o.id} style={{ padding: 12, borderRadius: 8, border: '1px solid #eee', fontSize: 13 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                          <strong>{o.order_number}</strong>
                          <span style={{ color: 'var(--karma-orange)', fontWeight: 600 }}>
                            {formatFCFA(o.total_amount)} · {o.status}
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: '#888' }}>
                          {new Date(o.created_at).toLocaleString('fr-FR')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div style={{ padding: 12, borderRadius: 8, background: '#fff8eb', border: '1px solid #fde6b8', fontSize: 12, color: '#7c4a00' }}>
                  <strong>Navigation sans compte</strong> : votre panier ({cartCount}), vos favoris ({wishlist.length}) et vos commandes récentes ({guestOrders.length}) sont conservés sur cet appareil. Créez un compte gratuit ci-dessous pour tout retrouver sur tous vos appareils.
                </div>

                {guestOrders.length > 0 && (
                  <div>
                    <h5 style={{ fontSize: 14, marginBottom: 8 }}>Vos commandes sur cet appareil ({guestOrders.length})</h5>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 150, overflowY: 'auto' }}>
                      {guestOrders.map((o) => (
                        <div key={o.order_number} style={{ padding: 10, borderRadius: 8, border: '1px solid #eee', fontSize: 12, display: 'flex', justifyContent: 'space-between' }}>
                          <span><strong>{o.order_number}</strong> · {new Date(o.created_at).toLocaleDateString('fr-FR')}</span>
                          <strong>{formatFCFA(o.total_amount)}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <form onSubmit={handleCustomerAuth} style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid #eee', paddingTop: 16 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>
                    {accMode === 'signin' ? 'Connexion client (optionnelle)' : 'Créer un compte client gratuit'}
                  </div>
                  {accMode === 'signup' && (
                    <input
                      className="admin-input"
                      placeholder="Votre nom"
                      value={accName}
                      onChange={(e) => setAccName(e.target.value)}
                      required
                    />
                  )}
                  <input
                    type="email"
                    className="admin-input"
                    placeholder="Email"
                    value={accEmail}
                    onChange={(e) => setAccEmail(e.target.value)}
                    required
                  />
                  <input
                    type="password"
                    className="admin-input"
                    placeholder="Mot de passe (8 car. min)"
                    minLength={8}
                    value={accPassword}
                    onChange={(e) => setAccPassword(e.target.value)}
                    required
                  />
                  {accMode === 'signup' && (
                    <input
                      type="password"
                      className="admin-input"
                      placeholder="Confirmer le mot de passe"
                      minLength={8}
                      value={accConfirmPassword}
                      onChange={(e) => setAccConfirmPassword(e.target.value)}
                      required
                    />
                  )}
                  {accError && <p style={{ fontSize: 12, color: '#e55353' }}>{accError}</p>}
                  <button type="submit" className="primary-btn" style={{ height: 42 }}>
                    {accMode === 'signin' ? 'Se connecter' : 'Créer mon compte client'}
                  </button>
                  <button
                    type="button"
                    style={{ fontSize: 12, color: 'var(--karma-orange)', marginTop: 4 }}
                    onClick={() => {
                      setAccMode(accMode === 'signin' ? 'signup' : 'signin');
                      setAccConfirmPassword('');
                      setAccError('');
                    }}
                  >
                    {accMode === 'signin' ? 'Pas encore de compte ? S’inscrire' : 'Déjà inscrit ? Se connecter'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname || '/');

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (nextPath) => {
    window.history.pushState({}, '', nextPath);
    setPathname(nextPath);
    window.scrollTo(0, 0);
  };

  const isAdminRoute = pathname.startsWith(ADMIN_PATH);

  const content = isAdminRoute ? (
    <AdminPanel onBackToStore={() => navigate('/')} />
  ) : (
    <Storefront activePath={pathname} onNavigate={navigate} />
  );

  if (realtimeClient) {
    return <RealtimeProvider client={realtimeClient}>{content}</RealtimeProvider>;
  }
  return content;
}
