// Public settings for the Supabase project. The anon key is meant to be public:
// access is controlled by sign-in and row-level security in the database.
window.GPP_CONFIG = {
  url: 'https://wczskfuqxkwmkinbcaex.supabase.co',
  anonKey: 'sb_publishable_iL6jUsFugh3gr1ZS_b6RwQ_jEOhTBVX',
  // Address of the storage bucket that holds the encrypted drawings (Cloudflare R2).
  // Empty = read them from this site's drawings/ folder.
  drawBase: '',
  dataVersion:120
};
