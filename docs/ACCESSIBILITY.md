# ME2110 State Builder: Accessibility Notes

These notes started with the ME2110 Logic Sandbox v0.3 preview, where the State Builder began. The State Builder app keeps that work and adds the items under **State Builder v0.1**.

## State Builder v0.1

| Area | Change | WCAG |
|---|---|---|
| Timeline | Each block is a keyboard item. Left and right arrows move it 0.1 s, with Shift 1 s. Alt plus left or right changes its end. Up and down move it to another row. Enter edits it, Delete removes it. | 2.1.1 |
| Timeline | A block's name starts with its visible text, then gives its times, row, and its wait and halt conditions. While simulating, its status (waiting, running, done, halted, skipped) joins the name. | 1.1.1, 2.5.3, 4.1.2 |
| Timeline | Block status shows as a word as well as a color pattern. | 1.4.1 |
| Code window | A non-modal dialog. Escape closes it and returns focus to its Code button. The header drags it, and it resizes from its corner. | 2.1.1, 2.4.3 |
| Links | The Logic Sandbox link says it opens a new tab. | 3.2.5 (AAA, partial) |

Checked with axe-core 4 (WCAG 2.0 and 2.1 A and AA rules) at 1440 × 900 and 320 × 640: the timeline, a selected block, conditions, a saved reading, the code window, a simulation in progress, State Builder mode, its code window, and a tour card. Result: no violations.

## From the Logic Sandbox v0.3


Target: WCAG 2.1 Level AA, the technical standard of the ADA Title II web rule. The default interface is built to conform. There is no separate accessible mode: the Title II rule allows a separate "conforming alternate version" only when the main version cannot be made accessible for technical or legal reasons (28 CFR 35.202).

## What changed

| Area | Change | WCAG |
|---|---|---|
| State Builder | States, arrows, machines and ANY_STATE boxes are keyboard items. Arrow keys move between them, Enter opens the editor, Shift + arrow keys move a state, Delete removes. New arrows come from "+ Arrow to" in the state editor. Escape returns from the editor to the diagram. | 2.1.1, 2.4.3 |
| State Builder | Each item is named by its visible text and described in full: machine, outputs, arrows out, start state, and after a run, active or never entered. | 1.1.1, 2.5.3, 4.1.2 |
| State Builder | The editor keeps keyboard focus while fields change, and Tab moves on normally after a text field commits. | 2.4.3 |
| Timeline | The chart is a keyboard slider. Left and right arrows jump between changes, Page Up and Page Down move 1 s, and Home and End go to the run limits. Each position is announced as text. | 2.1.1, 1.1.1 |
| Timeline | A Table button lists every change in the visible range: time, match time, change and code line. Selecting a time moves the cursor. | 1.1.1, 1.3.1 |
| Driver board | A text readout describes every output, input and sensor at the cursor. The window title moves the window with arrow keys and resizes it with Shift + arrow keys. | 1.1.1, 2.1.1 |
| Learn | Every demo has a Pause button. Demo graphics have text alternatives, and readouts give the values as text. Arrow keys move through the topic list. Opening Learn moves focus into it, and Escape returns focus to the Learn button. | 2.2.2, 1.1.1 |
| Sketch editor | Tab indents. Escape then Tab leaves the editor. A visible hint shows while the editor has focus. | 2.1.2 |
| Contrast | Gray text darkened to at least 4.5:1 on every background. Form control borders darkened to at least 3:1. Code comment and line-number colors darkened. | 1.4.3, 1.4.11 |
| Focus | A visible focus ring for keyboard users on every control, including diagram items. | 2.4.7 |
| Structure | Main landmark, tab lists with selected state and panels, menus as disclosure buttons with expanded state, labeled script and editor selects, focusable scroll regions. | 1.3.1, 4.1.2, 2.1.1 |
| Status | The status bar is a live region, so run results and messages are announced. | 4.1.3 |
| Help | The dialog takes focus, keeps it inside, and returns it on Escape. | 2.4.3 |
| Reflow | No horizontal page scrolling down to 320 px wide. Toolbars wrap, and both floating windows fit the screen. | 1.4.10 |
| Motion | Honors the system Reduce Motion setting for interface transitions. | 2.3.3 (AAA, partial) |

## How it was checked

- **Automated:** axe-core 4 with the WCAG 2.0 and 2.1 A and AA rules. It ran on about 35 views at 1600 × 960 and the same views at 320 × 640: both tabs, every results panel, the board options, the State Builder editor and menus, 17 Learn pages, and the help dialog. Result: no violations.
- **Scripted keyboard-only walkthrough, all passing:**
  - Run a match, move the timeline cursor, toggle a board switch, and run Live mode with the track.
  - Open Learn, find a topic, hold a demo button with Space, and pause the demo.
  - Open and close help.
  - Add and name a state, add and remove an arrow, and return to the diagram.
- **Existing tests:** the State Builder, Learn example, end-to-end and stress-test suites still pass.

## Still needed before claiming conformance

- **Screen reader testing by hand:**
  - NVDA with Firefox or Chrome on Windows.
  - VoiceOver with Safari on macOS.
  - The State Builder diagram and the timeline slider are the parts most worth checking.
- **Accessibility review:** Georgia Tech's digital accessibility office can confirm the review process for course tools.

## Known limits

- **Two-dimensional content:** the code editor, the diagram and the board graphic scroll or scale in two dimensions at narrow widths. WCAG 1.4.10 exempts content that needs a two-dimensional layout, such as code, diagrams and images.
- **Pointer-only shortcuts:** dragging from + to draw an arrow, double-clicking to add a state, and dragging windows all have keyboard equivalents.
