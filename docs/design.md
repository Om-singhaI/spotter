# Spotter design guide

Spotter looks like a training logbook: warm paper, near black ink, ruled lines, and numbers set in a tabular mono that you can read at arm's length between sets. One red is kept for the primary action on a screen and for personal record marks, so both land without a toast or a glow.

`web/src/index.css` holds the values. `web/src/ui/` holds the shared parts. This file is how to use them.

## The rules

1. Lists, not cards. Content sits directly on the paper in rows separated by hairlines. A section starts with a small mono caption on a solid ink rule. Nothing is boxed inside a rounded panel, and nothing has a shadow, a gradient, or a blur.
2. Red means one of two things: the single primary action of the screen (`btn-primary`) or a personal record (`pr`). Errors may use red text (`alert`). Nothing else is red: not icons, not links, not selected states.
3. One primary button per screen at most. Everything else is `btn-outline` (a real but secondary action) or `btn-quiet` (leave, log out, cancel).
4. Numbers are mono. Weights, reps, counts, times, dates in tables, and codes use `num` so columns line up. Words stay in the sans.
5. Ink for what matters now, muted for labels and the past. Last session's sets use muted text on dashed rules; today's use ink on solid rules.
6. Every tap target is at least 44 px tall. Every input has a visible label. Text is never lighter than `muted` on paper.
7. Corners are 6 px on controls and 3 px on small marks. Nothing is a pill.
8. Icons are line icons from `lucide-react` at 18 to 22 px with `aria-hidden="true"`, and always sit next to a word. No emoji.
9. No Tailwind `zinc-*`, `red-*`, `green-*` or `amber-*` classes in new code. Use the tokens.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `paper` | #f7f3ec | every screen's background |
| `paper-2` | #efe9df | pressed and selected fills |
| `ink` | #1b1916 | text, solid rules, active tab, selected chip |
| `ink-2` | #4f4a43 | secondary text |
| `muted` | #6f685d | captions, quiet controls, past data |
| `ghost` | #a59d91 | decoration only, never text that must be read |
| `rule` | #d9d1c4 | hairlines between rows |
| `rule-2` | #c3bbad | decorative borders (avatars, tags) |
| `line` | #8a8276 | borders that mark a control |
| `accent` | #c4302b | primary action, record marks, error text |
| `good` | #2f6b3a | a positive change, as text |
| `warn` | #8a5a00 | a caution, as text |

They are Tailwind colors: `bg-paper`, `text-ink-2`, `border-rule`, `text-accent`.

Fonts: Schibsted Grotesk (`font-sans`, the default) and IBM Plex Mono (`font-mono`, or the `num` class). Both are bundled, so the app looks the same offline.

## Type

| Class | What it is |
| --- | --- |
| `display` | the screen title, 30 px semibold; one per screen, in the `h1` |
| `cap` | 11 px mono caps, muted: eyebrows, section captions, column heads, field labels |
| `num` | mono for any number |
| `num-xl` | 40 px mono for the few figures a screen is about |
| `sec` | 14 px secondary text |
| body | 16 px, ink; row titles are 16 px medium |

## Parts

React parts in `web/src/ui/`:

* `AppShell` wraps every route: a phone wide sheet with the tab bar at the bottom for signed in users. Pages never set their own background or max width.
* `Page` is one screen: `<Page title eyebrow back action>`. `back` is the way up one level (`{ label, to }` or `{ label, onClick }`), `action` is one control at the top right. It renders the `main` and the `h1`.
* `Section` is a caption on an ink rule with content under it: `<Section title="This week" aside="Mon 2 to Sun 8">`.
* `Stepper` is a big number on a ruled line with minus and plus buttons, for weight and reps.
* `TabBar` is the five sections: Home, Workout, Progress, Squads, Account.

Classes from `index.css`:

* `btn-primary`, `btn-outline`, `btn-quiet`; add `is-armed` to the second step of a two tap confirm.
* `field` is a text input on a ruled line; label it with a `cap`.
* `rows` on a `ul` or `ol` gives hairline rows 48 px tall; `row` does the same for a single element; `row-tap` makes a whole row a link or button.
* `sec-head` is the ink rule header when `Section` does not fit (a table head).
* `chip` is a selectable filter; `aria-selected="true"` or `is-on` fills it with ink.
* `pr` is the record mark, `tag` a quiet label (you, owner, warmup), `av` a square initial.
* `link` underlines an inline link; `alert` is error text.

## Words

Short and plain. Sentence case everywhere except `cap`, which the CSS uppercases. Say what happened and what to do next: "Could not load your squads. Retry". No exclamation marks.
