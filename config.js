// Public settings for the Supabase project. The anon key is meant to be public:
// access is controlled by sign-in and row-level security in the database.
window.GPP_CONFIG = {
  url: 'https://wczskfuqxkwmkinbcaex.supabase.co',
  anonKey: 'sb_publishable_iL6jUsFugh3gr1ZS_b6RwQ_jEOhTBVX',
  // Address of the storage bucket that holds the encrypted drawings (Cloudflare R2).
  // Empty = read them from this site's drawings/ folder.
  drawBase: 'https://pub-e9d28a2e3057495bae9e5921b650466e.r2.dev',
  // Address of the private photo storage (Cloudflare). It checks the sign-in itself. Empty = photos stay in Supabase storage.
  photoBase: 'https://gpp-photos.gpp-work.workers.dev',
  dataVersion:170
};
