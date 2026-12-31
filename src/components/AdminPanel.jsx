import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Footprints,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Pencil,
  Plus,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Users,
  Watch,
  X,
} from 'lucide-react';
import { authClient, getAuthHeaders } from '../lib/neonClient';
import { formatFCFA } from '../lib/formatPrice';
import { DEFAULT_SHOE_COLORS, DEFAULT_WATCH_COLORS, PRESET_COLORS } from '../lib/colors';

const ALL_SIZES = ['38', '39', '40', '41', '42', '43', '44', '45', '46'];

const ORDER_STATUSES = [
  { value: 'en_attente', label: 'En attente' },
  { value: 'confirmee', label: 'Confirmée' },
  { value: 'expediee', label: 'Expédiée' },
  { value: 'livree', label: 'Livrée' },
  { value: 'annulee', label: 'Annulée' },
];

const EMPTY_FORM = {
  id: null,
  name: '',
  category: 'montres',
  tag: 'Nouveauté',
  price: '',
  old_price: '',
  description: '',
  image_url: '/images/watch-ivory.jpg',
  stock: 10,
  featured: true,
  is_deal: false,
  published: true,
  diameter: '40 mm',
  movement: 'Automatique Suisse',
  waterResistance: '5 ATM (50m)',
  strap: 'Cuir pleine fleur',
  sizes: ['40', '41', '42', '43', '44'],
  material: 'Daim & cuir italien',
  sole: 'Caoutchouc organique',
  colors: DEFAULT_WATCH_COLORS,
};

export default function AdminPanel({ onBackToStore }) {
  const [session, setSession] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [authError, setAuthError] = useState('');

  // CoreUI layout state
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState('light');
  const [tab, setTab] = useState('dashboard');
  const [searchQuery, setSearchQuery] = useState('');

  // Pagination state
  const [prodPage, setProdPage] = useState(1);
  const [orderPage, setOrderPage] = useState(1);
  const PAGE_SIZE = 5;

  // Data state
  const [products, setProducts] = useState([]);
  const [duoPacks, setDuoPacks] = useState([]);
  const [orders, setOrders] = useState([]);
  const [overview, setOverview] = useState(null);
  const [health, setHealth] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);

  // Duo Pack modal state
  const [duoModalOpen, setDuoModalOpen] = useState(false);
  const [duoForm, setDuoForm] = useState({
    id: null,
    title: '',
    badge: 'Offre Duo -15%',
    watch_id: '',
    shoe_id: '',
    discount_percent: 15,
    custom_price: '',
    description: '',
    published: true,
  });

  // Site CMS settings state
  const [siteForm, setSiteForm] = useState({
    heroTag: 'Collection Signature LUXY',
    heroTitle: 'Nouvelle Collection Montres & Souliers!',
    heroDesc: '',
    heroBgImage: '/images/karma-banner-bg.jpg',
    heroShoeImage: '/images/karma-shoe-hero.png',
    heroWatchImage: '/images/watch-cutout.png',
    dealTitle: 'Offre Exclusive Duo — Jusqu’à -25% !',
    dealSubtitle: '',
    dealBgImage: '/images/shoe-espresso.jpg',
    dealEndsAt: '',
    duoBannerTitle: 'Pack Duo Luxy',
    duoBannerText: '',
    whatsappNumber: '22892026792',
  });
  const [savingSite, setSavingSite] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [toast, setToast] = useState('');

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const verifyAdminAccess = async (activeSession) => {
    if (!activeSession?.user) {
      setIsAdmin(false);
      return false;
    }
    const headers = await getAuthHeaders();
    const meRes = await fetch('/api/auth/me', { headers });
    if (meRes.ok) {
      const me = await meRes.json();
      if (me.isAdmin) {
        setIsAdmin(true);
        setHasAdmin(true);
        return true;
      }
    }
    // Check if first-admin bootstrap is still open
    const bootRes = await fetch('/api/admin/bootstrap-status');
    const boot = bootRes.ok ? await bootRes.json() : { hasAdmin: true };
    setHasAdmin(Boolean(boot.hasAdmin));
    if (!boot.hasAdmin) {
      const claimRes = await fetch('/api/admin/claim-first-admin', { method: 'POST', headers });
      if (claimRes.ok) {
        setIsAdmin(true);
        setHasAdmin(true);
        return true;
      }
    }
    setIsAdmin(false);
    return false;
  };

  useEffect(() => {
    let active = true;
    async function loadSession() {
      try {
        const bootRes = await fetch('/api/admin/bootstrap-status');
        if (bootRes.ok) {
          const boot = await bootRes.json();
          if (active) setHasAdmin(Boolean(boot.hasAdmin));
        }
      } catch {
        // ignore
      }
      if (!authClient) {
        if (active) setAuthLoading(false);
        return;
      }
      try {
        const res = await authClient.getSession();
        if (active && res?.data?.user) {
          setSession(res.data);
          await verifyAdminAccess(res.data);
        }
      } catch {
        // Not signed in
      } finally {
        if (active) setAuthLoading(false);
      }
    }
    loadSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    fetch('/api/health').then((r) => r.json()).then(setHealth).catch(() => {});
    fetch('/api/ai/status').then((r) => r.json()).then(setAiStatus).catch(() => {});
  }, []);

  const fetchAdminData = async () => {
    const headers = await getAuthHeaders();
    const [pRes, dRes, oRes, ovRes, metaRes] = await Promise.all([
      fetch('/api/products?all=1', { headers }),
      fetch('/api/duo-packs?all=1', { headers }),
      fetch('/api/orders', { headers }),
      fetch('/api/admin/overview', { headers }),
      fetch('/api/storefront-meta'),
    ]);
    if (pRes.ok) setProducts(await pRes.json());
    if (dRes.ok) setDuoPacks(await dRes.json());
    if (oRes.ok) setOrders(await oRes.json());
    if (ovRes.ok) setOverview(await ovRes.json());
    if (metaRes.ok) {
      const m = await metaRes.json();
      if (m.settings?.site) {
        setSiteForm((prev) => ({ ...prev, ...m.settings.site }));
      }
    }
  };

  useEffect(() => {
    if (session?.user && isAdmin) fetchAdminData();
  }, [session, isAdmin]);

  // Lock background scroll when product modal, duo modal or mobile sidebar is open
  useEffect(() => {
    document.body.style.overflow = modalOpen || duoModalOpen || mobileMenuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [modalOpen, duoModalOpen, mobileMenuOpen]);

  const handleToggleSidebar = () => {
    if (window.innerWidth <= 768) {
      setMobileMenuOpen((v) => !v);
    } else {
      setCollapsed((c) => !c);
    }
  };

  const selectTab = (next) => {
    setTab(next);
    setMobileMenuOpen(false);
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.tag || '').toLowerCase().includes(q)
    );
  }, [products, searchQuery]);

  const prodTotalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safeProdPage = Math.min(prodPage, prodTotalPages);
  const pagedProducts = filteredProducts.slice(
    (safeProdPage - 1) * PAGE_SIZE,
    safeProdPage * PAGE_SIZE
  );

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.order_number.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.customer_email.toLowerCase().includes(q)
    );
  }, [orders, searchQuery]);

  const orderTotalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const safeOrderPage = Math.min(orderPage, orderTotalPages);
  const pagedOrders = filteredOrders.slice(
    (safeOrderPage - 1) * PAGE_SIZE,
    safeOrderPage * PAGE_SIZE
  );

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (!authClient) {
      setAuthError('Service de connexion temporairement indisponible.');
      return;
    }
    try {
      if (authMode === 'signup') {
        if (password !== confirmPassword) {
          setAuthError('Les deux mots de passe ne correspondent pas.');
          return;
        }
        const res = await authClient.signUp.email({
          email,
          password,
          name: fullName || email.split('@')[0],
        });
        if (res.error) throw new Error(res.error.message || 'Erreur inscription');
      } else {
        const res = await authClient.signIn.email({ email, password });
        if (res.error) throw new Error(res.error.message || 'Identifiants invalides');
      }
      const next = await authClient.getSession();
      if (next?.data?.user) {
        setSession(next.data);
        const ok = await verifyAdminAccess(next.data);
        if (!ok) {
          setAuthError('Accès refusé : un administrateur existe déjà. Ce compte est un compte client.');
        }
      } else {
        setAuthError('Compte créé — vérifiez votre email ou connectez-vous.');
      }
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const handleSignOut = async () => {
    if (authClient) await authClient.signOut();
    setSession(null);
  };

  const openCreateModal = (defaultCat = 'montres') => {
    setAiNotice('');
    setUploadError('');
    setForm({
      ...EMPTY_FORM,
      category: defaultCat,
      image_url: defaultCat === 'chaussures' ? '/images/shoe-sand.jpg' : '/images/watch-ivory.jpg',
      colors: defaultCat === 'chaussures' ? DEFAULT_SHOE_COLORS : DEFAULT_WATCH_COLORS,
    });
    setModalOpen(true);
  };

  const openEditModal = (p) => {
    setAiNotice('');
    setUploadError('');
    const specs = p.specs || {};
    setForm({
      id: p.id,
      name: p.name,
      category: p.category,
      tag: p.tag || '',
      price: String(p.price),
      old_price: p.old_price ? String(p.old_price) : '',
      description: p.description || '',
      image_url: p.image_url,
      stock: p.stock ?? 10,
      featured: Boolean(p.featured),
      is_deal: Boolean(p.is_deal),
      published: p.published !== false,
      diameter: specs.diameter || '40 mm',
      movement: specs.movement || 'Automatique Suisse',
      waterResistance: specs.waterResistance || '5 ATM',
      strap: specs.strap || 'Cuir pleine fleur',
      sizes: Array.isArray(specs.sizes) ? specs.sizes : ['40', '41', '42', '43', '44'],
      material: specs.material || 'Daim italien',
      sole: specs.sole || 'Caoutchouc organique',
      colors:
        Array.isArray(specs.colors) && specs.colors.length > 0
          ? specs.colors
          : p.category === 'chaussures'
          ? DEFAULT_SHOE_COLORS
          : DEFAULT_WATCH_COLORS,
    });
    setModalOpen(true);
  };

  const uploadImageToField = async (file, onUrl, inputEl = null) => {
    if (!file) return;
    setUploadError('');
    setUploading(true);

    // 1. Immediate local preview so the user sees the selected photo right away
    const localPreview = URL.createObjectURL(file);
    onUrl(localPreview);

    try {
      const authHeaders = await getAuthHeaders();
      // 2. Request a signed Cloudinary upload token (bypasses serverless payload size limits)
      const sigRes = await fetch('/api/upload/signature', {
        method: 'POST',
        headers: authHeaders,
      });

      if (sigRes.ok) {
        const sig = await sigRes.json();
        if (sig.configured) {
          const fd = new FormData();
          fd.append('file', file);
          fd.append('api_key', sig.apiKey);
          fd.append('timestamp', String(sig.timestamp));
          fd.append('folder', sig.folder);
          fd.append('signature', sig.signature);

          const cloudRes = await fetch(
            `https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`,
            { method: 'POST', body: fd }
          );
          const cloudData = await cloudRes.json();
          if (!cloudRes.ok || !cloudData.secure_url) {
            throw new Error(cloudData.error?.message || 'Échec de l’envoi de l’image');
          }
          const optimizedUrl = cloudData.secure_url.replace(
            '/image/upload/',
            '/image/upload/f_auto,q_auto/'
          );
          onUrl(optimizedUrl);
          URL.revokeObjectURL(localPreview);
          notify('Image importée avec succès');
          return;
        }
      }

      // 3. Fallback: upload to /api/upload
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ dataUrl }),
      });
      const text = await res.text();
      let data = {};
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error('Fichier trop volumineux — vérifiez la configuration média.');
      }
      if (!res.ok) throw new Error(data.error || 'Import échoué');
      onUrl(data.url);
      URL.revokeObjectURL(localPreview);
      notify('Image importée avec succès');
    } catch (err) {
      setUploadError(err.message || 'Erreur lors de l’import de l’image.');
      notify(`Erreur upload : ${err.message}`);
    } finally {
      setUploading(false);
      if (inputEl) inputEl.value = '';
    }
  };

  const handleImageFile = async (e) => {
    await uploadImageToField(
      e.target.files?.[0],
      (url) => setForm((f) => ({ ...f, image_url: url })),
      e.target
    );
  };

  const openCreateDuo = () => {
    const firstWatch = products.find((p) => p.category === 'montres');
    const firstShoe = products.find((p) => p.category === 'chaussures');
    setDuoForm({
      id: null,
      title: '',
      badge: 'Offre Duo -15%',
      watch_id: firstWatch ? String(firstWatch.id) : '',
      shoe_id: firstShoe ? String(firstShoe.id) : '',
      discount_percent: 15,
      custom_price: '',
      description: 'Ensemble harmonieux montre + paire de souliers livré dans un écrin offert.',
      published: true,
    });
    setDuoModalOpen(true);
  };

  const openEditDuo = (dp) => {
    setDuoForm({
      id: dp.id,
      title: dp.title,
      badge: dp.badge || 'Offre Duo -15%',
      watch_id: String(dp.watch_id),
      shoe_id: String(dp.shoe_id),
      discount_percent: dp.discount_percent ?? 15,
      custom_price: dp.custom_price ? String(dp.custom_price) : '',
      description: dp.description || '',
      published: dp.published !== false,
    });
    setDuoModalOpen(true);
  };

  const handleSaveDuo = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAuthHeaders()) };
      const url = duoForm.id ? `/api/duo-packs/${duoForm.id}` : '/api/duo-packs';
      const method = duoForm.id ? 'PUT' : 'POST';
      const res = await fetch(url, { method, headers, body: JSON.stringify(duoForm) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erreur Pack Duo');
      setDuoModalOpen(false);
      notify(duoForm.id ? 'Pack Duo mis à jour' : 'Nouveau Pack Duo publié');
      await fetchAdminData();
    } catch (err) {
      notify(`Erreur : ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDuo = async (id) => {
    if (!window.confirm('Supprimer ce Pack Duo ?')) return;
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/duo-packs/${id}`, { method: 'DELETE', headers });
    if (res.ok) {
      notify('Pack Duo supprimé');
      fetchAdminData();
    }
  };

  const handleSaveSiteSettings = async (e) => {
    e.preventDefault();
    setSavingSite(true);
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAuthHeaders()) };
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers,
        body: JSON.stringify(siteForm),
      });
      if (!res.ok) throw new Error('Erreur sauvegarde réglages');
      notify('Réglages du site et promotions enregistrés et publiés !');
    } catch (err) {
      notify(`Erreur : ${err.message}`);
    } finally {
      setSavingSite(false);
    }
  };

  const handleGenerateAI = async () => {
    if (!form.name.trim()) {
      notify('Indique d’abord le nom du produit.');
      return;
    }
    setAiLoading(true);
    setAiNotice('');
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAuthHeaders()) };
      const res = await fetch('/api/ai/generate-copy', {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: form.name, category: form.category }),
      });
      const data = await res.json();
      if (data.description) setForm((f) => ({ ...f, description: data.description }));
      if (data.notice) setAiNotice(data.notice);
      else notify('Description rédigée avec succès');
    } catch (err) {
      setAiNotice(err.message);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    const hasPendingColorBlob = (form.colors || []).some((c) =>
      String(c.image_url || '').startsWith('blob:')
    );
    if (uploading || String(form.image_url || '').startsWith('blob:') || hasPendingColorBlob) {
      setUploadError('Veuillez patienter la fin de l’import des images avant de publier.');
      return;
    }
    setSaving(true);
    try {
      const specs =
        form.category === 'montres'
          ? {
              diameter: form.diameter,
              movement: form.movement,
              waterResistance: form.waterResistance,
              strap: form.strap,
              colors: form.colors.slice(0, 6),
            }
          : {
              sizes: form.sizes,
              material: form.material,
              sole: form.sole,
              colors: form.colors.slice(0, 6),
            };

      const payload = {
        name: form.name,
        category: form.category,
        tag: form.tag,
        price: Number(form.price),
        old_price: form.old_price ? Number(form.old_price) : null,
        description: form.description,
        image_url: form.image_url,
        specs,
        stock: Number(form.stock),
        featured: form.featured,
        is_deal: form.is_deal,
        published: form.published,
      };

      const headers = { 'Content-Type': 'application/json', ...(await getAuthHeaders()) };
      const url = form.id ? `/api/products/${form.id}` : '/api/products';
      const method = form.id ? 'PUT' : 'POST';

      const res = await fetch(url, { method, headers, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erreur enregistrement');

      setModalOpen(false);
      notify(form.id ? 'Produit mis à jour' : 'Produit publié en direct sur la boutique');
      await fetchAdminData();
    } catch (err) {
      notify(`Erreur : ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (id) => {
    if (!window.confirm('Supprimer ce produit définitivement ?')) return;
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/products/${id}`, { method: 'DELETE', headers });
    if (res.ok) {
      notify('Produit supprimé');
      fetchAdminData();
    }
  };

  const handleOrderStatus = async (orderId, status) => {
    const headers = { 'Content-Type': 'application/json', ...(await getAuthHeaders()) };
    const res = await fetch(`/api/orders/${orderId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      notify('Statut commande mis à jour');
      fetchAdminData();
    }
  };

  const toggleSize = (sz) => {
    setForm((f) => ({
      ...f,
      sizes: f.sizes.includes(sz) ? f.sizes.filter((s) => s !== sz) : [...f.sizes, sz].sort(),
    }));
  };

  const toggleColor = (colorObj) => {
    setForm((f) => {
      const exists = f.colors.some((c) => c.hex === colorObj.hex);
      if (exists) {
        if (f.colors.length <= 1) return f;
        return { ...f, colors: f.colors.filter((c) => c.hex !== colorObj.hex) };
      }
      if (f.colors.length >= 6) {
        notify('Maximum 6 couleurs par article.');
        return f;
      }
      return { ...f, colors: [...f.colors, { ...colorObj, image_url: '' }] };
    });
  };

  const setColorImage = (hex, url) => {
    setForm((f) => ({
      ...f,
      colors: f.colors.map((c) => (c.hex === hex ? { ...c, image_url: url } : c)),
    }));
  };

  if (authLoading) {
    return (
      <div className="cui-shell" style={{ display: 'grid', placeItems: 'center' }}>
        <p>Chargement de votre espace…</p>
      </div>
    );
  }

  if (!session?.user || !isAdmin) {
    return (
      <div className="cui-shell" style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
        <div className="cui-card" style={{ width: 'min(440px, 100%)', padding: 32 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, fontSize: 18 }}>
              <img src="/favicon.svg" alt="LUXY" style={{ width: 32, height: 32 }} />
              LUXY <span style={{ color: '#5856d6' }}>ATELIER</span>
            </div>
            <button type="button" className="outline-btn" style={{ height: 34, padding: '0 14px' }} onClick={onBackToStore}>
              <ArrowLeft size={14} /> Boutique
            </button>
          </div>

          {session?.user && !isAdmin ? (
            <div>
              <h2 style={{ fontSize: 20, marginBottom: 8, color: '#e55353' }}>Accès Administrateur Verrouillé</h2>
              <p style={{ fontSize: 13, color: 'var(--cui-muted)', marginBottom: 20 }}>
                Connecté en tant que <strong>{session.user.email}</strong> (compte client). Seul le compte administrateur propriétaire peut accéder à cet espace.
              </p>
              <button
                type="button"
                onClick={handleSignOut}
                style={{ width: '100%', height: 40, borderRadius: 6, background: '#212631', color: '#fff', fontWeight: 600 }}
              >
                Se déconnecter et changer de compte
              </button>
            </div>
          ) : (
            <>
              <h2 style={{ fontSize: 22, marginBottom: 6 }}>
                {!hasAdmin && authMode === 'signup' ? 'Initialiser le compte Admin' : 'Connexion Administrateur'}
              </h2>
              <p style={{ fontSize: 13, color: 'var(--cui-muted)', marginBottom: 22 }}>
                {hasAdmin
                  ? 'Connectez-vous avec vos identifiants administrateur pour gérer votre boutique.'
                  : 'Premier démarrage : créez votre compte propriétaire. L’inscription admin sera ensuite verrouillée.'}
              </p>

              <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {!hasAdmin && authMode === 'signup' && (
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Nom complet</label>
                    <input
                      className="admin-input"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ex. Admin Luxy"
                      required
                    />
                  </div>
                )}
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Email</label>
                  <input
                    type="email"
                    className="admin-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@luxy.shop"
                    required
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Mot de passe</label>
                  <input
                    type="password"
                    className="admin-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 caractères"
                    minLength={8}
                    required
                  />
                </div>
                {!hasAdmin && authMode === 'signup' && (
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                      Confirmer le mot de passe
                    </label>
                    <input
                      type="password"
                      className="admin-input"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Répétez le mot de passe"
                      minLength={8}
                      required
                    />
                  </div>
                )}

                {authError && (
                  <div style={{ padding: '10px 12px', borderRadius: 6, background: '#fee2e2', color: '#991b1b', fontSize: 12 }}>
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  style={{
                    width: '100%',
                    height: 42,
                    borderRadius: 6,
                    background: '#5856d6',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: 14,
                    marginTop: 6,
                  }}
                >
                  {!hasAdmin && authMode === 'signup' ? 'Créer le compte Admin unique' : 'Se connecter'}
                </button>
              </form>

              {!hasAdmin && (
                <div style={{ marginTop: 18, textAlign: 'center', fontSize: 13 }}>
                  <button
                    type="button"
                    style={{ color: '#5856d6', fontWeight: 600 }}
                    onClick={() => {
                      setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
                      setAuthError('');
                    }}
                  >
                    {authMode === 'signin'
                      ? 'Premier accès ? Créer le compte Admin propriétaire'
                      : 'Déjà inscrit ? Se connecter'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  const stats = overview?.stats || {};
  const tabLabels = {
    dashboard: 'Dashboard',
    products: 'Montres & Chaussures',
    duos: 'Packs Duo',
    site: 'Site & Promos',
    orders: 'Commandes',
    newsletter: 'Newsletter',
  };

  const watchesPct = stats.total_products
    ? Math.round((Number(stats.watches_count || 0) / Number(stats.total_products)) * 100)
    : 50;
  const shoesPct = 100 - watchesPct;

  return (
    <div className={`cui-shell ${collapsed ? 'is-collapsed' : ''}`} data-cui-theme={theme}>
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="backdrop"
          style={{ zIndex: 45 }}
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* COREUI DARK LEFT SIDEBAR (#212631) */}
      <aside className={`cui-sidebar ${mobileMenuOpen ? 'is-mobile-open' : ''}`}>
        <div className="cui-sidebar-brand" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src="/favicon.svg" alt="LUXY" style={{ width: 32, height: 32, flexShrink: 0 }} />
            {(!collapsed || mobileMenuOpen) && (
              <span>
                LUXY <span style={{ color: '#80d0ff', fontWeight: 400 }}>ADMIN</span>
              </span>
            )}
          </div>
          {mobileMenuOpen && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              style={{ color: '#fff' }}
              aria-label="Fermer menu"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <nav className="cui-sidebar-nav" aria-label="Menu Admin">
          <button
            type="button"
            className={`cui-nav-link ${tab === 'dashboard' ? 'is-active' : ''}`}
            onClick={() => selectTab('dashboard')}
          >
            <LayoutDashboard size={18} />
            {(!collapsed || mobileMenuOpen) && (
              <>
                <span>Dashboard</span>
                <span className="cui-nav-badge" style={{ background: '#3399ff', color: '#fff' }}>
                  LIVE
                </span>
              </>
            )}
          </button>

          {(!collapsed || mobileMenuOpen) && <div className="cui-nav-title">Catalogue</div>}

          <button
            type="button"
            className={`cui-nav-link ${tab === 'products' ? 'is-active' : ''}`}
            onClick={() => selectTab('products')}
          >
            <Package size={18} />
            {(!collapsed || mobileMenuOpen) && (
              <>
                <span>Produits</span>
                <span className="cui-nav-badge" style={{ background: '#5856d6', color: '#fff' }}>
                  {products.length}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            className="cui-nav-link"
            onClick={() => {
              setMobileMenuOpen(false);
              openCreateModal('montres');
            }}
          >
            <Watch size={18} />
            {(!collapsed || mobileMenuOpen) && <span>+ Poster Montre</span>}
          </button>

          <button
            type="button"
            className="cui-nav-link"
            onClick={() => {
              setMobileMenuOpen(false);
              openCreateModal('chaussures');
            }}
          >
            <Footprints size={18} />
            {(!collapsed || mobileMenuOpen) && <span>+ Poster Chaussure</span>}
          </button>

          <button
            type="button"
            className={`cui-nav-link ${tab === 'duos' ? 'is-active' : ''}`}
            onClick={() => selectTab('duos')}
          >
            <Layers size={18} />
            {(!collapsed || mobileMenuOpen) && (
              <>
                <span>Packs Duo</span>
                <span className="cui-nav-badge" style={{ background: '#f9b115', color: '#171920' }}>
                  {duoPacks.length}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            className={`cui-nav-link ${tab === 'site' ? 'is-active' : ''}`}
            onClick={() => selectTab('site')}
          >
            <Settings size={18} />
            {(!collapsed || mobileMenuOpen) && <span>Site &amp; Promos</span>}
          </button>

          {(!collapsed || mobileMenuOpen) && <div className="cui-nav-title">Ventes &amp; Clients</div>}

          <button
            type="button"
            className={`cui-nav-link ${tab === 'orders' ? 'is-active' : ''}`}
            onClick={() => selectTab('orders')}
          >
            <ShoppingBag size={18} />
            {(!collapsed || mobileMenuOpen) && (
              <>
                <span>Commandes</span>
                <span className="cui-nav-badge" style={{ background: '#1b9e3e', color: '#fff' }}>
                  {orders.length}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            className={`cui-nav-link ${tab === 'newsletter' ? 'is-active' : ''}`}
            onClick={() => selectTab('newsletter')}
          >
            <Users size={18} />
            {(!collapsed || mobileMenuOpen) && <span>Newsletter</span>}
          </button>

          {(!collapsed || mobileMenuOpen) && <div className="cui-nav-title">Boutique</div>}

          <button
            type="button"
            className="cui-nav-link"
            onClick={() => {
              setMobileMenuOpen(false);
              onBackToStore();
            }}
          >
            <ArrowLeft size={18} />
            {(!collapsed || mobileMenuOpen) && <span>Retour site public</span>}
          </button>
        </nav>

        <div className="cui-sidebar-footer">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            style={{ color: 'rgba(255,255,255,0.6)', display: 'inline-flex', alignItems: 'center' }}
            aria-label="Réduire la barre latérale"
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>
      </aside>

      {/* COREUI MAIN WRAPPER */}
      <div className="cui-main">
        {/* Sticky Header + Breadcrumb Bar */}
        <header className="cui-header">
          <div className="cui-header-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <button
                type="button"
                onClick={handleToggleSidebar}
                style={{ color: 'var(--cui-muted)', display: 'inline-flex' }}
                aria-label="Menu"
              >
                <Menu size={20} />
              </button>

              <div className="cui-search-pill">
                <Search size={15} color="var(--cui-muted)" />
                <input
                  placeholder="Rechercher produit, commande..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setProdPage(1);
                    setOrderPage(1);
                  }}
                />
                <span className="cui-keycap">Ctrl</span>
                <span className="cui-keycap">/</span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <button
                type="button"
                onClick={() => setTab('orders')}
                style={{ color: 'var(--cui-muted)', position: 'relative' }}
                title="Commandes"
              >
                <Bell size={18} />
                {orders.length > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -5,
                      right: -6,
                      width: 15,
                      height: 15,
                      borderRadius: '50%',
                      background: '#e55353',
                      color: '#fff',
                      fontSize: 9,
                      display: 'grid',
                      placeItems: 'center',
                      fontWeight: 700,
                    }}
                  >
                    {orders.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                style={{ color: 'var(--cui-muted)', display: 'inline-flex' }}
                title="Changer de thème clair/sombre"
                aria-label="Changer thème"
              >
                {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
              </button>

              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  background: '#5856d6',
                  color: '#fff',
                  display: 'grid',
                  placeItems: 'center',
                  fontWeight: 700,
                  fontSize: 13,
                  position: 'relative',
                }}
                title={session.user.email}
              >
                {(session.user.email || 'A')[0].toUpperCase()}
                <span
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    right: 0,
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: '#1b9e3e',
                    border: '2px solid var(--cui-surface)',
                  }}
                />
              </div>

              <button
                type="button"
                onClick={handleSignOut}
                style={{
                  color: '#e55353',
                  fontSize: 12,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
                title="Déconnexion"
              >
                <LogOut size={16} /> <span className="cui-hide-mobile">Sortir</span>
              </button>
            </div>
          </div>

          {/* Breadcrumb Row */}
          <div className="cui-breadcrumb">
            <button type="button" onClick={onBackToStore}>
              Boutique
            </button>
            <span>/</span>
            <button type="button" onClick={() => setTab('dashboard')}>
              Admin
            </button>
            <span>/</span>
            <span>{tabLabels[tab]}</span>
          </div>
        </header>

        {/* MAIN BODY */}
        <main className="cui-body">
          {toast && (
            <div
              style={{
                marginBottom: 18,
                padding: '12px 16px',
                borderRadius: 6,
                background: '#212631',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontSize: 13,
              }}
            >
              <CheckCircle2 size={16} color="#1b9e3e" />
              {toast}
            </div>
          )}

          {/* COREUI 4 COLORED KPI STAT CARDS WITH EMBEDDED SPARKLINES */}
          <div className="cui-kpi-grid">
            {/* 1. Primary Indigo */}
            <div className="cui-kpi-card" style={{ background: '#5856d6' }}>
              <div className="cui-kpi-top">
                <div>
                  <div className="cui-kpi-val">
                    {stats.total_products ?? products.length}
                    <span className="cui-kpi-delta">pièces</span>
                  </div>
                  <div className="cui-kpi-label">Catalogue (Montres &amp; Souliers)</div>
                </div>
                <Package size={20} style={{ opacity: 0.75 }} />
              </div>
              <svg viewBox="0 0 220 55" style={{ width: '100%', height: 54 }} preserveAspectRatio="none">
                <path
                  d="M10,40 C45,15 75,35 110,22 C145,10 175,32 210,16"
                  fill="none"
                  stroke="rgba(255,255,255,0.65)"
                  strokeWidth="2"
                />
                {[10, 50, 90, 130, 170, 210].map((cx, i) => (
                  <circle key={cx} cx={cx} cy={[40, 24, 30, 18, 26, 16][i]} r="3.5" fill="#5856d6" stroke="#fff" strokeWidth="1.5" />
                ))}
              </svg>
            </div>

            {/* 2. Info Blue */}
            <div className="cui-kpi-card" style={{ background: '#3399ff' }}>
              <div className="cui-kpi-top">
                <div>
                  <div className="cui-kpi-val">
                    {formatFCFA(stats.total_revenue || 0)}
                    <span className="cui-kpi-delta">(+40.9% ↑)</span>
                  </div>
                  <div className="cui-kpi-label">Chiffre d’Affaires</div>
                </div>
                <ShoppingBag size={20} style={{ opacity: 0.75 }} />
              </div>
              <svg viewBox="0 0 220 55" style={{ width: '100%', height: 54 }} preserveAspectRatio="none">
                <polyline
                  points="10,42 50,30 90,34 130,20 170,24 210,10"
                  fill="none"
                  stroke="rgba(255,255,255,0.75)"
                  strokeWidth="2"
                />
                {[10, 50, 90, 130, 170, 210].map((cx, i) => (
                  <circle key={cx} cx={cx} cy={[42, 30, 34, 20, 24, 10][i]} r="3.5" fill="#3399ff" stroke="#fff" strokeWidth="1.5" />
                ))}
              </svg>
            </div>

            {/* 3. Warning Gold */}
            <div className="cui-kpi-card" style={{ background: '#f9b115' }}>
              <div className="cui-kpi-top">
                <div>
                  <div className="cui-kpi-val">
                    {stats.total_orders ?? orders.length}
                    <span className="cui-kpi-delta">(Live)</span>
                  </div>
                  <div className="cui-kpi-label">Commandes Clients</div>
                </div>
                <Radio size={20} style={{ opacity: 0.75 }} />
              </div>
              <svg viewBox="0 0 220 55" style={{ width: '100%', height: 54 }} preserveAspectRatio="none">
                <path
                  d="M0,45 Q40,20 80,32 T160,18 T220,25 L220,55 L0,55 Z"
                  fill="rgba(255,255,255,0.22)"
                />
                <path
                  d="M0,45 Q40,20 80,32 T160,18 T220,25"
                  fill="none"
                  stroke="rgba(255,255,255,0.8)"
                  strokeWidth="2"
                />
              </svg>
            </div>

            {/* 4. Danger Coral */}
            <div className="cui-kpi-card" style={{ background: '#e55353' }}>
              <div className="cui-kpi-top">
                <div>
                  <div className="cui-kpi-val">
                    {stats.low_stock_count ?? 0}
                    <span className="cui-kpi-delta">≤ 5 u.</span>
                  </div>
                  <div className="cui-kpi-label">Alertes Stock Bas</div>
                </div>
                <Database size={20} style={{ opacity: 0.75 }} />
              </div>
              <svg viewBox="0 0 220 55" style={{ width: '100%', height: 54 }} preserveAspectRatio="none">
                {[18, 34, 24, 42, 30, 48, 22, 36, 28, 44, 20, 38].map((h, i) => (
                  <rect
                    key={i}
                    x={12 + i * 17}
                    y={52 - h}
                    width="10"
                    height={h}
                    rx="2"
                    fill="rgba(255,255,255,0.32)"
                  />
                ))}
              </svg>
            </div>
          </div>

          {/* DASHBOARD OVERVIEW CARD (CoreUI Traffic & Sales Style + Neon Status) */}
          {tab === 'dashboard' && (
            <>
              <div className="cui-card">
                <div className="cui-card-header">
                  <div>
                    <div>Activité Boutique &amp; Répartition</div>
                    <div style={{ fontSize: 12, fontWeight: 400, color: 'var(--cui-muted)' }}>
                      Vue d’ensemble des ventes, du catalogue et des commandes en cours
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      style={{ padding: '7px 14px', borderRadius: 6, background: '#5856d6', color: '#fff', fontSize: 12, fontWeight: 600 }}
                      onClick={() => openCreateModal('montres')}
                    >
                      <Plus size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} /> Poster Montre
                    </button>
                    <button
                      type="button"
                      style={{ padding: '7px 14px', borderRadius: 6, background: '#3399ff', color: '#fff', fontSize: 12, fontWeight: 600 }}
                      onClick={() => openCreateModal('chaussures')}
                    >
                      <Plus size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} /> Poster Chaussure
                    </button>
                  </div>
                </div>

                <div className="cui-card-body">
                  {/* Smooth SVG Traffic Curve */}
                  <svg viewBox="0 0 800 180" style={{ width: '100%', height: 170 }} preserveAspectRatio="none">
                    {[30, 75, 120, 165].map((y) => (
                      <line key={y} x1="0" y1={y} x2="800" y2={y} stroke="var(--cui-border)" strokeWidth="1" />
                    ))}
                    <path
                      d="M0,140 C120,95 220,125 340,70 C460,25 580,90 700,48 L800,35 L800,175 L0,175 Z"
                      fill="rgba(51, 153, 255, 0.14)"
                    />
                    <path
                      d="M0,140 C120,95 220,125 340,70 C460,25 580,90 700,48 L800,35"
                      fill="none"
                      stroke="#3399ff"
                      strokeWidth="2.5"
                    />
                    <path
                      d="M0,150 C140,120 260,138 390,100 C520,62 640,105 800,72"
                      fill="none"
                      stroke="#1b9e3e"
                      strokeWidth="2.5"
                    />
                    <line x1="0" y1="115" x2="800" y2="115" stroke="#e55353" strokeWidth="1.5" strokeDasharray="6 6" />
                  </svg>
                </div>

                {/* 4-column Progress Thin Footer */}
                <div
                  className="cui-card-footer"
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 20, textAlign: 'center' }}
                >
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--cui-muted)' }}>Montres</div>
                    <strong>{stats.watches_count ?? 0} modèles ({watchesPct}%)</strong>
                    <div className="cui-progress-thin">
                      <span style={{ width: `${watchesPct}%`, background: '#1b9e3e' }} />
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--cui-muted)' }}>Chaussures</div>
                    <strong>{stats.shoes_count ?? 0} modèles ({shoesPct}%)</strong>
                    <div className="cui-progress-thin">
                      <span style={{ width: `${shoesPct}%`, background: '#3399ff' }} />
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--cui-muted)' }}>Inscrits Newsletter</div>
                    <strong>{overview?.subscribers?.length ?? 0} contacts</strong>
                    <div className="cui-progress-thin">
                      <span style={{ width: '65%', background: '#f9b115' }} />
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--cui-muted)' }}>Disponibilité Stock</div>
                    <strong>
                      {stats.total_products
                        ? Math.round(
                            ((Number(stats.total_products) - Number(stats.low_stock_count || 0)) /
                              Number(stats.total_products)) *
                              100
                          )
                        : 100}
                      % disponible
                    </strong>
                    <div className="cui-progress-thin">
                      <span style={{ width: '100%', background: '#5856d6' }} />
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* PAGINATED PRODUCTS TABLE (shown on Dashboard & Products tabs) */}
          {(tab === 'dashboard' || tab === 'products') && (
            <div className="cui-card">
              <div className="cui-card-header">
                <span>Catalogue Montres &amp; Chaussures ({filteredProducts.length})</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    style={{ padding: '6px 12px', borderRadius: 6, background: '#5856d6', color: '#fff', fontSize: 12, fontWeight: 600 }}
                    onClick={() => openCreateModal('montres')}
                  >
                    + Montre
                  </button>
                  <button
                    type="button"
                    style={{ padding: '6px 12px', borderRadius: 6, background: '#3399ff', color: '#fff', fontSize: 12, fontWeight: 600 }}
                    onClick={() => openCreateModal('chaussures')}
                  >
                    + Chaussure
                  </button>
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Produit</th>
                      <th>Catégorie</th>
                      <th>Prix</th>
                      <th>Stock</th>
                      <th>Statut</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedProducts.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <img
                              src={p.image_url}
                              alt={p.name}
                              style={{ width: 42, height: 42, borderRadius: 6, objectFit: 'cover', background: '#828bb2' }}
                            />
                            <div>
                              <div style={{ fontWeight: 600 }}>{p.name}</div>
                              <div style={{ fontSize: 11, color: 'var(--cui-muted)' }}>{p.tag || 'Standard'}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span
                            className="status-pill"
                            style={{
                              background: p.category === 'montres' ? 'rgba(249,177,21,0.18)' : 'rgba(88,86,214,0.14)',
                              color: p.category === 'montres' ? '#b47800' : '#5856d6',
                              textTransform: 'capitalize',
                            }}
                          >
                            {p.category}
                          </span>
                        </td>
                        <td>
                          <strong>{formatFCFA(p.price)}</strong>
                          {p.old_price && (
                            <span style={{ marginLeft: 6, color: '#aaa', textDecoration: 'line-through', fontSize: 12 }}>
                              {formatFCFA(p.old_price)}
                            </span>
                          )}
                        </td>
                        <td>
                          <div style={{ minWidth: 90 }}>
                            <div style={{ fontSize: 12, fontWeight: 600 }}>{p.stock} unités</div>
                            <div className="cui-progress-thin" style={{ marginTop: 4 }}>
                              <span
                                style={{
                                  width: `${Math.min(100, (p.stock / 25) * 100)}%`,
                                  background: p.stock <= 5 ? '#e55353' : '#1b9e3e',
                                }}
                              />
                            </div>
                          </div>
                        </td>
                        <td>
                          <span
                            className="status-pill"
                            style={{
                              background: p.published ? 'rgba(27,158,62,0.15)' : 'rgba(107,119,133,0.15)',
                              color: p.published ? '#1b9e3e' : '#6b7785',
                            }}
                          >
                            {p.published ? 'Publié' : 'Brouillon'}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="page-btn"
                              style={{ minWidth: 32, height: 32, padding: 0 }}
                              onClick={() => openEditModal(p)}
                              title="Modifier"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              className="page-btn"
                              style={{ minWidth: 32, height: 32, padding: 0, color: '#e55353', borderColor: '#fecaca' }}
                              onClick={() => handleDeleteProduct(p.id)}
                              title="Supprimer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Admin Products Pagination */}
              <div className="cui-card-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <span style={{ fontSize: 12, color: 'var(--cui-muted)' }}>
                  Page {safeProdPage} sur {prodTotalPages} ({filteredProducts.length} produits)
                </span>
                <div className="pagination-controls">
                  <button type="button" className="page-btn" disabled={safeProdPage <= 1} onClick={() => setProdPage((p) => p - 1)}>
                    Précédent
                  </button>
                  {Array.from({ length: prodTotalPages }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`page-btn ${safeProdPage === n ? 'is-active' : ''}`}
                      onClick={() => setProdPage(n)}
                    >
                      {n}
                    </button>
                  ))}
                  <button type="button" className="page-btn" disabled={safeProdPage >= prodTotalPages} onClick={() => setProdPage((p) => p + 1)}>
                    Suivant
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* DUO PACKS TAB */}
          {tab === 'duos' && (
            <div className="cui-card">
              <div className="cui-card-header">
                <span>Packs Duo Montre + Chaussure ({duoPacks.length})</span>
                <button
                  type="button"
                  style={{ padding: '7px 14px', borderRadius: 6, background: '#5856d6', color: '#fff', fontSize: 12, fontWeight: 600 }}
                  onClick={openCreateDuo}
                >
                  <Plus size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} /> Créer un Pack Duo
                </button>
              </div>
              <div style={{ overflowX: 'auto' }}>
                {duoPacks.length === 0 ? (
                  <p style={{ padding: 28, textAlign: 'center', color: 'var(--cui-muted)' }}>
                    Aucun Pack Duo créé pour l’instant.
                  </p>
                ) : (
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Pack Duo</th>
                        <th>Composition</th>
                        <th>Prix Pack</th>
                        <th>Statut</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {duoPacks.map((dp) => {
                        const regular = Number(dp.watch?.price || 0) + Number(dp.shoe?.price || 0);
                        const finalPrice = dp.custom_price
                          ? Number(dp.custom_price)
                          : Math.round(regular * (1 - (dp.discount_percent || 15) / 100));
                        return (
                          <tr key={dp.id}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{dp.title}</div>
                              <div style={{ fontSize: 11, color: 'var(--cui-muted)' }}>{dp.badge}</div>
                            </td>
                            <td>
                              <div style={{ fontSize: 12 }}>⌚ {dp.watch?.name}</div>
                              <div style={{ fontSize: 12 }}>👟 {dp.shoe?.name}</div>
                            </td>
                            <td>
                              <strong>{formatFCFA(finalPrice)}</strong>
                              <span style={{ marginLeft: 6, fontSize: 12, color: '#aaa', textDecoration: 'line-through' }}>
                                {formatFCFA(regular)}
                              </span>
                            </td>
                            <td>
                              <span
                                className="status-pill"
                                style={{
                                  background: dp.published ? 'rgba(27,158,62,0.15)' : 'rgba(107,119,133,0.15)',
                                  color: dp.published ? '#1b9e3e' : '#6b7785',
                                }}
                              >
                                {dp.published ? 'Publié' : 'Brouillon'}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className="page-btn"
                                  style={{ minWidth: 32, height: 32, padding: 0 }}
                                  onClick={() => openEditDuo(dp)}
                                >
                                  <Pencil size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="page-btn"
                                  style={{ minWidth: 32, height: 32, padding: 0, color: '#e55353', borderColor: '#fecaca' }}
                                  onClick={() => handleDeleteDuo(dp.id)}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* SITE & PROMOS CMS TAB */}
          {tab === 'site' && (
            <form onSubmit={handleSaveSiteSettings} className="cui-card">
              <div className="cui-card-header">
                <span>Personnalisation du Site, Hero &amp; Promotions</span>
                <button
                  type="submit"
                  disabled={savingSite}
                  style={{ padding: '8px 18px', borderRadius: 6, background: '#5856d6', color: '#fff', fontSize: 12, fontWeight: 600 }}
                >
                  {savingSite ? 'Enregistrement…' : 'Enregistrer tout'}
                </button>
              </div>
              <div className="cui-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                {/* Hero Settings */}
                <div>
                  <h5 style={{ fontSize: 15, marginBottom: 12 }}>1. Section Hero (Accueil)</h5>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>Sur-titre Hero</label>
                      <input className="admin-input" value={siteForm.heroTag} onChange={(e) => setSiteForm((s) => ({ ...s, heroTag: e.target.value }))} />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>Titre Principal Hero</label>
                      <input className="admin-input" value={siteForm.heroTitle} onChange={(e) => setSiteForm((s) => ({ ...s, heroTitle: e.target.value }))} />
                    </div>
                  </div>
                  <div style={{ marginTop: 10 }}>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Texte Hero</label>
                    <textarea rows={2} className="admin-textarea" value={siteForm.heroDesc} onChange={(e) => setSiteForm((s) => ({ ...s, heroDesc: e.target.value }))} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 12 }}>
                    {[
                      { key: 'heroBgImage', label: 'Image de fond Hero' },
                      { key: 'heroShoeImage', label: 'Image Chaussure Hero (PNG)' },
                      { key: 'heroWatchImage', label: 'Image Montre Hero (PNG)' },
                    ].map((field) => (
                      <div key={field.key} style={{ border: '1px solid var(--cui-border)', borderRadius: 8, padding: 10 }}>
                        <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 6 }}>{field.label}</div>
                        <img
                          src={siteForm[field.key]}
                          alt={field.label}
                          style={{ width: '100%', height: 90, objectFit: 'contain', background: '#f5f6fa', borderRadius: 6, marginBottom: 8 }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontSize: 11, color: 'var(--cui-muted)' }}>
                            {uploading ? 'Envoi en cours…' : 'Aperçu actif'}
                          </span>
                          <label className="page-btn" style={{ cursor: 'pointer', flexShrink: 0, gap: 6 }}>
                            <Upload size={13} /> Changer
                            <input
                              type="file"
                              accept="image/*"
                              hidden
                              onChange={(e) =>
                                uploadImageToField(
                                  e.target.files?.[0],
                                  (url) => setSiteForm((s) => ({ ...s, [field.key]: url })),
                                  e.target
                                )
                              }
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Exclusive Promo & Countdown */}
                <div style={{ borderTop: '1px solid var(--cui-border)', paddingTop: 18 }}>
                  <h5 style={{ fontSize: 15, marginBottom: 12 }}>2. Section Offre Exclusive &amp; Compte à rebours</h5>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>Titre Offre Exclusive</label>
                      <input className="admin-input" value={siteForm.dealTitle} onChange={(e) => setSiteForm((s) => ({ ...s, dealTitle: e.target.value }))} />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>Fin du compte à rebours</label>
                      <input
                        type="datetime-local"
                        className="admin-input"
                        value={siteForm.dealEndsAt ? siteForm.dealEndsAt.slice(0, 16) : ''}
                        onChange={(e) =>
                          setSiteForm((s) => ({
                            ...s,
                            dealEndsAt: e.target.value ? new Date(e.target.value).toISOString() : '',
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>Sous-titre Offre</label>
                      <input className="admin-input" value={siteForm.dealSubtitle} onChange={(e) => setSiteForm((s) => ({ ...s, dealSubtitle: e.target.value }))} />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 6 }}>Image de fond Offre Exclusive</label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <img
                          src={siteForm.dealBgImage}
                          alt="Fond offre exclusive"
                          style={{ width: 64, height: 42, borderRadius: 6, objectFit: 'cover', border: '1px solid var(--cui-border)' }}
                        />
                        <label className="page-btn" style={{ cursor: 'pointer', gap: 6 }}>
                          <Upload size={13} /> {uploading ? 'Envoi…' : 'Changer l’image'}
                          <input
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(e) =>
                              uploadImageToField(
                                e.target.files?.[0],
                                (url) => setSiteForm((s) => ({ ...s, dealBgImage: url })),
                                e.target
                              )
                            }
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Pack Duo Banner & WhatsApp */}
                <div style={{ borderTop: '1px solid var(--cui-border)', paddingTop: 18 }}>
                  <h5 style={{ fontSize: 15, marginBottom: 12 }}>3. Bannière Pack Duo &amp; Contact WhatsApp</h5>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>Titre Bannière Pack Duo</label>
                      <input className="admin-input" value={siteForm.duoBannerTitle} onChange={(e) => setSiteForm((s) => ({ ...s, duoBannerTitle: e.target.value }))} />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>Numéro WhatsApp commandes (sans +)</label>
                      <input className="admin-input" value={siteForm.whatsappNumber} onChange={(e) => setSiteForm((s) => ({ ...s, whatsappNumber: e.target.value }))} />
                    </div>
                  </div>
                  <div style={{ marginTop: 10 }}>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Texte Bannière Pack Duo</label>
                    <input className="admin-input" value={siteForm.duoBannerText} onChange={(e) => setSiteForm((s) => ({ ...s, duoBannerText: e.target.value }))} />
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* PAGINATED ORDERS TABLE */}
          {tab === 'orders' && (
            <div className="cui-card">
              <div className="cui-card-header">
                <span>Commandes Clients ({filteredOrders.length})</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                {pagedOrders.length === 0 ? (
                  <p style={{ padding: 28, textAlign: 'center', color: 'var(--cui-muted)' }}>
                    Aucune commande enregistrée pour le moment.
                  </p>
                ) : (
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>N° Commande</th>
                        <th>Client</th>
                        <th>Articles</th>
                        <th>Total</th>
                        <th>Statut</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedOrders.map((o) => (
                        <tr key={o.id}>
                          <td>
                            <strong>{o.order_number}</strong>
                            <div style={{ fontSize: 11, color: 'var(--cui-muted)' }}>
                              {new Date(o.created_at).toLocaleString('fr-FR')}
                            </div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 500 }}>{o.customer_name}</div>
                            <div style={{ fontSize: 11, color: 'var(--cui-muted)' }}>
                              {o.customer_email} · {o.city}
                            </div>
                          </td>
                          <td>
                            {(o.items || []).map((it) => (
                              <div key={it.id} style={{ fontSize: 12 }}>
                                {it.quantity}× {it.product_name} {it.variant ? `(${it.variant})` : ''}
                              </div>
                            ))}
                          </td>
                          <td>
                            <strong>{formatFCFA(o.total_amount)}</strong>
                          </td>
                          <td>
                            <select
                              className="admin-select"
                              style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }}
                              value={o.status}
                              onChange={(e) => handleOrderStatus(o.id, e.target.value)}
                            >
                              {ORDER_STATUSES.map((s) => (
                                <option key={s.value} value={s.value}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              {filteredOrders.length > PAGE_SIZE && (
                <div className="cui-card-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--cui-muted)' }}>
                    Page {safeOrderPage} sur {orderTotalPages}
                  </span>
                  <div className="pagination-controls">
                    <button type="button" className="page-btn" disabled={safeOrderPage <= 1} onClick={() => setOrderPage((p) => p - 1)}>
                      Précédent
                    </button>
                    <button type="button" className="page-btn" disabled={safeOrderPage >= orderTotalPages} onClick={() => setOrderPage((p) => p + 1)}>
                      Suivant
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* NEWSLETTER TAB */}
          {tab === 'newsletter' && (
            <div className="cui-card">
              <div className="cui-card-header">
                <span>Inscrits Newsletter ({overview?.subscribers?.length ?? 0})</span>
              </div>
              <div className="cui-card-body">
                {(overview?.subscribers || []).length === 0 ? (
                  <p style={{ color: 'var(--cui-muted)' }}>Aucun inscrit pour l’instant.</p>
                ) : (
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Email</th>
                        <th>Date d’inscription</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.subscribers.map((s) => (
                        <tr key={s.id}>
                          <td>{s.email}</td>
                          <td>{new Date(s.created_at).toLocaleString('fr-FR')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </main>

        {/* Admin Footer */}
        <footer className="cui-footer">
          <span>LUXY Atelier © {new Date().getFullYear()}</span>
          <span>Espace de gestion boutique</span>
        </footer>
      </div>

      {/* CREATE / EDIT DUO PACK MODAL */}
      {duoModalOpen && (
        <>
          <div className="backdrop" onClick={() => setDuoModalOpen(false)} />
          <div className="modal-box" style={{ width: 'min(540px, 94vw)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ fontSize: 20 }}>
                {duoForm.id ? 'Modifier le Pack Duo' : 'Créer un Pack Duo Montre + Chaussure'}
              </h3>
              <button type="button" onClick={() => setDuoModalOpen(false)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveDuo} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                required
                className="admin-input"
                placeholder="Titre du Pack (ex. Pack Duo Solis × Dune)"
                value={duoForm.title}
                onChange={(e) => setDuoForm((f) => ({ ...f, title: e.target.value }))}
              />
              <input
                className="admin-input"
                placeholder="Badge promo (ex. Offre Duo -15%)"
                value={duoForm.badge}
                onChange={(e) => setDuoForm((f) => ({ ...f, badge: e.target.value }))}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Montre *</label>
                  <select
                    required
                    className="admin-select"
                    value={duoForm.watch_id}
                    onChange={(e) => setDuoForm((f) => ({ ...f, watch_id: e.target.value }))}
                  >
                    <option value="">Choisir une montre</option>
                    {products
                      .filter((p) => p.category === 'montres')
                      .map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({formatFCFA(w.price)})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Chaussure *</label>
                  <select
                    required
                    className="admin-select"
                    value={duoForm.shoe_id}
                    onChange={(e) => setDuoForm((f) => ({ ...f, shoe_id: e.target.value }))}
                  >
                    <option value="">Choisir une chaussure</option>
                    {products
                      .filter((p) => p.category === 'chaussures')
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({formatFCFA(s.price)})
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Remise (%)</label>
                  <input
                    type="number"
                    className="admin-input"
                    value={duoForm.discount_percent}
                    onChange={(e) => setDuoForm((f) => ({ ...f, discount_percent: e.target.value }))}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Ou prix fixe (FCFA, optionnel)</label>
                  <input
                    type="number"
                    step="0.01"
                    className="admin-input"
                    placeholder="Auto selon remise"
                    value={duoForm.custom_price}
                    onChange={(e) => setDuoForm((f) => ({ ...f, custom_price: e.target.value }))}
                  />
                </div>
              </div>
              <textarea
                rows={2}
                className="admin-textarea"
                placeholder="Description du pack duo"
                value={duoForm.description}
                onChange={(e) => setDuoForm((f) => ({ ...f, description: e.target.value }))}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={duoForm.published}
                  onChange={(e) => setDuoForm((f) => ({ ...f, published: e.target.checked }))}
                />
                Publié sur la page Packs Duo
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button type="button" className="outline-btn" onClick={() => setDuoModalOpen(false)}>
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{ height: 42, padding: '0 22px', borderRadius: 6, background: '#5856d6', color: '#fff', fontWeight: 600 }}
                >
                  {saving ? 'Enregistrement…' : 'Enregistrer le Pack'}
                </button>
              </div>
            </form>
          </div>
        </>
      )}

      {/* CREATE / EDIT PRODUCT MODAL */}
      {modalOpen && (
        <>
          <div className="backdrop" onClick={() => setModalOpen(false)} />
          <div className="modal-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <h3 style={{ fontSize: 20 }}>
                {form.id ? 'Modifier le produit' : 'Poster un nouveau produit'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Catégorie</label>
                  <select
                    className="admin-select"
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  >
                    <option value="montres">Montre (Horlogerie)</option>
                    <option value="chaussures">Chaussure (Souliers / Sneakers)</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Badge / Tag</label>
                  <input
                    className="admin-input"
                    value={form.tag}
                    onChange={(e) => setForm((f) => ({ ...f, tag: e.target.value }))}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 600 }}>Nom du produit *</label>
                <input
                  className="admin-input"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Prix (FCFA) *</label>
                  <input
                    type="number"
                    step="1"
                    required
                    className="admin-input"
                    value={form.price}
                    onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Ancien prix (FCFA)</label>
                  <input
                    type="number"
                    step="1"
                    className="admin-input"
                    value={form.old_price}
                    onChange={(e) => setForm((f) => ({ ...f, old_price: e.target.value }))}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Stock</label>
                  <input
                    type="number"
                    className="admin-input"
                    value={form.stock}
                    onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                  />
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <img
                    src={form.image_url}
                    alt="Aperçu"
                    style={{ width: 84, height: 84, borderRadius: 10, objectFit: 'cover', border: '1px solid var(--cui-border)', background: '#f5f6fa', flexShrink: 0 }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label className="outline-btn" style={{ height: 40, padding: '0 18px', cursor: 'pointer', width: 'fit-content' }}>
                      <Upload size={14} /> {uploading ? 'Envoi en cours…' : 'Importer une image'}
                      <input type="file" accept="image/*" hidden onChange={handleImageFile} />
                    </label>
                    <span style={{ fontSize: 12, color: 'var(--cui-muted)' }}>
                      {uploading ? 'Téléchargement sécurisé…' : 'Aperçu prêt · PNG, JPG ou WEBP'}
                    </span>
                  </div>
                </div>
                {uploadError && (
                  <p style={{ fontSize: 12, color: '#e55353', marginTop: 6 }}>{uploadError}</p>
                )}
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Description</label>
                  <button
                    type="button"
                    className="outline-btn"
                    style={{ height: 28, padding: '0 12px', fontSize: 11 }}
                    onClick={handleGenerateAI}
                    disabled={aiLoading}
                  >
                    <Sparkles size={13} /> {aiLoading ? 'Rédaction…' : 'Aide à la rédaction'}
                  </button>
                </div>
                <textarea
                  rows={3}
                  className="admin-textarea"
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                />
                {aiNotice && <p style={{ fontSize: 11, color: '#92400e', marginTop: 4 }}>{aiNotice}</p>}
              </div>

              {form.category === 'montres' ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <input className="admin-input" placeholder="Diamètre" value={form.diameter} onChange={(e) => setForm((f) => ({ ...f, diameter: e.target.value }))} />
                  <input className="admin-input" placeholder="Mouvement" value={form.movement} onChange={(e) => setForm((f) => ({ ...f, movement: e.target.value }))} />
                  <input className="admin-input" placeholder="Étanchéité" value={form.waterResistance} onChange={(e) => setForm((f) => ({ ...f, waterResistance: e.target.value }))} />
                  <input className="admin-input" placeholder="Bracelet" value={form.strap} onChange={(e) => setForm((f) => ({ ...f, strap: e.target.value }))} />
                </div>
              ) : (
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    {ALL_SIZES.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        className={`size-chip ${form.sizes.includes(sz) ? 'is-selected' : ''}`}
                        onClick={() => toggleSize(sz)}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <input className="admin-input" placeholder="Matière" value={form.material} onChange={(e) => setForm((f) => ({ ...f, material: e.target.value }))} />
                    <input className="admin-input" placeholder="Semelle" value={form.sole} onChange={(e) => setForm((f) => ({ ...f, sole: e.target.value }))} />
                  </div>
                </div>
              )}

              {/* Color Palette Picker + Per-Color Image Upload (up to 6 colors) */}
              <div style={{ padding: 12, borderRadius: 8, border: '1px solid var(--cui-border)', background: 'var(--cui-bg)' }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                  Palette de couleurs ({form.colors.length}/6 max) — cliquez pour activer, puis importez la photo de chaque couleur
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  {PRESET_COLORS.map((c) => {
                    const active = form.colors.some((x) => x.hex === c.hex);
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => toggleColor(c)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '4px 8px',
                          borderRadius: 6,
                          border: active ? '1.5px solid #5856d6' : '1px solid var(--cui-border)',
                          background: 'var(--cui-surface)',
                          fontSize: 11,
                          fontWeight: active ? 600 : 400,
                        }}
                      >
                        <span
                          style={{
                            width: 15,
                            height: 15,
                            borderRadius: 4,
                            background: c.hex,
                            border: '1px solid rgba(0,0,0,0.2)',
                          }}
                        />
                        {c.name}
                      </button>
                    );
                  })}
                </div>

                {/* Per-color image upload grid (thumbnail + Import button, no raw URLs) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
                  {form.colors.map((c) => (
                    <div
                      key={c.hex}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: 8,
                        borderRadius: 8,
                        background: 'var(--cui-surface)',
                        border: '1px solid var(--cui-border)',
                      }}
                    >
                      <img
                        src={c.image_url || form.image_url}
                        alt={c.name}
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 6,
                          objectFit: 'cover',
                          background: '#f5f6fa',
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 600, marginBottom: 4 }}>
                          <span style={{ width: 10, height: 10, borderRadius: 3, background: c.hex, border: '1px solid rgba(0,0,0,0.2)', flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                        </div>
                        <label
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 10,
                            fontWeight: 600,
                            color: '#5856d6',
                            cursor: 'pointer',
                          }}
                        >
                          <Upload size={11} /> {c.image_url ? 'Changer' : 'Photo'}
                          <input
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(e) =>
                              uploadImageToField(
                                e.target.files?.[0],
                                (url) => setColorImage(c.hex, url),
                                e.target
                              )
                            }
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 18, fontSize: 13 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={form.published} onChange={(e) => setForm((f) => ({ ...f, published: e.target.checked }))} />
                  Publié
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={form.is_deal} onChange={(e) => setForm((f) => ({ ...f, is_deal: e.target.checked }))} />
                  Offre de la semaine
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="outline-btn" onClick={() => setModalOpen(false)}>
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  style={{ height: 42, padding: '0 22px', borderRadius: 6, background: '#5856d6', color: '#fff', fontWeight: 600, opacity: saving || uploading ? 0.6 : 1 }}
                >
                  {saving ? 'Enregistrement…' : uploading ? 'Envoi image…' : form.id ? 'Enregistrer' : 'Publier'}
                </button>
              </div>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
