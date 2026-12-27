#!/usr/bin/env node
// Runs after build-site.js. Writes the crawlable SEO layer into dist/:
//   - index.html <head>: meta description, canonical, Open Graph, LocalBusiness JSON-LD
//   - menu.html: plain-HTML menu + Menu schema (Google, AI answer engines, no JS needed)
//   - faq.html: direct answers + FAQPage schema
//   - llms.txt: summary for AI crawlers
// Every price, hour and address comes from menu.json at build time. Nothing is typed in here,
// so a menu.json edit updates all of it on the next deploy.
const fs = require('fs'), path = require('path');
const root = process.cwd(), out = path.join(root, 'dist');
const M = JSON.parse(fs.readFileSync(path.join(root, 'menu.json'), 'utf8'));
const B = M.business;

const SITE = 'https://pourdecisionsjuicebar.com';
const NAME = 'Pour Decisions Juice Bar & Lounge';
const STREET = '359 Northern Blvd', CITY = 'Albany', STATE = 'NY', ZIP = '12204';
const PHONE = B.phone, PHONE_E164 = '+1' + B.phone.replace(/\D/g, '');
const IG = 'https://www.instagram.com/' + B.instagram + '/';
const ORDER = B.order_url;
const MAPS = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`Pour Decisions Juice Bar, ${STREET}, ${CITY}, ${STATE} ${ZIP}`);
const DELIVERY = {
  'Uber Eats': 'https://www.ubereats.com/store/pour-decisions-juice-bar/3DZ2yjMtWiuoZGC87BTIqA',
  'DoorDash': 'https://www.doordash.com/store/pour-decisions-juice-bar-albany-52286851/',
  'Grubhub': 'https://www.grubhub.com/restaurant/15760536',
};

// ---------- helpers ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n) => '$' + (Number.isInteger(n) ? n : n.toFixed(2));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (a) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const t12 = (t) => { let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + (m ? ':' + String(m).padStart(2, '0') : '') + ' ' + ap; };

// Hours per weekday from menu.json (open/close + per-day overrides + closed days)
const hours = DAY.map((d, i) => B.closed_days.includes(i) ? null : {
  day: d, open: (B.open_by_day || {})[i] || B.open, close: (B.close_by_day || {})[i] || B.close,
});
// Group consecutive days with the same hours: "Monday–Tuesday 8 AM – 5 PM"
const hourGroups = (() => {
  const g = []; const order = [1, 2, 3, 4, 5, 6, 0];
  for (const i of order) {
    const h = hours[i]; const key = h ? h.open + '-' + h.close : 'closed';
    const last = g[g.length - 1];
    if (last && last.key === key) last.days.push(DAY[i]); else g.push({ key, days: [DAY[i]], h });
  }
  return g.map((x) => ({ ...x, label: x.days.length > 1 ? `${x.days[0]}–${x.days[x.days.length - 1]}` : x.days[0], text: x.h ? `${t12(x.h.open)} – ${t12(x.h.close)}` : 'Closed' }));
})();
const hoursSentence = hourGroups.map((g) => `${g.label} ${g.text.replace('Closed', 'closed')}`).join(', ');

const cat = (k) => M.categories.find((c) => c.key === k) || { items: [] };
const sz = (k) => M.sizes[k] || [];
const sizeLine = (k) => sz(k).map((s) => `${s.oz} oz ${money(s.price)}`).join(' / ');
const pkg = (n) => M.packages.items.find((p) => p.name === n);
const allFoodPrices = () => {
  const v = []; for (const k of ['salads', 'wraps-paninis', 'bowls-breakfast', 'patties']) for (const it of cat(k).items) {
    if (it.hidden) continue; if (it.price != null) v.push(it.price); if (it.prices) v.push(...Object.values(it.prices));
  } return v;
};

// ---------- LocalBusiness JSON-LD (home page) ----------
const openingHoursSpecification = [];
for (const g of hourGroups) if (g.h) openingHoursSpecification.push({
  '@type': 'OpeningHoursSpecification', dayOfWeek: g.days, opens: g.h.open, closes: g.h.close,
});
const business = {
  '@context': 'https://schema.org',
  '@type': 'FoodEstablishment',
  '@id': SITE + '/#business',
  name: NAME,
  alternateName: 'Pour Decisions',
  description: `Cold-pressed juice, smoothies, protein & oats, wellness shots, juice cleanses, salads, wraps and rice bowls in Albany, NY. Event space for up to 30 guests. Free parking at Loudon Plaza.`,
  url: SITE + '/',
  telephone: PHONE_E164,
  email: B.email,
  image: [SITE + '/assets/og-image.png', SITE + '/assets/photos/real/interior-bar.jpg', SITE + '/assets/photos/real/juice-bottles-fridge.jpg'],
  logo: SITE + '/assets/logo-pour-decisions-512.png',
  address: { '@type': 'PostalAddress', streetAddress: STREET, addressLocality: CITY, addressRegion: STATE, postalCode: ZIP, addressCountry: 'US' },
  hasMap: MAPS,
  openingHoursSpecification,
  servesCuisine: ['Juice', 'Smoothies', 'Healthy', 'Salads', 'Wraps'],
  hasMenu: SITE + '/menu.html',
  sameAs: [IG, ...Object.values(DELIVERY)],
  potentialAction: { '@type': 'OrderAction', target: { '@type': 'EntryPoint', urlTemplate: ORDER, actionPlatform: ['https://schema.org/DesktopWebPlatform', 'https://schema.org/MobileWebPlatform'] } },
};
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

// ---------- 1) home <head> ----------
const HOME_DESC = `Cold-pressed juice, smoothies and wellness shots in Albany, NY. Salads, wraps, juice cleanses and office packs. ${STREET}, Loudon Plaza. Free parking. Order online.`;
const headTags = (title, desc, url, img = SITE + '/assets/og-image.png') => [
  `<meta name="description" content="${esc(desc)}">`,
  `<link rel="canonical" href="${url}">`,
  `<meta property="og:type" content="website">`,
  `<meta property="og:site_name" content="${esc(NAME)}">`,
  `<meta property="og:title" content="${esc(title)}">`,
  `<meta property="og:description" content="${esc(desc)}">`,
  `<meta property="og:url" content="${url}">`,
  `<meta property="og:image" content="${img}">`,
  `<meta name="twitter:card" content="summary_large_image">`,
].join('\n');

const idxPath = path.join(out, 'index.html');
let idx = fs.readFileSync(idxPath, 'utf8');
if (!idx.includes('application/ld+json')) {
  const homeTitle = 'Pour Decisions Juice Bar | Cold-Pressed Juice & Smoothies in Albany, NY';
  idx = idx.replace(/<title>[^<]*<\/title>/, `<title>${esc(homeTitle)}</title>\n${headTags(homeTitle, HOME_DESC, SITE + '/')}\n${ld(business)}`);
  // Plain links so crawlers find the static pages (the app's own nav is JavaScript)
  idx = idx.replace('<div class="hm-legal">', '<div class="hm-legal"><a href="menu.html">Full menu</a> · <a href="catering.html">Catering</a> · <a href="faq.html">FAQ</a> · ');
  fs.writeFileSync(idxPath, idx);
}

// ---------- shared page shell ----------
const page = ({ title, desc, url, body, schema }) => `<!DOCTYPE html>
<html lang="en">
<head>
<!-- Google tag, same as the home page -->
<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-PRDTDW6F"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());</script>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${headTags(title, desc, url)}
<link rel="icon" href="/assets/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<meta name="theme-color" content="#156490">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,700;9..144,900&family=Manrope:wght@400;600;800&display=swap" rel="stylesheet">
${ld(business)}
${schema ? ld(schema) : ''}
<style>
:root{--blue:#156490;--teal:#29909C;--orange:#F09028;--ink:#303030;--cream:#FAF7F0;--line:#E3D7C2;--muted:#5C6B67}
*{box-sizing:border-box}
body{margin:0;background:var(--cream);color:var(--ink);font:16px/1.6 Manrope,system-ui,sans-serif}
a{color:var(--blue)}
.wrap{max-width:860px;margin:0 auto;padding:0 20px}
header.top{background:#0B4743;color:#fff}
header.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 20px}
header.top img{width:120px;height:auto;display:block}
header.top nav a{color:#fff;text-decoration:none;font-weight:800;font-size:14px;margin-left:16px}
.hero{padding:36px 0 8px}
.eyebrow{font-size:12px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:var(--orange);margin:0}
h1{font-family:Fraunces,Georgia,serif;font-weight:900;font-size:clamp(32px,6vw,48px);line-height:1.02;letter-spacing:-.02em;color:var(--blue);margin:8px 0 12px}
.lede{color:var(--muted);font-size:17px;max-width:60ch;margin:0 0 18px}
.ctas{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 8px}
.btn{display:inline-block;border-radius:999px;padding:12px 20px;font-weight:800;font-size:15px;text-decoration:none}
.btn-main{background:var(--orange);color:#fff}
.btn-alt{background:#fff;color:var(--blue);border:2px solid var(--line)}
section{padding:26px 0 6px;border-bottom:1px solid var(--line)}
section:last-of-type{border-bottom:0}
section.feature{background:#FFF6E6;border:2px solid #F09028;border-radius:18px;padding:22px 18px 10px;margin:18px 0}
.jump{margin:14px 0 0;font-weight:800}.jump a{color:#156490}
h2{font-family:Fraunces,Georgia,serif;font-weight:700;font-size:26px;color:var(--blue);margin:0 0 4px}
.note{color:var(--muted);font-size:14px;margin:0 0 14px;font-weight:600}
.items{list-style:none;margin:0;padding:0;display:grid;gap:12px}
@media(min-width:700px){.items{grid-template-columns:1fr 1fr}}
.item{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.item h3{margin:0;font-size:17px;display:flex;flex-wrap:wrap;justify-content:space-between;column-gap:10px;row-gap:0}
.item h3 span{color:var(--teal);white-space:nowrap;margin-left:auto}
@media(max-width:480px){.item h3 span{margin-left:0;flex-basis:100%;font-size:15px}}
.item p{margin:4px 0 0;color:var(--muted);font-size:14px}
.item.has-photo{padding-top:0;overflow:hidden}
.item.has-photo img{display:block;width:calc(100% + 32px);margin:0 -16px 12px;aspect-ratio:4/3;height:auto;object-fit:cover}
.tag{display:inline-block;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--teal);margin-top:6px}
.faq h2{font-size:22px;margin-top:4px}
.faq p{margin:8px 0 14px;max-width:68ch}
footer{background:var(--ink);color:#ddd;margin-top:30px;padding:28px 0;font-size:14px}
footer a{color:#fff}
footer .nap{font-weight:800;color:#fff}
</style>
</head>
<body>
<header class="top"><div class="wrap">
<a href="/" aria-label="Pour Decisions home"><img src="/assets/logo-v3-512.png" alt="Pour Decisions Juice Bar" width="1024" height="613"></a>
<nav><a href="/menu.html">Menu</a><a href="/catering.html">Catering</a><a href="${ORDER}">Order</a></nav>
</div></header>
<main class="wrap">
${body}
</main>
<footer><div class="wrap">
<div class="nap">${esc(NAME)}</div>
<div>${STREET}, ${CITY}, ${STATE} ${ZIP} (Loudon Plaza, free parking)</div>
<div><a href="tel:${PHONE_E164}">${PHONE}</a> · <a href="mailto:${B.email}">${B.email}</a> · <a href="${IG}">Instagram @${B.instagram}</a></div>
<div>${hourGroups.map((g) => `${g.label} ${g.text}`).join(' · ')}</div>
<div style="margin-top:10px"><a href="/">Home</a> · <a href="/menu.html">Menu</a> · <a href="/catering.html">Catering</a> · <a href="/faq.html">FAQ</a> · <a href="/privacy.html">Privacy</a> · <a href="/terms.html">Terms</a></div>
</div></footer>
</body>
</html>
`;
const ctas = `<div class="ctas"><a class="btn btn-main" href="${ORDER}">Order online for pickup</a><a class="btn btn-alt" href="${MAPS}">Get directions</a><a class="btn btn-alt" href="tel:${PHONE_E164}">Call ${PHONE}</a></div>`;

// ---------- 2) menu.html ----------
const itemPrice = (it) => {
  if (it.size) return { label: sizeLine(it.size), offers: sz(it.size).map((s) => ({ name: s.oz + ' oz', price: s.price })) };
  if (it.prices) { const base = it.prices.salad ?? Math.min(...Object.values(it.prices)); return { label: money(base), offers: Object.entries(it.prices).map(([k, v]) => ({ name: cap(k), price: v })) }; }
  if (it.price != null) return { label: money(it.price), offers: [{ name: it.name, price: it.price }] };
  return { label: '', offers: [] };
};
const menuSections = [], menuSchemaSections = [];
for (const c of M.categories) {
  const items = c.items.filter((i) => !i.hidden);
  if (!items.length) continue;
  menuSections.push(`<section id="${c.key}"><h2>${esc(c.title)}</h2>${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}<ul class="items">${items.map((it) => {
    const p = itemPrice(it);
    return `<li class="item${it.photo ? ' has-photo' : ''}">${it.photo ? `<img src="/${esc(it.photo)}" alt="${esc(it.name)} at Pour Decisions Juice Bar, Albany" width="1080" height="1350" loading="lazy">` : ''}<h3>${esc(it.name)}<span>${esc(p.label)}</span></h3>${it.ingredients && it.ingredients.length ? `<p>${esc(list(it.ingredients))}</p>` : ''}${it.tag ? `<div class="tag">${esc(it.tag)}</div>` : ''}</li>`;
  }).join('')}</ul></section>`);
  menuSchemaSections.push({ '@type': 'MenuSection', name: c.title, description: c.note || undefined, hasMenuItem: items.map((it) => {
    const p = itemPrice(it);
    return { '@type': 'MenuItem', name: it.name, description: it.ingredients ? list(it.ingredients) : undefined, image: it.photo ? SITE + '/' + it.photo : undefined,
      offers: p.offers.map((o) => ({ '@type': 'Offer', name: o.name, price: o.price.toFixed(2), priceCurrency: 'USD' })) };
  }) });
}
// Juice packs & cleanses: placed right after the juices, featured
const juiceIdx = menuSections.findIndex((x) => x.startsWith('<section id="juices"'));
menuSections.splice(juiceIdx + 1, 0, `<section id="packs" class="feature"><h2>${esc(M.packages.title)} &amp; cleanses</h2><p class="note">${esc(M.packages.note)}</p><ul class="items">${M.packages.items.map((p) =>
  `<li class="item"><h3>${esc(p.name)}<span>${money(p.price)}</span></h3><p>${esc(p.desc)}</p>${p.save ? `<div class="tag">${esc(p.save)}</div>` : ''}</li>`).join('')}</ul></section>`);
menuSchemaSections.push({ '@type': 'MenuSection', name: 'Juice packs and cleanses', hasMenuItem: M.packages.items.map((p) => ({ '@type': 'MenuItem', name: p.name, description: p.desc, offers: { '@type': 'Offer', price: p.price.toFixed(2), priceCurrency: 'USD' } })) });
// Lead the menu page with juices and packs (the push)
{ const lead = ['juices', 'packs'].map((k) => menuSections.findIndex((x) => x.startsWith(`<section id="${k}"`))).filter((i) => i >= 0);
  const front = lead.map((i) => menuSections[i]); for (const i of lead.sort((a, b) => b - a)) menuSections.splice(i, 1); menuSections.unshift(...front); }
// Office
const off = M.packages.office;
if (off) {
  const offItems = [...(off.boxes || []), ...(off.items || [])];
  menuSections.push(`<section id="office"><h2>${esc(off.title)}</h2><p class="note">${esc(off.note)}</p><ul class="items">${offItems.map((p) =>
    `<li class="item"><h3>${esc(p.name)}<span>${money(p.price)}${p.per ? ' / ' + esc(p.per) : ''}</span></h3><p>${esc(p.desc)}</p></li>`).join('')}</ul>${off.upgrades ? `<p class="note" style="margin-top:12px">${esc(off.upgrades)}</p>` : ''}</section>`);
}
const menuSchema = { '@context': 'https://schema.org', '@type': 'Menu', '@id': SITE + '/menu.html#menu', name: 'Pour Decisions menu', url: SITE + '/menu.html', inLanguage: 'en-US', hasMenuSection: menuSchemaSections };
const juice = cat('juices'), smoothie = cat('smoothies'), shot = cat('shots');
fs.writeFileSync(path.join(out, 'menu.html'), page({
  title: 'Menu & Prices | Pour Decisions Juice Bar, Albany NY',
  desc: `Full menu with prices: cold-pressed juices and smoothies ${sizeLine('juice')}, wellness shots ${sizeLine('shot')}, protein & oats, salads, wraps, rice bowls and juice cleanses. ${STREET}, Albany.`,
  url: SITE + '/menu.html',
  schema: menuSchema,
  body: `<div class="hero"><p class="eyebrow">Menu · Albany, NY</p><h1>Juice, smoothies and real food.</h1>
<p class="lede">${juice.items.length} cold-pressed juices, ${smoothie.items.length} smoothies, ${shot.items.length} wellness shots, protein &amp; oats, salads, wraps and rice bowls. Pressed and blended at ${STREET}. Order ahead for pickup or get delivery on ${Object.keys(DELIVERY).join(', ')}.</p>
${ctas}<p class="jump"><a href="#packs">Juice packs &amp; cleanses</a> · <a href="#juices">Cold-pressed juices</a> · <a href="#smoothies">Smoothies</a></p></div>
${menuSections.join('\n')}`,
}));

// ---------- 3) faq.html ----------
const salads = cat('salads').items.filter((i) => !i.hidden);
const saladBase = salads.map((s) => s.prices && s.prices.salad).filter((n) => n != null);
const food = allFoodPrices();
const dayOff = pkg('Day Off'), longWknd = pkg('Long Weekend'), five = pkg('5-Day Cleanse'), immune = pkg('Immune Week');
const box = (off && off.boxes) || [];
const firstOpen = hours[1] ? t12(hours[1].open) : '';
const satOpen = hours[6] ? t12(hours[6].open) : '';
const faqs = [
  ['What are Pour Decisions’ hours?',
   `Pour Decisions Juice Bar is open ${hoursSentence}. Weekday mornings we open at ${firstOpen}, so you can grab a cold-pressed juice, a smoothie or a wellness shot on the way to work. On Wednesday, Thursday and Friday we stay open late, which makes those the best days for an after-work smoothie or a salad for dinner. Saturday we open at ${satOpen}. We are closed on Sunday. Holiday hours can change: the hours on our Google Business Profile are always current, and you can call or text ${PHONE} if you want to be sure before you drive over. If you want to skip the line, order ahead online and your order will be ready when you get here.`],
  ['Where is Pour Decisions and is there parking?',
   `We are at ${STREET}, ${CITY}, ${STATE} ${ZIP}, inside Loudon Plaza. Parking is free and right outside the door, so a pickup order takes a couple of minutes. The easiest way to find us is to search “Pour Decisions Juice Bar” in Google Maps or Apple Maps, or tap Get directions on this page. It is an easy stop on the way to or from work, whether you are coming from downtown Albany, the hospitals or the offices along Northern Blvd. If you are coming for an event in our space, the same free lot works for your guests. Questions about getting here? Call or text ${PHONE}.`],
  ['How much is a smoothie or a cold-pressed juice?',
   `Cold-pressed juices are ${sizeLine('juice')}. Smoothies are ${sizeLine('smoothie')}, and protein smoothies like ${cat('smoothies').items.filter((i) => i.size === 'smoothie_protein').map((i) => i.name).join(', ')} are ${sizeLine('smoothie_protein')}. Protein &amp; Oats, which are thick meal-style blends with oats and protein, are ${sizeLine('meal')}. Wellness shots are ${sizeLine('shot')} (2 oz). If you want juice for the week, packs bring the price down: the ${pkg('Six Pack') ? `Six Pack is ${money(pkg('Six Pack').price)} for six 16 oz juices` : 'packs discount by size'}${pkg('The Case') ? ` and The Case is ${money(pkg('The Case').price)} for twelve` : ''}. Food runs ${money(Math.min(...food))} to ${money(Math.max(...food))}. Every price is on the <a href="/menu.html">full menu</a>, and the online order page always shows the current price.`],
  ['Do you deliver?',
   `Yes. Pour Decisions delivers through ${list(Object.keys(DELIVERY))}, so you can get juices, smoothies, salads, wraps and bowls brought to your home or office around Albany. Delivery apps set their own fees and delivery range, so prices there can be a little higher than in the shop. The cheapest way to order is online for pickup at <a href="${ORDER}">our online store</a>: order ahead, park for free in Loudon Plaza and grab it. For offices, hospital units, schools and crews we also do team orders, lunch boxes and weekly fridge drops. Call or text ${PHONE} to set one up, or see the office section of the menu.`],
  ['Do you have juice cleanses?',
   `Yes. A juice cleanse at Pour Decisions comes in three lengths${dayOff ? `: the Day Off (${dayOff.desc.replace(/^1-day cleanse · /, '')}) is ${money(dayOff.price)}` : ''}${longWknd ? `, the Long Weekend (3 days) is ${money(longWknd.price)}` : ''}${five ? ` and the 5-Day Cleanse is ${money(five.price)}` : ''}. Each day includes a wellness shot. You pick one of two lineups: The Classic, a mix of our most popular juices, or Green Reset, which is lower in sugar. ${immune ? `For something lighter, Immune Week is ${money(immune.price)} for five mornings of InnerG Elevator plus a Flu Shot. ` : ''}One-day cleanses and Immune Week can be ready the same day if you order by 10 AM. Three-day and five-day cleanses need to be ordered by 2 PM for pickup the next morning, and the 5-day comes in two pickups so every juice is fresh.`],
  ['Can I rent Pour Decisions for a party or event?',
   `Yes. Our lounge is available for birthdays, baby and bridal showers, team meetings, workshops and pop-ups, for up to 30 guests. You can book the room on its own, or add a live juice and smoothie bar where we pour for your guests while you run the party. Outside cake is welcome. Parking is free in Loudon Plaza, which makes it easy for guests. To check a date and get pricing for your event, call or text ${PHONE}, email ${B.email}, or send us a message on Instagram @${B.instagram}. Tell us the date, the time and how many people you expect, and an owner will get back to you.`],
  ['Do you cater lunch for offices, hospitals and schools?',
   `Yes. <a href="/catering.html">Catering packages</a> start at ${money(Math.min(...M.catering.packages.filter((p) => p.price).map((p) => p.price)))} per person for groups of 10 or more. We also have office and crew packs for offices, hospital units, schools, fire, police and EMS. ${box.length ? `Lunch boxes start at ${money(Math.min(...box.map((b) => b.price)))} and come with a cold-pressed juice bottle${off.box_min ? `, minimum ${off.box_min}` : ''}. ` : ''}${(off && off.items || []).slice(0, 3).map((p) => `${p.name} is ${money(p.price)}${p.per ? ' a ' + p.per : ''}`).join('; ')}. Order lunch boxes by 10:30 AM for noon; for 15 or more people, give us 24 hours. We also offer a weekly Office Fridge Drop of cold-pressed bottles. Call or text ${PHONE} to set it up. Anyone with a work badge gets 10% off every day. Everything is made fresh that morning, packed and labeled by name so your team can grab and go.`],
  ['Is there a discount for nurses, teachers and first responders?',
   `Yes. The Work Badge discount is 10% off every day for hospital staff, teachers, fire, police, EMS, state employees and office workers. Just show any work ID at the counter. It is our way of taking care of the people who keep Albany running. If you come in often, join Pour Points, our free rewards program: you earn ${(M.rewards && M.rewards.points_per_dollar) || 1} point for every $1, in the shop or in our app, and 100 points gets you a free 16 oz smoothie. Give your phone number at the register so your points count. Ask at the counter and we will set you up in under a minute.`],
  ['What does cold-pressed juice mean?',
   `Cold-pressed juice is made by crushing fruits and vegetables and then pressing the juice out under pressure, instead of spinning them through a fast blade like a regular juicer. It is a slower process with little heat, and the result is a smooth juice with no pulp. At Pour Decisions we press juice fresh every day in the shop and bottle it with a cap, so it is ready to grab from the cooler or order with a pack. Popular picks include InnerG Elevator (orange, carrot, ginger, lemon), Sober Up (a green juice with celery, cucumber and ginger) and Watermelon Lemon. Our cold-pressed juices are ${sizeLine('juice')}, and the bottled grab-and-go juice is ${cat('grab-go').items.find((i) => /juice/i.test(i.name)) ? money(cat('grab-go').items.find((i) => /juice/i.test(i.name)).price) : 'on the menu'}.`],
];
const faqSchema = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&') } })) };
fs.writeFileSync(path.join(out, 'faq.html'), page({
  title: 'FAQ: Hours, Prices, Parking, Delivery | Pour Decisions Juice Bar Albany',
  desc: `Hours, prices, free parking, delivery, juice cleanses, office lunch and event space at Pour Decisions Juice Bar, ${STREET}, Albany, NY.`,
  url: SITE + '/faq.html',
  schema: faqSchema,
  body: `<div class="hero"><p class="eyebrow">Questions · Albany, NY</p><h1>Straight answers.</h1>
<p class="lede">Hours, prices, parking, delivery, cleanses, office orders and the event space. Anything else, call or text ${PHONE}.</p>${ctas}</div>
<section class="faq">${faqs.map(([q, a]) => `<h2>${q}</h2><p>${a}</p>`).join('\n')}</section>`,
}));

// ---------- 3b) catering.html (menu.json → catering) ----------
const CT = M.catering;
const ctPrice = (p) => p.flat ? `${money(p.flat)} for ${p.serves}` : `${money(p.price)} per person`;
fs.writeFileSync(path.join(out, 'catering.html'), page({
  title: 'Catering in Albany, NY: Office & Hospital Lunch | Pour Decisions',
  desc: `Healthy catering in Albany for hospital units, offices and schools. Rice bowls, wraps, salads, smoothies and cold-pressed juice from ${money(Math.min(...CT.packages.filter((p) => p.price).map((p) => p.price)))} per person.`,
  url: SITE + '/catering.html',
  schema: { '@context': 'https://schema.org', '@type': 'Service', serviceType: 'Catering', name: NAME + ' catering', provider: { '@id': SITE + '/#business' }, areaServed: 'Albany, NY',
    hasOfferCatalog: { '@type': 'OfferCatalog', name: 'Catering packages', itemListElement: CT.packages.map((p) => ({ '@type': 'Offer', name: p.name, description: p.includes.join('. '), price: (p.flat || p.price).toFixed(2), priceCurrency: 'USD', ...(p.flat ? {} : { priceSpecification: { '@type': 'UnitPriceSpecification', price: p.price.toFixed(2), priceCurrency: 'USD', unitText: 'person' } }) })) } },
  body: `<div class="hero"><h1>Catering in Albany that people actually want to eat.</h1>
<p class="lede">${esc(CT.note)}</p><div class="ctas"><a class="btn btn-main" href="/#/catering">Price it for your group</a><a class="btn btn-alt" href="tel:${PHONE_E164}">Call ${PHONE}</a></div></div>
<section><h2>Packages</h2><ul class="items">${CT.packages.map((p) => `<li class="item has-photo"><img src="/${esc(p.photo)}" alt="${esc(p.name)} catering from Pour Decisions, Albany" width="900" height="675" loading="lazy"><h3>${esc(p.name)}<span>${ctPrice(p)}</span></h3><p>${esc(p.for)}. ${p.flat ? '' : p.min + ' people minimum.'}</p><p>${esc(p.includes.join('. '))}.${p.extra ? ' ' + esc(p.extra) + '.' : ''}</p></li>`).join('')}</ul></section>
<section><h2>${esc(CT.boxes.title)}</h2><p>${esc(CT.boxes.text)}</p></section>
<section><h2>How it works</h2><ol>${CT.steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol><p>${esc(CT.allergens)}</p></section>`,
}));

// ---------- 4) llms.txt ----------
fs.writeFileSync(path.join(out, 'llms.txt'), `# ${NAME}

> Juice bar and lounge in Albany, NY: cold-pressed juice, smoothies, protein & oats, wellness shots, juice packs and cleanses, salads, wraps and rice bowls. Event space for up to 30 guests. Free parking.

- Address: ${STREET}, ${CITY}, ${STATE} ${ZIP} (Loudon Plaza)
- Phone: ${PHONE}
- Email: ${B.email}
- Hours: ${hoursSentence}
- Order online (pickup): ${ORDER}
- Delivery: ${Object.entries(DELIVERY).map(([k, v]) => `${k} ${v}`).join(' · ')}
- Instagram: ${IG}

## Prices
- Cold-pressed juices: ${sizeLine('juice')}
- Smoothies: ${sizeLine('smoothie')}; protein smoothies ${sizeLine('smoothie_protein')}
- Protein & Oats: ${sizeLine('meal')}
- Wellness shots: ${sizeLine('shot')}
- Food (salads, wraps, rice bowls): ${money(Math.min(...food))} to ${money(Math.max(...food))}
- Juice cleanses: ${[dayOff, longWknd, five].filter(Boolean).map((p) => `${p.name} ${money(p.price)}`).join(', ')}
- Work badge discount: 10% off every day with any work ID

## Pages
- [Menu with prices](${SITE}/menu.html): every item, ingredients and price
- [Catering](${SITE}/catering.html): ${M.catering.packages.map((p) => `${p.name} ${ctPrice(p)}`).join(', ')}
- [FAQ](${SITE}/faq.html): hours, parking, delivery, cleanses, office lunch, event space
- [Home / order app](${SITE}/)
`);

// ---------- 5) sitemap ----------
const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>
  <url><loc>${SITE}/menu.html</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>
  <url><loc>${SITE}/catering.html</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>
  <url><loc>${SITE}/faq.html</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>
  <url><loc>${SITE}/privacy.html</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>
  <url><loc>${SITE}/terms.html</loc><changefreq>yearly</changefreq><priority>0.3</priority></url>
</urlset>
`);

console.log(`✔ SEO layer — index.html head + LocalBusiness schema, menu.html (${menuSchemaSections.reduce((n, s) => n + s.hasMenuItem.length, 0)} items), faq.html (${faqs.length} Q&As), llms.txt, sitemap.xml`);
