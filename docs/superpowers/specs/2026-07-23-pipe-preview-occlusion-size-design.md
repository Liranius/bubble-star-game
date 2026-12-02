# Pipe Preview Occlusion and True-Size Design

## Context

The pipe preview currently has three related defects:

1. The revealing bubble is painted above the pipe stem, so the pipe appears
   transparent while the bubble descends.
2. Preview bubbles use `30 / 40 / 50px`, while gameplay bubbles use radii
   `24 / 38 / 54px`; the preview therefore does not show the real physical size.
3. Mobile WebKit displays its native tap-highlight overlay over the pipe swap
   target and the HUD settings button.

The selected visual direction is a stable, centered pipe with a fixed `124px`
mouth. The pipe must not resize when the next star tier changes.

## Goals

- Use the same bubble diameters in the pipe and the game area.
- Make the pipe stem and mouth fully opaque occluders during the reveal.
- Preserve the current `0.5s linear` downward reveal.
- Keep small and medium bubbles two-thirds exposed at rest.
- Keep the large bubble one-half exposed at rest.
- Keep the whole HUD inside the reserved HUD row without overlapping the game
  slot.
- Remove the native mobile tap-highlight overlay from the pipe and HUD settings
  actions without removing keyboard focus visibility.

## Non-goals

- No change to gameplay radii, physics, random generation, scoring, or aiming.
- No change to the pipe colors, outlet shadow policy, reveal sources, or swap
  rules.
- No global suppression of tap highlights on home-screen or dialog controls.
- No adaptive pipe width by tier.

## Size Source of Truth

Preview diameters derive from the gameplay tier configuration:

| Tier   | Game radius | Preview diameter | Resting exposure | Visible height |
| ------ | ----------: | ---------------: | ---------------: | -------------: |
| Small  |        24px |             48px |              2/3 |           32px |
| Medium |        38px |             76px |              2/3 |       50.667px |
| Large  |        54px |            108px |              1/2 |           54px |

`PipePreview` must compute or define its diameter mapping from
`getStarTier(tier).radius * 2` so preview and gameplay values cannot drift
independently.

For the existing positioning formula:

```text
ball top = pipe mouth bottom - preview offset
```

the offsets are:

```text
small:  diameter / 3
medium: diameter / 3
large:  diameter / 2
```

This leaves the requested portion below the mouth bottom.

## Pipe Geometry and Occlusion

- Pipe container and mouth width: `124px`.
- Stem width: `114px`, centered within the mouth.
- The widest bubble is `108px`, so the opaque stem covers it horizontally.
- The visual stacking order is:

```text
swap hit target
pipe mouth
pipe stem
preview bubble
```

The stem remains opaque from the physical top through the upper mouth overlap.
The mouth remains opaque across the outlet. As the bubble translates downward,
no part is visible until its bottom crosses the mouth's lower edge. At rest,
only the tier-specific exposed portion is visible.

The pipe mouth stays full, rounded, and shadow-free.

## HUD Layout

The largest resting overhang below the mouth is `54px`. Reserve a small `4px`
layout buffer, so the playing HUD height becomes:

```text
pipe mouth bottom + 58px
```

The same formula applies to both compact fallback geometry and safe-area
enhanced geometry. The game card continues to size from the remaining game
slot and preserves the inner `420:640` ratio.

The score remains centered in the left free region. Its available width must
account for half of the new `124px` pipe instead of the former `70px` pipe.
The `42px` settings button remains right-aligned and bottom-aligned with the
pipe mouth.

## Mobile Interaction

Apply:

```css
-webkit-tap-highlight-color: transparent;
```

only to:

- `.pipe-preview__swap`
- `.hud-settings-button`

Do not remove existing `:focus-visible` behavior. The transparent pipe button
continues to cover the complete pipe preview region, and the settings button
keeps its existing accessible name and activation behavior.

## Animation and State

- Initial and generated next stars animate.
- Swapped stars do not animate, including swaps during an active reveal.
- Re-enabling a hidden preview does not animate an already-seen reveal.
- Reduced-motion behavior remains unchanged.
- Reveal duration remains exactly `0.5s` with a linear timing function.
- The reveal translation continues to start one full bubble diameter above its
  resting position; opaque layering, rather than clipping the bubble itself,
  provides the pipe occlusion.

## Testing

Use test-driven development:

1. Update component tests to expect true diameters `48 / 76 / 108px` and
   tier-specific offsets.
2. Add selector-bound CSS tests for:
   - `124px` mouth and `114px` stem;
   - bubble below both opaque pipe layers;
   - HUD height using `pipe mouth bottom + 58px`;
   - score width accounting for the larger centered pipe;
   - scoped transparent WebKit tap highlight on both interactive targets.
3. Confirm the new tests fail against the current implementation before
   changing production code.
4. Run focused component/style tests, the complete suite, production build, and
   `git diff --check`.
5. Use browser acceptance on a representative mobile viewport to confirm:
   - no bubble is visible through the pipe during descent;
   - all three real sizes fit the fixed pipe;
   - small/medium expose two-thirds and large exposes one-half;
   - no native tap-highlight overlay appears on pipe or settings taps;
   - no scrollbar appears and the game ratio remains fixed.

## Device Limitation

Automated Chromium emulation can verify CSS geometry and touch interaction
styles, but final tap-highlight behavior should still receive a quick smoke
test in mobile Safari or an iOS WebView because it is a WebKit-specific visual
mechanism.
