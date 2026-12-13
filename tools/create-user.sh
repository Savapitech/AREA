#!/usr/bin/env bash
set -euo pipefail

PORT="${PORT:-3000}"

read -rp "Email : " EMAIL
read -rsp "Password : " PASSWORD
echo

if [[ -z "$EMAIL" || -z "$PASSWORD" ]]; then
  echo "Email and password."
  exit 1
fi

HTTP_CODE=$(curl -s -o /tmp/area_reg.out -w "%{http_code}" \
  -X POST "http://localhost:${PORT}/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSWORD}\"}")

if [[ "$HTTP_CODE" != "200" && "$HTTP_CODE" != "201" && "$HTTP_CODE" != "409" ]]; then
  echo "Error API ($HTTP_CODE) : $(cat /tmp/area_reg.out)"
  exit 1
fi

COL_INFO=$(docker compose exec -T postgres sh -c \
  'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -A -c "
    SELECT column_name || '\''|'\'' || data_type
    FROM information_schema.columns
    WHERE table_name = '\''users'\'' AND column_name ~* '\''verif'\''
    LIMIT 1;
  "' 2>/dev/null | tr -d '\r')

if [[ -n "$COL_INFO" ]]; then
  COL_NAME="${COL_INFO%%|*}"
  COL_TYPE="${COL_INFO##*|}"
  [[ "$COL_TYPE" == *"boolean"* ]] && VAL="true" || VAL="NOW()"

  docker compose exec -T postgres sh -c \
    "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -c \"UPDATE users SET \\\"${COL_NAME}\\\" = ${VAL} WHERE email = '${EMAIL}';\"" \
    >/dev/null
fi

echo "account ready to be use : $EMAIL"