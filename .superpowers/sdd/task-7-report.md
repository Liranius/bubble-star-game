# Task 7 Report: Operations Documentation and Browser Acceptance

## Scope

Task 7 started from clean commit `190713e`. The persistent change is limited
to:

- `README.md`
- this report

No browser acceptance defect required a product, build, workflow, or
infrastructure change. The temporary CDP helper was removed after use.

## Review correction

The review follow-up aligned the development instructions with
`vite.config.ts`: normal Vite serve uses the root base `/`, while production
build, preview, and deployment use `/bubble-star-game/`. It also labels the
fixed public URL as planned until the first successful deployment, consistent
with the remaining external gates. Two task-created ignored Chrome log files
were audited as ordinary non-link files inside this worktree's
`.superpowers/sdd` directory and removed non-recursively.

## README coverage

The README now documents:

- the Bubble Star physics game and browser-local first-visit, settings, and
  high-score persistence;
- `npm ci`, `npm run dev`, `npm run dev:lan`, `npm test`, `npm run build`, and
  web-build verification;
- the fixed production URL
  `https://example.com/bubble-star-game/`;
- one-time Debian 12 bootstrap as root with an explicit `DEPLOY_USER`;
- the required wildcard Nginx include followed by one-time `nginx -t` and
  reload operator actions;
- the exact four GitHub repository Secrets, without example Secret values;
- the CI → exact-SHA artifact → Deploy trust flow;
- the `releases/<sha>`, `current`, and `previous` layout, automatic failed-probe
  rollback, operator-directed rollback behavior, and retention;
- troubleshooting for CI, missing Secrets, SSH trust/authentication, release
  manifest mismatch, Nginx validation, and production 404s.

## Production-base browser acceptance

The production build was served by Vite preview bound only to
`127.0.0.1:4174`. Chrome `150.0.7871.127` ran headless with an independent
temporary profile and CDP on loopback. Acceptance began by clearing storage
for the preview origin, then exercised the real built application at:

```text
http://127.0.0.1:4174/bubble-star-game/
```

Observed evidence:

```text
document status                            200
console errors                             0
/bubble-star-game/assets/index-DJO02voK.css 200 text/css
/bubble-star-game/assets/index-CLJgROfi.js  200 text/javascript
viewport                                   390 × 844, DPR 3
document scroll size                       390 × 844
horizontal / vertical scrollbar            false / false
clean-profile start screen                 present
game start                                 canvas present; start marker "1"
show-next setting                          true → false
reload                                     still playing; no start button
persisted settings after reload            sound=true, showNext=false
settings UI after reload                   show-next unchecked
```

The acceptance also started a minimal loopback HTTP harness implementing the
same SPA fallback outcome as the committed Nginx `try_files` rule. A request
to `/bubble-star-game/test-route` returned:

```text
status                                     200
Content-Type                               text/html; charset=utf-8
body                                       exact dist/index.html document
```

Only the preview and Chrome processes started for Task 7 were stopped.
Listeners on ports 4174 and 9334 were confirmed absent afterward, and the
temporary Chrome profile was removed.

## Final local verification

```text
npm test                                          26/26 files, 223/223 tests
npm run test:release                              44 pass, 0 fail, 3 Windows skips
npm run build                                     exit 0
npm run verify:web-build                          verified 2 asset references
npm run verify:deploy                             exit 0
node scripts/verify-deploy.mjs --infra-only        exit 0
Git Bash -n deploy/bootstrap/remote scripts       exit 0
Git Bash infra/deploy/remote-apply.test.sh         exit 0
git diff --check                                  exit 0
git status --short                                README + Task 7 report only
```

## Remaining external gates

- The browser acceptance used the local production build under the production
  base path; it did not claim that the public production URL is deployed.
- GitHub repository integration, repository Secrets, server bootstrap, first
  successful Deploy, and public production verification remain later tasks.
