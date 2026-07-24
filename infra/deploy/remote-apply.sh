#!/usr/bin/env bash
set -euo pipefail

sha_pattern='^[0-9a-f]{40}$'
[[ "${2:-}" =~ $sha_pattern ]] || {
  echo "release SHA must be 40 lowercase hexadecimal characters" >&2
  exit 1
}

archive=$1
sha=$2
app_root=${APP_ROOT:-/srv/example/your-game}
production_url=${PRODUCTION_URL:-https://example.com/bubble-star-game/}
curl_bin=${CURL_BIN:-curl}
diff_bin=${DIFF_BIN:-diff}
find_bin=${FIND_BIN:-find}
jq_bin=${JQ_BIN:-jq}
ln_bin=${LN_BIN:-ln}
mktemp_bin=${MKTEMP_BIN:-mktemp}
mv_bin=${MV_BIN:-mv}
rm_bin=${RM_BIN:-rm}
releases="$app_root/releases"
stage="$app_root/.incoming-$sha-$$"
target="$releases/$sha"
release_link="releases/$sha"
scratch=
stage_created=0
scratch_created=0

cleanup_owned_paths() {
  local status=$?
  trap - EXIT
  if ((stage_created)); then
    "$rm_bin" -rf -- "$stage" >/dev/null 2>&1 || true
  fi
  if ((scratch_created)); then
    "$rm_bin" -rf -- "$scratch" >/dev/null 2>&1 || true
  fi
  exit "$status"
}
trap cleanup_owned_paths EXIT

[[ -f "$archive" ]] || {
  echo "release archive does not exist: $archive" >&2
  exit 1
}

tar -tzf "$archive" | while IFS= read -r entry; do
  case "$entry" in
    /*|../*|*/../*|*/..|*\\*)
      echo "unsafe archive path: $entry" >&2
      exit 1
      ;;
  esac
done

if tar -tvzf "$archive" |
  awk '$1 ~ /^[lh]/ { found=1 } END { exit !found }'; then
  echo "release archive may not contain links" >&2
  exit 1
fi
if tar -tvzf "$archive" |
  awk '$1 !~ /^[-d]/ { found=1 } END { exit !found }'; then
  echo "release archive may contain only regular files and directories" >&2
  exit 1
fi

mkdir -p "$releases"
mkdir "$stage"
stage_created=1
if ! scratch=$(
  "$mktemp_bin" -d "$app_root/.remote-apply-$sha.scratch.XXXXXX"
); then
  echo "failed to create release verification scratch directory" >&2
  exit 1
fi
[[ -d "$scratch" &&
  "$scratch" == "$app_root/.remote-apply-$sha.scratch."* ]] || {
  echo "invalid release verification scratch directory" >&2
  exit 1
}
scratch_created=1
expected_paths="$scratch/expected-paths"
actual_paths="$scratch/actual-paths"
release_scan="$scratch/release-scan"
tar --no-same-owner --no-same-permissions -xzf "$archive" -C "$stage"

manifest="$stage/release-manifest.json"
[[ -f "$manifest" && ! -L "$manifest" && -f "$stage/web/index.html" &&
  ! -L "$stage/web/index.html" ]] || {
  echo "release archive is missing required regular files" >&2
  exit 1
}

manifest_schema_query='
  type == "object"
  and (keys == ["commitSha","files","schemaVersion"])
  and (.schemaVersion == 1)
  and (.commitSha | (type == "string") and test("^[0-9a-f]{40}$"))
  and (.files | type == "array")
  and all(.files[];
    (type == "object")
    and (keys == ["path","sha256","size"])
    and (.path | type == "string")
    and (.size | (type == "number") and . >= 0
      and . <= 9007199254740991 and floor == .)
    and (.sha256 | (type == "string") and test("^[0-9a-f]{64}$"))
  )
'
if ! "$jq_bin" -e "$manifest_schema_query" "$manifest" >/dev/null; then
  echo "release manifest schema mismatch" >&2
  exit 1
fi

[[ "$("$jq_bin" -er '.commitSha' "$manifest")" == "$sha" ]] || {
  echo "release manifest SHA does not match requested release" >&2
  exit 1
}

"$jq_bin" -er '.files[] | [.path,.size,.sha256] | @tsv' "$manifest" |
  while IFS=$'\t' read -r relative size digest; do
    [[ -n "$relative" && "$relative" != /* && "$relative" != *\\* &&
      "$relative" != ../* && "$relative" != */../* &&
      "$relative" != */.. && "$relative" != *$'\n'* &&
      "$relative" != *$'\r'* ]] || {
      echo "unsafe manifest path: $relative" >&2
      exit 1
    }
    [[ "$size" =~ ^(0|[1-9][0-9]*)$ &&
      "$digest" =~ ^[0-9a-f]{64}$ ]] || {
      echo "invalid manifest metadata for: $relative" >&2
      exit 1
    }
    file="$stage/$relative"
    [[ -f "$file" && ! -L "$file" ]] || {
      echo "manifest entry is not a regular file: $relative" >&2
      exit 1
    }
    [[ "$(wc -c < "$file" | tr -d ' ')" == "$size" ]] || {
      echo "release file size mismatch: $relative" >&2
      exit 1
    }
    [[ "$(sha256sum "$file" | awk '{print $1}')" == "$digest" ]] || {
      echo "release file digest mismatch: $relative" >&2
      exit 1
    }
    printf '%s\n' "$relative"
  done |
  sort > "$expected_paths"

if "$find_bin" "$stage" ! -type f ! -type d -print -quit | grep -q .; then
  echo "release stage may contain only regular files and directories" >&2
  exit 1
fi

"$find_bin" "$stage" -type f -printf '%P\n' |
  awk '$0 != "release-manifest.json"' |
  sort > "$actual_paths"

if ! "$diff_bin" -u "$expected_paths" "$actual_paths"; then
  echo "release file set does not match manifest" >&2
  exit 1
fi

if [[ -e "$target" || -L "$target" ]]; then
  [[ -d "$target" && ! -L "$target" &&
    -f "$target/release-manifest.json" &&
    ! -L "$target/release-manifest.json" ]] || {
    echo "existing release conflicts with verified archive: $sha" >&2
    exit 1
  }
  if ! "$diff_bin" -qr "$stage" "$target" >/dev/null; then
    echo "existing release conflicts with verified archive: $sha" >&2
    exit 1
  fi
  "$rm_bin" -rf -- "$stage"
  stage_created=0
else
  "$mv_bin" -T "$stage" "$target"
  stage_created=0
fi

atomic_link() {
  local link_name=$1
  local target_name=$2
  local temporary="$app_root/.${link_name##*/}.tmp.$$"

  if ! "$rm_bin" -f -- "$temporary"; then
    "$rm_bin" -f -- "$temporary" >/dev/null 2>&1 || true
    return 1
  fi
  if ! "$ln_bin" -s "$target_name" "$temporary"; then
    "$rm_bin" -f -- "$temporary" >/dev/null 2>&1 || true
    return 1
  fi
  if ! "$mv_bin" -Tf "$temporary" "$link_name"; then
    "$rm_bin" -f -- "$temporary" >/dev/null 2>&1 || true
    return 1
  fi
  return 0
}

probe() {
  local html
  html=$("$curl_bin" -fsS --max-time 15 "$production_url")
  grep -Fq '/bubble-star-game/assets/' <<<"$html"
}

installed_release_exists() {
  local link_target=$1
  local release_sha=${link_target#releases/}

  [[ "$link_target" == "releases/$release_sha" &&
    "$release_sha" =~ $sha_pattern &&
    -d "$app_root/$link_target" &&
    ! -L "$app_root/$link_target" ]]
}

cleanup_old_releases() {
  local current_target previous_target name
  local third_kept=0
  declare -A preserve=()

  current_target=$(readlink "$app_root/current" 2>/dev/null || true)
  previous_target=$(readlink "$app_root/previous" 2>/dev/null || true)
  if installed_release_exists "$current_target"; then
    preserve["${current_target#releases/}"]=1
  fi
  if installed_release_exists "$previous_target"; then
    preserve["${previous_target#releases/}"]=1
  fi

  if ! "$find_bin" "$releases" -mindepth 1 -maxdepth 1 -type d \
    -printf '%T@ %f\n' |
    sort -k1,1nr -k2,2r |
    awk '{print $2}' > "$release_scan"; then
    echo "failed to scan installed releases for retention" >&2
    return 1
  fi

  while IFS= read -r name; do
    [[ "$name" =~ $sha_pattern ]] || continue
    if [[ -n "${preserve[$name]:-}" ]]; then
      continue
    fi
    if ((third_kept == 0)); then
      preserve["$name"]=1
      third_kept=1
      continue
    fi
    rm -rf -- "$releases/$name"
  done < "$release_scan"
}

old_current=$(readlink "$app_root/current" 2>/dev/null || true)

if [[ "$old_current" == "$release_link" ]]; then
  if ! probe; then
    echo "production probe failed for current release: $sha" >&2
    exit 1
  fi
  cleanup_old_releases
  exit 0
fi

if installed_release_exists "$old_current"; then
  atomic_link "$app_root/previous" "$old_current"
fi
atomic_link "$app_root/current" "$release_link"

if ! probe; then
  echo "production probe failed for release: $sha" >&2
  if installed_release_exists "$old_current"; then
    if ! atomic_link "$app_root/current" "$old_current"; then
      echo "rollback failed: could not restore current to $old_current" >&2
      exit 1
    fi
    if ! probe; then
      echo "production probe also failed after rollback: $old_current" >&2
    fi
  else
    rm -f -- "$app_root/current"
  fi
  exit 1
fi

cleanup_old_releases
