# ME2110 State Builder

Build an ME2110 robot program without typing code, then test it on a virtual ME2110 driver board. It models the [me2110 library](https://github.com/me2110/me2110) v1.2.0 on a Teensy 4.1.

**Open it:** [me2110.martinjacobson.com/me2110-state-builder](https://me2110.martinjacobson.com/me2110-state-builder/)

To edit code by hand, run the full analysis on a pasted sketch, or watch a real Teensy live over USB, use the [ME2110 Logic Sandbox](https://me2110.martinjacobson.com/me2110-logic-sandbox/). **Open in Logic Sandbox** sends the current sketch there in a new tab.

Current version: **v0.1 preview**. See [docs/CHANGELOG.md](docs/CHANGELOG.md).

## Two modes

**Timeline** (opens first) lays out the 40 s match like a video editor.

- Each block runs one output (Motor 1, Motor 2, DO1 to DO4): on at its start, off at its end.
- A block can **wait** for a switch or sensor before it starts. It never runs outside its time window: if the condition is still false at the block's end, the block is **skipped**.
- A block can **halt** for good when a switch or sensor says so. To run the same output again, add another block later.
- **Before the match** saves switch or sensor readings the moment the track closes, so blocks can follow a plan picked during setup. All outputs stay off until the track closes.
- Two blocks on the same output cannot overlap, unless they can never both start: one waits for a switch closed and the other for the same switch open. The **Normal match or rewind** example uses switch 6 this way to wind a spool back in after a run, with no new upload.
- Telemetry and competition mode are always on in Timeline sketches.
- **Simulate** runs the timeline in real time, with a speed setting on the board. A playhead crosses the timeline, and each block shows waiting, running, done, halted or skipped.

**State Builder** draws parallel state machines for logic a timeline cannot hold. It adds **Quick Match**, **Stress tests** and the **Analysis** page: the timeline of a run, findings, the Serial Monitor, variables and an input script.

A timeline opens as a State Builder diagram, one machine per block (**See as a state machine** on a block, or **Open as a State Builder diagram** in the ⋯ menu). This goes one way only.

## Code

The code is generated and read only. **Code** shows it in a window, where clicking a line finds its block, state or arrow. **Copy for Arduino IDE** copies the sketch with the timeline or diagram saved in a comment at the end, so opening the sketch here again restores it.

## Report figures

**Report figure** on the Timeline and State Builder pages opens a preview of a one-page figure for a design report, with **Save SVG**. Pages are 8.5 x 11 in, portrait or landscape, and scale down to fit one page.

- **State machines:** each machine as a flowchart. Every arrow carries a numbered tag (T1, T2…), and a table beside or below it lists each tag's full trigger, one condition per line with AND or OR. Inputs, outputs, variables, settings and a key finish the page.
- **Timeline:** the match as a chart with subsystem rows and tagged blocks (B1, B2…), and a table of every block's window, mode, start and stop.
- **Run timeline:** **Report figure** on the Analysis page saves the rows and time range on screen, landscape.

Colors also carry patterns, line styles and labels, so the figures read in black and white. Text is Roboto, or Arial where Roboto is not installed.

## Tours and Learn

Each mode has a guided tour that opens the first time the mode is opened. **Tour** in the top bar reopens the tour for the mode on screen. **Learn** has the library reference and mechatronics concepts, each with a live demo. Its example sketches open in the Logic Sandbox, and its concept patterns open in the State Builder.

## Hand-off with the Logic Sandbox

Both apps are served from `me2110.martinjacobson.com`, so they share browser storage. **Open in Logic Sandbox** leaves the sketch there for the sandbox tab to pick up, and copies it to the clipboard as well. In the sandbox, **Open in the State Builder** above a State Builder sketch, and **Open this pattern in the State Builder** in Learn, send it back the same way. A hand-off is used once and expires after 5 minutes.

## Limits

- Tests code logic only. Wiring, power and sensor faults are not simulated.
- One pass through loop() takes at least 1 ms in the simulator.
- The State Builder does not turn hand-written code into a timeline or a diagram.

## Build from source

Requires Node.js 18 or later. No packages to install.

```
node build.js     # writes index.html, served by GitHub Pages from the repo root
npm test          # compiler, State Builder, Timeline, Learn, Arduino IDE checks, Learn sync
npm run report    # findings and stress results for the compiler test sketches
```

GitHub Pages: Settings, Pages, deploy from the `main` branch, root folder.

| Path | Contents |
|---|---|
| `src/timelinegen.js` | Timeline model, validation, conversion to a State Builder project, examples |
| `src/timeline.js` | Timeline editor: rows, blocks, side panel, run marks |
| `src/buildergen.js` | State Builder model, validation, examples and C++ generation (also used by Timeline mode) |
| `src/builder.js` | State Builder diagram editor |
| `src/compiler.js`, `src/runtime.js`, `src/checks.js`, `src/board.js` | Simulator shared with the Logic Sandbox |
| `src/learn.js`, `src/learn_lib.js`, `src/learn_concepts.js` | Learn window. The same files as in the Logic Sandbox: `tests/test_learn_sync.js` fails when they drift |
| `src/tour.js` | Guided tours, one per mode |
| `src/app.js` | Modes, code window, board window, Analysis page, Live mode, hand-off |
| `src/template.html` | Page, styles and help text |
| `examples/` | Sketches the compiler tests run |
| `tests/` | Headless tests run by `npm test` |

## License

MIT. See [LICENSE](LICENSE).
