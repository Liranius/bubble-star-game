# Final Test-Hardening Report

## Scope and outcome

This wave closes all five findings as coverage hardening. The production implementation already behaved correctly, so the new and tightened regression tests were directly GREEN. No RED result is claimed, and no production code, dependency, debug API, specification, plan, ROADMAP, or resume file changed.

## Finding closures

1. **Synchronous score then game over:** added a mocked `GameCanvas` control that calls `onScore(30)` and `onGameOver()` in the same callback stack. The App regression asserts the game-over dialog score, visible record, and `bubble-star:high-score:v3` localStorage value are all `30`.
2. **New-player home gesture:** strengthened the App permission test with a deferred Promise. It asserts the permission request is called synchronously on Start, gameplay is absent while permission is pending, and gameplay appears only after resolution.
3. **Touch permission gate:** added a `BubbleStarGame` regression asserting touch `pointerdown` does not call the gate, touch `pointerup` calls it before dispatch returns, no drop occurs while pending, and resolution commits exactly one drop at pointerup coordinate `300`.
4. **Settings migration write failure:** added a storage double whose legacy read succeeds and whose v2 `setItem` throws. `readGameSettings` still returns `{ soundEnabled: false, showNext: true }` for the session.
5. **Scoped CSS contract:** tightened the swap-layout assertion by extracting the `.next-card--swap` declaration block and checking `display: grid` and `grid-template-columns: auto minmax(0, 1fr)` inside that block.

## Files changed

- `src/App.test.tsx`
- `src/game/BubbleStarGame.test.ts`
- `src/game/gameSettings.test.ts`
- `tests/styles.test.ts`
- `.superpowers/sdd/final-fix-report.md`

## Verification evidence

- Focused: `npm test -- src/App.test.tsx src/game/BubbleStarGame.test.ts src/game/gameSettings.test.ts tests/styles.test.ts` — exit 0; 4 test files passed; 84 tests passed; duration 2.55s.
- Full: `npm test` — exit 0; 21 test files passed; 191 tests passed; duration 4.71s.
- Build: `npm run build` — exit 0; TypeScript project build and Vite production build passed; 37 modules transformed; Vite built in 124ms.
- Diff check: `git diff --check` — exit 0; no output.

## Self-review

- Checked each new assertion against the requested callback timing, deferred state, storage key/value, drop count/coordinate, and CSS rule scope.
- Tests exercise public callbacks/events and storage behavior only; no test-only production surface was added.
- The touch regression distinguishes mouse-down permission behavior from the required touch-up gesture path.
- Diff scope is limited to the four requested test files and this report.

## Concerns

None. The new tests directly passed because they lock already-correct behavior; this is intentional coverage hardening rather than a bug-fix RED/GREEN cycle.

## Follow-up precision review

Two App assertions were tightened after follow-up review; production code remains unchanged.

- The same-stack score/game-over regression now asserts both `本局分数30` and `最高纪录30` within the game-over dialog itself, in addition to the HUD record and v3 localStorage value.
- The deferred home-start permission regression now records the Start button synchronously inside the permission mock. At that instant it must still read `开始游戏` and be enabled; after the click returns it must read `正在准备…` and be disabled. This distinguishes invocation in the `handleStart` event stack from an effect after the `starting` render commit. Gameplay remains absent until the deferred permission resolves and appears afterward.

Fresh verification after these changes:

- App focused: `npm test -- src/App.test.tsx` — exit 0; 1 test file passed; 17 tests passed; duration 2.27s.
- Four-file focused: `npm test -- src/App.test.tsx src/game/BubbleStarGame.test.ts src/game/gameSettings.test.ts tests/styles.test.ts` — exit 0; 4 test files passed; 84 tests passed; duration 2.54s.
- Full: `npm test` — exit 0; 21 test files passed; 191 tests passed; duration 5.20s.
- Build: `npm run build` — exit 0; TypeScript and Vite production build passed; 37 modules transformed; Vite built in 131ms.
- Diff check: `git diff --check` — exit 0; no output.

Follow-up self-review found no remaining precision gap or production concern. The assertions remained directly GREEN because they further constrain already-correct behavior.
