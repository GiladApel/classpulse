# ADR-013: A small design system of our own, on Tailwind tokens

| | |
|---|---|
| **Status** | Accepted (M16) |
| **Deciders** | Gilad Apel |
| **Scope** | How every screen of `apps/web` looks and behaves: colour, type, icons, components, dialogs, loading and errors |
| **Related** | [SDD §2.1](../06-sdd.md#21-web-client-appsweb) · [EDD-Web](../07-edd/web.md) · [SRS](../04-srs.md) NFR-09, NFR-10 · [Tools report §2.12](../02-tools-report.md) |

## Context
By M15 the web client worked, but each screen styled itself: 8 colour families (80 colour classes), about 56 emoji used as icons, no font of its own, 9 browser `confirm()`/`prompt()` dialogs, 31 errors swallowed silently, lists that flashed "empty" while loading, and buttons under 44 px. The audit (axe-core) found 15 serious contrast problems on 6 of 10 screens, and every phone downloaded the lecturer's screens too (one 528 KB chunk).

We studied products that do the same jobs well and simply: Slido and Wooclap (questions sorted by votes, "I'm confused" as one tap, a QR always on screen), Mentimeter and Poll Everywhere (a presenter view separate from the audience, results as bars with the count beside them, controls hidden while presenting), Kahoot (joining is a straight line with nothing to type), GOV.UK (one thing per page, empty states that say what to do) and dashboards such as Linear and Stripe (neutral surfaces, one accent, status as a word with a coloured dot).

## Decision
- **Tokens** in Tailwind 4 `@theme` (`apps/web/src/index.css`): zinc neutrals, **black as the only accent**, and colour only for status: `ok` (green), `warn` (amber), `bad` (red), each with a soft background and a line colour. A status is always an icon and a word as well.
- **Heebo** (variable, self-hosted with Fontsource): designed for Hebrew with Latin and digits that match, so codes and numbers mix cleanly; no request to a font CDN on campus Wi-Fi.
- **lucide** icons, each imported from its own file through `lib/icons.ts` (the package entry pulls in all ~1,900 icons in development). Icons that point somewhere mirror in RTL.
- **Our own primitives** in `components/ui/`: `Button`, `IconButton` (44 px), `Card`, `Section`, `PageHeader`, `Stat`, `Badge`, `Tabs` (WAI-ARIA, arrow keys), `DataTable`, `Menu` (HTML popover), `Dialog` with `useConfirm`/`usePrompt` (native `<dialog>`), `Toast`, `FilePicker`, `EmptyState`, `Skeleton`, `ErrorText`.
- **One way to run an action** (`useAction`: busy flag + Hebrew error) and **one way to read live data** (`useLiveList`: loading, error, retry), so no screen swallows an error or shows a false "empty".
- **The projector is light** (dark text on white): projectors wash out dark backgrounds. A roll-call inverts it so the room notices the new code.
- **Lecturer and admin screens load lazily**, so a student's phone downloads only the student app (NFR-10).

## Options considered
| Option | Dependencies | RTL | Accessibility | Fit |
|---|---|---|---|---|
| **Own primitives on tokens** | None new for components | Logical properties throughout | Native `<dialog>` and `popover` keep focus and Esc for us | Exactly the 15 parts we use |
| shadcn/ui (copied Radix components) | Radix packages per component | Supported, but pop-ups need `dir` passed by hand | Excellent | Many parts we do not need; more code to own |
| Headless UI / a full kit (MUI, Chakra) | Large runtime | Varies | Good | Heavier than the whole student app |
| Keep styling per screen | None | — | What the audit found | The problem we are solving |

| Icons | Set | How it ships |
|---|---|---|
| **lucide** | ~1,900, one style | One small module per icon |
| Heroicons | ~300 | Good, but fewer of the icons we need (seat check, QR scan) |
| Emoji | — | Render differently on every phone; no label for screen readers |

## Consequences
- Screens are built from the same 15 parts, so a new screen is mostly composition, and a change of style is a change of tokens.
- No dark theme: lecture halls are lit and the projector needs light. The tokens make one possible later.
- Tests now find buttons by role and Hebrew name, never by emoji; `e2e/a11y.spec.ts` runs axe-core on the main screens in CI (TC-078).

## Evidence
Before and after, measured with the same script ([`e2e/screens/capture.spec.ts`](../../e2e/screens/capture.spec.ts), [screenshots](../assets/screens/)): serious axe violations, the student's first-load JavaScript (TC-079), colour families, browser dialogs and silent errors, reported in the [conclusion](../11-conclusion.md).

## Update (M17): fewer things on screen at once
The redesign made the screens consistent but left them busy: the student's lesson page had four tabs that did not fit a phone, and the lecturer saw every setting and every check at all times. The same system now adds progressive disclosure (SDD §2.1). The student's lesson has three tabs, with their attendance as one line at the top. The lecturer starts a lesson from the course row, with settings in a dialog. Rare actions sit in a "עוד" menu, and empty sections are not drawn. Small buttons are 44 px tall on a phone too. `e2e/a11y.spec.ts` checks that tab rows fit a 390 px screen and controls are 44 px (TC-080); `capture.spec.ts` counts the controls each screen shows (`ui.json`).
