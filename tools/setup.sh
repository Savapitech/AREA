#!/usr/bin/env bash
# Creates the .env files from their examples and generates the secrets.
# A value that is already set is never changed, so it can be run again.
set -euo pipefail
cd "$(dirname "$0")/.."

copy_example() {
  if [ ! -f "$1" ]; then
    cp "$1.example" "$1"
    echo "created $1"
  fi
}

is_empty() {
  ! grep -q "^$2=..*" "$1"
}

fill_if_empty() {
  local file=$1 key=$2 value=$3

  if grep -q "^$key=$" "$file"; then
    awk -v key="$key" -v value="$value" \
      '$0 == key "=" { print key "=" value; next } { print }' \
      "$file" > "$file.tmp"
    mv "$file.tmp" "$file"
    echo "generated $key in $file"
  elif ! grep -q "^$key=" "$file"; then
    printf '%s=%s\n' "$key" "$value" >> "$file"
    echo "generated $key in $file"
  fi
}

copy_example .env
copy_example backend/.env
copy_example frontend/.env

fill_if_empty backend/.env JWT_SECRET "$(openssl rand -hex 32)"
fill_if_empty backend/.env BETTER_AUTH_SECRET "$(openssl rand -hex 32)"
fill_if_empty backend/.env OAUTH_TOKEN_ENCRYPTION_KEY "$(openssl rand -hex 32)"
chmod 600 backend/.env

port=$(grep -E '^BACKEND_PORT=' .env | cut -d= -f2- || true)
api_url=$(grep -E '^API_URL=' .env | cut -d= -f2- || true)
api_url=${api_url:-http://localhost:${port:-3000}}

for service in github discord notion todoist; do
  key=$(echo "$service" | tr '[:lower:]' '[:upper:]')
  if is_empty backend/.env "${key}_CLIENT_ID"; then
    echo "optional: set ${key}_CLIENT_ID and ${key}_CLIENT_SECRET in" \
      "backend/.env, with the callback $api_url/oauth/$service/callback"
  fi
done
if is_empty backend/.env DISCORD_BOT_TOKEN; then
  echo "optional: set DISCORD_BOT_TOKEN in backend/.env for the Discord nodes"
fi
if is_empty backend/.env GOOGLE_CLIENT_ID ||
   is_empty backend/.env GOOGLE_CLIENT_SECRET; then
  echo "optional: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in" \
    "backend/.env, with the callback $api_url/auth/oidc/callback/google"
fi
echo "ready: make up"
