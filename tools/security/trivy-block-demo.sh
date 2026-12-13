#!/usr/bin/env bash
# Shows that the dependency scan blocks a vulnerable dependency, without
# touching the project: a throwaway lockfile pulls minimist 1.2.5
# (CVE-2021-44906, critical, fixed in 1.2.6), and Trivy scans it with the
# options of the continuous integration. It must fail with exit code 1.
set -euo pipefail

dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT

cat > "$dir/package-lock.json" <<'JSON'
{
  "name": "trivy-block-demo",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "trivy-block-demo",
      "version": "1.0.0",
      "dependencies": { "minimist": "1.2.5" }
    },
    "node_modules/minimist": {
      "version": "1.2.5",
      "resolved": "https://registry.npmjs.org/minimist/-/minimist-1.2.5.tgz"
    }
  }
}
JSON

# Same options as the trivy job of .github/workflows/ci.yml.
set +e
docker run --rm -v "$dir:/scan:ro" aquasec/trivy:0.69.3 fs \
  --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed \
  --exit-code 1 --quiet /scan
status=$?
set -e

echo "trivy exit code: $status (1 means the contribution is blocked)"
[ "$status" -eq 1 ]
