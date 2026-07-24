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
[[ "$DEPLOY_HOST" =~ ^[A-Za-z0-9.-]+$ ]] || {
  echo "DEPLOY_HOST contains unsupported characters" >&2
  exit 1
}
[[ "$DEPLOY_USER" =~ ^[a-z_][a-z0-9_-]*[$]?$ ]] || {
  echo "DEPLOY_USER contains unsupported characters" >&2
  exit 1
}

# DEPLOY_SSH_KEY and DEPLOY_KNOWN_HOSTS are consumed by the workflow's SSH
# setup. Keeping secret material out of this process also keeps it out of the
# release archive.
script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo_root=$(cd "$script_dir/../.." && pwd)
remote_apply="$repo_root/infra/deploy/remote-apply.sh"
remote="${DEPLOY_USER}@${DEPLOY_HOST}"
archive=
remote_dir=
ssh_options=(
  -o BatchMode=yes
  -o IdentitiesOnly=yes
  -o StrictHostKeyChecking=yes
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

remote_candidate=$(
  ssh "${ssh_options[@]}" "$remote" \
    "mktemp -d '/tmp/bubble-star-game-$sha.XXXXXX'"
)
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
  "bash '$remote_script' '$remote_archive' '$sha'"
