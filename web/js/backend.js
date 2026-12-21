/* Explora backend layer: Supabase client, auth state, data loading and the
   paymentsService. Everything that needs the server goes through here, so the
   views never talk to Supabase directly.

   Security model: the browser only holds the public "anon" key. What a user can
   read or change is enforced in the database (row-level security + SECURITY
   DEFINER functions in supabase/migrations), not here. */
(function () {
  'use strict';
  const X = window.X;
  const C = window.EXPLORA_CONFIG || {};

  // Refuse a secret key: it would give every visitor full database access.
  function looksSecret(key) {
    if (/^sb_secret_/.test(key)) return true;
    try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch { return false; }
  }
  let configError = '';
  if (C.supabaseAnonKey && looksSecret(C.supabaseAnonKey)) {
    configError = 'config.js contains a secret service-role key. Use the public anon key instead.';
    console.error('Explora: ' + configError);
  }
  const configured = !!(C.supabaseUrl && C.supabaseAnonKey && window.supabase && !configError);
  const sb = configured
    ? window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, {
        auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })
    : null;

  const listeners = new Set();
  const emit = (what, data) => listeners.forEach(fn => fn(what, data));

  const B = (X.backend = {
    configured,
    configError,
    googleAuth: !!C.googleAuth,
    sb,
    session: null,
    profile: null,
    merchant: null,        // the signed-in user's own merchant row (any status)
    saved: new Set(),      // saved place ids for the signed-in user
    settings: null,
    promotions: [],
    equippedIds: [],       // companion items the signed-in user is wearing
    // Live chat updates need Supabase Realtime (a *.supabase.co project); elsewhere chats poll.
    realtime: configured && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(String(C.supabaseUrl).replace(/\/+$/, '')),
    on: fn => listeners.add(fn),
    emit,
  });

  // ------------------------------------------------------------------
  // Errors: turn Supabase/PostgREST errors into a sentence for people
  // ------------------------------------------------------------------
  B.friendly = function (e) {
    if (!e) return 'Something went wrong.';
    const msg = String(e.message || e.error_description || e.msg || e);
    if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return "Can't reach Explora's server. Check your connection and try again.";
    if (/JWT expired|invalid JWT|refresh_token/i.test(msg)) return 'Your session expired. Please sign in again.';
    if (/permission denied|row-level security/i.test(msg)) return "You don't have permission to do that.";
    if (/Invalid login credentials/i.test(msg)) return 'Email or password is incorrect.';
    if (/Email not confirmed/i.test(msg)) return "Your email isn't confirmed yet. Open the link we emailed you, then sign in.";
    if (/email rate limit|over_email_send_rate_limit/i.test(msg)) return "Too many emails sent in the last hour. Wait a while, then try again (check your spam folder too).";
    if (/For security purposes, you can only request this after (\d+) seconds?/i.test(msg)) return 'Please wait ' + msg.match(/(\d+) seconds?/)[1] + ' seconds before asking for another email.';
    if (/User already registered/i.test(msg)) return 'An account with this email already exists. Try signing in.';
    if (/Password should be/i.test(msg)) return msg;
    if (/exceeded the maximum allowed size|Payload too large|413/i.test(msg)) return 'That file is larger than 5 MB.';
    if (/mime type|invalid_mime/i.test(msg)) return 'Upload a PNG, JPG, WEBP or PDF file.';
    if (/rate limit/i.test(msg)) return 'Too many attempts. Wait a minute and try again.';
    return msg.replace(/^ERROR:\s*/, '');
  };
  const need = () => { if (!sb) throw new Error(configError || 'The Explora server is not set up yet (see README: Set up the backend).'); };
  B.rpc = async function (fn, args) {
    need();
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) throw new Error(B.friendly(error));
    return data;
  };
  B.select = async function (table, build) {
    need();
    let q = sb.from(table).select(build && build.cols ? build.cols : '*');
    if (build && build.where) q = build.where(q);
    const { data, error } = await q;
    if (error) throw new Error(B.friendly(error));
    return data || [];
  };

  // ------------------------------------------------------------------
  // Auth
  // ------------------------------------------------------------------
  B.user = function () {
    if (!B.session) return null;
    const p = B.profile || {};
    const u = B.session.user;
    return {
      id: u.id,
      email: u.email,
      name: p.full_name || (u.user_metadata && u.user_metadata.full_name) || u.email.split('@')[0],
      role: p.role || 'student',
      verified: !!p.student_verified,
      coins: p.coin_balance || 0,
      cashback: Number(p.cashback_credit_rm || 0),
      species: p.companion_species || 'cat',
      petName: p.companion_name || 'Mocha',
      username: p.username || null,
      equipped: X.pixel ? X.pixel.slotsFrom(B.equippedIds) : {},
    };
  };
  B.signedIn = () => !!B.session;
  B.isAdmin = () => !!(B.profile && B.profile.role === 'admin');
  B.isMerchant = () => !!(B.merchant && B.merchant.status === 'approved');

  async function loadUserData() {
    if (!B.session) { B.profile = null; B.merchant = null; B.saved = new Set(); B.equippedIds = []; return; }
    const uid = B.session.user.id;
    const [prof, saved, merch, inv] = await Promise.all([
      sb.from('profiles').select('*').eq('id', uid),
      sb.from('saved_places').select('place_id').eq('user_id', uid),
      sb.from('merchants').select('*').eq('owner_id', uid),
      sb.from('user_inventory').select('item_id').eq('user_id', uid).eq('equipped', true),
    ]);
    B.profile = (prof.data && prof.data[0]) || null;
    B.saved = new Set((saved.data || []).map(r => r.place_id));
    B.merchant = (merch.data && merch.data[0]) || null;
    B.equippedIds = (inv.data || []).map(r => r.item_id);
  }
  B.refreshEquipped = async function () {
    if (!B.session) return;
    const { data } = await sb.from('user_inventory').select('item_id').eq('user_id', B.session.user.id).eq('equipped', true);
    B.equippedIds = (data || []).map(r => r.item_id);
    emit('profile');
  };
  B.refreshProfile = async function () {
    if (!B.session) return;
    const { data } = await sb.from('profiles').select('*').eq('id', B.session.user.id);
    if (data && data[0]) { B.profile = data[0]; emit('profile'); }
  };
  B.refreshMerchant = async function () {
    if (!B.session) return;
    const { data } = await sb.from('merchants').select('*').eq('owner_id', B.session.user.id);
    B.merchant = (data && data[0]) || null;
    emit('profile');
  };

  B.init = async function () {
    if (!sb) return;
    // A password-reset or email-confirmation link lands with ?code=... (PKCE).
    const hadCode = /[?&]code=/.test(location.search);
    const recovery = sessionStorage.getItem('explora.recovery') === '1';
    sb.auth.onAuthStateChange((event, session) => {
      const changed = (session && session.user.id) !== (B.session && B.session.user.id);
      B.session = session;
      if (event === 'PASSWORD_RECOVERY') { sessionStorage.setItem('explora.recovery', '1'); emit('recovery'); }
      if (changed || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        // don't await inside the callback (supabase-js deadlocks); refresh afterwards
        setTimeout(() => loadUserData().then(() => emit('auth', event)).catch(() => emit('auth', event)), 0);
      }
    });
    try {
      const { data } = await sb.auth.getSession();
      B.session = data.session;
      await loadUserData();
    } catch (e) { console.warn('Explora: could not restore session', e); }
    if (hadCode) {
      // remove ?code=... from the address bar, keep the #/route
      history.replaceState(null, '', location.pathname + location.hash);
      if (recovery || /reset/.test(location.hash)) location.hash = '#/reset';
    }
    B.loadPublic().catch(e => console.warn('Explora: could not load deals', e));
  };

  B.signUp = async ({ name, email, password }) => {
    need();
    const { data, error } = await sb.auth.signUp({
      email, password,
      options: { data: { full_name: name }, emailRedirectTo: location.origin + location.pathname + '#/signin?confirmed=1' },
    });
    if (error) throw new Error(B.friendly(error));
    // Supabase answers a sign-up for an already registered email with a stand-in
    // user that has no identities, and sends no email. Say so instead of
    // pretending a confirmation email is on its way.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw Object.assign(new Error('An account with this email already exists.'), { code: 'exists' });
    }
    // With "Confirm email" on (recommended) there is no session until the link is opened.
    return { needsConfirm: !data.session };
  };
  B.resendConfirmation = async email => {
    need();
    const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: location.origin + location.pathname + '#/signin?confirmed=1' } });
    if (error) throw new Error(B.friendly(error));
  };
  B.signIn = async ({ email, password }) => {
    need();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(B.friendly(error));
    B.session = data.session;
    await loadUserData();
    emit('auth', 'SIGNED_IN');
  };
  B.signInWithGoogle = async () => {
    need();
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname + location.hash } });
    if (error) throw new Error(B.friendly(error));
  };
  B.signOut = async () => {
    if (!sb) return;
    await sb.auth.signOut();
    B.session = null; B.profile = null; B.merchant = null; B.saved = new Set();
    emit('auth', 'SIGNED_OUT');
  };
  B.sendReset = async email => {
    need();
    sessionStorage.setItem('explora.recovery', '1');
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + '#/reset' });
    if (error) throw new Error(B.friendly(error));
  };
  B.updatePassword = async password => {
    need();
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw new Error(B.friendly(error));
    sessionStorage.removeItem('explora.recovery');
  };
  B.updateProfile = async fields => {
    need();
    const { error } = await sb.from('profiles').update(fields).eq('id', B.session.user.id);
    if (error) throw new Error(B.friendly(error));
    await B.refreshProfile();
  };

  // ------------------------------------------------------------------
  // Saved places
  // ------------------------------------------------------------------
  B.setSaved = async (placeId, on) => {
    const uid = B.session.user.id;
    const { error } = on
      ? await sb.from('saved_places').insert({ user_id: uid, place_id: placeId })
      : await sb.from('saved_places').delete().eq('user_id', uid).eq('place_id', placeId);
    if (error && !/duplicate key/.test(error.message)) throw new Error(B.friendly(error));
  };
  B.addSavedMany = async ids => {
    const uid = B.session.user.id;
    const fresh = ids.filter(id => !B.saved.has(id));
    if (!fresh.length) return 0;
    const { error } = await sb.from('saved_places').upsert(fresh.map(id => ({ user_id: uid, place_id: id })), { onConflict: 'user_id,place_id', ignoreDuplicates: true });
    if (error) throw new Error(B.friendly(error));
    fresh.forEach(id => B.saved.add(id));
    return fresh.length;
  };

  // ------------------------------------------------------------------
  // Public catalogue: deals, merchants, settings, promotions, tips
  // ------------------------------------------------------------------
  B.loadPublic = async function () {
    if (!sb) return;
    const [m, d, s, promos, tips] = await Promise.all([
      sb.from('merchants').select('id,owner_id,place_id,name,description,zone,category,price_tier,walk_time_mins,rating,tags,address,logo_url,status,is_demo'),
      sb.from('deals').select('*').eq('is_active', true),
      sb.from('app_settings').select('*').eq('id', 1),
      sb.rpc('live_promotions'),
      sb.from('student_tips').select('*').order('sort'),
    ]);
    if (m.error || d.error) throw new Error(B.friendly(m.error || d.error));
    B.settings = (s.data && s.data[0]) || null;
    B.promotions = promos.data || [];
    const merchants = (m.data || []).filter(x => x.status === 'approved');
    // RLS also returns a vendor's own unreviewed deals and admins see every deal;
    // the public catalogue shows approved ones only (no review_status: older database)
    X.setDeals((d.data || []).filter(x => x.review_status == null || x.review_status === 'approved'), merchants);
    if (tips.data && tips.data.length) X.setGuides(tips.data);
    emit('catalog');
  };
  B.loadSettings = async () => {
    const rows = await B.select('app_settings', { where: q => q.eq('id', 1) });
    B.settings = rows[0] || null;
    return B.settings;
  };

  // Count each promotion impression once per browser session
  const seenPromos = new Set(JSON.parse(sessionStorage.getItem('explora.promoSeen') || '[]'));
  B.trackPromo = (id, kind) => {
    if (!sb || !id) return;
    if (kind === 'impression') {
      if (seenPromos.has(id)) return;
      seenPromos.add(id);
      sessionStorage.setItem('explora.promoSeen', JSON.stringify([...seenPromos]));
    }
    sb.rpc('track_promotion', { p_id: id, p_kind: kind }).then(() => {}, () => {});
  };

  // ------------------------------------------------------------------
  // Storage helpers
  // ------------------------------------------------------------------
  const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'application/pdf': 'pdf' };
  B.MAX_UPLOAD = 5 * 1024 * 1024;
  B.checkFile = (file, allowPdf = true) => {
    if (!file) return 'Choose a file first.';
    const ext = MIME_EXT[file.type];
    if (!ext || (!allowPdf && ext === 'pdf')) return allowPdf ? 'Upload a PNG, JPG, WEBP or PDF file.' : 'Upload a PNG, JPG or WEBP image.';
    if (file.size > B.MAX_UPLOAD) return `That file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 5 MB.`;
    if (file.size === 0) return 'That file is empty.';
    return '';
  };
  B.upload = async (bucket, path, file) => {
    need();
    const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false, cacheControl: '3600' });
    if (error) throw new Error(B.friendly(error));
    return path;
  };
  B.publicUrl = (bucket, path) => sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  B.signedUrl = async (bucket, path, secs = 600) => {
    const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, secs);
    if (error) throw new Error(B.friendly(error));
    return data.signedUrl;
  };
  B.extFor = file => MIME_EXT[file.type];

  // ==================================================================
  // paymentsService
  // ------------------------------------------------------------------
  // The only place checkout logic lives. Today it uses a manual QR transfer
  // plus admin verification. To move to a payment gateway later:
  //   1. startDealCheckout/startPromotionCheckout stay the same (they create
  //      the order and its unique reference on the server).
  //   2. Replace getInstructions/submitProof with a redirect to the gateway,
  //      passing order.payment_ref_code and order.amount_rm.
  //   3. Add a webhook (Supabase Edge Function, service-role key) that calls
  //      public.confirm_gateway_payment(ref, amount, provider, txn_id). It
  //      approves the order and delivers the voucher/promotion exactly like an
  //      admin approval does.
  // ==================================================================
  X.paymentsService = {
    provider: 'manual_qr',

    startDealCheckout: dealId => B.rpc('create_deal_order', { p_deal_id: dealId }),
    startPromotionCheckout: ({ placement, start, end, headline, dealId }) =>
      B.rpc('create_promotion_order', { p_placement: placement, p_start: start, p_end: end, p_headline: headline, p_deal_id: dealId || null }),

    async getOrder(id) {
      const rows = await B.select('payment_orders', { where: q => q.eq('id', id) });
      return rows[0] || null;
    },
    listMyOrders: () => B.select('payment_orders', { where: q => q.eq('user_id', B.session.user.id).order('created_at', { ascending: false }) }),

    async getInstructions() {
      const s = (await B.loadSettings()) || {};
      return {
        qrUrl: s.payment_qr_url || 'assets/payment-qr.png',
        recipient: s.recipient_name || '',
        instructions: s.payment_instructions || '',
      };
    },

    // Upload the receipt to the private bucket, then ask the server to attach it.
    async submitProof(order, file, { senderName, note }) {
      const bad = B.checkFile(file, true);
      if (bad) throw new Error(bad);
      const path = `${B.session.user.id}/${order.id}/receipt-${Date.now()}.${B.extFor(file)}`;
      await B.upload('receipts', path, file);
      return B.rpc('submit_payment_proof', { p_order_id: order.id, p_receipt_path: path, p_sender_name: senderName || '', p_note: note || '' });
    },
    cancel: orderId => B.rpc('cancel_order', { p_order_id: orderId }),

    // admin
    queue: () => B.select('payment_orders', { where: q => q.eq('status', 'pending_verification').order('submitted_at', { ascending: true }) }),
    search: ({ status, ref }) => B.select('payment_orders', {
      where: q => {
        if (status && status !== 'all') q = q.eq('status', status);
        if (ref) q = q.ilike('payment_ref_code', `%${ref.trim()}%`);
        return q.order('created_at', { ascending: false }).limit(100);
      },
    }),
    approve: id => B.rpc('admin_approve_order', { p_order_id: id }),
    reject: (id, reason) => B.rpc('admin_reject_order', { p_order_id: id, p_reason: reason }),
    receiptUrl: path => B.signedUrl('receipts', path, 600),
  };
})();
