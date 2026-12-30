# v1 UI patterns — dense-action games

What to do when a game has **many actions** (tools, desks, customers, upgrades)
instead of one verb. Distilled from shipped mobile city/tycoon games and
platform guidance, mapped onto this repo's stack (`MiniGameStage` HUD slot,
CSS modules, R3F scene). Read alongside `SOUL.md` (esp. *Mobile*).

## The core problem

One-button games can show everything. A builder/sim with 8–12 tools + several
management panels cannot: showing it all covers the playfield, shrinks touch
targets, and buries the one action that matters right now. The fix is not
smaller text — it is **showing less, later**: progressive disclosure.

## Principles (evidence)

1. **Show only what changes the next decision.** Stats the player cannot act
   on right now belong behind a tap, not permanently on screen.
   (Usertack strategy-UI guide; Fortnite mobile HUD guidance: ≤5–6 active
   controls at once.)
2. **Progressive disclosure is the single most useful pattern for strategy
   UI.** HUD starts nearly empty; systems reveal as they unlock; detail is
   one tap deeper (glance → tooltip/long-press → full panel).
3. **Layered information:** glanceable summary on the HUD, short explanation
   near the action, full detail in a dedicated panel/modal. Most players
   only ever need layer 1.
4. **The board is a display.** Colour/state/icons on the 3D scene can carry
   info a panel would — and info *at the object* beats info in a corner,
   because the eye never leaves the playfield.
5. **Group by decision, not by data.** Everything needed to choose (cost,
   effect, "you have $35") lives together beside the choice.
6. **Show deltas, not just totals.** "+$120/night" plans better than "4,380".

## Layout grammar for dense games

| Zone | Contents | Rule |
| --- | --- | --- |
| Top edge | Day/phase, cash, score, goal chip | Only what changes the next decision. Long stats collapse into an expandable strip. |
| Bottom (thumb zone) | Primary verbs: build tools, phase button | Grouped by kind ("Town" / "Earn" / "Extras"). Slim — the playfield keeps the middle of the screen. |
| Contextual panel | Selection details (stock, plots, codes, meters) | Appears only when relevant; disappears on deselect/phase change. One panel at a time. |
| In-scene | Bubbles/buttons floating over the object they act on | Never over the top bar; never off-screen (clamp to viewport). 3D `Button3D` fits this. |
| Corners | Help (?), New game, pause | Rare/destructive actions sit far from the thumb's main arc. |
| Notifications | Snackbar (shared) | One message at a time, transient. Never stack competing banners. |

Stable dock, moving panels: the bottom verb strip never moves between
phases; panels open/close above it. Players build muscle memory on the
strip and ignore panel churn.

## Patterns to reuse

### 1. Bottom dock + category tabs (primary)

A slim thumb-reach strip holds category tabs (Build / Shop / Kitchen /
Depot / Pond …) — only tabs for systems the player **owns**. Tapping a tab
opens that system's panel as a **bottom sheet** above the strip; tapping
again (or the active tab) closes it. During timed phases the strip swaps to
the serving actions (customers) and hides build tabs.

- Tabs show at most: icon/dot + count badge (e.g. "Shop ×2", "3 waiting").
- Sheet has a drag handle / close button; scrim tap closes on mobile.
- Sheets cap at ~40% viewport height and scroll internally on small screens.

### 2. Bottom sheet (contextual panel)

Full-width (mobile) / centred card (desktop) sliding up from the dock.
Carries one system's controls: stock rows + price steppers, plot chips +
plant buttons, bag-code input, pond meters. Sheet content is the *only*
panel open at a time; switching tabs swaps content, never stacks.

### 3. Tap-a-building bubble (in-scene)

Tapping a placed building opens a small bubble **at the building**:
one-line what-it-does + its primary action (+ secondary: bulldoze). Avoids
equipping-a-tool-then-hunting. Tapping elsewhere closes. The bubble never
covers the top bar and clamps inside the viewport at board corners. In R3F,
render with `Button3D` over the tile (see Metro Greens garden/pond buttons).

### 4. Persistent mini-status + expandable detail

Top bar keeps day/phase + cash + goal. The long stats line (population,
jobs, happiness, rating, tonight forecast) becomes a **collapsible strip**:
tap to expand, auto-collapse after a few seconds of no interaction.
Numbers the player acts on (cash, goal) never hide.

### 5. Next-step coach (contextual hint)

One sentence, top-left under the status bar, recomputed from state with
early returns (first unmet prerequisite wins). Replaces per-tool tip text.
In timed phases it states the serving goal instead. This is guidance, not
controls — `pointer-events: none`.

### 6. Submenu / "more" overflow

When categories exceed the strip, the last tab is "More (n)" opening the
same bottom sheet as a category list — never a second row of small buttons.
Two-row toolbars waste the exact pixels the playfield needs.

### 7. Modal (full detail)

Reserved for: help/how-to-play, level-clear/game-over, confirmations.
Modals pause nothing by themselves in this stack — timed phases must keep
their controls reachable, so modals during timed play are a bug; gate them
to untimed phases or pause first.

### 8. Staggered first-run reveal

On a fresh run start only, HUD pieces fade/slide in over ~2s in reading
order (status → goal → stats → hint → panels → dock). Later phases/days
appear instantly. Pure CSS animation keyed off a temporary class; respect
`prefers-reduced-motion` (disable). Never gate timed-phase controls behind
an animation.

## Mobile rules (non-negotiable)

From `SOUL.md` *Mobile* + platform guidance:

- **Touch targets ≥ 44×44pt (Apple) / 48dp (Material)**, ≥8dp apart.
  Primary phase buttons bigger (64–96pt-equivalent feel). Our current
  `.tool` (min-width 76px desktop / 64px mobile) and `.miniBtn` padding
  should grow on touch widths, not shrink.
- **Thumb zone = bottom third.** Primary verbs bottom-centre; feedback
  appears *above* the tap point, never under the thumb. Rare/destructive
  actions (New game, bulldoze confirm) sit at harder-to-reach edges.
- **≤5–6 visible active controls** beyond the dock itself. Panels count:
  one sheet open = its controls are the budget.
- **Safe areas:** every fixed element uses
  `env(safe-area-inset-top/bottom/left/right)` — never raw `top: 14px`
  alone. (Known gap: `.back-link` is currently `top: 14px` raw; fix when
  touched.)
- **No select / no long-press menu** on controls: `user-select: none`,
  `-webkit-touch-callout: none`, `touch-action: manipulation` (games with
  hold-to-act also need `touch-action: none`).
- **Read-only text is `pointer-events: none`** so taps reach the scene.
- **Text inputs open the keyboard** (`inputMode`, `enterKeyHint`) and the
  sheet containing them must not be clipped by the keyboard — anchor
  sheets above the dock, cap height, scroll internally.
- **Orientation:** design portrait-first for boards (camera pulls back on
  narrow aspect), landscape must not clip the dock. Test at ~390×844 and
  ~844×390.
- Visual text ≥ ~12px on phones; sub-labels under 11px are decoration —
  move that info into the sheet instead.

## Anti-patterns seen in this repo (fixed / to avoid)

- **Fixed-offset stacking:** dock at `bottom: 118px` under a wrapping
  toolbar → overlap when the toolbar wrapped taller. Fix: one bottom-stack
  container (dock above toolbar, gap), never pixel offsets between layers.
- **Unconditional panels:** management cards rendered with zero buildings
  owned, covering the board centre. Fix: render only owned systems.
- **Dead disabled buttons with no reason:** locked products shown greyed.
  Fix: label the unlock ("Day 2") or hide until owned/unlocked.
- **Equal-weight everything:** 10 tools + 2 phase buttons identical →
  no primary action. Fix: one big phase button; categories via tabs.
- **Info only in a corner:** customers exist only as buttons; players look
  at the walking figures. Fix: hint text naming where the action lives +
  in-scene bubbles where possible.
- **HUD slot races:** two components pushing different nodes into the same
  `setHud` slot (e.g. `GameHud` inside `<Canvas>` vs start card) clobber
  each other. One owner per phase; push **component elements** (they
  reconcile), not raw JSX snapshots (stale closures freeze buttons).

## Shared pieces to build once (proposed)

Existing: `GameHud` (score), snackbar + pause overlay (`MiniGameStage`),
`TouchJoystick`, `Button3D` (in-scene), `AchievementToast`.

Add to `components/v1/` when a second game needs them (per SOUL reuse rules,
list in `catalog.ts` parts):

- `BottomSheet` — scrim + sliding panel, drag/close, safe-area aware.
- `DockTabs` — category strip with badges, owned-only rendering.
- `HudChip` / collapsible stats strip.
- CSS tokens for target sizes/spacing/safe areas in `game.css`.

Until then, games implement locally following this file and promote on
second use.

## Sources

- Usertack — *Strategy Game UI Design: A Practical UI/UX Guide* (progressive disclosure, HUD zones, layered info). https://usertack.com/blog/strategy-game-ui-design
- PlayCraft Gallery — *Bottom dock pattern* (verbs never move; slim dock). https://playcraft.space/gallery/patterns/bottom-dock/
- RoClicks — *HUD and progression patterns* (tap-a-building bubble rules). https://roclicks.gg/resources/ui/hud-and-progression-patterns
- GameDev.ru — *MiniCity Tycoon UI renovation* (collapsed/standard/expanded blocks; actions around the object, clamped to screen). https://gamedev.ru/art/articles/minicityuirenovation
- GameDesign.gg — *Mobile Game UX: thumbs, sessions, small screens* (44pt/48dp, 8dp spacing, thumb zones). https://gamedesign.gg/articles/mobile-game-ux-design/
- Floow — *Game UI Design for Mobile* (HUD rules, 5–6 controls, 64–96pt primaries). https://www.floow.design/blog/how-to-make-a-game-app-ui
- Epic/Fortnite docs — *Designing for Mobile* (context-adaptive HUDs expand/collapse). https://dev.epicgames.com/documentation/fortnite/designing-for-mobile-in-fortnite
- Material Design — *Accessibility: touch targets & spacing*. https://m1.material.io/usability/accessibility.html
