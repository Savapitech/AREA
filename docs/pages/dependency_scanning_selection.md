# Dependency scanning selection {#dependency_scanning_selection}

[TOC]

The AREA repository contains two application dependency ecosystems: `npm` in
`backend/` and `frontend/`, and `pub` in `mobile/`. Dependency scanning must
detect known vulnerabilities (CVEs) on every pull request and on pushes to
`main`.

## 1. Selected tool

| Role | Tool | Configuration |
| ---- | ---- | ------------- |
| CI gate (pull requests and `main`) | Trivy (`aquasecurity/trivy-action@0.28.0`) | `.github/workflows/dependency-scanning.yml` |

Trivy runs in continuous integration and blocks pull requests that introduce a
fixable `HIGH` or `CRITICAL` vulnerability.

## 2. Candidates compared

| Criterion | Trivy | `npm audit` | OSV-Scanner | Snyk |
| --------- | ----- | ----------- | ----------- | ---- |
| Node.js (`package-lock.json`) | Yes | Yes | Yes | Yes |
| Flutter / Dart (`pubspec.lock`) | Yes | No | Yes | Limited |
| Docker images and Dockerfiles | Yes | No | No | Yes |
| Account or API token required | No | No | No | Yes |
| Ignore vulnerabilities without a fix | Yes (`ignore-unfixed`) | No | Partial | Yes |
| Requires installing dependencies first | No | No | No | Sometimes |

## 3. Rationale

- **Single scanner for the monorepo:** Trivy reads `package-lock.json` and
  `pubspec.lock` directly in one filesystem scan (`scan-type: "fs"`). Using
  `npm audit` would leave `mobile/` uncovered and require separate tooling per
  language.
- **No external account or secret:** Unlike Snyk, Trivy requires no third-party
  account, no `SNYK_TOKEN` secret in the organization, and has no scan quota.
- **Actionable CI failures:** Filtering on `severity: "HIGH,CRITICAL"` with
  `ignore-unfixed: true` prevents the CI from failing on low-severity advisories
  or CVEs that have no upstream patch yet.
- **Container support:** OSV-Scanner covers lockfiles similarly to Trivy, but
  Trivy also scans Dockerfiles and container images if container scanning is
  added later.

## 4. CI configuration and hardening

The workflow in `.github/workflows/dependency-scanning.yml` applies the
following settings:

- `scan-type: "fs"` and `scan-ref: "."` scan all lockfiles from the repository
  root without running `npm ci` or `flutter pub get`.
- `scanners: "vuln"` limits the job to vulnerability detection (secret scanning
  is handled separately by Gitleaks).
- `exit-code: "1"` fails the job when a matching vulnerability is found.
- `aquasecurity/trivy-action@0.28.0` is pinned to a fixed release to prevent
  unexpected CI breaks.
- `permissions: contents: read` restricts the job token to read-only access.
- `actions/checkout@v6` is used with `persist-credentials: false` so the
  `GITHUB_TOKEN` is not persisted on disk.

## 5. Reproducing the scan locally

To run the same filesystem scan locally with Docker:

```sh
docker run --rm -v "$(pwd):/workspace" aquasec/trivy:latest fs \
  --scanners vuln \
  --severity HIGH,CRITICAL \
  --ignore-unfixed \
  --exit-code 1 \
  /workspace
```
