# WeChat Mini Game UI Polish Design

**Date:** 2026-08-12

**Status:** Approved for specification

**Scope:** WeChat Mini Game UI only; preserve PWA visuals and game behavior

## Context

True-device acceptance exposed four visual defects in the WeChat Mini Game:

1. The system capsule appears detached from the game HUD because the whole HUD is placed below the capsule's bottom edge.
2. The cream/yellow board content has square corners inside a rounded white frame.
3. The pipe begins below the physical screen edge, so the next star is visible behind its open top during the reveal.
4. The settings dialog reuses the taller game-over dialog geometry, leaving excessive vertical whitespace around its two options.

The WeChat system capsule itself is positioned by the client and cannot be moved by game code. The game can only read its screen rectangle through `wx.getMenuButtonBoundingClientRect()` and arrange game-owned controls around it.

## Goals

- Make the system capsule read visually as the top-right system control by using its complete rectangle, not merely its bottom edge, as a layout exclusion zone.
- Place the yellow settings control immediately to the left of the capsule when the viewport can accommodate a full `44 x 44` hit target.
- Anchor the pipe stem to the physical top edge so no next-star pixels can appear above it.
- Keep score, pipe, settings, capsule, and board hit regions non-overlapping on representative true-device sizes.
- Clip the board content to an inner rounded rectangle.
- Give settings a compact, purpose-specific dialog with PWA-equivalent option spacing.

## Non-goals

- Moving, resizing, recoloring, hiding, or replacing the WeChat system capsule.
- Changing PWA layout or visuals.
- Changing gameplay, physics, scoring, persistence, audio, upload behavior, or release boundaries.
- Treating a Developer Tools simulator screenshot as true-device acceptance.

## Considered approaches

### A. Keep one full-width top reservation

Continue reserving everything above the capsule bottom and move the board upward only. This is simple but preserves the large unused band and cannot place the settings control beside the capsule. Rejected.

### B. Show the system status bar or move all content lower

This gives the system chrome more space but reduces the playfield and does not control the capsule position. Rejected.

### C. Treat the capsule as a rectangular exclusion zone (selected)

Preserve the capsule rectangle in the Mini Game layout adapter. Place game-owned HUD elements around that rectangle, with an explicit narrow-screen fallback. This uses the available horizontal space, keeps all hit targets safe, and avoids platform-specific concepts in the renderer.

## Layout design

### Platform input

`calculateMiniGameLayout` will continue to normalize the safe area and will also forward the validated menu-button rectangle as a generic top-right exclusion rectangle. The shared layout contract must remain platform-neutral; it may describe a reserved overlay rectangle but must not import or reference `wx`.

Invalid, empty, or off-screen menu rectangles fall back to the existing safe-area layout without producing negative or non-finite geometry.

### Playing HUD

- The pipe's stem starts at physical viewport `y = 0`. Its mouth and swap hit target keep the current shared pipe dimensions.
- The yellow settings hit rectangle is `44 x 44` or larger and is placed `8px` to the left of the capsule exclusion rectangle. Its visible face remains `35 x 35` and vertically aligns with the capsule.
- The score occupies the available left region and aligns vertically with the capsule/settings row.
- The pipe begins horizontally centered. If its rectangle or swap hit target would overlap the settings hit rectangle, it shifts left by the minimum required amount while retaining an edge gap from the score.
- The board area begins below the lowest game-owned top control plus the shared edge gap. The capsule itself is not counted as a full-width horizontal barrier.
- The preferred arrangement is used only when it can preserve a score region at least `44px` wide plus the shared `8px` gaps between score, pipe, and settings hit rectangles. Otherwise the settings target falls back below the capsule. This fallback must remain above the board and must not overlap the pipe or board.

The screenshot's representative geometry (approximately `390px` logical width, safe top near `47px`, capsule near `left=296, top=52, bottom=84`) must use the preferred left-of-capsule placement rather than the fallback.

### Home and modal states

Home, settings, fatal, and game-over content remain inside safe content and below system chrome where necessary. Only the playing HUD uses the capsule-side arrangement and top-edge pipe.

## Rounded board content

The white board frame retains its current outer radius and shadow. Before `drawBubbleStarBoard` paints the cream background, guide, stars, and effects, the Mini Game renderer clips the board viewport to an inner rounded rectangle.

The inner radius is derived from the active outer board radius minus the actual frame border thickness, clamped to the board dimensions and never negative. The clipping scope is enclosed in `save()` / `restore()` so later HUD or overlay drawing is unaffected. The shared Canvas interface and recording contexts will expose `clip()` explicitly.

## Pipe occlusion

The draw order remains next star first, pipe second. Anchoring the stem at `y = 0` makes the region above the pipe fall outside the visible canvas, so the revealing star cannot appear behind the pipe's open top. Tests must verify both the physical top anchor and the star-before-pipe order.

## Compact settings dialog

Settings receives its own layout rectangle rather than reusing the `350px` game-over dialog height. The dialog contains:

- the existing gear/title/close header;
- the first `52px` option row after the header margin;
- exactly the shared `10px` vertical gap;
- the second `52px` option row;
- compact, balanced top and bottom padding.

The normal-size settings dialog height is `224px`, derived from the PWA content stack rather than percentage-based positions. On short screens, the dialog scales only as far as necessary to fit safe content; both hit regions remain at least `44 x 44`, stay inside the dialog, and never overlap the close control or each other. Game-over and fatal dialogs retain their existing geometry.

## Testing

Tests will be written first and observed failing before implementation:

- Mini Game adapter tests retain and sanitize the full capsule rectangle.
- Shared layout tests cover preferred left-of-capsule placement at `390 x 844` and `375 x 667`, narrow-screen fallback, top-edge pipe anchoring, non-overlap, positive board size, and minimum hit sizes.
- Renderer tests verify rounded clipping around the board content and that `restore()` prevents clipping later UI.
- Renderer/order tests verify the next star is drawn before the top-anchored pipe.
- Settings layout and renderer tests verify the compact dialog, `10px` option gap at normal scale, balanced containment, and short-screen accessibility.
- Existing source, Mini Game, Web, build, verifier, and diff-hygiene gates remain green.

## Acceptance

On a true-device build at the reported geometry:

- the WeChat capsule remains system-controlled at the upper right;
- the yellow settings control appears immediately to its left;
- the score remains readable on the left;
- the pipe touches the physical top edge and the next star never leaks above it;
- the cream board corners follow the rounded white frame;
- settings option rows have compact PWA-like spacing;
- all interactive targets remain at least `44 x 44` and no gameplay region is obstructed.

Developer Tools checks may supplement this matrix, but true-device verification is the acceptance authority for capsule positioning and safe-area behavior.
