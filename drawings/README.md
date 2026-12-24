# Drawings

The encrypted drawings are not kept in this folder. They are stored in the Cloudflare R2
bucket `gpp-work-drawings`. The app looks for a drawing on several addresses in turn, so
that one blocked address does not stop it (`config.js`):

1. `drawBase`: the Cloudflare Worker in front of the bucket (`cloudflare/drawings-worker.js`).
2. `drawMore`: the bucket's own r2.dev address.
3. `drawCopies`: the identical file in this repository's public history. `copies.json` lists
   which commit holds which file. Every entry was checked byte for byte against the bucket,
   so refresh the list after a drawing is replaced in the bucket.
4. This folder. New drawings should go to the bucket and not stay here.
