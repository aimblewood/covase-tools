# ORBIS by Covase — logo files (10 Dec 2026)

Marketing copies of the ORBIS logo as it appears in the system. These files stay in the repo only and are not published to the website.

**Colours:** Covase teal `#03d3c6`, ORBIS white `#ffffff`, Perx lime `#a7eb52`, Covase indigo `#242254`.
These match the shared ORBIS colours setting (`covase_config` `orbis_colours`) on 10 Dec 2026.

| File | Use on |
|---|---|
| `orbis-logo-white` | dark backgrounds (ORBIS wordmark, transparent) |
| `orbis-logo-indigo` | light backgrounds — the ORBIS (white) body becomes indigo so it shows |
| `orbis-logo-on-indigo` | anywhere; indigo panel included |
| `orbis-by-covase-*` | the same three, with "by Covase" underneath, as on the sign-in screen |
| `orbis-o-white` / `orbis-o-indigo` | the O on its own, dark / light backgrounds |
| `orbis-o-app-icon` | rounded indigo tile (app / browser icon style) |
| `orbis-o-social-square` | square indigo, safe for circular profile-picture crops |

`svg/` = scalable masters (any size, best for print and designers). `png/` = transparent renders.
The "by Covase" versions use the Covase logo picture (1434px wide), so their PNGs stop at 2000px; use the SVG for larger.

**Lettering:** Outfit at weight 500, as on screen, converted to shapes, so no font is needed to open the files.
The weight-500 letters are worked out from Outfit Regular and Bold, which both come from the same family.
"by" is Outfit Regular; on screen it is DM Sans.
To regenerate: `python3 source/gen.py <outdir>`. Paths inside the script point at the build container.
