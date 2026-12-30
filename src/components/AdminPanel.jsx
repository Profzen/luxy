import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  LogOut,
  Package,
  Pencil,
  Plus,
  Radio,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Watch,
  X,
} from 'lucide-react';
import { authClient, getAuthHeaders } from '../lib/neonClient';

const ALL_SIZES = ['38', '39', '40', '41', '42', '43', '44', '45', '46'];

const ORDER_STATUSES = [
  { value: 'en_attente', label: 'En attente', bg: '#fef3c7', color: '#92400e' },
  { value: 'confirmee', label: 'Confirmée', bg: '#dbeafe', color: '#1e40af' },
  { value: 'expediee', label: 'Expédiée', bg: '#ede9fe', color: '#5b21b6' },
  { value: 'livree', label: 'Livrée', bg: '#dcfce7', color: '#166534' },
  { value: 'annulee', label: 'Annulée', bg: '#fee2e2', color: '#991b1b' },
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
  // Watch specs
  diameter: '40 mm',
  movement: 'Automatique Suisse',
  waterResistance: '5 ATM (50m)',
  strap: 'Cuir pleine fleur',
  // Shoe specs
  sizes: ['40', '41', '42', '43', '44'],
  material: 'Daim & cuir italien',
  sole: 'Caoutchouc organique',
};

export default function AdminPanel({ onBackToStore }) {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [authError, setAuthError] = useState('');

  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [overview, setOverview] = useState(null);
  const [health, setHealth] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [toast, setToast] = useState('');

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  // Restore Neon Auth session
  useEffect(() => {
    let active = true;
    async function loadSession() {
      if (!authClient) {
        setAuthLoading(false);
        return;
      }
      try {
        const res = await authClient.getSession();
        if (active && res?.data?.user) {
          setSession(res.data);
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

  // Load Neon health & AI status
  useEffect(() => {
    fetch('/api/health').then((r) => r.json()).then(setHealth).catch(() => {});
    fetch('/api/ai/status').then((r) => r.json()).then(setAiStatus).catch(() => {});
  }, []);

  const fetchAdminData = async () => {
    const headers = await getAuthHeaders();
    const [pRes, oRes, ovRes] = await Promise.all([
      fetch('/api/products?all=1', { headers }),
      fetch('/api/orders', { headers }),
      fetch('/api/admin/overview', { headers }),
    ]);
    if (pRes.ok) setProducts(await pRes.json());
    if (oRes.ok) setOrders(await oRes.json());
    if (ovRes.ok) setOverview(await ovRes.json());
  };

  useEffect(() => {
    if (session?.user) {
      fetchAdminData();
    }
  }, [session]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (!authClient) {
      setAuthError('VITE_NEON_AUTH_URL manquant dans .env.local');
      return;
    }
    try {
      if (authMode === 'signup') {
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
    setForm({
      ...EMPTY_FORM,
      category: defaultCat,
      image_url: defaultCat === 'chaussures' ? '/images/shoe-sand.jpg' : '/images/watch-ivory.jpg',
    });
    setModalOpen(true);
  };

  const openEditModal = (p) => {
    setAiNotice('');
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
    });
    setModalOpen(true);
  };

  const handleImageFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const headers = { 'Content-Type': 'application/json', ...(await getAuthHeaders()) };
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers,
        body: JSON.stringify({ dataUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload échoué');
      setForm((f) => ({ ...f, image_url: data.url }));
      notify('Image uploadée avec succès');
    } catch (err) {
      notify(`Erreur upload : ${err.message}`);
    } finally {
      setUploading(false);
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
      if (data.description) {
        setForm((f) => ({ ...f, description: data.description }));
      }
      if (data.notice) setAiNotice(data.notice);
      else notify(`Description générée via Neon AI Gateway (${data.model})`);
    } catch (err) {
      setAiNotice(err.message);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const specs =
        form.category === 'montres'
          ? {
              diameter: form.diameter,
              movement: form.movement,
              waterResistance: form.waterResistance,
              strap: form.strap,
            }
          : {
              sizes: form.sizes,
              material: form.material,
              sole: form.sole,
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
      notify(form.id ? 'Produit mis à jour dans Neon Postgres' : 'Produit publié dans Neon Postgres');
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

  // Auth Gate
  if (authLoading) {
    return (
      <div className="admin-shell" style={{ display: 'grid', placeItems: 'center' }}>
        <p>Vérification de session Neon Auth…</p>
      </div>
    );
  }

  if (!session?.user) {
    return (
      <div className="admin-shell" style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
        <div className="admin-card" style={{ width: 'min(440px, 100%)', padding: 34 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
            <div className="karma-brand" style={{ fontSize: 20 }}>
              <span className="karma-brand-mark">L</span>
              LUXY <span className="accent">ADMIN</span>
            </div>
            <button type="button" className="outline-btn" style={{ height: 34, padding: '0 14px' }} onClick={onBackToStore}>
              <ArrowLeft size={14} /> Boutique
            </button>
          </div>

          <h2 style={{ fontSize: 22, marginBottom: 6 }}>
            {authMode === 'signin' ? 'Connexion Administrateur' : 'Créer un compte Admin'}
          </h2>
          <p style={{ fontSize: 13, color: 'var(--karma-body)', marginBottom: 22 }}>
            Authentification sécurisée via <strong>Neon Auth</strong> (Managed Better Auth).
          </p>

          <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {authMode === 'signup' && (
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                  Nom complet
                </label>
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
              <label style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                Email
              </label>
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
              <label style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                Mot de passe
              </label>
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

            {authError && (
              <div style={{ padding: '10px 12px', borderRadius: 8, background: '#fee2e2', color: '#991b1b', fontSize: 12 }}>
                {authError}
              </div>
            )}

            <button type="submit" className="primary-btn" style={{ width: '100%', marginTop: 6 }}>
              {authMode === 'signin' ? 'Se connecter' : 'Créer le compte & entrer'}
            </button>
          </form>

          <div style={{ marginTop: 18, textAlign: 'center', fontSize: 13 }}>
            {authMode === 'signin' ? (
              <button
                type="button"
                style={{ color: 'var(--karma-orange)', fontWeight: 500 }}
                onClick={() => {
                  setAuthMode('signup');
                  setAuthError('');
                }}
              >
                Premier accès ? Créer un compte Admin
              </button>
            ) : (
              <button
                type="button"
                style={{ color: 'var(--karma-orange)', fontWeight: 500 }}
                onClick={() => {
                  setAuthMode('signin');
                  setAuthError('');
                }}
              >
                Déjà inscrit ? Se connecter
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const stats = overview?.stats || {};

  return (
    <div className="admin-shell">
      {/* Top Bar */}
      <header className="admin-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div className="karma-brand" style={{ color: '#fff', fontSize: 20 }}>
            <span className="karma-brand-mark">L</span>
            LUXY <span className="accent">ADMIN</span>
          </div>
          <span style={{ fontSize: 12, opacity: 0.7 }}>
            Connecté : {session.user.email}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            type="button"
            className="outline-btn"
            style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.22)', height: 36, padding: '0 16px' }}
            onClick={onBackToStore}
          >
            <ArrowLeft size={14} /> Voir la boutique
          </button>
          <button
            type="button"
            className="outline-btn"
            style={{ color: '#ffb4a2', borderColor: 'rgba(255,180,162,0.35)', height: 36, padding: '0 14px' }}
            onClick={handleSignOut}
          >
            <LogOut size={14} /> Déconnexion
          </button>
        </div>
      </header>

      <div className="admin-container">
        {toast && (
          <div
            style={{
              marginBottom: 18,
              padding: '12px 18px',
              borderRadius: 10,
              background: '#171920',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: 13,
            }}
          >
            <CheckCircle2 size={16} color="#ffba00" />
            {toast}
          </div>
        )}

        {/* Neon Services Live Strip */}
        <div
          className="admin-card"
          style={{
            marginBottom: 22,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '14px 20px',
          }}
        >
          <strong style={{ fontSize: 13 }}>Infrastructure Neon (production) :</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <span className="status-pill" style={{ background: health?.postgres?.connected ? '#dcfce7' : '#fee2e2', color: '#166534' }}>
              <Database size={13} /> Postgres {health?.postgres?.connected ? 'Connecté' : 'Hors ligne'}
            </span>
            <span className="status-pill" style={{ background: '#dcfce7', color: '#166534' }}>
              <ShieldCheck size={13} /> Neon Auth Actif
            </span>
            <span className="status-pill" style={{ background: health?.realtime?.configured ? '#dcfce7' : '#fef3c7', color: '#166534' }}>
              <Radio size={13} /> Realtime {health?.realtime?.configured ? 'Actif' : 'Off'}
            </span>
            <span
              className="status-pill"
              style={{
                background: aiStatus?.enabledModels > 0 ? '#dcfce7' : '#fef3c7',
                color: aiStatus?.enabledModels > 0 ? '#166534' : '#92400e',
              }}
            >
              <Sparkles size={13} /> AI Gateway{' '}
              {aiStatus?.enabledModels > 0 ? `${aiStatus.enabledModels} modèles` : 'Crédits requis'}
            </span>
          </div>
        </div>

        {/* KPI Grid */}
        <div className="admin-kpi-grid">
          <div className="admin-card">
            <div style={{ fontSize: 12, color: 'var(--karma-body)' }}>Catalogue Total</div>
            <div style={{ fontSize: 30, fontWeight: 700, fontFamily: 'Poppins' }}>
              {stats.total_products ?? products.length}
            </div>
            <div style={{ fontSize: 12, color: 'var(--karma-orange)' }}>
              {stats.watches_count ?? 0} montres · {stats.shoes_count ?? 0} chaussures
            </div>
          </div>

          <div className="admin-card">
            <div style={{ fontSize: 12, color: 'var(--karma-body)' }}>Commandes</div>
            <div style={{ fontSize: 30, fontWeight: 700, fontFamily: 'Poppins' }}>
              {stats.total_orders ?? orders.length}
            </div>
            <div style={{ fontSize: 12, color: '#2563eb' }}>Synchronisées Postgres</div>
          </div>

          <div className="admin-card">
            <div style={{ fontSize: 12, color: 'var(--karma-body)' }}>Chiffre d’affaires</div>
            <div style={{ fontSize: 30, fontWeight: 700, fontFamily: 'Poppins' }}>
              {Number(stats.total_revenue || 0).toLocaleString('fr-FR')} €
            </div>
            <div style={{ fontSize: 12, color: '#16a34a' }}>Hors annulées</div>
          </div>

          <div className="admin-card">
            <div style={{ fontSize: 12, color: 'var(--karma-body)' }}>Alertes Stock Bas</div>
            <div style={{ fontSize: 30, fontWeight: 700, fontFamily: 'Poppins' }}>
              {stats.low_stock_count ?? 0}
            </div>
            <div style={{ fontSize: 12, color: '#dc2626' }}>Stock ≤ 5 unités</div>
          </div>
        </div>

        {/* Navigation Tabs + Quick Post Buttons */}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14, marginBottom: 20 }}>
          <div className="catalog-tabs">
            <button
              type="button"
              className={`catalog-tab ${tab === 'products' ? 'is-active' : ''}`}
              onClick={() => setTab('products')}
            >
              <Package size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              Montres &amp; Chaussures ({products.length})
            </button>
            <button
              type="button"
              className={`catalog-tab ${tab === 'orders' ? 'is-active' : ''}`}
              onClick={() => setTab('orders')}
            >
              <ShoppingBag size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              Commandes ({orders.length})
            </button>
            <button
              type="button"
              className={`catalog-tab ${tab === 'newsletter' ? 'is-active' : ''}`}
              onClick={() => setTab('newsletter')}
            >
              <Users size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              Newsletter ({overview?.subscribers?.length ?? 0})
            </button>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="primary-btn" style={{ height: 42, padding: '0 20px' }} onClick={() => openCreateModal('montres')}>
              <Plus size={15} /> Poster une Montre
            </button>
            <button type="button" className="primary-btn" style={{ height: 42, padding: '0 20px' }} onClick={() => openCreateModal('chaussures')}>
              <Plus size={15} /> Poster une Chaussure
            </button>
          </div>
        </div>

        {/* TAB 1: PRODUCTS */}
        {tab === 'products' && (
          <div className="admin-card" style={{ padding: 0, overflowX: 'auto' }}>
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
                {products.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <img
                          src={p.image_url}
                          alt={p.name}
                          style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'cover', background: '#f5f5fa' }}
                        />
                        <div>
                          <div style={{ fontWeight: 600 }}>{p.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--karma-body)' }}>{p.tag || 'Standard'}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span
                        className="status-pill"
                        style={{
                          background: p.category === 'montres' ? '#fef3c7' : '#e0e7ff',
                          color: p.category === 'montres' ? '#92400e' : '#3730a3',
                          textTransform: 'capitalize',
                        }}
                      >
                        {p.category}
                      </span>
                    </td>
                    <td>
                      <strong>{Number(p.price).toFixed(0)} €</strong>
                      {p.old_price && (
                        <span style={{ marginLeft: 6, color: '#aaa', textDecoration: 'line-through', fontSize: 12 }}>
                          {Number(p.old_price).toFixed(0)} €
                        </span>
                      )}
                    </td>
                    <td>
                      <span style={{ fontWeight: 600, color: p.stock <= 5 ? '#dc2626' : '#16a34a' }}>
                        {p.stock}
                      </span>
                    </td>
                    <td>
                      <span
                        className="status-pill"
                        style={{
                          background: p.published ? '#dcfce7' : '#f3f4f6',
                          color: p.published ? '#166534' : '#6b7280',
                        }}
                      >
                        {p.published ? 'Publié' : 'Brouillon'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="outline-btn"
                          style={{ height: 32, padding: '0 10px' }}
                          onClick={() => openEditModal(p)}
                          title="Modifier"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="outline-btn"
                          style={{ height: 32, padding: '0 10px', color: '#dc2626', borderColor: '#fecaca' }}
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
        )}

        {/* TAB 2: ORDERS */}
        {tab === 'orders' && (
          <div className="admin-card" style={{ padding: 0, overflowX: 'auto' }}>
            {orders.length === 0 ? (
              <p style={{ padding: 28, textAlign: 'center' }}>Aucune commande pour le moment.</p>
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
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <strong>{o.order_number}</strong>
                        <div style={{ fontSize: 11, color: '#888' }}>
                          {new Date(o.created_at).toLocaleString('fr-FR')}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{o.customer_name}</div>
                        <div style={{ fontSize: 11, color: '#777' }}>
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
                        <strong>{Number(o.total_amount).toLocaleString('fr-FR')} €</strong>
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
        )}

        {/* TAB 3: NEWSLETTER */}
        {tab === 'newsletter' && (
          <div className="admin-card">
            <h4 style={{ marginBottom: 14 }}>Inscrits à la newsletter</h4>
            {(overview?.subscribers || []).length === 0 ? (
              <p>Aucun inscrit pour l’instant.</p>
            ) : (
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10 }}>
                {overview.subscribers.map((s) => (
                  <li key={s.id} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #eee', paddingBottom: 8 }}>
                    <span>{s.email}</span>
                    <span style={{ fontSize: 12, color: '#888' }}>{new Date(s.created_at).toLocaleDateString('fr-FR')}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* CREATE / EDIT PRODUCT MODAL */}
      {modalOpen && (
        <>
          <div className="backdrop" onClick={() => setModalOpen(false)} />
          <div className="modal-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h3 style={{ fontSize: 22 }}>
                {form.id ? 'Modifier le produit' : 'Poster un nouveau produit'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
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
                    placeholder="Nouveauté, Best-Seller, -20%..."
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
                  placeholder={form.category === 'montres' ? 'Ex. Luxy Chrono Gold 40' : 'Ex. Karma Runner Suede Sable'}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Prix (€) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    className="admin-input"
                    value={form.price}
                    onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Ancien prix barré (€)</label>
                  <input
                    type="number"
                    step="0.01"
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

              {/* Photo Upload or URL */}
              <div style={{ display: 'grid', gridTemplateColumns: '84px 1fr', gap: 14, alignItems: 'center' }}>
                <img
                  src={form.image_url}
                  alt="Aperçu"
                  style={{ width: 84, height: 84, borderRadius: 10, objectFit: 'cover', border: '1px solid #eee' }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Image produit (Upload ou URL)</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="admin-input"
                      value={form.image_url}
                      onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
                      placeholder="/images/..."
                    />
                    <label
                      className="outline-btn"
                      style={{ height: 42, padding: '0 14px', cursor: 'pointer', flexShrink: 0 }}
                    >
                      <Upload size={14} /> {uploading ? '…' : 'Importer'}
                      <input type="file" accept="image/*" hidden onChange={handleImageFile} />
                    </label>
                  </div>
                </div>
              </div>

              {/* Description + Neon AI Gateway Button */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Description</label>
                  <button
                    type="button"
                    className="outline-btn"
                    style={{ height: 30, padding: '0 12px', fontSize: 11 }}
                    onClick={handleGenerateAI}
                    disabled={aiLoading}
                  >
                    <Sparkles size={13} /> {aiLoading ? 'Génération…' : 'Rédiger avec Neon AI'}
                  </button>
                </div>
                <textarea
                  rows={3}
                  className="admin-textarea"
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Décrivez les matières, finitions et sensations..."
                />
                {aiNotice && (
                  <p style={{ fontSize: 11, color: '#92400e', marginTop: 4 }}>{aiNotice}</p>
                )}
              </div>

              {/* Category-specific fields */}
              {form.category === 'montres' ? (
                <div style={{ padding: 14, borderRadius: 10, background: '#fafbfe', border: '1px solid #eef0f6' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Watch size={14} /> Caractéristiques Horlogères
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <input
                      className="admin-input"
                      placeholder="Diamètre (ex. 40 mm)"
                      value={form.diameter}
                      onChange={(e) => setForm((f) => ({ ...f, diameter: e.target.value }))}
                    />
                    <input
                      className="admin-input"
                      placeholder="Mouvement (ex. Automatique)"
                      value={form.movement}
                      onChange={(e) => setForm((f) => ({ ...f, movement: e.target.value }))}
                    />
                    <input
                      className="admin-input"
                      placeholder="Étanchéité (ex. 5 ATM)"
                      value={form.waterResistance}
                      onChange={(e) => setForm((f) => ({ ...f, waterResistance: e.target.value }))}
                    />
                    <input
                      className="admin-input"
                      placeholder="Bracelet (ex. Cuir taupe)"
                      value={form.strap}
                      onChange={(e) => setForm((f) => ({ ...f, strap: e.target.value }))}
                    />
                  </div>
                </div>
              ) : (
                <div style={{ padding: 14, borderRadius: 10, background: '#fafbfe', border: '1px solid #eef0f6' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 10 }}>
                    Pointures disponibles &amp; Matières
                  </div>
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
                    <input
                      className="admin-input"
                      placeholder="Matière (ex. Daim italien)"
                      value={form.material}
                      onChange={(e) => setForm((f) => ({ ...f, material: e.target.value }))}
                    />
                    <input
                      className="admin-input"
                      placeholder="Semelle (ex. Caoutchouc Air)"
                      value={form.sole}
                      onChange={(e) => setForm((f) => ({ ...f, sole: e.target.value }))}
                    />
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 13 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={form.published}
                    onChange={(e) => setForm((f) => ({ ...f, published: e.target.checked }))}
                  />
                  Publié sur le site public
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={form.is_deal}
                    onChange={(e) => setForm((f) => ({ ...f, is_deal: e.target.checked }))}
                  />
                  Afficher dans « Offres de la semaine »
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button type="button" className="outline-btn" onClick={() => setModalOpen(false)}>
                  Annuler
                </button>
                <button type="submit" className="primary-btn" disabled={saving}>
                  {saving ? 'Enregistrement…' : form.id ? 'Enregistrer' : 'Publier maintenant'}
                </button>
              </div>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
