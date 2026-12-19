# AREA on Kubernetes

This folder contains the Helm chart that deploys the full AREA stack onto a Kubernetes cluster with nothing created by hand:

| Component | Kind | Service / Port | Probes |
| --- | --- | --- | --- |
| `backend` | Deployment (2 replicas) | `backend:3000` | Readiness & Liveness HTTP `GET /health` |
| `runner` | Deployment (2 replicas) | — | Readiness & Liveness `exec` (`/proc/1/cmdline`) |
| `area-migrations-<rev>` | Job (1 per release) | — | Runs TypeORM migrations once per deployment |
| `frontend` | Deployment | `frontend:4173` | Readiness & Liveness HTTP `GET /` |
| `postgres` | StatefulSet + PVC (`2Gi`) | `postgres:5432` (headless) | Readiness & Liveness `pg_isready` |
| `redis` | StatefulSet + PVC (`1Gi`) | `redis:6379` | Readiness & Liveness `redis-cli ping` |
| `mailpit` | Deployment (optional, enabled by default) | `mailpit:1025` (SMTP), `mailpit:8025` (UI) | Readiness & Liveness HTTP `GET /livez` |
| `area-ingress` | Ingress (`nginx`, TLS enabled) | `https://area.local`, `https://api.area.local` | — |

Configuration comes from the `area-config` ConfigMap and sensitive values from `area-secrets` (auto-generated on first install and preserved across upgrades via Helm `lookup`, with no secrets committed in clear). A self-signed TLS certificate (`area-tls`) is also auto-generated on first install unless `ingress.tls.existingSecret` is set.

---

## Prerequisites

- `docker`
- `minikube`
- `kubectl`
- `helm`

---

## Deploy on an empty cluster (Minikube)

1. **Start Minikube and enable the Ingress controller:**
   ```bash
   minikube start
   minikube addons enable ingress
   ```

2. **Build the application images and load them into Minikube:**
   ```bash
   docker build -t area-backend:latest backend/
   docker build --build-arg VITE_API_URL=https://api.area.local -t area-frontend:latest frontend/
   minikube image load area-backend:latest
   minikube image load area-frontend:latest
   ```

3. **Install the Helm chart (creates namespace, secrets, TLS cert, PVCs, services, deployments, statefulsets, and ingress):**
   ```bash
   helm upgrade --install area k8s/ -n area --create-namespace --wait --timeout 180s
   ```

4. **Point the local hostnames to Minikube:**
   ```bash
   echo "$(minikube ip) area.local api.area.local" | sudo tee -a /etc/hosts
   ```

5. **Open the product:**
   - API health check: <https://api.area.local/health>
   - Web client: <https://area.local>
   - Mailpit UI (to read verification emails):
     ```bash
     kubectl port-forward -n area svc/mailpit 8025:8025
     ```
     Then open <http://localhost:8025>.

   > Because the default TLS certificate is self-signed, accept the browser security exception once on both `https://api.area.local/health` and `https://area.local`.

---

## Optional: Inject OAuth / third-party credentials

`backend` and `runner` mount an optional secret (`area-oauth-secrets` by default) so OAuth credentials never need to be committed to Git. To load your local keys from `backend/.env`:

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

### Check pods, services, ingress, and PVCs
```bash
kubectl get pods,svc,ingress,pvc -n area
```
All pods should be `1/1 Running` and both PVCs (`postgres-data-postgres-0` and `redis-data-redis-0`) should be `Bound`.

### Check health through the Ingress
```bash
curl -sk https://api.area.local/health
curl -sk -o /dev/null -w "HTTP %{http_code}\n" https://area.local/
```

### Verify PostgreSQL persistence across pod restart
```bash
# 1. Create a user via the API or web client
curl -sk -X POST https://api.area.local/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"persist@area.com","password":"Password123!"}'

# 2. Delete the PostgreSQL pod
kubectl delete pod postgres-0 -n area --wait=true
kubectl wait --for=condition=Ready pod/postgres-0 -n area --timeout=120s

# 3. Confirm the user is still present in PostgreSQL
kubectl exec -n area postgres-0 -- psql -U area -d area -c "SELECT email FROM users WHERE email = 'persist@area.com';"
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

### Verify migrations run once per deployment
```bash
kubectl get jobs -n area
kubectl logs -n area job/area-migrations-1 -c migrate
```
`backend` pods run with `RUN_MIGRATIONS=false` from `area-config`; only the `area-migrations-<revision>` Job runs TypeORM migrations once per Helm release.

---

## Multi-replica event deduplication & stateless Google OIDC

### How polling works with 3 backend replicas
Scale the backend to 3 replicas:
```bash
kubectl scale deployment/backend --replicas=3 -n area
kubectl rollout status deployment/backend -n area
```

1. **Distributed leader lease in Redis (`area:polling:leader`):**
   On every tick, each backend replica attempts to atomically acquire or renew the Redis key `area:polling:leader` using its unique `instanceId` and a TTL of `max(2 * POLL_INTERVAL_MS, 15s)`. Only the single replica holding the lease polls external services; the other replicas skip polling and remain on standby.
2. **Shared polling state in PostgreSQL (`polling_states`):**
   Every seen event ID is persisted in PostgreSQL. When a new GitHub issue (or Spotify track, Discord message, etc.) appears, the leader detects it once, records its ID in `polling_states`, and enqueues **exactly one** BullMQ run in Redis.
3. **What happens when the polling replica dies:**
   - **Graceful shutdown (`kubectl delete pod`):** `onApplicationShutdown()` immediately releases `area:polling:leader` via a Lua check-and-delete script, so another replica becomes leader on its very next tick.
   - **Hard crash (`SIGKILL` / OOMKilled / node loss):** The lease TTL expires automatically in Redis (`max(2 * POLL_INTERVAL_MS, 15s)`). On the next tick, one of the surviving replicas acquires the lease, reads `polling_states` from PostgreSQL, and resumes polling without re-triggering already-processed events.

Check who currently holds the leader lease:
```bash
kubectl exec -n area redis-0 -- sh -c 'redis-cli -a "$REDIS_PASSWORD" --no-auth-warning GET area:polling:leader'
```

### Why Google sign-in works on any replica (no sticky sessions)
- **Web Google OIDC:** Better Auth stores OAuth state (`ba_verifications`) and temporary sessions (`ba_sessions`) in PostgreSQL, shared by all backend replicas.
- **Mobile Google OIDC:** One-time login tickets (`area:oidc:mobile-ticket:<ticket>`, 60s TTL) are stored in Redis and atomically consumed with `GET` + `DEL`, so `/auth/oidc/mobile/callback` and `/auth/oidc/mobile/exchange` can hit different replicas.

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
   kubectl get pods -n area
   # A new backend pod stays in ImagePullBackOff / ErrImagePull
   ```
3. **Find the root cause:**
   ```bash
   BAD_POD=$(kubectl get pods -n area -l app=backend --sort-by=.metadata.creationTimestamp -o jsonpath='{.items[-1].metadata.name}')
   kubectl describe pod "$BAD_POD" -n area
   # Look at the Events section: "Failed to pull image area-backend:does-not-exist"
   ```
4. **Fix / rollback:**
   ```bash
   kubectl rollout undo deployment/backend -n area
   kubectl rollout status deployment/backend -n area
   ```

### Scenario B — Stopped database (backend readiness fails)
1. **Stop PostgreSQL on purpose:**
   ```bash
   kubectl scale statefulset/postgres --replicas=0 -n area
   ```
2. **Observe the failure:**
   ```bash
   kubectl get pods -n area
   # backend pods transition to 0/1 Running (readiness probe /health returns 503)
   kubectl get events -n area --sort-by=.lastTimestamp | tail -n 15
   kubectl describe pod -n area -l app=backend | grep -A5 -i "unhealthy"
   kubectl logs -n area -l app=backend --tail=20
   ```
3. **Restore PostgreSQL:**
   ```bash
   kubectl scale statefulset/postgres --replicas=1 -n area
   kubectl wait --for=condition=Ready pod/postgres-0 -n area --timeout=120s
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
   kubectl get pods -n area
   kubectl logs -n area -l app=backend --tail=30
   # Shows PostgreSQL error: "password authentication failed for user \"area\""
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
