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

assert_fails_with_message() {
  local message=$1
  local expected=$2
  local output
  shift 2
  if output=$("$@" 2>&1); then
    fail "$message"
  fi
  grep -Fq "$expected" <<<"$output" ||
    fail "$message (missing '$expected' in output: $output)"
}

schema_rejection_failures=0
check_schema_rejection() {
  local message=$1
  shift
  local output
  if output=$("$@" 2>&1); then
    echo "FAIL: $message (archive was accepted)" >&2
    schema_rejection_failures=$((schema_rejection_failures + 1))
  elif ! grep -Fq "release manifest schema mismatch" <<<"$output"; then
    echo "FAIL: $message (missing schema diagnostic: $output)" >&2
    schema_rejection_failures=$((schema_rejection_failures + 1))
  fi
}

assert_no_stage() {
  local incoming
  incoming=$(find "$APP_ROOT" -maxdepth 1 -name '.incoming-*' -print -quit 2>/dev/null || true)
  [[ -z "$incoming" ]] || fail "incoming stage was not cleaned: $incoming"
}

assert_no_scratch() {
  local scratch
  [[ -f "$APP_ROOT/.scratch-paths" ]] || return 0
  while IFS= read -r scratch; do
    [[ ! -e "$scratch" ]] || fail "owned scratch was not cleaned: $scratch"
  done < "$APP_ROOT/.scratch-paths"
}

assert_no_workdirs() {
  assert_no_stage
  assert_no_scratch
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
  local nested_size nested_digest manifest_extra=
  local schema_line='  "schemaVersion": 1,'
  local asset_size_json

  rm -rf "$source"
  mkdir -p "$source/web/assets"
  printf '%s\n' "$index" > "$source/web/index.html"
  printf '%s\n' "$asset" > "$source/web/assets/app.js"

  if [[ "$mode" == nested_manifest_listed ]]; then
    mkdir -p "$source/web/nested"
    printf '%s\n' 'listed nested manifest payload' > "$source/web/nested/release-manifest.json"
    nested_size=$(wc -c < "$source/web/nested/release-manifest.json" | tr -d ' ')
    nested_digest=$(sha256sum "$source/web/nested/release-manifest.json" | awk '{print $1}')
    manifest_extra=",
    {\"path\": \"web/nested/release-manifest.json\", \"size\": $nested_size, \"sha256\": \"$nested_digest\"}"
  fi

  index_size=$(wc -c < "$source/web/index.html" | tr -d ' ')
  asset_size=$(wc -c < "$source/web/assets/app.js" | tr -d ' ')
  index_digest=$(sha256sum "$source/web/index.html" | awk '{print $1}')
  asset_digest=$(sha256sum "$source/web/assets/app.js" | awk '{print $1}')
  asset_size_json=$asset_size
  case "$mode" in
    invalid_schema)
      schema_line='  "schemaVersion": 2,'
      ;;
    malformed_record)
      asset_size_json="\"$asset_size\""
      ;;
  esac
  cat > "$source/release-manifest.json" <<EOF
{
$schema_line
  "commitSha": "$sha",
  "files": [
    {"path": "web/index.html", "size": $index_size, "sha256": "$index_digest"},
    {"path": "web/assets/app.js", "size": $asset_size_json, "sha256": "$asset_digest"}$manifest_extra
  ]
}
EOF

  case "$mode" in
    valid|nested_manifest_listed|invalid_schema|malformed_record) ;;
    tampered)
      printf '%s\n' "console.log('TAMPERED');" > "$source/web/assets/app.js"
      ;;
    extra)
      printf '%s\n' 'not listed in the manifest' > "$source/web/extra.txt"
      ;;
    nested_manifest_unlisted)
      mkdir -p "$source/web/nested"
      printf '%s\n' 'unlisted nested manifest payload' > "$source/web/nested/release-manifest.json"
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

append_special_entry() {
  local archive=$1
  local type=$2
  local name=$3

  node - "$archive" "$type" "$name" <<'NODE'
const fs = require('node:fs');
const zlib = require('node:zlib');

const [, , archive, type, name] = process.argv;
const tar = zlib.gunzipSync(fs.readFileSync(archive));
let contentEnd = tar.length;
while (
  contentEnd >= 512 &&
  tar.subarray(contentEnd - 512, contentEnd).every((byte) => byte === 0)
) {
  contentEnd -= 512;
}

const header = Buffer.alloc(512);
function field(offset, length, value) {
  Buffer.from(value).copy(header, offset, 0, length);
}
function octal(offset, length, value) {
  field(offset, length, value.toString(8).padStart(length - 1, '0') + '\0');
}
field(0, 100, name);
octal(100, 8, 0o644);
octal(108, 8, 0);
octal(116, 8, 0);
octal(124, 12, 0);
octal(136, 12, 0);
header.fill(0x20, 148, 156);
field(156, 1, type);
field(257, 6, 'ustar\0');
field(263, 2, '00');
const checksum = header.reduce((sum, byte) => sum + byte, 0);
field(148, 8, checksum.toString(8).padStart(6, '0') + '\0 ');

const updated = Buffer.concat([
  tar.subarray(0, contentEnd),
  header,
  Buffer.alloc(1024),
]);
fs.writeFileSync(archive, zlib.gzipSync(updated));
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
sha_d=dddddddddddddddddddddddddddddddddddddddd
sha_e=eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee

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
nested_manifest_unlisted="$temporary/release-nested-manifest-unlisted.tar.gz"
nested_manifest_listed="$temporary/release-nested-manifest-listed.tar.gz"
special_node="$temporary/release-special-node.tar.gz"
invalid_schema="$temporary/release-invalid-schema.tar.gz"
malformed_record="$temporary/release-malformed-record.tar.gz"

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
make_release aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa nested-unlisted \
  "$nested_manifest_unlisted" nested_manifest_unlisted
make_release bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb nested-listed \
  "$nested_manifest_listed" nested_manifest_listed
make_release cccccccccccccccccccccccccccccccccccccccc special-node \
  "$special_node"
make_release "$sha_d" invalid-schema "$invalid_schema" invalid_schema
make_release "$sha_e" malformed-record "$malformed_record" malformed_record
append_special_entry "$special_node" 6 'web/runtime.fifo'

fake_bin="$temporary/bin"
mkdir -p "$fake_bin"
cat > "$fake_bin/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf 'call\n' >> "$APP_ROOT/.curl-calls"
target=$(readlink "$APP_ROOT/current")
sha=${target##*/}
if [[ "$sha" == "${FAIL_SHA:-}" ]]; then
  exit 22
fi
if [[ "${FAIL_ALL_PROBES:-}" == 1 ]]; then
  exit 22
fi
cat "$APP_ROOT/current/web/index.html"
EOF
cat > "$fake_bin/jq" <<'EOF'
#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const query = args.at(-2);
const normalizedQuery = query.replace(/\s+/g, ' ').trim();
const manifest = JSON.parse(fs.readFileSync(args.at(-1), 'utf8'));
const schemaQuery = [
  'type == "object"',
  'and (keys == ["commitSha","files","schemaVersion"])',
  'and (.schemaVersion == 1)',
  'and (.commitSha | (type == "string") and test("^[0-9a-f]{40}$"))',
  'and (.files | type == "array")',
  'and all(.files[];',
  '(type == "object")',
  'and (keys == ["path","sha256","size"])',
  'and (.path | type == "string")',
  'and (.size | (type == "number") and . >= 0',
  'and . <= 9007199254740991 and floor == .)',
  'and (.sha256 | (type == "string") and test("^[0-9a-f]{64}$"))',
  ')',
].join(' ');
if (normalizedQuery === schemaQuery) {
  const exactKeys = (value, expected) => (
    value !== null
    && typeof value === 'object'
    && !Array.isArray(value)
    && JSON.stringify(Object.keys(value).sort()) === JSON.stringify(expected)
  );
  const valid = (
    exactKeys(manifest, ['commitSha', 'files', 'schemaVersion'])
    && manifest.schemaVersion === 1
    && typeof manifest.commitSha === 'string'
    && /^[0-9a-f]{40}$/.test(manifest.commitSha)
    && Array.isArray(manifest.files)
    && manifest.files.every(file => (
      exactKeys(file, ['path', 'sha256', 'size'])
      && typeof file.path === 'string'
      && Number.isSafeInteger(file.size)
      && file.size >= 0
      && typeof file.sha256 === 'string'
      && /^[0-9a-f]{64}$/.test(file.sha256)
    ))
  );
  process.exit(valid ? 0 : 1);
} else if (query === '.commitSha') {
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
cat > "$fake_bin/controlled-diff" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${FAIL_DIFF_QR:-}" == 1 && "${1:-}" == -qr ]]; then
  exit 2
fi
exec /usr/bin/diff "$@"
EOF
cat > "$fake_bin/controlled-find" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${FAIL_RETENTION_FIND:-}" == 1 &&
  "${1:-}" == "$APP_ROOT/releases" && " $* " == *" -mindepth "* ]]; then
  exit 2
fi
exec /usr/bin/find "$@"
EOF
cat > "$fake_bin/controlled-mv" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
destination=${!#}
marker="$APP_ROOT/.current-move-seen"
if [[ "${FAIL_CURRENT_ROLLBACK:-}" == 1 &&
  "$destination" == "$APP_ROOT/current" ]]; then
  if [[ -e "$marker" ]]; then
    exit 1
  fi
  : > "$marker"
fi
exec /usr/bin/mv "$@"
EOF
cat > "$fake_bin/controlled-ln" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
destination=${!#}
marker="$APP_ROOT/.current-ln-seen"
if [[ "${FAIL_CURRENT_ROLLBACK_LN:-}" == 1 &&
  "$destination" == "$APP_ROOT/.current.tmp."* ]]; then
  if [[ -e "$marker" ]]; then
    exit 1
  fi
  : > "$marker"
fi
exec /usr/bin/ln "$@"
EOF
cat > "$fake_bin/controlled-mktemp" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
scratch=$(/usr/bin/mktemp "$@")
printf '%s\n' "$scratch" >> "$APP_ROOT/.scratch-paths"
printf '%s\n' "$scratch"
EOF
cat > "$fake_bin/controlled-rm" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
target=${!#}
if [[ "${FAIL_STAGE_CLEANUP:-}" == 1 &&
  "$target" == "$APP_ROOT/.incoming-"* ]]; then
  exit 1
fi
if [[ "${FAIL_SCRATCH_CLEANUP:-}" == 1 &&
  "$target" == "$APP_ROOT/.remote-apply-"*.scratch.* ]]; then
  exit 1
fi
exec /usr/bin/rm "$@"
EOF
chmod +x "$fake_bin/curl" "$fake_bin/jq" "$fake_bin/controlled-diff" \
  "$fake_bin/controlled-find" "$fake_bin/controlled-mv" \
  "$fake_bin/controlled-ln" "$fake_bin/controlled-mktemp" \
  "$fake_bin/controlled-rm"

export PATH="$fake_bin:$PATH"
export CURL_BIN=curl
export DIFF_BIN=controlled-diff
export FIND_BIN=controlled-find
export JQ_BIN=jq
export LN_BIN=controlled-ln
export MKTEMP_BIN=controlled-mktemp
export MV_BIN=controlled-mv
export RM_BIN=controlled-rm
export PRODUCTION_URL=https://production.invalid/bubble-star-game/
export APP_ROOT="$temporary/app"

assert_fails "short release SHA must be rejected" \
  bash "$remote_apply" "$archive1" 1234
assert_fails "uppercase release SHA must be rejected" \
  bash "$remote_apply" "$archive1" AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
[[ ! -e "$APP_ROOT" ]] || fail "invalid SHA touched APP_ROOT"

main_root=$APP_ROOT
export APP_ROOT="$temporary/invalid-schema"
check_schema_rejection "invalid schemaVersion must be rejected" \
  bash "$remote_apply" "$invalid_schema" "$sha_d"
export APP_ROOT="$temporary/malformed-record"
check_schema_rejection "malformed manifest record must be rejected" \
  bash "$remote_apply" "$malformed_record" "$sha_e"
export APP_ROOT=$main_root
((schema_rejection_failures == 0)) ||
  fail "$schema_rejection_failures manifest schema fixtures were not rejected"

bash "$remote_apply" "$archive1" "$sha1"
[[ -s "$APP_ROOT/.scratch-paths" ]] ||
  fail "deployment did not create scratch through MKTEMP_BIN"
assert_no_workdirs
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

export FAIL_DIFF_QR=1
assert_fails "an existing-release comparison error must reject the retry" \
  bash "$remote_apply" "$archive1" "$sha1"
unset FAIL_DIFF_QR
assert_eq "releases/$sha1" "$(readlink "$APP_ROOT/current")" \
  "comparison error changed current"
assert_no_workdirs

assert_fails "same SHA with conflicting content must be rejected" \
  bash "$remote_apply" "$conflict1" "$sha1"
assert_eq "releases/$sha1" "$(readlink "$APP_ROOT/current")" \
  "conflicting retry changed current"
assert_no_workdirs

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
assert_no_workdirs
unset FAIL_SHA

main_root=$APP_ROOT
export APP_ROOT="$temporary/first-failure"
export FAIL_SHA=$sha6
assert_fails "failed first deployment must return non-zero" \
  bash "$remote_apply" "$archive6" "$sha6"
[[ ! -e "$APP_ROOT/current" && ! -L "$APP_ROOT/current" ]] ||
  fail "failed first deployment left a current link"
assert_no_workdirs
unset FAIL_SHA
export APP_ROOT=$main_root

export APP_ROOT="$temporary/rollback-probe-failure"
bash "$remote_apply" "$archive1" "$sha1"
export FAIL_ALL_PROBES=1
assert_fails_with_message "failed probe after rollback must be diagnosed" \
  "production probe also failed after rollback" \
  bash "$remote_apply" "$archive2" "$sha2"
unset FAIL_ALL_PROBES
assert_eq "releases/$sha1" "$(readlink "$APP_ROOT/current")" \
  "failed rollback probe did not leave the old release active"

export APP_ROOT="$temporary/rollback-link-failure"
bash "$remote_apply" "$archive1" "$sha1"
: > "$APP_ROOT/.curl-calls"
export FAIL_SHA=$sha2
export FAIL_CURRENT_ROLLBACK=1
assert_fails_with_message "failed rollback switch must be diagnosed" \
  "rollback failed" \
  bash "$remote_apply" "$archive2" "$sha2"
unset FAIL_CURRENT_ROLLBACK
unset FAIL_SHA
assert_eq "releases/$sha2" "$(readlink "$APP_ROOT/current")" \
  "failed rollback switch unexpectedly reported the old release active"
assert_eq 1 "$(wc -l < "$APP_ROOT/.curl-calls" | tr -d ' ')" \
  "failed rollback switch continued probing after relink failure"

export APP_ROOT="$temporary/rollback-link-create-failure"
bash "$remote_apply" "$archive1" "$sha1"
: > "$APP_ROOT/.curl-calls"
export FAIL_SHA=$sha2
export FAIL_CURRENT_ROLLBACK_LN=1
assert_fails_with_message "failed rollback link creation must be diagnosed" \
  "rollback failed" \
  bash "$remote_apply" "$archive2" "$sha2"
unset FAIL_CURRENT_ROLLBACK_LN
unset FAIL_SHA
assert_eq "releases/$sha2" "$(readlink "$APP_ROOT/current")" \
  "failed rollback link creation unexpectedly restored the old release"
assert_eq 1 "$(wc -l < "$APP_ROOT/.curl-calls" | tr -d ' ')" \
  "failed rollback link creation continued probing"

export APP_ROOT="$temporary/cleanup-stage-failure"
export FAIL_STAGE_CLEANUP=1
assert_fails_with_message "cleanup failure must preserve the business error" \
  "release file digest mismatch" \
  bash "$remote_apply" "$tampered" "$sha7"
unset FAIL_STAGE_CLEANUP
assert_no_scratch
incoming=$(find "$APP_ROOT" -maxdepth 1 -name '.incoming-*' -print -quit)
[[ -n "$incoming" ]] ||
  fail "stage cleanup failure injection did not retain the incoming stage"

export APP_ROOT="$temporary/cleanup-success-status"
export FAIL_SCRATCH_CLEANUP=1
bash "$remote_apply" "$archive1" "$sha1" ||
  fail "scratch cleanup failure changed a successful deployment status"
unset FAIL_SCRATCH_CLEANUP
scratch=$(tail -n 1 "$APP_ROOT/.scratch-paths")
[[ -d "$scratch" ]] ||
  fail "scratch cleanup failure injection did not retain the owned scratch"
assert_no_stage

export APP_ROOT="$temporary/cleanup-owned-only"
mkdir -p "$APP_ROOT/.remote-apply-$sha1.scratch.foreign"
printf '%s\n' keep > "$APP_ROOT/.remote-apply-$sha1.scratch.foreign/sentinel"
bash "$remote_apply" "$archive1" "$sha1"
[[ -f "$APP_ROOT/.remote-apply-$sha1.scratch.foreign/sentinel" ]] ||
  fail "cleanup removed a scratch-like path it did not create"
assert_no_workdirs

export APP_ROOT=$main_root
bash "$remote_apply" "$archive4" "$sha4"
mkdir -p "$APP_ROOT/releases/not-a-release"
printf '%s\n' keep > "$APP_ROOT/releases/not-a-release/sentinel"
bash "$remote_apply" "$archive5" "$sha5"
release_set=$(
  find "$APP_ROOT/releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' |
    grep -E '^[0-9a-f]{40}$' |
    sort
)
expected_release_set=$(printf '%s\n' "$sha3" "$sha4" "$sha5" | sort)
assert_eq "$expected_release_set" "$release_set" \
  "successful cleanup retained the wrong release set"
assert_eq "releases/$sha5" "$(readlink "$APP_ROOT/current")" \
  "retention changed current"
assert_eq "releases/$sha4" "$(readlink "$APP_ROOT/previous")" \
  "retention changed previous"
[[ -f "$APP_ROOT/current/web/index.html" &&
  -f "$APP_ROOT/previous/web/index.html" ]] ||
  fail "retention left current or previous dangling"
[[ -f "$APP_ROOT/releases/not-a-release/sentinel" ]] ||
  fail "retention deleted a non-SHA directory"

export FAIL_RETENTION_FIND=1
assert_fails "retention scan failure must fail deployment" \
  bash "$remote_apply" "$archive6" "$sha6"
unset FAIL_RETENTION_FIND
for retained in "$sha3" "$sha4" "$sha5"; do
  [[ -d "$APP_ROOT/releases/$retained" ]] ||
    fail "retention scan failure deleted release $retained"
done
[[ -f "$APP_ROOT/releases/not-a-release/sentinel" ]] ||
  fail "retention scan failure deleted a non-SHA directory"

active_before=$(readlink "$APP_ROOT/current")
assert_fails "archive traversal path must be rejected" \
  bash "$remote_apply" "$unsafe" "$sha9"
assert_fails "archive links must be rejected" \
  bash "$remote_apply" "$linked" "$sha0"
assert_fails_with_message "archive special nodes must be rejected" \
  "release archive may contain only regular files and directories" \
  bash "$remote_apply" "$special_node" \
  cccccccccccccccccccccccccccccccccccccccc
assert_fails "content that does not match its digest must be rejected" \
  bash "$remote_apply" "$tampered" "$sha7"
assert_fails "unlisted archive files must be rejected" \
  bash "$remote_apply" "$extra" "$sha8"
assert_fails "unlisted nested manifest names must be rejected" \
  bash "$remote_apply" "$nested_manifest_unlisted" \
  aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
assert_eq "$active_before" "$(readlink "$APP_ROOT/current")" \
  "rejected archive changed current"
[[ ! -e "$APP_ROOT/releases/$sha7" ]] ||
  fail "tampered release was installed"
[[ ! -e "$APP_ROOT/releases/$sha8" ]] ||
  fail "release with an unlisted file was installed"
assert_no_workdirs

bash "$remote_apply" "$nested_manifest_listed" \
  bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
[[ -f "$APP_ROOT/current/web/nested/release-manifest.json" ]] ||
  fail "listed nested manifest name was not deployed"

echo "remote-apply lifecycle and security tests passed"
