#!/usr/bin/env bash

set -euo pipefail

base_url="${1:?Pass the Medusa base URL}"

# Medusa serves the admin HTML even when the browser cannot load its script.
# Varlock stops a response that contains a sensitive value and can leave it open.
# Download the entry script as a browser does, and limit the wait.
entry="$(curl --fail --silent --show-error --max-time 15 "${base_url}/app" \
  | sed -n 's/.*<script type="module"[^>]* src="\([^"]*\)".*/\1/p')"

if [[ -z "$entry" ]]; then
  echo "The admin page has no entry script." >&2
  exit 1
fi

curl --fail --silent --show-error --max-time 15 --compressed --output /dev/null "${base_url}${entry}"
