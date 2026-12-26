// Public settings for the Supabase project. The anon key is meant to be public:
// access is controlled by sign-in and row-level security in the database.
window.GPP_CONFIG = {
  url: 'https://wczskfuqxkwmkinbcaex.supabase.co',
  anonKey: 'sb_publishable_iL6jUsFugh3gr1ZS_b6RwQ_jEOhTBVX',
  // Where the encrypted drawings are read from, tried in this order until one works (one address alone can be
  // blocked by somebody's network or security app). All of them hold the same files.
  // 1. Cloudflare Worker in front of the storage bucket (cloudflare/drawings-worker.js). 2. The bucket's own address.
  drawBase: 'https://gpp-drawings.gpp-work.workers.dev',
  drawMore: ['https://pub-e9d28a2e3057495bae9e5921b650466e.r2.dev'],
  // 3. The identical copies in this repository's public history, listed in drawings/copies.json.
  drawCopies: 'https://raw.githubusercontent.com/ammarbanyzahr-gpp/gpp-work',
  // Address of the private photo storage (Cloudflare). It checks the sign-in itself. Empty = photos stay in Supabase storage.
  photoBase: 'https://gpp-photos.gpp-work.workers.dev',
  // Hands out the key of the design review (review.enc), to the admin only (cloudflare/review-worker.js).
  reviewBase: 'https://gpp-review.gpp-work.workers.dev',
  dataVersion:400
};
