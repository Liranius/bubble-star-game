#!/usr/bin/env bash
set -euo pipefail

export PATH="/usr/bin:$PATH"
if [[ "$(uname -s)" == MINGW* ]]; then
  export MSYS=winsymlinks:sys
fi
script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
remote_apply="$script_dir/remote-apply.sh"
temporary=$(mktemp -d)
trap 'rm -rf "$temporary"' EXIT

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

assert_eq() {
  local expected=$1
  local actual=$2
  local message=$3
  [[ "$actual" == "$expected" ]] ||
    fail "$message (expected '$expected', got '$actual')"
}

assert_fails() {
  local message=$1
  shift
  if "$@"; then
    fail "$message"
  fi
}

assert_no_stage() {
  local incoming
  incoming=$(find "$APP_ROOT" -maxdepth 1 -name '.incoming-*' -print -quit 2>/dev/null || true)
  [[ -z "$incoming" ]] || fail "incoming stage was not cleaned: $incoming"
}

make_release() {
  local sha=$1
  local label=$2
  local archive=$3
  local mode=${4:-valid}
  local source="$temporary/source-$label"
  local index='<html><script src="/bubble-star-game/assets/app.js"></script></html>'
  local asset="console.log('$label');"
  local index_size asset_size index_digest asset_digest

  rm -rf "$source"
  mkdir -p "$source/web/assets"
  printf '%s\n' "$index" > "$source/web/index.html"
  printf '%s\n' "$asset" > "$source/web/assets/app.js"

  index_size=$(wc -c < "$source/web/index.html" | tr -d ' ')
  asset_size=$(wc -c < "$source/web/assets/app.js" | tr -d ' ')
  index_digest=$(sha256sum "$source/web/index.html" | awk '{print $1}')
  asset_digest=$(sha256sum "$source/web/assets/app.js" | awk '{print $1}')
  cat > "$source/release-manifest.json" <<EOF
{
  "commitSha": "$sha",
  "files": [
    {"path": "web/index.html", "size": $index_size, "sha256": "$index_digest"},
    {"path": "web/assets/app.js", "size": $asset_size, "sha256": "$asset_digest"}
  ]
}
EOF

  case "$mode" in
    valid) ;;
    tampered)
      printf '%s\n' 'tampered after manifest generation' > "$source/web/assets/app.js"
      ;;
    extra)
      printf '%s\n' 'not listed in the manifest' > "$source/web/extra.txt"
      ;;
    *)
      fail "unknown release fixture mode: $mode"
      ;;
  esac

  tar -C "$source" -czf "$archive" .
}

make_raw_archive() {
  local archive=$1
  local type=$2
  local name=$3
  local payload=${4:-}

  node - "$archive" "$type" "$name" "$payload" <<'NODE'
const fs = require('node:fs');
const zlib = require('node:zlib');

const [, , archive, type, name, payloadText] = process.argv;
const payload = type === '2' ? Buffer.alloc(0) : Buffer.from(payloadText);
const header = Buffer.alloc(512);

function field(offset, length, value) {
  Buffer.from(value).copy(header, offset, 0, length);
}

function octal(offset, length, value) {
  field(offset, length, value.toString(8).padStart(length - 1, '0') + '\0');
}

field(0, 100, name);
octal(100, 8, type === '2' ? 0o777 : 0o644);
octal(108, 8, 0);
octal(116, 8, 0);
octal(124, 12, payload.length);
octal(136, 12, 0);
header.fill(0x20, 148, 156);
field(156, 1, type);
if (type === '2') field(157, 100, payloadText);
field(257, 6, 'ustar\0');
field(263, 2, '00');
const checksum = header.reduce((sum, byte) => sum + byte, 0);
field(148, 8, checksum.toString(8).padStart(6, '0') + '\0 ');

const padding = Buffer.alloc((512 - (payload.length % 512)) % 512);
const tar = Buffer.concat([header, payload, padding, Buffer.alloc(1024)]);
fs.writeFileSync(archive, zlib.gzipSync(tar));
NODE
}

sha1=1111111111111111111111111111111111111111
sha2=2222222222222222222222222222222222222222
sha3=3333333333333333333333333333333333333333
sha4=4444444444444444444444444444444444444444
sha5=5555555555555555555555555555555555555555
sha6=6666666666666666666666666666666666666666
sha7=7777777777777777777777777777777777777777
sha8=8888888888888888888888888888888888888888
sha9=9999999999999999999999999999999999999999
sha0=0000000000000000000000000000000000000000

archive1="$temporary/release-1.tar.gz"
archive2="$temporary/release-2.tar.gz"
archive3="$temporary/release-3.tar.gz"
archive4="$temporary/release-4.tar.gz"
archive5="$temporary/release-5.tar.gz"
archive6="$temporary/release-6.tar.gz"
conflict1="$temporary/release-1-conflict.tar.gz"
tampered="$temporary/release-tampered.tar.gz"
extra="$temporary/release-extra.tar.gz"
unsafe="$temporary/release-unsafe.tar.gz"
linked="$temporary/release-linked.tar.gz"

make_release "$sha1" first "$archive1"
make_release "$sha2" second "$archive2"
make_release "$sha3" third "$archive3"
make_release "$sha4" fourth "$archive4"
make_release "$sha5" fifth "$archive5"
make_release "$sha6" sixth "$archive6"
make_release "$sha1" conflicting "$conflict1"
make_release "$sha7" tampered "$tampered" tampered
make_release "$sha8" extra "$extra" extra
make_raw_archive "$unsafe" 0 '../escaped.txt' escaped
make_raw_archive "$linked" 2 'web/index.html' '../../outside'

fake_bin="$temporary/bin"
mkdir -p "$fake_bin"
cat > "$fake_bin/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
target=$(readlink "$APP_ROOT/current")
sha=${target##*/}
if [[ "$sha" == "${FAIL_SHA:-}" ]]; then
  exit 22
fi
cat "$APP_ROOT/current/web/index.html"
EOF
cat > "$fake_bin/jq" <<'EOF'
#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const query = args.at(-2);
const manifest = JSON.parse(fs.readFileSync(args.at(-1), 'utf8'));
if (query === '.commitSha') {
  if (typeof manifest.commitSha !== 'string') process.exit(1);
  process.stdout.write(`${manifest.commitSha}\n`);
} else if (query === '.files[] | [.path,.size,.sha256] | @tsv') {
  if (!Array.isArray(manifest.files)) process.exit(1);
  for (const file of manifest.files) {
    process.stdout.write(`${file.path}\t${file.size}\t${file.sha256}\n`);
  }
} else {
  process.stderr.write(`unsupported jq query: ${query}\n`);
  process.exit(2);
}
EOF
chmod +x "$fake_bin/curl" "$fake_bin/jq"

export PATH="$fake_bin:$PATH"
export CURL_BIN=curl
export JQ_BIN=jq
export PRODUCTION_URL=https://production.invalid/bubble-star-game/
export APP_ROOT="$temporary/app"

assert_fails "short release SHA must be rejected" \
  bash "$remote_apply" "$archive1" 1234
assert_fails "uppercase release SHA must be rejected" \
  bash "$remote_apply" "$archive1" AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
[[ ! -e "$APP_ROOT" ]] || fail "invalid SHA touched APP_ROOT"

bash "$remote_apply" "$archive1" "$sha1"
assert_eq "releases/$sha1" "$(readlink "$APP_ROOT/current")" \
  "first deployment did not create a relative current link"
[[ -f "$APP_ROOT/current/web/index.html" ]] ||
  fail "first deployment target is unavailable through current"
[[ ! -e "$APP_ROOT/previous" ]] ||
  fail "first deployment unexpectedly created previous"

bash "$remote_apply" "$archive1" "$sha1"
assert_eq "releases/$sha1" "$(readlink "$APP_ROOT/current")" \
  "idempotent retry changed current"
[[ ! -e "$APP_ROOT/previous" ]] ||
  fail "idempotent retry unexpectedly created previous"

assert_fails "same SHA with conflicting content must be rejected" \
  bash "$remote_apply" "$conflict1" "$sha1"
assert_eq "releases/$sha1" "$(readlink "$APP_ROOT/current")" \
  "conflicting retry changed current"
assert_no_stage

bash "$remote_apply" "$archive2" "$sha2"
assert_eq "releases/$sha2" "$(readlink "$APP_ROOT/current")" \
  "upgrade did not activate second release"
assert_eq "releases/$sha1" "$(readlink "$APP_ROOT/previous")" \
  "upgrade did not move the first release to previous"

export FAIL_SHA=$sha3
assert_fails "failed production probe must reject the third release" \
  bash "$remote_apply" "$archive3" "$sha3"
assert_eq "releases/$sha2" "$(readlink "$APP_ROOT/current")" \
  "failed upgrade did not roll current back to the second release"
[[ -f "$APP_ROOT/current/web/index.html" ]] ||
  fail "rolled-back current target is unavailable"
assert_no_stage
unset FAIL_SHA

main_root=$APP_ROOT
export APP_ROOT="$temporary/first-failure"
export FAIL_SHA=$sha6
assert_fails "failed first deployment must return non-zero" \
  bash "$remote_apply" "$archive6" "$sha6"
[[ ! -e "$APP_ROOT/current" && ! -L "$APP_ROOT/current" ]] ||
  fail "failed first deployment left a current link"
assert_no_stage
unset FAIL_SHA
export APP_ROOT=$main_root

bash "$remote_apply" "$archive4" "$sha4"
bash "$remote_apply" "$archive5" "$sha5"
release_count=$(find "$APP_ROOT/releases" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d ' ')
assert_eq 3 "$release_count" "successful cleanup did not retain exactly three releases"
assert_eq "releases/$sha5" "$(readlink "$APP_ROOT/current")" \
  "retention changed current"
assert_eq "releases/$sha4" "$(readlink "$APP_ROOT/previous")" \
  "retention changed previous"

active_before=$(readlink "$APP_ROOT/current")
assert_fails "archive traversal path must be rejected" \
  bash "$remote_apply" "$unsafe" "$sha9"
assert_fails "archive links must be rejected" \
  bash "$remote_apply" "$linked" "$sha0"
assert_fails "content that does not match its digest must be rejected" \
  bash "$remote_apply" "$tampered" "$sha7"
assert_fails "unlisted archive files must be rejected" \
  bash "$remote_apply" "$extra" "$sha8"
assert_eq "$active_before" "$(readlink "$APP_ROOT/current")" \
  "rejected archive changed current"
[[ ! -e "$APP_ROOT/releases/$sha7" ]] ||
  fail "tampered release was installed"
[[ ! -e "$APP_ROOT/releases/$sha8" ]] ||
  fail "release with an unlisted file was installed"
assert_no_stage

echo "remote-apply lifecycle and security tests passed"
