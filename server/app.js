import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { createRealtime, rawSql } from '@neon/realtime/server';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

if (!process.env.VERCEL) {
  dotenv.config({ path: path.join(rootDir, '.env.local') });
  dotenv.config({ path: path.join(rootDir, '.env') });
}

function cleanPgUrl(url) {
  if (!url) return url;
  const u = new URL(url);
  u.searchParams.delete('channel_binding');
  return u.toString();
}

// 1. Lakebase Postgres (Pooled connection, parameterized queries everywhere against SQLi)
const pool = new pg.Pool({
  connectionString: cleanPgUrl(process.env.DATABASE_URL),
  max: process.env.VERCEL ? 5 : 10,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 15000,
});

// 2. Strict JWT Verification (EdDSA only, prevents algorithm confusion / alg:none attacks)
const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
const JWKS = jwksUrl ? createRemoteJWKSet(new URL(jwksUrl)) : null;

async function verifyNeonAuth(c) {
  const authHeader = c.req.header('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || token.length > 4096 || !JWKS) return null;
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      algorithms: ['EdDSA'],
    });
    return payload;
  } catch {
    return null;
  }
}

async function requireAuth(c) {
  const user = await verifyNeonAuth(c);
  if (!user || !user.email) {
    return { error: c.json({ error: 'Connexion requise pour effectuer cette action.' }, 401) };
  }
  return { user };
}

async function requireAdmin(c) {
  const auth = await requireAuth(c);
  if (auth.error) return auth;
  const email = String(auth.user.email).toLowerCase();
  const { rows } = await pool.query(`SELECT email FROM admin_users WHERE lower(email) = $1`, [email]);
  if (rows.length === 0) {
    return {
      error: c.json(
        { error: 'Accès refusé : cet espace est réservé à l’administrateur.' },
        403
      ),
    };
  }
  return { user: auth.user };
}

// 3. Realtime query sealer
const realtime = process.env.NEON_REALTIME_SECRET
  ? createRealtime({
      secret: process.env.NEON_REALTIME_SECRET,
      db: 'neondb',
    })
  : null;

// 4. Sliding-Window Rate Limiter (Anti-DDoS / Anti-Spam / Brute-Force Protection)
const rateBuckets = new Map();
function createRateLimiter({ windowMs, max, keyPrefix }) {
  return async (c, next) => {
    const fwd = c.req.header('x-forwarded-for') || c.req.header('x-real-ip') || 'local';
    const ip = fwd.split(',')[0].trim();
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key) || { count: 0, resetAt: now + windowMs };

    if (now > bucket.resetAt) {
      bucket.count = 0;
      bucket.resetAt = now + windowMs;
    }
    bucket.count += 1;
    rateBuckets.set(key, bucket);

    // Opportunistic cleanup to keep memory bounded
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets.entries()) {
        if (now > v.resetAt) rateBuckets.delete(k);
      }
    }

    const remaining = Math.max(0, max - bucket.count);
    c.header('X-RateLimit-Limit', String(max));
    c.header('X-RateLimit-Remaining', String(remaining));

    if (bucket.count > max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      c.header('Retry-After', String(retryAfter));
      return c.json(
        { error: 'Trop de requêtes. Veuillez patienter quelques instants avant de réessayer.' },
        429
      );
    }
    await next();
  };
}

// 5. Validation & Sanitization helpers
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function sanitizeText(val, maxLen = 300) {
  return String(val ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function isSafeImageUrl(url) {
  const s = String(url || '').trim();
  if (!s || s.length > 1024) return false;
  if (s.startsWith('blob:') || s.startsWith('javascript:') || s.startsWith('data:')) return false;
  return (
    s.startsWith('/images/') ||
    s.startsWith('/api/media/') ||
    s.startsWith('https://res.cloudinary.com/')
  );
}

function sanitizeSpecs(rawSpecs) {
  if (!rawSpecs || typeof rawSpecs !== 'object') return {};
  const clean = { ...rawSpecs };
  if (Array.isArray(clean.colors)) {
    clean.colors = clean.colors.slice(0, 6).map((c) => {
      const entry = {
        name: sanitizeText(c?.name, 40),
        hex: /^#[0-9a-fA-F]{3,8}$/.test(String(c?.hex || '')) ? String(c.hex) : '#1C1B19',
      };
      if (c?.image_url && isSafeImageUrl(c.image_url)) {
        entry.image_url = String(c.image_url).trim();
      }
      return entry;
    });
  }
  return clean;
}

function parsePositiveId(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Allowed CORS Origins (exact allowlist — never reflect arbitrary domains)
const ALLOWED_ORIGINS = new Set(
  [
    'https://luxy-navy.vercel.app',
    process.env.APP_ORIGIN,
    !process.env.VERCEL ? 'http://localhost:5173' : null,
  ].filter(Boolean)
);

export const app = new Hono();

// Global Security Headers on every API response
app.use('*', async (c, next) => {
  await next();
  c.header('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  c.header('X-Permitted-Cross-Domain-Policies', 'none');
});

// Strict CORS
app.use(
  '/api/*',
  cors({
    origin: (origin) => {
      if (!origin) return 'https://luxy-navy.vercel.app';
      return ALLOWED_ORIGINS.has(origin) ? origin : '';
    },
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  })
);

// Request Body Size Guard (prevents memory exhaustion DoS)
app.use('/api/*', async (c, next) => {
  const cl = Number(c.req.header('content-length') || 0);
  const maxBytes = c.req.path === '/api/upload' ? 5 * 1024 * 1024 : 256 * 1024;
  if (cl > maxBytes) {
    return c.json({ error: 'Requête trop volumineuse.' }, 413);
  }
  await next();
});

// Tiered Rate Limiters
app.use('/api/*', createRateLimiter({ windowMs: 60_000, max: 120, keyPrefix: 'api' }));
app.use('/api/orders', createRateLimiter({ windowMs: 15 * 60_000, max: 12, keyPrefix: 'orders' }));
app.use('/api/newsletter', createRateLimiter({ windowMs: 15 * 60_000, max: 10, keyPrefix: 'nl' }));
app.use('/api/admin/*', createRateLimiter({ windowMs: 60_000, max: 40, keyPrefix: 'admin' }));
app.use('/api/upload*', createRateLimiter({ windowMs: 60_000, max: 25, keyPrefix: 'upload' }));

// Global error handler (never expose SQL or internal stack traces)
app.onError((err, c) => {
  console.error('[LUXY API ERROR]', err?.message || err);
  return c.json({ error: 'Une erreur interne est survenue. Veuillez réessayer.' }, 500);
});

// Serve persistent uploaded images from database (fallback)
app.get('/api/media/:id', async (c) => {
  const id = parsePositiveId(c.req.param('id'));
  if (!id) return c.notFound();
  const { rows } = await pool.query(`SELECT mime_type, data FROM media_assets WHERE id = $1`, [id]);
  if (!rows[0]) return c.notFound();
  return new Response(rows[0].data, {
    headers: {
      'Content-Type': rows[0].mime_type,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

// Minimal Health Endpoint (no internal URLs or counts leaked publicly)
app.get('/api/health', async (c) => {
  try {
    await pool.query('SELECT 1');
    return c.json({ ok: true });
  } catch {
    return c.json({ ok: false }, 503);
  }
});

// Verify current JWT + admin status
app.get('/api/auth/me', async (c) => {
  const user = await verifyNeonAuth(c);
  if (!user) return c.json({ authenticated: false, user: null, isAdmin: false }, 401);
  const email = String(user.email || '').toLowerCase();
  const { rows } = await pool.query(`SELECT email FROM admin_users WHERE lower(email) = $1`, [email]);
  return c.json({
    authenticated: true,
    user: { email: user.email, name: user.name || '' },
    isAdmin: rows.length > 0,
  });
});

// One-time Admin bootstrap check & claim (only works when 0 admins exist)
app.get('/api/admin/bootstrap-status', async (c) => {
  const { rows } = await pool.query(`SELECT COUNT(*)::int AS count FROM admin_users`);
  return c.json({ hasAdmin: rows[0].count > 0 });
});

app.post('/api/admin/claim-first-admin', async (c) => {
  const auth = await requireAuth(c);
  if (auth.error) return auth.error;
  const email = String(auth.user.email).toLowerCase();

  const { rows } = await pool.query(`SELECT COUNT(*)::int AS count FROM admin_users`);
  if (rows[0].count > 0) {
    const existing = await pool.query(`SELECT email FROM admin_users WHERE lower(email) = $1`, [email]);
    if (existing.rows.length > 0) return c.json({ isAdmin: true, email });
    return c.json({ error: 'Accès administrateur verrouillé.' }, 403);
  }

  await pool.query(`INSERT INTO admin_users (email) VALUES ($1) ON CONFLICT DO NOTHING`, [email]);
  return c.json({ isAdmin: true, email, claimed: true }, 201);
});

// ---------------- CUSTOMER ACCOUNT PERSISTENCE ----------------
app.get('/api/me/state', async (c) => {
  const auth = await requireAuth(c);
  if (auth.error) return auth.error;
  const email = String(auth.user.email).toLowerCase();
  const { rows } = await pool.query(
    `SELECT cart, wishlist, updated_at FROM user_state WHERE user_email = $1`,
    [email]
  );
  return c.json(rows[0] || { cart: [], wishlist: [] });
});

app.put('/api/me/state', async (c) => {
  const auth = await requireAuth(c);
  if (auth.error) return auth.error;
  const email = String(auth.user.email).toLowerCase();
  const body = await c.req.json();
  const cart = Array.isArray(body.cart) ? body.cart.slice(0, 50) : [];
  const wishlist = Array.isArray(body.wishlist) ? body.wishlist.slice(0, 100) : [];

  await pool.query(
    `INSERT INTO user_state (user_email, cart, wishlist, updated_at)
     VALUES ($1, $2::jsonb, $3::jsonb, now())
     ON CONFLICT (user_email)
     DO UPDATE SET cart = EXCLUDED.cart, wishlist = EXCLUDED.wishlist, updated_at = now()`,
    [email, JSON.stringify(cart), JSON.stringify(wishlist)]
  );
  return c.json({ saved: true });
});

app.get('/api/me/orders', async (c) => {
  const auth = await requireAuth(c);
  if (auth.error) return auth.error;
  const email = String(auth.user.email).toLowerCase();

  const { rows } = await pool.query(
    `SELECT o.id, o.order_number, o.status, o.total_amount, o.created_at,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', oi.id,
                  'product_id', oi.product_id,
                  'product_name', oi.product_name,
                  'variant', oi.variant,
                  'unit_price', oi.unit_price,
                  'quantity', oi.quantity
                )
              ) FILTER (WHERE oi.id IS NOT NULL),
              '[]'::json
            ) AS items
     FROM orders o
     LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE lower(o.user_email) = $1 OR lower(o.customer_email) = $1
     GROUP BY o.id
     ORDER BY o.id DESC
     LIMIT 50`,
    [email]
  );
  return c.json(rows);
});

// ---------------- REALTIME SEALED QUERIES ----------------
app.post('/api/realtime/products', async (c) => {
  if (!realtime) return c.json({ error: 'Service temps réel indisponible.' }, 503);
  const query = rawSql(
    `SELECT id, slug, name, category, tag, price, old_price, description, image_url, specs, stock, featured, is_deal, published, created_at FROM products WHERE published = true ORDER BY id DESC`
  );
  return c.json(await realtime.seal({ query }));
});

app.post('/api/realtime/orders', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;
  if (!realtime) return c.json({ error: 'Service temps réel indisponible.' }, 503);
  const query = rawSql(
    `SELECT id, order_number, customer_name, customer_email, customer_phone, shipping_address, city, status, total_amount, created_at FROM orders ORDER BY id DESC LIMIT 100`
  );
  return c.json(await realtime.seal({ query }));
});

// ---------------- PRODUCTS CRUD ----------------
app.get('/api/products', async (c) => {
  const wantsAll = c.req.query('all') === '1';
  let includeDrafts = false;
  if (wantsAll) {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    includeDrafts = true;
  }

  const category = c.req.query('category');
  const params = [];
  const clauses = [];

  if (!includeDrafts) clauses.push('published = true');
  if (category === 'montres' || category === 'chaussures') {
    params.push(category);
    clauses.push(`category = $${params.length}`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT id, slug, name, category, tag, price, old_price, description, image_url, specs, stock, featured, is_deal, published, created_at
     FROM products ${where} ORDER BY id DESC`,
    params
  );
  return c.json(rows);
});

app.post('/api/products', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const body = await c.req.json();
  const name = sanitizeText(body.name, 140);
  const category = body.category === 'chaussures' ? 'chaussures' : 'montres';
  const price = Number(body.price);
  if (!name || !Number.isFinite(price) || price <= 0 || price > 100_000_000) {
    return c.json({ error: 'Nom et prix valide requis.' }, 400);
  }
  const imageUrl = isSafeImageUrl(body.image_url) ? body.image_url.trim() : '/images/watch-ivory.jpg';

  const slugBase = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const slug = `${slugBase || 'article'}-${crypto.randomBytes(2).toString('hex')}`;

  const { rows } = await pool.query(
    `INSERT INTO products (slug, name, category, tag, price, old_price, description, image_url, specs, stock, featured, is_deal, published)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13)
     RETURNING *, pg_current_xact_id()::text AS txid`,
    [
      slug,
      name,
      category,
      sanitizeText(body.tag, 40),
      price,
      body.old_price && Number(body.old_price) > 0 ? Number(body.old_price) : null,
      sanitizeText(body.description, 1500),
      imageUrl,
      JSON.stringify(sanitizeSpecs(body.specs)),
      Math.max(0, Math.min(10000, Number.isFinite(Number(body.stock)) ? Math.floor(Number(body.stock)) : 10)),
      Boolean(body.featured),
      Boolean(body.is_deal),
      body.published !== false,
    ]
  );

  return c.json(rows[0], 201);
});

app.put('/api/products/:id', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const id = parsePositiveId(c.req.param('id'));
  if (!id) return c.json({ error: 'Identifiant invalide.' }, 400);
  const body = await c.req.json();

  const safeImg =
    body.image_url !== undefined ? (isSafeImageUrl(body.image_url) ? body.image_url.trim() : null) : null;

  const { rows } = await pool.query(
    `UPDATE products
     SET name = COALESCE($1, name),
         category = COALESCE($2, category),
         tag = COALESCE($3, tag),
         price = COALESCE($4, price),
         old_price = $5,
         description = COALESCE($6, description),
         image_url = COALESCE($7, image_url),
         specs = COALESCE($8::jsonb, specs),
         stock = COALESCE($9, stock),
         featured = COALESCE($10, featured),
         is_deal = COALESCE($11, is_deal),
         published = COALESCE($12, published)
     WHERE id = $13
     RETURNING *, pg_current_xact_id()::text AS txid`,
    [
      body.name !== undefined ? sanitizeText(body.name, 140) : null,
      body.category === 'montres' || body.category === 'chaussures' ? body.category : null,
      body.tag !== undefined ? sanitizeText(body.tag, 40) : null,
      body.price !== undefined && Number(body.price) > 0 ? Number(body.price) : null,
      body.old_price !== undefined && body.old_price !== '' && Number(body.old_price) > 0
        ? Number(body.old_price)
        : null,
      body.description !== undefined ? sanitizeText(body.description, 1500) : null,
      safeImg,
      body.specs ? JSON.stringify(sanitizeSpecs(body.specs)) : null,
      body.stock !== undefined ? Math.max(0, Math.min(10000, Math.floor(Number(body.stock)))) : null,
      body.featured !== undefined ? Boolean(body.featured) : null,
      body.is_deal !== undefined ? Boolean(body.is_deal) : null,
      body.published !== undefined ? Boolean(body.published) : null,
      id,
    ]
  );

  if (!rows[0]) return c.json({ error: 'Produit introuvable.' }, 404);
  return c.json(rows[0]);
});

app.delete('/api/products/:id', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const id = parsePositiveId(c.req.param('id'));
  if (!id) return c.json({ error: 'Identifiant invalide.' }, 400);
  const { rows } = await pool.query(
    `DELETE FROM products WHERE id = $1 RETURNING id, pg_current_xact_id()::text AS txid`,
    [id]
  );
  if (!rows[0]) return c.json({ error: 'Produit introuvable.' }, 404);
  return c.json({ deleted: true, ...rows[0] });
});

// ---------------- CLOUDINARY SIGNED DIRECT UPLOAD + FALLBACK ----------------
function getCloudinaryConfig() {
  let cloudName = process.env.CLOUDINARY_CLOUD_NAME || '';
  let apiKey = process.env.CLOUDINARY_API_KEY || '';
  let apiSecret = process.env.CLOUDINARY_API_SECRET || '';
  if ((!cloudName || !apiKey || !apiSecret) && process.env.CLOUDINARY_URL) {
    try {
      const parsed = new URL(process.env.CLOUDINARY_URL);
      cloudName = cloudName || parsed.hostname;
      apiKey = apiKey || decodeURIComponent(parsed.username);
      apiSecret = apiSecret || decodeURIComponent(parsed.password);
    } catch {
      // ignore malformed url
    }
  }
  return { cloudName, apiKey, apiSecret };
}

app.post('/api/upload/signature', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  if (!cloudName || !apiKey || !apiSecret) {
    return c.json({ configured: false }, 200);
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = 'luxy';
  const toSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(toSign).digest('hex');

  return c.json({
    configured: true,
    cloudName,
    apiKey,
    timestamp,
    folder,
    signature,
  });
});

app.post('/api/upload', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const body = await c.req.json();
  const dataUrl = String(body.dataUrl || '');
  const match = dataUrl.match(/^data:(image\/(png|jpeg|jpg|webp));base64,(.+)$/);
  if (!match) {
    return c.json({ error: 'Format image invalide (PNG, JPG ou WEBP attendu).' }, 400);
  }
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const buffer = Buffer.from(match[3], 'base64');
  if (buffer.length > 3.5 * 1024 * 1024) {
    return c.json({ error: 'Image trop lourde (taille maximale : 3,5 Mo).' }, 400);
  }
  const { rows } = await pool.query(
    `INSERT INTO media_assets (mime_type, data) VALUES ($1, $2) RETURNING id`,
    [mimeType, buffer]
  );
  return c.json({ url: `/api/media/${rows[0].id}` }, 201);
});

// ---------------- ORDERS (SERVER-SIDE AUTHORITATIVE PRICE VERIFICATION) ----------------
app.get('/api/orders', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const { rows: orders } = await pool.query(
    `SELECT o.*,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', oi.id,
                  'product_id', oi.product_id,
                  'product_name', oi.product_name,
                  'variant', oi.variant,
                  'unit_price', oi.unit_price,
                  'quantity', oi.quantity
                )
              ) FILTER (WHERE oi.id IS NOT NULL),
              '[]'::json
            ) AS items
     FROM orders o
     LEFT JOIN order_items oi ON oi.order_id = o.id
     GROUP BY o.id
     ORDER BY o.id DESC
     LIMIT 100`
  );
  return c.json(orders);
});

app.post('/api/orders', async (c) => {
  const body = await c.req.json();
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
  const customerName = sanitizeText(body.customer_name, 120);
  const shippingAddress = sanitizeText(body.shipping_address, 250);
  const city = sanitizeText(body.city, 100);
  const customerPhone = sanitizeText(body.customer_phone, 40);
  const customerNote = sanitizeText(body.customer_note, 500);

  if (!customerName || !shippingAddress || !city || rawItems.length === 0) {
    return c.json({ error: 'Nom, adresse, ville et panier requis.' }, 400);
  }

  const authUser = await verifyNeonAuth(c);
  const userEmail = authUser?.email ? String(authUser.email).toLowerCase() : '';
  const rawEmail = sanitizeText(body.customer_email, 160);
  const customerEmail =
    rawEmail && EMAIL_RE.test(rawEmail) ? rawEmail.toLowerCase() : userEmail || 'whatsapp@client.local';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Recompute authoritative unit prices from Postgres (prevents client-side price tampering!)
    const verifiedItems = [];
    let totalAmount = 0;

    for (const item of rawItems) {
      const qty = Math.max(1, Math.min(20, Math.floor(Number(item.qty || item.quantity || 1))));
      const productId = parsePositiveId(item.id);
      const duoPackId = parsePositiveId(item.duo_pack_id);
      const variant = sanitizeText(item.variant, 100);

      if (duoPackId) {
        const { rows: dpRows } = await client.query(
          `SELECT dp.*, w.price AS watch_price, s.price AS shoe_price
           FROM duo_packs dp
           JOIN products w ON w.id = dp.watch_id
           JOIN products s ON s.id = dp.shoe_id
           WHERE dp.id = $1 AND dp.published = true`,
          [duoPackId]
        );
        if (!dpRows[0]) {
          await client.query('ROLLBACK');
          return c.json({ error: 'Un pack duo du panier n’est plus disponible.' }, 400);
        }
        const dp = dpRows[0];
        const regular = Number(dp.watch_price) + Number(dp.shoe_price);
        const unitPrice = dp.custom_price
          ? Number(dp.custom_price)
          : Math.round(regular * (1 - (dp.discount_percent || 15) / 100));
        totalAmount += unitPrice * qty;
        verifiedItems.push({
          product_id: dp.watch_id,
          product_name: dp.title,
          variant,
          unit_price: unitPrice,
          quantity: qty,
        });
      } else if (productId) {
        const { rows: pRows } = await client.query(
          `SELECT id, name, price, stock FROM products WHERE id = $1 AND published = true`,
          [productId]
        );
        if (!pRows[0]) {
          await client.query('ROLLBACK');
          return c.json({ error: 'Un article du panier n’est plus disponible.' }, 400);
        }
        const prod = pRows[0];
        const unitPrice = Number(prod.price);
        totalAmount += unitPrice * qty;
        verifiedItems.push({
          product_id: prod.id,
          product_name: prod.name,
          variant,
          unit_price: unitPrice,
          quantity: qty,
        });
      } else {
        await client.query('ROLLBACK');
        return c.json({ error: 'Article invalide dans le panier.' }, 400);
      }
    }

    const orderNumber = `LUX-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const { rows } = await client.query(
      `INSERT INTO orders (order_number, customer_name, customer_email, customer_phone, shipping_address, city, customer_note, user_email, total_amount)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id, order_number, status, total_amount, created_at, pg_current_xact_id()::text AS txid`,
      [
        orderNumber,
        customerName,
        customerEmail,
        customerPhone,
        shippingAddress,
        city,
        customerNote,
        userEmail,
        totalAmount,
      ]
    );
    const order = rows[0];

    for (const vi of verifiedItems) {
      await client.query(
        `INSERT INTO order_items (order_id, product_id, product_name, variant, unit_price, quantity)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [order.id, vi.product_id, vi.product_name, vi.variant, vi.unit_price, vi.quantity]
      );
      if (vi.product_id) {
        await client.query(
          `UPDATE products SET stock = GREATEST(0, stock - $1) WHERE id = $2`,
          [vi.quantity, vi.product_id]
        );
      }
    }

    await client.query('COMMIT');
    return c.json(order, 201);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[ORDER ERROR]', err?.message || err);
    return c.json({ error: 'Impossible d’enregistrer la commande.' }, 500);
  } finally {
    client.release();
  }
});

app.patch('/api/orders/:id', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const id = parsePositiveId(c.req.param('id'));
  if (!id) return c.json({ error: 'Identifiant invalide.' }, 400);
  const { status } = await c.req.json();
  const allowed = ['en_attente', 'confirmee', 'expediee', 'livree', 'annulee'];
  if (!allowed.includes(status)) {
    return c.json({ error: 'Statut invalide.' }, 400);
  }
  const { rows } = await pool.query(
    `UPDATE orders SET status = $1 WHERE id = $2 RETURNING *, pg_current_xact_id()::text AS txid`,
    [status, id]
  );
  if (!rows[0]) return c.json({ error: 'Commande introuvable.' }, 404);
  return c.json(rows[0]);
});

// ---------------- DUO PACKS CRUD ----------------
app.get('/api/duo-packs', async (c) => {
  const wantsAll = c.req.query('all') === '1';
  let includeAll = false;
  if (wantsAll) {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    includeAll = true;
  }
  const where = includeAll ? '' : 'WHERE dp.published = true';
  const { rows } = await pool.query(`
    SELECT dp.*,
           row_to_json(w.*) AS watch,
           row_to_json(s.*) AS shoe
    FROM duo_packs dp
    JOIN products w ON w.id = dp.watch_id
    JOIN products s ON s.id = dp.shoe_id
    ${where}
    ORDER BY dp.id DESC
  `);
  return c.json(rows);
});

app.post('/api/duo-packs', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;
  const body = await c.req.json();
  const watchId = parsePositiveId(body.watch_id);
  const shoeId = parsePositiveId(body.shoe_id);
  const title = sanitizeText(body.title, 160);
  if (!title || !watchId || !shoeId) {
    return c.json({ error: 'Titre, montre et chaussure requis.' }, 400);
  }
  const { rows } = await pool.query(
    `INSERT INTO duo_packs (title, badge, watch_id, shoe_id, discount_percent, custom_price, description, published)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING *`,
    [
      title,
      sanitizeText(body.badge || 'Offre Duo -15%', 50),
      watchId,
      shoeId,
      Math.max(0, Math.min(80, Number.isFinite(Number(body.discount_percent)) ? Math.floor(Number(body.discount_percent)) : 15)),
      body.custom_price !== undefined && body.custom_price !== '' && Number(body.custom_price) > 0
        ? Number(body.custom_price)
        : null,
      sanitizeText(body.description, 600),
      body.published !== false,
    ]
  );
  return c.json(rows[0], 201);
});

app.put('/api/duo-packs/:id', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;
  const id = parsePositiveId(c.req.param('id'));
  if (!id) return c.json({ error: 'Identifiant invalide.' }, 400);
  const body = await c.req.json();
  const { rows } = await pool.query(
    `UPDATE duo_packs
     SET title = COALESCE($1, title),
         badge = COALESCE($2, badge),
         watch_id = COALESCE($3, watch_id),
         shoe_id = COALESCE($4, shoe_id),
         discount_percent = COALESCE($5, discount_percent),
         custom_price = $6,
         description = COALESCE($7, description),
         published = COALESCE($8, published)
     WHERE id = $9
     RETURNING *`,
    [
      body.title !== undefined ? sanitizeText(body.title, 160) : null,
      body.badge !== undefined ? sanitizeText(body.badge, 50) : null,
      parsePositiveId(body.watch_id),
      parsePositiveId(body.shoe_id),
      body.discount_percent !== undefined ? Math.max(0, Math.min(80, Math.floor(Number(body.discount_percent)))) : null,
      body.custom_price !== undefined && body.custom_price !== '' && Number(body.custom_price) > 0
        ? Number(body.custom_price)
        : null,
      body.description !== undefined ? sanitizeText(body.description, 600) : null,
      body.published !== undefined ? Boolean(body.published) : null,
      id,
    ]
  );
  if (!rows[0]) return c.json({ error: 'Pack Duo introuvable.' }, 404);
  return c.json(rows[0]);
});

app.delete('/api/duo-packs/:id', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;
  const id = parsePositiveId(c.req.param('id'));
  if (!id) return c.json({ error: 'Identifiant invalide.' }, 400);
  const { rows } = await pool.query(`DELETE FROM duo_packs WHERE id = $1 RETURNING id`, [id]);
  if (!rows[0]) return c.json({ error: 'Pack Duo introuvable.' }, 404);
  return c.json({ deleted: true, id });
});

// ---------------- SITE SETTINGS CMS ----------------
app.put('/api/settings', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;
  const body = await c.req.json();
  const safeSettings = {
    heroTag: sanitizeText(body.heroTag, 80),
    heroTitle: sanitizeText(body.heroTitle, 140),
    heroDesc: sanitizeText(body.heroDesc, 500),
    heroBgImage: isSafeImageUrl(body.heroBgImage) ? body.heroBgImage.trim() : '/images/karma-banner-bg.jpg',
    heroShoeImage: isSafeImageUrl(body.heroShoeImage) ? body.heroShoeImage.trim() : '/images/karma-shoe-hero.png',
    heroWatchImage: isSafeImageUrl(body.heroWatchImage) ? body.heroWatchImage.trim() : '/images/watch-cutout.png',
    dealTitle: sanitizeText(body.dealTitle, 140),
    dealSubtitle: sanitizeText(body.dealSubtitle, 300),
    dealBgImage: isSafeImageUrl(body.dealBgImage) ? body.dealBgImage.trim() : '/images/shoe-espresso.jpg',
    dealEndsAt: sanitizeText(body.dealEndsAt, 60),
    duoBannerTitle: sanitizeText(body.duoBannerTitle, 80),
    duoBannerText: sanitizeText(body.duoBannerText, 240),
    whatsappNumber: String(body.whatsappNumber || '22892026792').replace(/[^0-9]/g, '').slice(0, 20),
  };

  const { rows } = await pool.query(
    `INSERT INTO site_settings (key, value, updated_at)
     VALUES ('site', $1::jsonb, now())
     ON CONFLICT (key)
     DO UPDATE SET value = EXCLUDED.value, updated_at = now()
     RETURNING key, value, updated_at`,
    [JSON.stringify(safeSettings)]
  );
  return c.json(rows[0]);
});

// ---------------- REVIEWS, FAQS, NEWSLETTER, SETTINGS ----------------
app.get('/api/storefront-meta', async (c) => {
  const [reviewsRes, faqsRes, settingsRes] = await Promise.all([
    pool.query(`SELECT id, author, piece, rating, quote, created_at FROM reviews WHERE published = true ORDER BY id DESC`),
    pool.query(`SELECT id, question, answer, sort_order FROM faqs ORDER BY sort_order ASC, id ASC`),
    pool.query(`SELECT key, value FROM site_settings`),
  ]);
  const settings = {};
  for (const row of settingsRes.rows) settings[row.key] = row.value;
  return c.json({
    reviews: reviewsRes.rows,
    faqs: faqsRes.rows,
    settings,
  });
});

app.post('/api/newsletter', async (c) => {
  const { email } = await c.req.json();
  const clean = sanitizeText(email, 160).toLowerCase();
  if (!EMAIL_RE.test(clean)) {
    return c.json({ error: 'Adresse e-mail invalide.' }, 400);
  }
  await pool.query(
    `INSERT INTO newsletter_subscribers (email) VALUES ($1) ON CONFLICT (email) DO NOTHING`,
    [clean]
  );
  return c.json({ subscribed: true }, 201);
});

app.get('/api/admin/overview', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const [stats, subscribers] = await Promise.all([
    pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM products) AS total_products,
        (SELECT COUNT(*)::int FROM products WHERE category = 'montres') AS watches_count,
        (SELECT COUNT(*)::int FROM products WHERE category = 'chaussures') AS shoes_count,
        (SELECT COUNT(*)::int FROM products WHERE stock <= 5) AS low_stock_count,
        (SELECT COUNT(*)::int FROM orders) AS total_orders,
        (SELECT COALESCE(SUM(total_amount), 0)::numeric FROM orders WHERE status != 'annulee') AS total_revenue
    `),
    pool.query(`SELECT id, email, created_at FROM newsletter_subscribers ORDER BY id DESC LIMIT 50`),
  ]);

  return c.json({
    stats: stats.rows[0],
    subscribers: subscribers.rows,
  });
});

// ---------------- AI COPY ASSISTANT (ADMIN ONLY) ----------------
app.get('/api/ai/status', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL;
  const token = process.env.NEON_AI_GATEWAY_TOKEN;
  if (!baseUrl || !token) {
    return c.json({ configured: false, reachable: false, enabledModels: 0 });
  }
  try {
    const res = await fetch(`${baseUrl}/v1/models`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    const models = Array.isArray(data.data) ? data.data : [];
    const enabled = models.filter((m) => m.enabled && (m.features?.chat || m.features?.responses));
    return c.json({
      configured: true,
      reachable: res.ok,
      enabledModels: enabled.length,
    });
  } catch {
    return c.json({ configured: true, reachable: false }, 502);
  }
});

app.post('/api/ai/generate-copy', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const body = await c.req.json();
  const name = sanitizeText(body.name, 120);
  const category = body.category === 'chaussures' ? 'chaussures' : 'montres';
  const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL;
  const token = process.env.NEON_AI_GATEWAY_TOKEN;

  try {
    const modelsRes = await fetch(`${baseUrl}/v1/models`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const modelsJson = await modelsRes.json();
    const enabled = (modelsJson.data || []).find(
      (m) => m.enabled && m.features?.chat && !m.expiration_date
    );

    if (!enabled) {
      const fallback =
        category === 'chaussures'
          ? `${name} : silhouette sculpturale alliant confort organique, matières nobles et semelle amorti souple pensée pour le quotidien.`
          : `${name} : garde-temps de précision aux finitions satinées, verre saphir résistant et allure intemporelle conçue pour durer.`;
      return c.json({
        source: 'fallback',
        description: fallback,
        notice: 'Suggestion générée automatiquement — vous pouvez l’ajuster librement.',
      });
    }

    const chatRes = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        model: enabled.id,
        messages: [
          {
            role: 'system',
            content:
              'Tu es rédacteur e-commerce luxe pour la maison LUXY (montres et chaussures). Réponds en français en 2 phrases fluides, élégantes et vendeuses, sans guillemets.',
          },
          {
            role: 'user',
            content: `Rédige une description produit pour : ${name} (catégorie : ${category}).`,
          },
        ],
        max_tokens: 120,
      }),
    });
    const chatJson = await chatRes.json();
    const text = chatJson.choices?.[0]?.message?.content?.trim();
    return c.json({ source: 'assistant', description: text || '' });
  } catch {
    return c.json({ error: 'Assistant indisponible pour le moment.' }, 502);
  }
});

export default app;
