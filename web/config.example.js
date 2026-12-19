// Copy to config.js (or run: node scripts/write-config.mjs) and fill in your Supabase project.
// Both values are PUBLIC by design: the anon key only allows what the database's
// row-level security permits. Never put the service_role / secret key here.
window.EXPLORA_CONFIG = {
  supabaseUrl: '',      // e.g. https://abcdefgh.supabase.co
  supabaseAnonKey: '',  // Project Settings > API > anon public key (or the sb_publishable_... key)
  googleAuth: false,    // true once Google is enabled under Authentication > Providers
};
