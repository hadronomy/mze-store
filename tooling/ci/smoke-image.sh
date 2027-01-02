#!/usr/bin/env bash

set -euo pipefail

image_ref="${1:?Pass an image reference as the first argument}"
image_name="${2:?Pass medusa or storefront as the second argument}"
container_name="mze-image-${image_name}-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-0}"

cleanup() {
  docker rm --force "$container_name" >/dev/null 2>&1 || true
}
trap cleanup EXIT

wait_for_url() {
  local url="$1"

  for _ in {1..60}; do
    if curl --fail --location --silent --show-error "$url" >/dev/null; then
      return 0
    fi
    sleep 2
  done

  docker logs "$container_name"
  return 1
}

docker image inspect "$image_ref" >/dev/null
test "$(docker image inspect --format '{{.Config.User}}' "$image_ref")" = "node"

# The schemas carry public development values. An image must never start with one.
refuse_without() {
  local secret="$1"
  local output

  if output="$(docker run --rm --env "DB_PORT=5432" --env "DB_PASSWORD=mze-local-postgres" \
    --env "REDIS_PORT=6379" "$image_ref" true 2>&1)"; then
    echo "$image_name started without $secret" >&2
    return 1
  fi
  grep --quiet "Invalid env vars:.*$secret" <<<"$output"
}

case "$image_name" in
  medusa)
    refuse_without JWT_SECRET
    refuse_without COOKIE_SECRET
    refuse_without STRIPE_API_KEY
    refuse_without STRIPE_WEBHOOK_SECRET
    refuse_without ODOO_SIGNAL_SECRET
    refuse_without RESEND_API_KEY
    refuse_without EMAIL_FROM
    refuse_without MEDUSA_URL
    refuse_without ACCOUNT_SERVICE_URL
    refuse_without ACCOUNT_SERVICE_KEY
    refuse_without SEALED_COPY_RECIPIENT
    refuse_without CARRIER_ACCOUNTS_KEY
    refuse_without S3_BUCKET
    refuse_without POCKET_ID_URL
    refuse_without POCKET_ID_SCIM_TOKEN

    medusa_environment=(
      --env "DB_HOST=127.0.0.1"
      --env "DB_PORT=5432"
      --env "DB_USERNAME=postgres"
      --env "DB_PASSWORD=mze-local-postgres"
      --env "REDIS_HOST=127.0.0.1"
      --env "REDIS_PORT=6379"
      --env "STORE_CORS=http://127.0.0.1:3001"
      --env "ADMIN_CORS=http://127.0.0.1:9000"
      --env "AUTH_CORS=http://127.0.0.1:3001,http://127.0.0.1:9000"
      --env "JWT_SECRET=ci-medusa-jwt-secret-32-characters"
      --env "COOKIE_SECRET=ci-medusa-cookie-secret-32-characters"
      --env "ODOO_API_KEY=ci-placeholder-api-key"
      --env "ODOO_SIGNAL_SECRET=ci-placeholder-signal-secret"
      --env "ACCOUNT_SERVICE_URL=http://127.0.0.1:3001"
      --env "ACCOUNT_SERVICE_KEY=ci-account-service-key-of-32-characters"
      --env "SEALED_COPY_RECIPIENT=age10s2u5ua9cvnlqjhtgwk0z69v0wwmvvp6yf0plk7xtct3cul37ssqvpvkle"
      --env "CARRIER_ACCOUNTS_KEY=ci-placeholder-carrier-key-of-32-characters"
      --env "STRIPE_API_KEY=sk_test_ci"
      --env "STRIPE_WEBHOOK_SECRET=whsec_ci"
      --env "RESEND_API_KEY=re_ci"
      --env "EMAIL_FROM=ci@example.com"
      --env "MEDUSA_URL=https://medusa.example.com"
      --env "S3_ENDPOINT=https://account.r2.example.com"
      --env "S3_BUCKET=ci"
      --env "S3_PUBLIC_URL=https://pictures.example.com"
      --env "S3_ACCESS_KEY_ID=ci-pictures-key"
      --env "S3_SECRET_ACCESS_KEY=ci-pictures-secret"
      --env "POCKET_ID_URL=https://id.example.com"
      --env "POCKET_ID_CLIENT_ID=ci"
      --env "POCKET_ID_CLIENT_SECRET=ci-placeholder-client-secret"
      --env "POCKET_ID_SCIM_TOKEN=ci-placeholder-scim-token-of-32-characters"
    )

    docker run --rm --network host "${medusa_environment[@]}" \
  "$image_ref" /app/node_modules/.bin/medusa db:migrate
    docker run --detach --name "$container_name" --network host \
      "${medusa_environment[@]}" "$image_ref" >/dev/null
    wait_for_url "http://127.0.0.1:9000/health"
    wait_for_url "http://127.0.0.1:9000/app"
    "$(dirname "$0")/smoke-admin.sh" "http://127.0.0.1:9000"
    ;;
  storefront)
    refuse_without BETTER_AUTH_SECRET
    refuse_without ACCOUNT_SERVICE_KEY

    docker run --detach --name "$container_name" --network host \
      --env "BETTER_AUTH_SECRET=ci-storefront-auth-secret-32-characters" \
      --env "ACCOUNT_SERVICE_KEY=ci-account-service-key-of-32-characters" \
      --env "BETTER_AUTH_URL=http://127.0.0.1:3001" \
      --env "CORS_ORIGIN=http://127.0.0.1:3001" \
      --env "DB_HOST=127.0.0.1" \
      --env "DB_PORT=5432" \
      --env "DB_USERNAME=postgres" \
      --env "DB_PASSWORD=mze-local-postgres" \
      --env "REDIS_HOST=127.0.0.1" \
      --env "REDIS_PORT=6379" \
      "$image_ref" >/dev/null
    wait_for_url "http://127.0.0.1:3001/"
    ;;
  *)
    echo "Unknown image name: $image_name" >&2
    exit 64
    ;;
esac
