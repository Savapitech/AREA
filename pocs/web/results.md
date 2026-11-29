Run of 2026-11-29 in `node:24-bookworm-slim`, arm64 host. Lighthouse 12 on the login page of the production build.

| POC | Build (ms) | JS and CSS (kB) | Gzipped (kB) | Production packages | Audit high+critical / total | Source lines | Lighthouse performance / accessibility |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| react | 836 | 475 | 151 | 26 | 0/0 | 340 | 85 / 100 |
| vue | 1370 | 228 | 76 | 39 | 0/0 | 455 | 98 / 100 |
| svelte | 475 | 253 | 81 | 37 | 0/0 | 356 | 97 / 100 |
| angular | 1701 | 465 | 134 | 25 | 0/0 | 105 | 84 / 100 |
