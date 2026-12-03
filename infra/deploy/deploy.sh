#!/usr/bin/env bash
set -euo pipefail

sha_pattern='^[0-9a-f]{40}$'
[[ "$#" -eq 2 ]] || {
  echo "usage: deploy.sh <release-directory> <sha>" >&2
  exit 1
}

release_directory=$1
sha=$2
[[ -d "$release_directory" && ! -L "$release_directory" ]] || {
  echo "release directory must be an existing real directory" >&2
  exit 1
}
[[ "$sha" =~ $sha_pattern ]] || {
  echo "release SHA must be 40 lowercase hexadecimal characters" >&2
  exit 1
}

: "${DEPLOY_HOST:?DEPLOY_HOST is required}"
: "${DEPLOY_USER:?DEPLOY_USER is required}"
: "${DEPLOY_IDENTITY_FILE:?DEPLOY_IDENTITY_FILE is required}"
: "${DEPLOY_KNOWN_HOSTS_FILE:?DEPLOY_KNOWN_HOSTS_FILE is required}"
[[ "$DEPLOY_HOST" =~ ^[A-Za-z0-9.-]+$ ]] || {
  echo "DEPLOY_HOST contains unsupported characters" >&2
  exit 1
}
[[ "$DEPLOY_USER" =~ ^[a-z_][a-z0-9_-]*[$]?$ ]] || {
  echo "DEPLOY_USER contains unsupported characters" >&2
  exit 1
}

[[ "${DEPLOY_APP_ROOT:-}" =~ ^(/[A-Za-z0-9_-][A-Za-z0-9_.-]*){2,}$ ]] || {
  echo "DEPLOY_APP_ROOT must be an absolute application directory" >&2
  exit 1
}
[[ "${PUBLIC_GAME_URL:-}" =~ ^https://[A-Za-z0-9.-]+/bubble-star-game/$ ]] || {
  echo "PUBLIC_GAME_URL must be the HTTPS game URL" >&2
  exit 1
}

validate_ssh_file() {
  local path=$1
  local label=$2
  local mode

  [[ -f "$path" && ! -L "$path" ]] || {
    echo "$label must be an existing regular non-symlink file" >&2
    exit 1
  }
  mode=$(stat -c '%a' -- "$path")
  [[ "$mode" == 600 ]] || {
    echo "$label must have mode 0600" >&2
    exit 1
  }
}

validate_ssh_file "$DEPLOY_IDENTITY_FILE" DEPLOY_IDENTITY_FILE
validate_ssh_file "$DEPLOY_KNOWN_HOSTS_FILE" DEPLOY_KNOWN_HOSTS_FILE

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo_root=$(cd "$script_dir/../.." && pwd)
remote_apply="$repo_root/infra/deploy/remote-apply.sh"
remote="${DEPLOY_USER}@${DEPLOY_HOST}"
archive=
remote_dir=
ssh_options=(
  -F /dev/null
  -i "$DEPLOY_IDENTITY_FILE"
  -o BatchMode=yes
  -o IdentitiesOnly=yes
  -o StrictHostKeyChecking=yes
  -o "UserKnownHostsFile=$DEPLOY_KNOWN_HOSTS_FILE"
  -o GlobalKnownHostsFile=/dev/null
  -o ConnectTimeout=15
)

cleanup() {
  local status=$?
  trap - EXIT
  if [[ -n "$remote_dir" ]]; then
    ssh "${ssh_options[@]}" "$remote" \
      "rm -rf -- '$remote_dir'" >/dev/null 2>&1 || true
  fi
  [[ -z "$archive" ]] || rm -f -- "$archive" || true
  exit "$status"
}
trap cleanup EXIT

node "$repo_root/scripts/verify-release.mjs" "$release_directory" "$sha"

archive=$(mktemp "${RUNNER_TEMP:-/tmp}/bubble-star-game-$sha.XXXXXX.tar.gz")
tar -C "$release_directory" -czf "$archive" .

remote_output=$(
  ssh "${ssh_options[@]}" "$remote" \
    "mktemp -d '/tmp/bubble-star-game-$sha.XXXXXX'"
)
remote_candidate=$(printf '%s\n' "$remote_output" | tail -n 1)
[[ "$remote_candidate" =~ ^/tmp/bubble-star-game-"$sha"\.[A-Za-z0-9]+$ ]] || {
  echo "remote host returned an invalid upload directory" >&2
  exit 1
}
remote_dir=$remote_candidate
remote_archive="$remote_dir/release.tar.gz"
remote_script="$remote_dir/remote-apply.sh"

scp "${ssh_options[@]}" "$archive" "$remote:$remote_archive"
scp "${ssh_options[@]}" "$remote_apply" "$remote:$remote_script"
ssh "${ssh_options[@]}" "$remote" \
  "APP_ROOT='$DEPLOY_APP_ROOT' PRODUCTION_URL='$PUBLIC_GAME_URL' bash '$remote_script' '$remote_archive' '$sha'"
