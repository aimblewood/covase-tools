# Moving Covase Tools off GitHub Pages (Dec 2026)

Done so far (2 Dec 2026):
- Cloudflare Pages project `covase-tools` deploys `main`; tools.covase.co.uk, portal.covase.co.uk (and orbis.covase.co.uk, the staff name from 2 Dec) are CNAMEs at 34SP → covase-tools.pages.dev, both Active with SSL.
- n8n: only the WLC Price Feed webhook restricted origins; it now allows github.io + tools. + portal. + covase-tools.pages.dev (published 2 Dec). Every other browser-called webhook already allows `*`.
- Supabase: Edge Functions answer `*`; sign-in is password-only (no email redirect links), so Auth settings need no change.
- Code (this branch): `index.html` front door, `tools/build-site.sh`, licence links → portal.covase.co.uk, client/staff hand-off links between the two addresses.

Cutover, in this order:
1. Fix the Cloudflare "disconnected from your Git account" warning (GitHub → Settings → Applications → Cloudflare Workers and Pages → Configure → give it covase-tools). Check a later push shows up in Cloudflare Deployments.
2. Merge the PR.
3. Cloudflare → covase-tools → Settings → Builds: Build command `bash tools/build-site.sh`, Build output directory `dist`. Retry the latest deployment. Check https://tools.covase.co.uk/CLAUDE.md is "not found" and the platform still loads.
4. Claude redeploys the `dvla-consent` Edge Function (nominee links → portal address).
5. Everyone: on the OLD address, export anything kept only on that computer (Choice lists hand adjustments). Then use https://tools.covase.co.uk and sign in once.
6. Leave GitHub Pages running ~30 days: driver licence links already emailed point at the old address and last 30 days.
7. Make the GitHub repo private (switches GitHub Pages off). Then remove https://aimblewood.github.io from the WLC webhook's allowed origins.

Rollback: delete the two CNAMEs at 34SP / keep using the old address; nothing in Supabase or n8n depends on the new one.
