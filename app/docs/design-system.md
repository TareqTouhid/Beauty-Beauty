# Beauty Beauty design system V2

Source of truth: `app/public/css/tokens.css` (tokens) and `app/public/css/components.css` (shared components). This replaces the v1 draft (cards 24px, magenta only for dots). Scope: Customer, Salon and Admin, English first, Arabic/RTL ready.

Four theme modes exist in `app.html`: `app-light`, `app-dark`, `admin-light`, `admin-dark`. V2 repoints the two light modes. The dark modes still use the legacy ramps and are the next thing to migrate.

## Colour
- Anchors (never change): purple 700 `#35006F`, magenta 500 `#F000D8`, ink `#140129`, white.
- Pink-forward: magenta is the signature accent for selected chips, selected nav, checkboxes, time slots, progress and highlights. Purple is the primary action (buttons, links) and the header gradient.
- White text and icons on magenta fills, by product choice (3.7:1: passes AA for icons and large text, not for small text). Magenta as text, links or focus rings uses `--bb-magenta-600` (4.9:1 on white).
- Ramps are OKLCH: purple, magenta, pink-tinted neutrals (hue 330), plus success, warning, error and info.
- Calendar: service category (hair, nails, skin, other) sets the card colour; appointment status (confirmed, delayed, in service, completed, cancelled) is a separate dot and label. Never colour a card by status.
- One gradient set: header, hero, panel. Magenta is a late, low-weight stop.

## Typography
- Manrope for Customer and Salon, General Sans for Admin. Weights are only 400, 500 and 600.
- 400: body and display at 28px or larger on solid light surfaces. 500: headings, labels, buttons, anything on gradients or photos, 12px captions. 600: prices, times, KPIs and totals.
- Scale (size/line): display 32/38, page 28/34, section 22/28, card title 16/22, body-lg 16/24, body 14/20, label 13/18, caption 12/16, KPI 28/36 (admin KPI 32/40, admin display 36/44). Tabular numerals for money and time.

## Spacing and layout
4px grid: 4, 8, 12, 16, 20, 24, 32, 48. Mobile margin 16, card gap 12, card padding 16 (admin 20). Content never sits closer than 16px to a card border.

## Radius
One scale: 4 tag, 8 image and small control, 12 input and card, 16 large card, sheet or modal, 20 floating bottom nav, 999 for avatars, chips and badges only.

## Elevation
Flat (admin cards, tables), raised (cards), floating (nav, menus, modals), plus one glass recipe (white 62% fill, 1px white line, blur 18). Icons: 1.75 stroke.

## Components (all in `components.css`)
Button (44px, admin 40px), chip (32px), pill/badge, card, bottom nav (20px bar, 56px items, 11px labels), field, modal, toast, calendar appointment, insight and KPI cards. Add new shared pieces there, on tokens. Do not add override layers.

## Guardrails
- `npm run lint:tokens` (runs in CI) fails if off-scale font weights, raw hex outside `tokens.css`, off-scale radii or `!important` increase against `scripts/token-baseline.json`. Lower the baseline with `--update` when counts improve. Off-scale weights are at 0 and must stay there.
- `npm run shots` captures 31 screens and compares before/after with a changed-pixel percentage. Run it before and after any style change.
