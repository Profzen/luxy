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

// Load local env files in dev (Vercel injects process.env automatically in production)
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

// 1. Lakebase Postgres (Pooled connection for application traffic)
const pool = new pg.Pool({
  connectionString: cleanPgUrl(process.env.DATABASE_URL),
  max: process.env.VERCEL ? 5 : 10,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 15000,
});

// 2. Neon Auth JWKS verifier
const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
const JWKS = jwksUrl ? createRemoteJWKSet(new URL(jwksUrl)) : null;

async function verifyNeonAuth(c) {
  const authHeader = c.req.header('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !JWKS) return null;
  try {
    const { payload } = await jwtVerify(token, JWKS);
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
        { error: 'Accès refusé : ce compte est un compte client et non administrateur.' },
        403
      ),
    };
  }
  return { user: auth.user };
}

// 3. Neon Realtime server-side query sealer
const realtime = process.env.NEON_REALTIME_SECRET
  ? createRealtime({
      secret: process.env.NEON_REALTIME_SECRET,
      db: 'neondb',
    })
  : null;

export const app = new Hono();

app.use(
  '/api/*',
  cors({
    origin: (origin) => {
      if (!origin) return '*';
      if (
        origin.startsWith('http://localhost:') ||
        origin.endsWith('.vercel.app') ||
        (process.env.APP_ORIGIN && origin === process.env.APP_ORIGIN)
      ) {
        return origin;
      }
      return process.env.APP_ORIGIN || origin;
    },
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);

// Serve persistent uploaded images from Lakebase Postgres (works on both local & Vercel)
app.get('/api/media/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id)) return c.notFound();
  const { rows } = await pool.query(
    `SELECT mime_type, data FROM media_assets WHERE id = $1`,
    [id]
  );
  if (!rows[0]) return c.notFound();
  return new Response(rows[0].data, {
    headers: {
      'Content-Type': rows[0].mime_type,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
});

// Health & Neon Services Diagnostics
app.get('/api/health', async (c) => {
  try {
    const { rows } = await pool.query(
      `SELECT current_database() AS db, now() AS server_time, (SELECT COUNT(*)::int FROM products) AS products_count, (SELECT COUNT(*)::int FROM orders) AS orders_count`
    );
    return c.json({
      ok: true,
      runtime: process.env.VERCEL ? 'vercel' : 'local',
      postgres: { connected: true, ...rows[0] },
      auth: {
        configured: Boolean(process.env.NEON_AUTH_BASE_URL && process.env.NEON_AUTH_JWKS_URL),
        baseUrl: process.env.NEON_AUTH_BASE_URL || null,
      },
      realtime: {
        configured: Boolean(realtime && process.env.NEON_REALTIME_URL),
        url: process.env.NEON_REALTIME_URL || null,
      },
      aiGateway: {
        configured: Boolean(process.env.NEON_AI_GATEWAY_BASE_URL && process.env.NEON_AI_GATEWAY_TOKEN),
        baseUrl: process.env.NEON_AI_GATEWAY_BASE_URL || null,
      },
    });
  } catch (err) {
    return c.json({ ok: false, error: err.message }, 500);
  }
});

// Verify current Neon Auth JWT + admin status
app.get('/api/auth/me', async (c) => {
  const user = await verifyNeonAuth(c);
  if (!user) return c.json({ authenticated: false, user: null, isAdmin: false }, 401);
  const email = String(user.email || '').toLowerCase();
  const { rows } = await pool.query(`SELECT email FROM admin_users WHERE lower(email) = $1`, [email]);
  return c.json({ authenticated: true, user, isAdmin: rows.length > 0 });
});

// One-time Admin bootstrap check & claim (only works when 0 admins exist)
app.get('/api/admin/bootstrap-status', async (c) => {
  const { rows } = await pool.query(`SELECT COUNT(*)::int AS count FROM admin_users`);
  return c.json({ hasAdmin: rows[0].count > 0, adminCount: rows[0].count });
});

app.post('/api/admin/claim-first-admin', async (c) => {
  const auth = await requireAuth(c);
  if (auth.error) return auth.error;
  const email = String(auth.user.email).toLowerCase();

  const { rows } = await pool.query(`SELECT COUNT(*)::int AS count FROM admin_users`);
  if (rows[0].count > 0) {
    const existing = await pool.query(`SELECT email FROM admin_users WHERE lower(email) = $1`, [email]);
    if (existing.rows.length > 0) {
      return c.json({ isAdmin: true, email });
    }
    return c.json(
      { error: 'Un administrateur existe déjà. Les nouvelles inscriptions admin sont verrouillées.' },
      403
    );
  }

  await pool.query(`INSERT INTO admin_users (email) VALUES ($1) ON CONFLICT DO NOTHING`, [email]);
  return c.json({ isAdmin: true, email, claimed: true }, 201);
});

// ---------------- CUSTOMER ACCOUNT PERSISTENCE (OPTIONAL NEON AUTH) ----------------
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
  const cart = Array.isArray(body.cart) ? body.cart : [];
  const wishlist = Array.isArray(body.wishlist) ? body.wishlist : [];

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
     WHERE lower(o.user_email) = $1 OR lower(o.customer_email) = $1
     GROUP BY o.id
     ORDER BY o.id DESC
     LIMIT 50`,
    [email]
  );
  return c.json(rows);
});

// ---------------- NEON REALTIME SEALED QUERIES ----------------
app.post('/api/realtime/products', async (c) => {
  if (!realtime) {
    return c.json({ error: 'Neon Realtime non configuré' }, 503);
  }
  const query = rawSql(
    `SELECT id, slug, name, category, tag, price, old_price, description, image_url, specs, stock, featured, is_deal, published, created_at FROM products WHERE published = true ORDER BY id DESC`
  );
  const sealed = await realtime.seal({ query });
  return c.json(sealed);
});

app.post('/api/realtime/orders', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;
  if (!realtime) return c.json({ error: 'Neon Realtime non configuré' }, 503);
  const query = rawSql(
    `SELECT id, order_number, customer_name, customer_email, customer_phone, shipping_address, city, status, total_amount, created_at FROM orders ORDER BY id DESC LIMIT 100`
  );
  const sealed = await realtime.seal({ query });
  return c.json(sealed);
});

// ---------------- PRODUCTS CRUD ----------------
app.get('/api/products', async (c) => {
  const includeDrafts = c.req.query('all') === '1';
  const category = c.req.query('category');
  const params = [];
  const clauses = [];

  if (!includeDrafts) clauses.push('published = true');
  if (category && (category === 'montres' || category === 'chaussures')) {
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
  const name = String(body.name || '').trim();
  const category = body.category === 'chaussures' ? 'chaussures' : 'montres';
  const price = Number(body.price);
  if (!name || Number.isNaN(price) || price <= 0) {
    return c.json({ error: 'Nom et prix valide requis.' }, 400);
  }

  const slugBase = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const slug = `${slugBase}-${crypto.randomBytes(2).toString('hex')}`;

  const { rows } = await pool.query(
    `INSERT INTO products (slug, name, category, tag, price, old_price, description, image_url, specs, stock, featured, is_deal, published)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13)
     RETURNING *, pg_current_xact_id()::text AS txid`,
    [
      slug,
      name,
      category,
      String(body.tag || 'Nouveau'),
      price,
      body.old_price ? Number(body.old_price) : null,
      String(body.description || ''),
      String(body.image_url || '/images/watch-ivory.jpg'),
      JSON.stringify(body.specs || {}),
      Number.isFinite(Number(body.stock)) ? Number(body.stock) : 10,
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

  const id = Number(c.req.param('id'));
  const body = await c.req.json();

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
      body.name ?? null,
      body.category ?? null,
      body.tag ?? null,
      body.price !== undefined ? Number(body.price) : null,
      body.old_price !== undefined && body.old_price !== '' ? Number(body.old_price) : null,
      body.description ?? null,
      body.image_url ?? null,
      body.specs ? JSON.stringify(body.specs) : null,
      body.stock !== undefined ? Number(body.stock) : null,
      body.featured !== undefined ? Boolean(body.featured) : null,
      body.is_deal !== undefined ? Boolean(body.is_deal) : null,
      body.published !== undefined ? Boolean(body.published) : null,
      id,
    ]
  );

  if (!rows[0]) return c.json({ error: 'Produit introuvable' }, 404);
  return c.json(rows[0]);
});

app.delete('/api/products/:id', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const id = Number(c.req.param('id'));
  const { rows } = await pool.query(
    `DELETE FROM products WHERE id = $1 RETURNING id, pg_current_xact_id()::text AS txid`,
    [id]
  );
  if (!rows[0]) return c.json({ error: 'Produit introuvable' }, 404);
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

// ---------------- ORDERS ----------------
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
  const items = Array.isArray(body.items) ? body.items : [];
  if (!body.customer_name || !body.shipping_address || !body.city || items.length === 0) {
    return c.json({ error: 'Nom, adresse, ville et panier requis.' }, 400);
  }

  const authUser = await verifyNeonAuth(c);
  const userEmail = authUser?.email ? String(authUser.email).toLowerCase() : '';
  const customerEmail = String(body.customer_email || userEmail || 'whatsapp@client.local').trim();

  const totalAmount = items.reduce(
    (sum, item) => sum + Number(item.price || item.unit_price || 0) * Number(item.qty || item.quantity || 1),
    0
  );
  const orderNumber = `LUX-${Date.now().toString().slice(-6)}-${crypto.randomBytes(1).toString('hex').toUpperCase()}`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO orders (order_number, customer_name, customer_email, customer_phone, shipping_address, city, customer_note, user_email, total_amount)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *, pg_current_xact_id()::text AS txid`,
      [
        orderNumber,
        String(body.customer_name).trim(),
        customerEmail,
        String(body.customer_phone || '').trim(),
        String(body.shipping_address).trim(),
        String(body.city).trim(),
        String(body.customer_note || '').trim(),
        userEmail,
        totalAmount,
      ]
    );
    const order = rows[0];

    for (const item of items) {
      const qty = Math.max(1, Number(item.qty || item.quantity || 1));
      await client.query(
        `INSERT INTO order_items (order_id, product_id, product_name, variant, unit_price, quantity)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          order.id,
          item.id ? Number(item.id) : null,
          String(item.name || item.product_name),
          String(item.variant || ''),
          Number(item.price || item.unit_price || 0),
          qty,
        ]
      );
      if (item.id) {
        await client.query(
          `UPDATE products SET stock = GREATEST(0, stock - $1) WHERE id = $2`,
          [qty, Number(item.id)]
        );
      }
    }

    await client.query('COMMIT');
    return c.json(order, 201);
  } catch (err) {
    await client.query('ROLLBACK');
    return c.json({ error: err.message }, 500);
  } finally {
    client.release();
  }
});

app.patch('/api/orders/:id', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const id = Number(c.req.param('id'));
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
  const includeAll = c.req.query('all') === '1';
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
  if (!body.title || !body.watch_id || !body.shoe_id) {
    return c.json({ error: 'Titre, montre et chaussure requis.' }, 400);
  }
  const { rows } = await pool.query(
    `INSERT INTO duo_packs (title, badge, watch_id, shoe_id, discount_percent, custom_price, description, published)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING *`,
    [
      String(body.title).trim(),
      String(body.badge || 'Offre Duo -15%').trim(),
      Number(body.watch_id),
      Number(body.shoe_id),
      Number.isFinite(Number(body.discount_percent)) ? Number(body.discount_percent) : 15,
      body.custom_price !== undefined && body.custom_price !== '' && body.custom_price !== null
        ? Number(body.custom_price)
        : null,
      String(body.description || '').trim(),
      body.published !== false,
    ]
  );
  return c.json(rows[0], 201);
});

app.put('/api/duo-packs/:id', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;
  const id = Number(c.req.param('id'));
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
      body.title ?? null,
      body.badge ?? null,
      body.watch_id ? Number(body.watch_id) : null,
      body.shoe_id ? Number(body.shoe_id) : null,
      body.discount_percent !== undefined ? Number(body.discount_percent) : null,
      body.custom_price !== undefined && body.custom_price !== '' && body.custom_price !== null
        ? Number(body.custom_price)
        : null,
      body.description ?? null,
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
  const id = Number(c.req.param('id'));
  const { rows } = await pool.query(`DELETE FROM duo_packs WHERE id = $1 RETURNING id`, [id]);
  if (!rows[0]) return c.json({ error: 'Pack Duo introuvable.' }, 404);
  return c.json({ deleted: true, id });
});

// ---------------- SITE SETTINGS CMS ----------------
app.put('/api/settings', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;
  const body = await c.req.json();
  const { rows } = await pool.query(
    `INSERT INTO site_settings (key, value, updated_at)
     VALUES ('site', $1::jsonb, now())
     ON CONFLICT (key)
     DO UPDATE SET value = EXCLUDED.value, updated_at = now()
     RETURNING key, value, updated_at`,
    [JSON.stringify(body)]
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
  if (!email || !String(email).includes('@')) {
    return c.json({ error: 'Adresse e-mail invalide.' }, 400);
  }
  await pool.query(
    `INSERT INTO newsletter_subscribers (email) VALUES ($1) ON CONFLICT (email) DO NOTHING`,
    [String(email).trim().toLowerCase()]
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

// ---------------- NEON AI GATEWAY ----------------
app.get('/api/ai/status', async (c) => {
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
      httpStatus: res.status,
      totalModels: models.length,
      enabledModels: enabled.length,
      sampleModel: enabled[0]?.id || null,
      unavailableReason: enabled.length === 0 ? models[0]?.unavailable_reason || 'credits_required' : null,
      recoveryUrl: enabled.length === 0 ? models[0]?.recovery_url || null : null,
    });
  } catch (err) {
    return c.json({ configured: true, reachable: false, error: err.message }, 502);
  }
});

app.post('/api/ai/generate-copy', async (c) => {
  const auth = await requireAdmin(c);
  if (auth.error) return auth.error;

  const { name, category } = await c.req.json();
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
    return c.json({ source: 'neon-ai-gateway', model: enabled.id, description: text || '' });
  } catch (err) {
    return c.json({ error: err.message }, 502);
  }
});

export default app;
