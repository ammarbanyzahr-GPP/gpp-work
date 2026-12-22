# Drawings

The encrypted drawings are no longer kept in this folder. They are stored in the
Cloudflare R2 bucket `gpp-work-drawings`, and the app reads them from the address
in `config.js` (`drawBase`). This keeps the site well under the 1 GB limit of GitHub Pages.

A file placed here is still found by the app as a fallback, but new drawings
should go to the bucket and not stay in this folder.
