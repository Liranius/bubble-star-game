#!/usr/bin/env bash
set -euo pipefail

app_root=${DEPLOY_APP_ROOT:?DEPLOY_APP_ROOT is required}
[[ "$app_root" =~ ^(/[A-Za-z0-9_-][A-Za-z0-9_.-]*){2,}$ ]] || {
  echo "Expected an absolute, dedicated application directory" >&2
  exit 1
}
releases="$app_root/releases"
nginx_target=${NGINX_SNIPPET:?NGINX_SNIPPET is required}
[[ "$nginx_target" =~ ^/etc/nginx/snippets/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.conf$ ]] || {
  echo "Expected a .conf file under /etc/nginx/snippets" >&2
  exit 1
}
nginx_dir=$(dirname "$nginx_target")
script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo_root=$(cd "$script_dir/../.." && pwd)

if [[ "$(id -u)" -ne 0 ]]; then
  echo "server-bootstrap.sh must run as root" >&2
  exit 1
fi

: "${DEPLOY_USER:?DEPLOY_USER must name an existing user}"
id "$DEPLOY_USER" >/dev/null 2>&1 || {
  echo "DEPLOY_USER must name an existing user" >&2
  exit 1
}
[[ "$DEPLOY_USER" =~ ^[a-z_][a-z0-9_-]*[$]?$ ]] || {
  echo "DEPLOY_USER has an unsupported account name" >&2
  exit 1
}

# shellcheck disable=SC1091
source /etc/os-release
[[ "${ID:-}" == debian && "${VERSION_ID:-}" == 12 ]] || {
  echo "Debian 12 is required" >&2
  exit 1
}

packages=(nginx jq curl tar coreutils)
missing_packages=()
for package in "${packages[@]}"; do
  if ! dpkg-query -W -f='${Status}' "$package" 2>/dev/null |
    grep -Fq 'install ok installed'; then
    missing_packages+=("$package")
  fi
done
if ((${#missing_packages[@]})); then
  apt-get update
  apt-get install -y --no-install-recommends "${missing_packages[@]}"
fi

deploy_group=$(id -gn "$DEPLOY_USER")
install -d -o "$DEPLOY_USER" -g "$deploy_group" -m 0755 "$app_root"
install -d -o "$DEPLOY_USER" -g "$deploy_group" -m 0755 \
  "$releases"
chown -R "$DEPLOY_USER:$deploy_group" "$app_root"

install -d -o root -g root -m 0755 "$nginx_dir"
nginx_backup=
rendered=$(mktemp)
cleanup_nginx_backup() {
  local status=$?
  trap - EXIT
  rm -f -- "$rendered" || true
  if [[ -n "$nginx_backup" ]]; then
    rm -f -- "$nginx_backup" >/dev/null 2>&1 || true
  fi
  exit "$status"
}
trap cleanup_nginx_backup EXIT

if [[ -e "$nginx_target" ]]; then
  nginx_backup=$(mktemp)
  cp --preserve=mode,ownership "$nginx_target" "$nginx_backup"
fi
sed "s|__APP_ROOT__|$app_root|g" "$repo_root/infra/nginx/bubble-star-game.conf" > "$rendered"
install -o root -g root -m 0644 "$rendered" "$nginx_target"

if ! nginx -t; then
  if [[ -n "$nginx_backup" ]]; then
    cp --preserve=mode,ownership "$nginx_backup" "$nginx_target"
  else
    rm -f -- "$nginx_target"
  fi
  echo "Nginx rejected the Bubble Star Game snippet; previous state restored" >&2
  exit 1
fi

echo "Bootstrap complete. Ensure the existing HTTPS server block contains:"
echo "  include $nginx_dir/*.conf;"
