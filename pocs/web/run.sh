#!/usr/bin/env bash
# Builds the four web POCs in the same Node.js image and measures them.
# Needs Docker, Node.js and Google Chrome (for Lighthouse). Writes results.md.
set -euo pipefail
cd "$(dirname "$0")"

NODE_IMAGE=node:24-bookworm-slim
POCS="react vue svelte angular"
PORT=4173
rows=()

docker pull -q "$NODE_IMAGE" >/dev/null

dist_of() { [ "$1" = angular ] && echo "$1-poc/dist/poc-angular/browser" || echo "$1-poc/dist"; }
kb() { awk "BEGIN { printf \"%.0f\", $1 / 1024 }"; }

for p in $POCS; do
  echo "== $p"
  read -r build_ms prod_deps audit < <(docker run --rm -v "$PWD/$p-poc:/app" -w /app "$NODE_IMAGE" bash -c '
    npm ci --no-audit --no-fund >/dev/null 2>&1
    s=$(date +%s%3N); npm run -s build >/dev/null 2>&1; e=$(date +%s%3N)
    deps=$(npm ls --omit=dev --all --parseable 2>/dev/null | tail -n +2 | sort -u | wc -l)
    high=$(npm audit --omit=dev --json 2>/dev/null | node -e "const v=JSON.parse(require(\"fs\").readFileSync(0)).metadata.vulnerabilities; console.log(v.high+v.critical+\"/\"+v.total)")
    echo "$((e - s)) $deps $high"')

  dist=$(dist_of "$p")
  js_css=$(find "$dist" -type f \( -name '*.js' -o -name '*.css' \) -exec cat {} + | wc -c)
  js_css_gz=$(find "$dist" -type f \( -name '*.js' -o -name '*.css' \) -exec cat {} + | gzip -9 | wc -c)
  lines=$(find "$p-poc/src" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.vue' -o -name '*.svelte' -o -name '*.html' -o -name '*.css' \) \
    -exec cat {} + | grep -cv '^[[:space:]]*$')

  python3 -m http.server "$PORT" -d "$dist" >/dev/null 2>&1 &
  server=$!
  sleep 1
  npx -y lighthouse@12 "http://localhost:$PORT/" --quiet --only-categories=performance,accessibility \
    --chrome-flags="--headless=new" --output=json --output-path="lighthouse-$p.json" >/dev/null 2>&1 || true
  kill "$server"
  scores=$(node -e "const r=require('./lighthouse-$p.json').categories; console.log(Math.round(r.performance.score*100)+' / '+Math.round(r.accessibility.score*100))")

  rows+=("| $p | $build_ms | $(kb "$js_css") | $(kb "$js_css_gz") | $prod_deps | $audit | $lines | $scores |")
done

{
  echo "Run of $(date +%F) in \`$NODE_IMAGE\`, $(uname -m) host. Lighthouse 12 on the login page of the production build."
  echo
  echo "| POC | Build (ms) | JS and CSS (kB) | Gzipped (kB) | Production packages | Audit high+critical / total | Source lines | Lighthouse performance / accessibility |"
  echo "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"
  printf '%s\n' "${rows[@]}"
} > results.md
cat results.md
