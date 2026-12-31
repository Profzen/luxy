import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(rootDir, '.env.local') });
dotenv.config({ path: path.join(rootDir, '.env') });

// Use direct (unpooled) connection for schema migrations per Neon Postgres best practices
const rawUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!rawUrl) {
  console.error('Missing DATABASE_URL_UNPOOLED / DATABASE_URL in .env.local');
  process.exit(1);
}
const parsedUrl = new URL(rawUrl);
parsedUrl.searchParams.delete('channel_binding');
const connectionString = parsedUrl.toString();

const client = new pg.Client({ connectionString, connectionTimeoutMillis: 15000 });

const SEED_PRODUCTS = [
  {
    slug: 'luxy-solis-39',
    name: 'Luxy Solis 39 Champagne',
    category: 'montres',
    tag: 'Nouveauté',
    price: 45000,
    old_price: 55000,
    description:
      'Boîtier champagne brossé 39 mm, cadran ivoire lumineux, verre saphir bombé et bracelet cuir taupe cousu main.',
    image_url: '/images/watch-ivory.jpg',
    specs: {
      diameter: '39 mm',
      movement: 'Automatique Suisse 72h',
      waterResistance: '5 ATM (50m)',
      strap: 'Cuir de veau taupe',
    },
    stock: 14,
    featured: true,
    is_deal: true,
  },
  {
    slug: 'karma-runner-air-orange',
    name: 'Karma Air Runner Pro',
    category: 'chaussures',
    tag: 'Best-Seller',
    price: 28000,
    old_price: 35000,
    description:
      'Sneaker montante iconique au maintien dynamique, semelle amorti air sculptée et tige respirante haute tenue.',
    image_url: '/images/karma-shoe-hero.png',
    specs: {
      sizes: ['39', '40', '41', '42', '43', '44', '45'],
      material: 'Mesh technique & cuir souple',
      sole: 'Caoutchouc amorti Air',
    },
    stock: 22,
    featured: true,
    is_deal: true,
  },
  {
    slug: 'luxy-noctis-41',
    name: 'Luxy Noctis 41 Titane',
    category: 'montres',
    tag: 'Édition Limitée',
    price: 55000,
    old_price: 65000,
    description:
      'Boîtier titane satiné ultra-léger, cadran obsidienne profond, aiguilles bronze doux et couronne vissée.',
    image_url: '/images/watch-obsidian.jpg',
    specs: {
      diameter: '41 mm',
      movement: 'Automatique 72h',
      waterResistance: '10 ATM (100m)',
      strap: 'Cuir mat anthracite',
    },
    stock: 9,
    featured: true,
    is_deal: true,
  },
  {
    slug: 'dune-low-01-sable',
    name: 'Dune Low 01 Suede Sable',
    category: 'chaussures',
    tag: 'Suede Italien',
    price: 32000,
    old_price: 38000,
    description:
      'Silhouette basse organique en daim sable chaud et nubuck crème, semelle caoutchouc naturel ultra-souple.',
    image_url: '/images/shoe-sand.jpg',
    specs: {
      sizes: ['38', '39', '40', '41', '42', '43', '44'],
      material: 'Daim italien pleine fleur',
      sole: 'Caoutchouc naturel organique',
    },
    stock: 18,
    featured: true,
    is_deal: false,
  },
  {
    slug: 'terra-espresso-derby',
    name: 'Terra Espresso Sneaker',
    category: 'chaussures',
    tag: 'Cousu Main',
    price: 35000,
    old_price: 42000,
    description:
      'Ligne hybride derby-sneaker en daim espresso profond, doublure cuir végétal respirante et semelle taupe.',
    image_url: '/images/shoe-espresso.jpg',
    specs: {
      sizes: ['40', '41', '42', '43', '44', '45'],
      material: 'Daim espresso & cuir végétal',
      sole: 'Semelle souple anatomique',
    },
    stock: 11,
    featured: false,
    is_deal: true,
  },
  {
    slug: 'smart-pulse-white',
    name: 'Luxy Smart Pulse Blanc',
    category: 'montres',
    tag: 'Connectée',
    price: 38000,
    old_price: 45000,
    description:
      'Montre connectée épurée au boîtier acier poli, suivi santé continu, charge magnétique douce et bracelet blanc.',
    image_url: '/images/watch-cutout.png',
    specs: {
      diameter: '40 mm',
      movement: 'Hybride Connecté OLED',
      waterResistance: '5 ATM (50m)',
      strap: 'Fluoroélastomère blanc doux',
    },
    stock: 16,
    featured: true,
    is_deal: true,
  },
];

const SEED_REVIEWS = [
  {
    author: 'Camille Laurent',
    piece: 'Luxy Solis 39 · Paris',
    rating: 5,
    quote:
      'La finition champagne est sublime et la livraison en écrin a été ultra rapide. Je porte la Solis tous les jours.',
  },
  {
    author: 'Thomas Mercier',
    piece: 'Dune Low 01 & Noctis 41 · Lyon',
    rating: 5,
    quote:
      'J’ai pris le duo montre + sneakers. Les pointures tombent juste et le confort de la semelle est bluffant.',
  },
  {
    author: 'Inès Benali',
    piece: 'Terra Espresso · Genève',
    rating: 5,
    quote:
      'Site super fluide, service client réactif et qualité des matières irréprochable. On sent le vrai souci du détail.',
  },
];

const SEED_FAQS = [
  {
    question: 'Comment choisir ma pointure ou le diamètre de ma montre ?',
    answer:
      'Nos sneakers taillent normalement (du 38 au 45). Pour les montres, le 39 mm convient à tous les poignets et le 41 mm offre une présence plus affirmée.',
    sort_order: 1,
  },
  {
    question: 'Les livraisons et retours sont-ils gratuits ?',
    answer:
      'Oui, la livraison express assurée est offerte dès la première commande et vous disposez de 30 jours pour échanger ou retourner gratuitement.',
    sort_order: 2,
  },
  {
    question: 'Quelle est la garantie sur les montres et chaussures Luxy ?',
    answer:
      'Toutes nos montres sont garanties 5 ans atelier et nos souliers bénéficient d’une garantie 2 ans ainsi que d’un service d’entretien.',
    sort_order: 3,
  },
];

async function run() {
  await client.connect();
  console.log('Connected to Lakebase Postgres (direct connection)');

  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await client.query(schemaSql);
  console.log('Schema applied successfully.');

  const { rows: prodCount } = await client.query('SELECT COUNT(*)::int AS c FROM products');
  if (prodCount[0].c === 0) {
    for (const p of SEED_PRODUCTS) {
      await client.query(
        `INSERT INTO products (slug, name, category, tag, price, old_price, description, image_url, specs, stock, featured, is_deal)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12)
         ON CONFLICT (slug) DO NOTHING`,
        [
          p.slug,
          p.name,
          p.category,
          p.tag,
          p.price,
          p.old_price,
          p.description,
          p.image_url,
          JSON.stringify(p.specs),
          p.stock,
          p.featured,
          p.is_deal,
        ]
      );
    }
    console.log(`Seeded ${SEED_PRODUCTS.length} initial products (montres & chaussures).`);
  }

  const { rows: revCount } = await client.query('SELECT COUNT(*)::int AS c FROM reviews');
  if (revCount[0].c === 0) {
    for (const r of SEED_REVIEWS) {
      await client.query(
        `INSERT INTO reviews (author, piece, rating, quote) VALUES ($1,$2,$3,$4)`,
        [r.author, r.piece, r.rating, r.quote]
      );
    }
    console.log(`Seeded ${SEED_REVIEWS.length} reviews.`);
  }

  const { rows: faqCount } = await client.query('SELECT COUNT(*)::int AS c FROM faqs');
  if (faqCount[0].c === 0) {
    for (const f of SEED_FAQS) {
      await client.query(
        `INSERT INTO faqs (question, answer, sort_order) VALUES ($1,$2,$3)`,
        [f.question, f.answer, f.sort_order]
      );
    }
    console.log(`Seeded ${SEED_FAQS.length} FAQs.`);
  }

  await client.query(
    `INSERT INTO site_settings (key, value)
     VALUES ('site', $1::jsonb)
     ON CONFLICT (key) DO NOTHING`,
    [
      JSON.stringify({
        heroTag: 'Collection Signature LUXY',
        heroTitle: 'Nouvelle Collection Montres & Souliers!',
        heroDesc:
          'L’alliance de la précision horlogère et du confort sculptural. Deux univers pensés pour cohabiter avec douceur, équilibre et allure.',
        heroBgImage: '/images/karma-banner-bg.jpg',
        heroShoeImage: '/images/karma-shoe-hero.png',
        heroWatchImage: '/images/watch-cutout.png',
        dealTitle: 'Offre Exclusive Duo — Jusqu’à -25% !',
        dealSubtitle:
          'Profitez de tarifs atelier sur notre sélection Montres & Chaussures de la semaine.',
        dealBgImage: '/images/shoe-espresso.jpg',
        dealEndsAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
        duoBannerTitle: 'Pack Duo Luxy',
        duoBannerText:
          '1 Montre + 1 Paire de Souliers = -15% + Livraison Express & Écrin offerts.',
        whatsappNumber: '22892026792',
      }),
    ]
  );

  // Seed initial Duo Packs if empty
  const { rows: duoCount } = await client.query('SELECT COUNT(*)::int AS c FROM duo_packs');
  if (duoCount[0].c === 0) {
    const { rows: watches } = await client.query(
      "SELECT id, name FROM products WHERE category = 'montres' ORDER BY id ASC LIMIT 3"
    );
    const { rows: shoes } = await client.query(
      "SELECT id, name FROM products WHERE category = 'chaussures' ORDER BY id ASC LIMIT 3"
    );
    const count = Math.min(watches.length, shoes.length);
    for (let i = 0; i < count; i++) {
      await client.query(
        `INSERT INTO duo_packs (title, badge, watch_id, shoe_id, discount_percent, description, published)
         VALUES ($1,$2,$3,$4,$5,$6,true)`,
        [
          `Pack Duo : ${watches[i].name.split(' ').slice(0, 2).join(' ')} × ${shoes[i].name.split(' ').slice(0, 2).join(' ')}`,
          i === 0 ? 'Best-Seller Duo -15%' : 'Offre Atelier -15%',
          watches[i].id,
          shoes[i].id,
          15,
          'Ensemble harmonieux montre + paire de souliers livré dans un écrin offert.',
        ]
      );
    }
    if (count > 0) console.log(`Seeded ${count} initial duo packs.`);
  }

  await client.end();
  console.log('Migration & seed complete.');
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
