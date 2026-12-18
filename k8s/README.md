# AREA on Kubernetes

This folder contains the Helm chart that deploys the full AREA stack onto a Kubernetes cluster with nothing created by hand:

| Component | Kind | Service / Port | Probes |
| --- | --- | --- | --- |
| `backend` | Deployment | `backend:3000` | Readiness & Liveness HTTP `GET /health` |
| `runner` | Deployment | — | Readiness & Liveness `exec` (`/proc/1/cmdline`) |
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

---

## Tear down

```bash
helm uninstall area -n area
kubectl delete namespace area
```
