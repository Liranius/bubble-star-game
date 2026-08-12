# WeChat Mini Game bottom utility bar — final fix report

Date: 2026-08-12

## Scope and SHAs

- Approved design: `docs/superpowers/specs/2026-08-12-wechat-minigame-hud-bottom-bar-design.md`
- Implementation plan: `docs/superpowers/plans/2026-08-12-wechat-minigame-bottom-utility-bar.md`
- Final-fix baseline: `71022e0cb2f3941ea8a6f0dd7a597f8a41d8d492`
- Final-fix implementation commit: `fe8b1c03b75ea5aa9e0bedd5c416adcd098e317e`
- Branch: `feature/minigame-bottom-utility-bar`

This was the single final-fix wave. It addressed all three final-review findings together. No dependency, direct platform API, PWA production file, service-worker file, or Web layout behavior was changed.

## TDD evidence

### Finding 1 — reject out-of-viewport and too-shallow capsules

Root cause: `intersectViewport` converted a partially out-of-bounds `topRightReserved` rectangle into an in-bounds intersection and then accepted the clipped rectangle as the pipe anchor. Capsule validation also happened before the current scaled visible pipe height existed, so a capsule whose bottom could not contain that height could still anchor the pipe.

Test-first changes:

- Replaced the old clipping expectation with parameterized fallback cases for capsules crossing the left, top, right, and bottom viewport edges.
- Added a too-shallow capsule case whose bottom is less than the current visible pipe height.
- Added a valid-capsule regression proving exact visible-bottom anchoring and horizontal centering independent of capsule x.

RED:

```text
npx vitest run src/ui/bubbleStarUiLayout.test.ts
4 failed, 11 passed
```

The left/right cases anchored at `92` instead of fallback `84`, the top case anchored at `68`, and the too-shallow case anchored at approximately `33.56`. The bottom-overflow case already fell back because of the existing bottom-space guard.

Minimal implementation:

- Replaced viewport intersection/clipping with validation that accepts only the original finite, positive-size rectangle when all four original edges are within the viewport.
- After calculating the current scaled `pipeHeight`, rejects a capsule when `capsule.bottom < pipeHeight`, then recalculates safe content and scale without that capsule.
- Preserved exact anchoring for a valid capsule and preserved unconditional horizontal pipe centering.

GREEN:

```text
npx vitest run src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts
2 files passed, 37 tests passed
npm run typecheck:minigame
exit 0
```

### Finding 2 — hit-map fixture keeps the real 8px board/utility gap

Test-first change: added an assertion that `utilityBar.y - boardFrame.bottom >= 8` to the normal bottom-row hit-map fixture. The dedicated overlapping-layout settings-priority test was not changed.

RED:

```text
npx vitest run src/minigame/hitMap.test.ts
1 failed, 6 passed
expected 3 to be greater than or equal to 8
```

Minimal fixture correction: changed `boardFrame.height` from `580` to `575`, moving its bottom from `755` to `750` while leaving `utilityBar.y` at `758`.

GREEN:

```text
npx vitest run src/minigame/hitMap.test.ts
1 file passed, 7 tests passed
```

### Finding 3 — identify and size the settings face robustly

Test changes:

- A settings face candidate must contain both configured yellow gradient stops.
- The candidate collection must have exactly one element.
- Its recorded bounds must be inside both `settingsButton` and `utilityBar`.
- Its x/y centering remains asserted.
- Its width and height are directly asserted equal to `hudSettingsVisualSize` (`35 x 35`).

Mutation RED evidence:

1. Replacing the second settings gradient stop with the first caused the focused test to fail because the candidate count became `0` instead of `1`.
2. Keeping the face origin but changing the rendered bounds to `34 x 34` caused the direct size assertion to fail with `expected 34 to be 35`.

Both mutations were reverted; no production renderer change remains in the final diff.

GREEN:

```text
npx vitest run src/minigame/MiniGameRenderer.test.ts src/minigame/hitMap.test.ts
2 files passed, 25 tests passed
```

## Verification evidence

Focused combined gate:

```text
npx vitest run src/ui/bubbleStarUiLayout.test.ts src/minigame/layout.test.ts src/minigame/hitMap.test.ts src/minigame/MiniGameRenderer.test.ts
4 files passed, 62 tests passed
```

Required release gates were run sequentially:

```text
npm test
50 files passed, 378 tests passed

npm run test:minigame
11 Vitest files passed, 88 tests passed
Node tests: 110 total, 109 passed, 1 skipped, 0 failed
The skip is the expected Windows symbolic-link capability case.

npm run typecheck:minigame
exit 0

git diff --check 71022e0..HEAD
exit 0
git diff --check
exit 0

npm run build
exit 0; Web/PWA production build completed
npm run verify:web-build
verified 2 deployed asset references

npm run build:minigame
exit 0; configuration mode: touristappid
npm run verify:minigame-build
verified exactly 3 Mini Game files (131200 bytes, touristappid)
```

Scope audit at the implementation commit:

- Changed files: `src/ui/bubbleStarUiLayout.ts`, `src/ui/bubbleStarUiLayout.test.ts`, `src/minigame/hitMap.test.ts`, and `src/minigame/MiniGameRenderer.test.ts`.
- No PWA/Web production file changed.
- No direct `wx`, DOM, React, navigator, window, or service-worker API was introduced into shared UI code.
- Utility-row and pipe geometry focused tests remained green.
- The four true-device acceptance items in `docs/wechat-minigame-ui-parity-acceptance.md` remain unchecked.

## Concerns

- Automated verification found no open code concern.
- True-device validation is intentionally still pending for the four approved visual observations: symmetric visible gear teeth, centered capsule-aligned pipe, board/utility-row separation, and rightmost bottom-row settings placement.
