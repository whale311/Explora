# Explora

A guide to food, drinks, student deals and things to do around Bandar Sunway, for Monash Malaysia students.

- **Students** browse 394 places, save favourites, buy or claim student deals, and keep vouchers in a wallet. They also:
  - check in at partner stores by scanning a QR, for a Passport stamp, coins and cashback;
  - collect stamps for Passport rewards and finish weekly quests that reset every Monday;
  - dress up a pixel companion with cosmetics bought with coins;
  - add friends by username, chat one-to-one or in groups, and share places;
  - drop their own private pins on the map, send a pin to a friend or group chat, and spin a wheel for a random place.
- **Explora is live at four hubs:** Sunway Pyramid, Sunway Square, Sunway Geo Avenue and Monash. Places elsewhere are shown in grey as *Coming soon* and can't be bought from.
- **Vendors (merchants)** register from the sign-up page ("I'm a vendor") or **For vendors** in the footer, apply to join, post deals (each new or edited deal waits for admin review before students see it), check in vouchers at the counter, show a one-time check-in QR, and buy featured banners or sponsored cards.
- **Admins** get a bell with a red count of everything waiting (payments to verify, vendors, deals to review, reports) and a pop-up when a new payment arrives. They check payments against receipts, approve vendors and their deals, manage the payment QR code, watch revenue and review reported chat messages.

Payments are manual for now. The buyer scans a DuitNow QR code, pays, and uploads a receipt. An admin approves it, and only then does the voucher or promotion unlock.

The earlier pixel-art prototype is kept in `archive/pixel-prototype/`.

## How it is built

```
web/                     the website: static HTML, CSS and JavaScript, no build step
  index.html             page shell, Content-Security-Policy, script order
  js/core.js             data model, search, filters, saved places
  js/backend.js          Supabase client, sign-in, uploads, and paymentsService
  js/app.js              router, home, explore, place and deal pages, sign-in pages
  js/views-wallet.js     checkout and wallet
  js/views-rewards.js    Passport, weekly quests, check-in (Scan), companion closet
  js/views-social.js     friends, chats, sharing places
  js/views-merchant.js   merchant onboarding and dashboard, check-in QR
  js/views-admin.js      payment queue, orders, merchants, revenue, settings, users, chat reports
  js/qrscan.js           camera QR scanner (BarcodeDetector, or jsQR as a fallback)
  js/pins.js, spin.js    personal map pins, spin the wheel
  js/map.js, pixel.js    schematic map, pixel companion art and cosmetics
  data/                  places and curated content (see "Edit content")
  vendor/                supabase-js 2.120.1, qrcode-generator 2.0.4 (both MIT), jsQR 1.4.0 (Apache-2.0)
  config.example.js      template for config.js (config.js itself is generated and not committed)
supabase/
  migrations/            database tables, row-level security, server functions, storage buckets
  seed.sql               quests, companion items, tips, preview deals (generated)
scripts/
  write-config.mjs       writes web/config.js from environment variables
  build-seed.mjs         rebuilds supabase/seed.sql from web/data/
tests/                   database security tests and a full browser test (see "Tests")
```

The backend is [Supabase](https://supabase.com): Auth for accounts, Postgres for data, and Storage for receipts and logos.

### Where the security lives

The browser only ever has the **anon (publishable) key**. That key can do only what the database allows:

- **Row-level security on every table.** Students see only their own profile, orders, vouchers, receipts, saved places and companion items. Merchants see only their own store, deals and promotions.
- **No direct writes to anything that matters.** The browser cannot write coins, roles, voucher status, order status or prices. A user may only edit their display name and companion. Everything else goes through server functions in `20261219000300_functions.sql`, which check who is calling.
  - Only an admin can approve an order.
  - Approving an order is a single transaction: it issues the voucher and coins exactly once and re-checks stock.
  - Only the merchant who owns a voucher's deal can redeem it, and only once. Cashback is worked out on the server, capped by the deal.
  - Users cannot change their own role.
  - Check-ins, stamps, quest progress and Passport rewards are counted on the server from real records, so they can't be faked from the browser. Each check-in code works once, expires after 10 minutes, and gives at most one stamp per store per day. Merchants can't check in at their own store.
- **Friends and chat.**
  - Only members can read a chat, and only messages sent after they joined.
  - Direct messages need an accepted friendship. Blocking stops messages and requests both ways. Sending is limited to 20 messages a minute.
  - People find each other by username only. Searches and chats never show an email address.
  - Admins can't open chats. They see only a reported message, as it was when reported.
- **Map pins** are private: each user can read and change only their own.
- **Receipts** go to a private bucket.
  - Each file must sit in the uploader's own folder and belong to their own open order.
  - Allowed types are PNG, JPG, WEBP and PDF, up to 5 MB. The bucket enforces this, not just the page.
  - Admins see receipts through signed links that expire after 10 minutes.
- **No secrets in the code.** `config.js` is generated from environment variables. The script refuses the service_role or secret key, and so does the site at runtime.
- **Content-Security-Policy.** Scripts load only from the site itself. Images and API calls are allowed only from `*.supabase.co`.

`tests/` proves these rules (227 database checks, 140 browser checks). See "Tests".

## Set up Supabase (once)

1. Create a project at supabase.com. Pick the Singapore region; it is closest.
2. **Run the database files** in **SQL Editor**, in this order:
   1. `supabase/migrations/20261219000100_schema.sql`
   2. `supabase/migrations/20261219000200_security.sql`
   3. `supabase/migrations/20261219000300_functions.sql`
   4. `supabase/migrations/20261219000400_storage.sql`
   5. `supabase/seed.sql`
   6. `supabase/migrations/20261220000100_features.sql` (Passport, check-ins, weekly quests, cosmetics, friends and chat, map pins)
   7. `supabase/migrations/20261222000100_vendor_review.sql` (deal review, admin notification counts)

   Paste and run each file as a whole: the SQL Editor runs it as one transaction, so if it fails nothing changes and you can fix the problem and run it again.
   **Already set up?** Run only the files you have not run yet (file 7 for this update), once each. Existing deals stay live; only new or edited vendor deals go to review.

   With the Supabase CLI, use `supabase link` then `supabase db push`, and run `seed.sql` in the SQL Editor.
3. Under **Authentication**:
   - **Sign In / Providers > Email:** keep **Confirm email** on. The Verified Student badge relies on it: it is given only to confirmed `@student.monash.edu` addresses.
   - **Minimum password length:** set it to 8.
   - **URL Configuration:**
     - **Site URL:** your website address, e.g. `https://explora-sunway.netlify.app`.
     - **Redirect URLs:** add the same address with `/**` on the end. If you test locally, also add `http://localhost:8000/**`.
   - **Google (optional):** enable it under Providers and follow Supabase's guide for the Google client ID. Then set `EXPLORA_GOOGLE_AUTH=true`.
   - **Email (before real users arrive):** Supabase's built-in email sender has a low hourly limit. Under **Emails > SMTP Settings**, connect an email service such as Resend or Brevo.
4. **Make yourself admin.** Sign up on the site, confirm your email, then run this in the SQL Editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```
   After that, an admin can change other users' roles in **Admin > Users**.
5. **Upload the payment QR code** in **Admin > Payment settings**, and set the recipient name and instructions.
   - The site falls back to `web/assets/payment-qr.png` until you do. That file shows a personal name, so it is in `.gitignore` and is not in the repository.
6. **Live chat (optional).** File 6 adds the `messages` table to Supabase Realtime, so new messages appear instantly. Check it under **Database > Publications > supabase_realtime**. Without Realtime, open chats check for new messages every 3 seconds.

## Run the website

1. Put your project's values in a `.env` file in the repository root. Find them in **Project Settings > API**. `.env` is ignored by git.
   ```
   SUPABASE_URL=https://abcdefgh.supabase.co
   SUPABASE_ANON_KEY=eyJ...            # the anon / publishable key, never service_role
   EXPLORA_GOOGLE_AUTH=false
   ```
2. Generate the config, then serve the folder:
   ```bash
   node scripts/write-config.mjs
   cd web && python -m http.server 8000
   ```
3. Open http://localhost:8000.

Opening `web/index.html` straight from disk still works, as a read-only preview: places, map, guides and preview deals. Sign-in, vouchers and payments need the backend, so use a server.

### Deploy

Netlify, Vercel or Cloudflare Pages all work:

| Setting | Value |
|---|---|
| Build command | `node scripts/write-config.mjs` |
| Publish directory | `web` |
| Environment variables | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and optionally `EXPLORA_GOOGLE_AUTH` |

Then add the live address to the Supabase **Site URL** and **Redirect URLs**. If your Supabase project uses a custom domain, add it to `connect-src` and `img-src` in the Content-Security-Policy in `web/index.html`.

## How payment works

1. The buyer presses **Buy** (a deal) or **Book** (a promotion). The server creates an order with a unique reference such as `EXP-26-4F9K` and fixes the price.
2. Checkout shows the QR code, the exact amount and the reference. The buyer pays in their banking app or e-wallet and puts the reference in the transfer remark.
3. The buyer uploads the receipt, and the order becomes **Pending verification**.
4. An admin opens **Admin > Payment queue** and compares the receipt with the e-wallet's transaction history.
   - **Approve** issues the voucher and coins, or switches the promotion on.
   - **Reject** needs a reason, and the buyer can upload again.
5. The buyer sees the status in the **Wallet**; merchants see it in **Billing**. The page refreshes itself while a receipt is pending.

Free deals skip payment and go straight to the wallet. A buyer can have at most 5 unpaid orders at once, and stock counts orders reserved in the last 24 hours.

**Moving to a payment gateway later** (Billplz, ToyyibPay, Stripe FPX and so on):

- Replace the bodies of `startDealCheckout` and `startPromotionCheckout` in `X.paymentsService` (`web/js/backend.js`) so they redirect to the gateway.
- Add a webhook, e.g. a Supabase Edge Function, that checks the gateway's signature and then calls `confirm_gateway_payment(order_id, provider, transaction_id, amount)` with the service_role key.
  - That function is closed to browsers. It checks the amount, and it is safe to call twice.
  - The rest of the site does not change.

## Edit content

| What | Where |
|---|---|
| Places (all 394) | generated from `.idea/data/explora_places_merged.csv` into `web/data/places.js`. After editing the CSV, run `python .idea/scripts/build_web_data.py`. |
| Descriptions, price ranges, ratings, practical tags, featured picks, photo choice | `web/data/curation.js` (keyed by place `id`) |
| Real merchant deals | created by merchants in the site; stored in the database |
| Preview deals, quests, companion items, tips | `web/data/offers.js`, `guides.js` and `scripts/build-seed.mjs`. Run `node scripts/build-seed.mjs`, then run the new `supabase/seed.sql`. It only adds missing rows. |
| Hero slides, Passport text | `web/data/site.js`. Approved featured banners are shown before these. |
| QR code, recipient name, payment instructions, promotion prices | **Admin > Payment settings** |
| Which illustrative photo a place gets | `web/data/photos.js` and `web/assets/photos/` |

## What is real and what is a preview

- **Preview deals** are the 15 sample offers from `offers.js`. No store has agreed to them, so they are marked *Preview* and **cannot be bought or claimed**. When a store's real application is approved, its preview deal is hidden.
- **Cashback** is recorded as credit in the student's wallet. Nothing pays it out yet, so decide how (and whether) it will be paid before promising it.
- **Prices, ratings and practical tags** (halal, Wi-Fi and so on) exist for about 60 curated places and are **not verified**.
- **Map** is drawn from OpenStreetMap data (roads, buildings, water, parks) as an SVG, so no API key is needed. It covers Bandar Sunway only. Mall shops are pinned at their mall, and walking times are straight-line estimates. Rebuild it with `node .idea/scripts/build_map_geo.mjs` (reads `.idea/data/raw/osm_sunway.json`, writes `web/data/mapgeo.js` and `web/data/hubs.js`). To open a new hub, add its outline in that script.
- **Photos** are illustrative Unsplash photos and don't show the actual venues. The site labels them.
- **Check-in cashback** is set by each merchant (0–30% of the bill, with their own cap) and is limited to RM20 per check-in. Like voucher cashback, it is wallet credit only.
- **Scanning with the camera** needs HTTPS (or `localhost`) and camera permission. Students can always type the 6-character code instead.

## Tests

The tests run the real migrations in [PGlite](https://pglite.dev), which is Postgres compiled to WebAssembly with row-level security switched on. A small local server stands in for Supabase's Auth, REST and Storage APIs, so no Supabase project is needed. It is a close emulation, not Supabase itself, so do a manual check on a real project before launch too.

```bash
cd tests
npm install
npm run test:db        # 97 database and security checks
npm run test:features  # 130 checks: check-ins, Passport, quests, friends, chat, pins
npm run test:vendor    # 39 checks: deal review, admin counts
npm run server         # in a second terminal: local stand-in on http://127.0.0.1:8780
npm run test:e2e       # 78 checks driving Chrome through every role
npm run test:e2e-features  # 70 checks for the new features in Chrome, incl. phone widths
npm run test:e2e-vendor    # 60 checks: map, vendor sign-up, deal review, admin alerts, pin sharing
```

The browser tests need Google Chrome. Set `CHROME_PATH` if Chrome is not in the usual place. Restart the server before each `test:e2e` run, because it creates fixed accounts. `test:e2e-features` and `test:e2e-vendor` use new accounts each time.

## Rebuild the place data

Needs Python 3 only (standard library). The scripts and CSVs live under `.idea/`.

```bash
python .idea/scripts/fetch_places_v2.py    # optional, needs internet; overwrites .idea/data/raw/places_v2_raw.csv
python .idea/scripts/clean_places.py
python .idea/scripts/merge_places.py
python .idea/scripts/build_web_data.py     # writes web/data/places.js
```

Edit the `CENTRES` list at the top of the fetch script to change the search areas. Put your contact email in `UA` before running it.

## Before real users and real money

The software side is ready for a pilot. These are not software problems, and they need an owner:

- **Where the money goes.** Payments land in whichever e-wallet the QR code belongs to.
  - A personal Touch 'n Go account is fine for a class demo.
  - For real merchants and students, use a business account. Personal e-wallets have transaction limits and are not meant for business income.
- **Refunds.** Rejected and cancelled orders don't return money automatically. Write down who refunds a wrong or duplicate transfer, and how quickly.
- **Personal data (PDPA 2010).** The site stores names, emails, merchant phone numbers and payment receipts. Before launch:
  - publish a privacy notice;
  - say how long receipts are kept;
  - say who on the team can see them.
- **Merchant consent.** Only list a deal once the store has agreed to it in writing. Preview deals already name real stores, so keep them clearly marked or remove them.
- **Promotion statistics.** Impressions and clicks are counted once per browser session. Someone determined could still inflate them, so treat them as estimates.

## Data sources and credit

- OpenStreetMap, (c) OpenStreetMap contributors, ODbL. The credit must stay visible on the website.
- Sunway Square tenants: sunwaysquare.com mall directory (names and unit numbers only), checked 2026-12-10.
- Sunway Geo Avenue tenants: sunwaysuperapp.com.my merchants page (names and unit numbers only), checked 2026-12-10.
- QR decoding fallback: [jsQR](https://github.com/cozmo/jsQR) 1.4.0, Apache-2.0 (licence in `web/vendor/jsQR.LICENSE.txt`).

## Working as a team

- Do manual checking in a shared spreadsheet, then export the CSV and let one person commit it. Editing the CSV directly from several computers causes merge conflicts.
- Never commit keys or passwords. `.env`, `web/config.js` and `web/assets/payment-qr.png` are already ignored.
