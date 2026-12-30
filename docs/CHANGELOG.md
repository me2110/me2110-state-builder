# Changelog

## v0.1 preview (December 2026)

The State Builder moves out of the ME2110 Logic Sandbox into its own app, with a new Timeline mode. Up to sandbox v0.5 it was a page of the sandbox: see the [Logic Sandbox changelog](https://github.com/me2110/me2110-logic-sandbox/blob/main/docs/CHANGELOG.md) for its history.

### Library v1.3.0 inputs
- The Telemetry setting names library v1.3.0, which generated sketches with smoothing need.
- The LIDAR kit test sketch matches the library example again: it now prints "The #3 Power Switch" in its wiring messages.
- The simulator follows library v1.3.0: switches are filtered once per millisecond while a debounce window is set, a closure that comes and goes between two reads is reported once, and range sensor reads do not hold up `loop()`.
- **Debounce default is 15 ms**, up from 10, for new timelines and diagrams, to match the window the course uses. A press must last 16 ms or longer to count. Saved work keeps the window it was saved with.
- **Smoothing takes one reading per measurement.** A smoothed ultrasonic or LIDAR condition adds a reading to its average only when `robot.ultrasonicReady()` or `robot.lidarReady()` reports a new measurement. Reading on every pass would average copies of one reading, and one missed echo would count many times. Generated sketches with a smoothed range sensor need library v1.3.0.
- A closure that ends between two reads is reported for one debounce window, so a second read of the same switch in one pass of `loop()` does not miss it.
- Learn pages are updated to match.
- Learn pages for `watch()` and `telemetry()`: library v1.3.0 sends a watched number at most every 20 ms, with its latest value always following, and sends every change of a bool or enum. An output commanded from an interrupt is reported on the next library call from `loop()`. The `doEncoder()` page says to keep range sensor reads out of interrupt handlers.

### Robustness (December 9, 2026)
- **Track dropouts no longer restart a timeline.** A Timeline sketch treats the track as open only after it has been open for 1 s. A loose plug mid-match pauses the outputs (competition mode, within 20 ms) and the sequence carries on with the match clock still running. Before, a 50 ms dropout sent every block back to WAIT and the robot repeated its opening moves. All Timeline examples now pass the "Track dropout mid-match" stress test. State Builder diagrams are unchanged.
- **Saved work survives app updates.** A timeline or diagram from an older version, a hand-edited file or damaged browser storage is repaired when opened: missing lists are filled in, and blocks, arrows or conditions that cannot be used are dropped. A file that still cannot be used is refused with a message and the open work is left alone. If the work saved in the browser cannot be read at all, the starter example opens, and the saved data is kept and offered as **Download unreadable timeline** or **Download unreadable diagram** in the ⋯ menu. Before, one missing field stopped the page from loading until site data was cleared.
- **Save diagram** downloads a `.json` file in every browser. Before, it copied text to the clipboard when the page was not running inside Claude.
- **Names Arduino already uses are refused.** A variable or saved reading named `index`, `class`, `PI`, `HIGH`, `A0` and similar is an error in the builder and in the simulator, with a message that says to rename it. So is a variable named like something the sketch declares for a machine (`driveState`), and a machine and state that combine into a core name (`LED` and `BUILTIN`). Before, these simulated cleanly and failed in the Arduino IDE.
- **`competitionMode(true)` called twice** is reported as a finding, and the simulator follows library v1.3.0, which ignores the repeat.

### Timeline mode (new, opens first)
- The 40 s match as rows of blocks, like a video editor. Each block runs one output with fixed settings, on at its start and off at its end. Blocks move and resize by dragging or with the keyboard. A block dropped on another block in its row moves to the nearest row with room.
- Start conditions: a block waits for switches or sensors inside its time window, and is skipped if they are still false at its end.
- Halt conditions: a block stops for good when switches or sensors say so.
- Before the match: switch or sensor readings saved the moment the track closes, for blocks to check. Every output stays off until the track closes.
- Each row stands for a subsystem. An empty, highlighted box under each row number asks for its name, such as DRIVE or ARM. The names appear in the code's header and state notes.
- Modes: two blocks may drive the same output at the same time when they can never both start: one waits for a switch closed and the other for the same switch open, or their saved-reading conditions allow no common value. The **Normal match or rewind** example uses switch 6 this way to wind a spool back in after a run without a new upload. Block badges show each block's start condition (`if switch 6 open`) and halt condition (`stop if switch 5 closed`).
- Checks: overlapping blocks on one output, blocks past 40 s, duplicate names, deleted readings.
- Simulate runs the timeline in real time with a speed setting. A playhead shows match time, and each block shows waiting, running, done, halted or skipped.
- Each block becomes one state machine (WAIT, RUN, DONE, HALTED, SKIPPED). Blocks that share an output share it through an output machine. Telemetry and competition mode are always on.
- See as a state machine, or Open as a State Builder diagram, opens the timeline in State Builder mode.
- Three examples (the third, Normal match or rewind, winds a spool back in after a run), and a timeline saved in the sketch or as a .json file reopens.

### State Builder mode
- **Ride through track dropouts**, in the diagram settings (⚙): a track opening shorter than the set time (50 to 2000 ms, 1000 ms when first turned on) does not count as the end of the match. Competition mode still turns every output off within 20 ms of the track opening, so the robot pauses during a dropout and cannot run past the end of the match. The option needs competition mode and is unavailable without it. Only a closing that lasted 0.2 s or more is held, so a short of the plugs just before the start is never taken as the start of the match. Timers keep running during a dropout, so a timed move loses the time the dropout lasted. Timeline sketches use the same code with 1000 ms.
- New condition: **Match time**, the time since the track closed.
- New value source for Set variable: a switch (1 closed, 0 open).
- Quick Match, Stress tests and the Analysis page as before. No Hardware tab: the Logic Sandbox has it.

### Code
- The code is read only and opens in a movable, resizable window. Clicking a line finds its block, state or arrow. Selecting a block marks its lines.
- Open in Logic Sandbox, in the toolbars and the code window, sends the sketch to the Logic Sandbox in a new tab. A prominent Logic Sandbox link sits in the top bar.

### Stress tests
- **Track dropout mid-match** now runs two dropouts at 15 s: 50 ms (a loose banana plug), then 0.5 s (a robot bumped off the track for a moment). The result names the shortest one that changed the sequence.
- **Bump before the match** now shorts the plugs 10 s before activation, then 0.5 s before. The second catches a sketch that takes a short just before the start as the start of the match. Timeline sketches pass both after the fix above.

### Report figures
- **Report figure** on both pages: a preview of a one-page SVG for design reports, portrait or landscape 8.5 x 11 in, with **Save SVG**.
- State machines draw as flowcharts with a numbered tag on every arrow and a table of every trigger, one condition per line. The page picks the layout that keeps the text largest, and drops state notes only when that makes a crowded page clearly larger.
- Timelines draw as a chart with subsystem rows, block tags and a table of every block.
- **Report figure** on the Analysis page saves the run's timeline, landscape.
- Patterns and line styles back up every color for black and white prints.
- **Crop to the figure** (on by default) trims the empty page around a figure. It still fits on one 8.5 x 11 in page.

### Tours
- A short Timeline tour and the State Builder tour from the sandbox. Each opens the first time its mode opens, and the Tour button reopens the one for the mode on screen.
- The State Builder tour ends with the code window and the Logic Sandbox instead of the old Code page.

### Learn
- The same files as the Logic Sandbox. Example sketches open in the Logic Sandbox. A test fails when the two copies drift.
