#!/usr/bin/env bash
set -euo pipefail

PORT="${PORT:-3000}"

read -rp "Email : " EMAIL
read -rsp "Password : " PASSWORD
echo >&2

if [[ -z "$EMAIL" || -z "$PASSWORD" ]]; then
  echo "Email and passsword." >&2
  exit 1
fi

HTTP_CODE=$(curl -s -o /tmp/area_login.out -w "%{http_code}" \
  -X POST "http://localhost:${PORT}/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSWORD}\"}")

if [[ "$HTTP_CODE" != "200" && "$HTTP_CODE" != "201" ]]; then
  echo "Error API ($HTTP_CODE) : $(cat /tmp/area_login.out)" >&2
  exit 1
fi

TOKEN=$(node -e "const d = JSON.parse(require('fs').readFileSync('/tmp/area_login.out','utf8')); console.log(d.accessToken || d.access_token || d.token || '');")

if [[ -z "$TOKEN" ]]; then
  echo "token not found." >&2
  exit 1
fi

echo "$TOKEN"