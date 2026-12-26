# AREA on Kubernetes

This folder contains the stateless Helm chart that deploys the AREA application onto a Kubernetes cluster:

| Component | Kind | Service / Port | Configuration & Secrets (Least Privilege) | Probes |
| --- | --- | --- | --- | --- |
| `backend` | Deployment (2 replicas) | `backend:3000` | `backend-config` (`RUN_MIGRATIONS=false`), `area-secrets`, `area-oauth-secrets` (optional) | Readiness HTTP `GET /health`, Liveness TCP `:3000` |
| `runner` | Deployment (2 replicas) | — | `runner-config`, subset of `area-secrets` (`DB_PASSWORD`, `REDIS_PASSWORD`, `JWT_SECRET`, `OAUTH_TOKEN_ENCRYPTION_KEY`), `area-oauth-secrets` (optional) | Readiness & Liveness `exec` (`/proc/1/cmdline`) |
| `area-migrations-<rev>` | Job (1 per release) | — | `migration-config` (`DB_*` only) + `DB_PASSWORD` only | Runs TypeORM migrations once per deployment |
| `frontend` | Deployment | `frontend:4173` | None (zero backend/DB env vars exposed) | Readiness & Liveness HTTP `GET /` |
| `redis-node` | Bitnami sub-chart (3 nodes + Sentinel sidecars, no PVC) | `redis-master:6379`, `redis-headless:6379,26379` | `REDIS_PASSWORD` from `area-secrets` | Readiness, Liveness & Startup probes (Redis + Sentinel) |
| `area-ingress` | Ingress (`nginx`, TLS enabled) | `https://area.local`, `https://api.area.local` | `area-tls` (`cert-manager` or auto-generated self-signed fallback) | — |

### Why the Kubernetes cluster is stateless
- **PostgreSQL runs outside Kubernetes** (configured via `database.host`, `database.port`, `database.user`, `database.name` + `secrets.dbPassword`) on a dedicated database host/cluster to avoid network-attached PVC latency across multi-node clusters.
- **Redis runs purely in RAM with Redis Sentinel** (`bitnami/redis` sub-chart, `architecture: replication`, `sentinel.enabled: true`, `sentinel.masterService.enabled: true`, `persistence.enabled: false` everywhere, `appendonly no`, `save ""`): 3 pods (`redis-node-0..2`) reachable over `redis-headless` each run Redis + a Sentinel sidecar (quorum 2). Sentinel automatically labels the elected master pod with `isMaster="true"`, and `Service/redis-master:6379` routes traffic to it with zero application-side Redis failover code (`REDIS_HOST=redis-master`).
- **Mailpit is not deployed in Kubernetes** (dev-only tool); SMTP points to an external mail server via `config.smtpHost` / `config.smtpPort` / `config.smtpFrom`.
- **TLS with `cert-manager`**: set `ingress.tls.clusterIssuer` (e.g. `letsencrypt-prod`) so `cert-manager` automatically provisions and renews the TLS certificate. When both `clusterIssuer` and `existingSecret` are empty (local Minikube), Helm generates a self-signed certificate (`area-tls`) automatically and preserves it across upgrades via `lookup`.

---

## Prerequisites

- `docker`
- `minikube`
- `kubectl`
- `helm`
- An external PostgreSQL 17 instance reachable from the cluster (for local Minikube testing, a host container exposed on port `5432` is reachable at `host.minikube.internal:5432`).

---

## Deploy on an empty cluster (Minikube)

1. **Start an external PostgreSQL instance (outside Kubernetes) if you do not already have one:**
   ```bash
   docker run -d --name area-external-pg \
     -e POSTGRES_USER=area \
     -e POSTGRES_PASSWORD=area_ext_pw \
     -e POSTGRES_DB=area \
     -p 5432:5432 \
     postgres:17
   ```

2. **Start Minikube and enable the Ingress controller:**
   ```bash
   minikube start
   minikube addons enable ingress
   ```

3. **Build the application images and load them into Minikube:**
   ```bash
   docker build -t area-backend:latest backend/
   docker build --build-arg VITE_API_URL=https://api.area.local -t area-frontend:latest frontend/
   minikube image load area-backend:latest
   minikube image load area-frontend:latest
   ```

4. **Install the Helm chart:**
   ```bash
   helm upgrade --install area k8s/ \
     -n area --create-namespace \
     --set database.host=host.minikube.internal \
     --set secrets.dbPassword=area_ext_pw \
     --wait --timeout 240s
   ```
   *(For production with `cert-manager`, pass `--set ingress.tls.clusterIssuer=letsencrypt-prod --set ingress.frontendHost=area.example.com --set ingress.apiHost=api.area.example.com`.)*

5. **Point the local hostnames to Minikube:**
   ```bash
   echo "$(minikube ip) area.local api.area.local" | sudo tee -a /etc/hosts
   ```

6. **Open the product:**
   - API health check: <https://api.area.local/health>
   - Web client: <https://area.local>

---

## Optional: Inject OAuth / third-party credentials

`backend` and `runner` mount an optional secret (`area-oauth-secrets` by default) so OAuth credentials never need to be committed to Git:

```bash
TMPENV=$(mktemp)
grep -E '^(GITHUB_|DISCORD_|SPOTIFY_|GOOGLE_|GMAIL_|NOTION_|TELEGRAM_)' backend/.env \
  | grep -v '_REDIRECT_URI=' \
  | awk -F= 'length($2) > 0' > "$TMPENV"

kubectl create secret generic area-oauth-secrets \
  -n area \
  --from-env-file="$TMPENV" \
  --dry-run=client -o yaml | kubectl apply -f -
rm -f "$TMPENV"

kubectl rollout restart deployment/backend deployment/runner -n area
```

---

## Verification

### Check pods, services, ingress, and ConfigMaps
```bash
kubectl get pods,svc,ingress,cm -n area
```

### Verify zero-downtime when deleting a backend pod (2+ replicas)
```bash
# In terminal 1: continuously query /health
while true; do
  curl -sk -o /dev/null -w "%{http_code}\n" https://api.area.local/health
  sleep 0.5
done

# In terminal 2: delete one backend pod
POD=$(kubectl get pod -n area -l app=backend -o jsonpath='{.items[0].metadata.name}')
kubectl delete pod "$POD" -n area
```
Requests continue returning `200` because the remaining backend replica(s) serve traffic while Kubernetes recreates the deleted pod.

### Multi-replica polling deduplication & stateless Google sign-in (3 replicas)

- **Single migration per deployment**: `backend-config` sets `RUN_MIGRATIONS=false` so backend pods never race on schema DDL at startup; instead, the Kubernetes Job `area-migrations-<revision>` runs `node dist/database/run-migrations.js` once per Helm release (default outside Kubernetes remains `RUN_MIGRATIONS=true`).
- **One run per event across replicas**: before polling active workflows, each backend replica attempts to acquire a PostgreSQL session advisory lock (`pg_try_advisory_lock`). Only the replica that acquires the lock executes the `poll -> filterUnseen -> enqueue -> markSeen` cycle and then releases the lock (`pg_advisory_unlock`); the other replicas skip that tick while keeping `/health` green.
- **What happens when the polling replica dies**: because PostgreSQL advisory locks are bound to the database session, if the polling pod crashes or is deleted mid-tick, PostgreSQL closes the broken connection and releases the lock immediately. Another backend replica acquires the lock on the next tick and resumes polling automatically without manual intervention.
- **Google sign-in across replicas**: web sign-in stores Better Auth sessions in PostgreSQL with a shared `BETTER_AUTH_SECRET`, and mobile sign-in stores short-lived one-time login tickets (60s TTL) in shared Redis (`SET` / `GET` / `DEL`) so `/auth/oidc/mobile/callback` and `/auth/oidc/mobile/exchange` succeed regardless of which replica handles each request.

To verify with 3 backend replicas and a real GitHub issue:
```bash
kubectl scale deployment/backend --replicas=3 -n area
kubectl rollout status deployment/backend -n area
# Create a new issue on the watched GitHub repository, wait one poll interval,
# and check the workflow run history: exactly 1 run is created.
```

### Verify Redis Sentinel master election & failover
```bash
REDIS_PW=$(kubectl get secret area-secrets -n area -o jsonpath='{.data.REDIS_PASSWORD}' | base64 -d)

# 1. Inspect the pod currently labeled isMaster=true and the redis-master Service endpoint
kubectl get pods -n area -l isMaster=true -o custom-columns=NAME:.metadata.name,IP:.status.podIP
kubectl get endpoints redis-master -n area

# 2. Trigger a Sentinel master failover and verify redis-master updates automatically
kubectl exec -n area redis-node-0 -c sentinel -- \
  redis-cli -a "$REDIS_PW" --no-auth-warning -p 26379 sentinel failover mymaster
sleep 8
kubectl get pods -n area -l isMaster=true -o custom-columns=NAME:.metadata.name,IP:.status.podIP
kubectl get endpoints redis-master -n area
curl -sk https://api.area.local/health
```

---

## Troubleshooting runbook (breaking a component on purpose)

Every team member can reproduce and diagnose a failure using `kubectl`.

### Scenario A — Unknown image tag (`ImagePullBackOff`)
1. **Break the backend deployment on purpose:**
   ```bash
   kubectl set image deployment/backend backend=area-backend:does-not-exist -n area
   ```
2. **Observe the failure:**
   ```bash
   kubectl get pods -n area -l app=backend
   ```
3. **Find the root cause:**
   ```bash
   BAD_POD=$(kubectl get pods -n area -l app=backend --sort-by=.metadata.creationTimestamp -o jsonpath='{.items[-1].metadata.name}')
   kubectl describe pod "$BAD_POD" -n area
   # Events section shows: Failed to pull image "area-backend:does-not-exist" / ImagePullBackOff
   ```
4. **Fix / rollback:**
   ```bash
   kubectl rollout undo deployment/backend -n area
   kubectl rollout status deployment/backend -n area
   ```

### Scenario B — Unreachable external database (backend readiness fails)
1. **Point `backend-config` to an unreachable `DB_HOST` (or stop the external DB):**
   ```bash
   OLD_HOST=$(kubectl get cm backend-config -n area -o jsonpath='{.data.DB_HOST}')
   kubectl patch cm backend-config -n area -p '{"data":{"DB_HOST":"unreachable-db.invalid"}}'
   kubectl rollout restart deployment/backend -n area
   ```
2. **Diagnose with `kubectl`:**
   ```bash
   kubectl get pods -n area -l app=backend
   kubectl describe pod -n area -l app=backend | grep -A5 -i "unhealthy"
   kubectl logs -n area -l app=backend --tail=20
   ```
3. **Restore `DB_HOST`:**
   ```bash
   kubectl patch cm backend-config -n area -p "{\"data\":{\"DB_HOST\":\"$OLD_HOST\"}}"
   kubectl rollout restart deployment/backend -n area
   kubectl rollout status deployment/backend -n area
   ```

### Scenario C — Wrong database secret (`CrashLoopBackOff` / auth error)
1. **Corrupt `DB_PASSWORD` in `area-secrets` and restart backend:**
   ```bash
   OLD_PW=$(kubectl get secret area-secrets -n area -o jsonpath='{.data.DB_PASSWORD}')
   kubectl patch secret area-secrets -n area -p '{"stringData":{"DB_PASSWORD":"wrong-password"}}'
   kubectl rollout restart deployment/backend -n area
   ```
2. **Diagnose with `kubectl`:**
   ```bash
   kubectl get pods -n area -l app=backend
   kubectl logs -n area -l app=backend --tail=30
   # Shows PostgreSQL error: password authentication failed for user "area"
   ```
3. **Restore the original secret:**
   ```bash
   kubectl patch secret area-secrets -n area -p "{\"data\":{\"DB_PASSWORD\":\"$OLD_PW\"}}"
   kubectl rollout restart deployment/backend -n area
   kubectl rollout status deployment/backend -n area
   ```

---

## Tear down

```bash
helm uninstall area -n area
kubectl delete namespace area
```
