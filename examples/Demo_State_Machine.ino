// ME2110 Logic Sandbox demo: a non-blocking state machine.
// Drive out for 3 s, fire the piston for 0.5 s, wait for the arm
// limit switch (button 4) with a 5 s timeout, then drive home.
// Short track dropouts are handled by competition mode; the sketch
// only resets after the track has been open for a full second.
#include <me2110.h>

me2110 robot(1);

enum State { WAIT_FOR_START, DRIVE_OUT, FIRE, WAIT_ARM, DRIVE_HOME, DONE };
State state = WAIT_FOR_START;

const unsigned long DRIVE_OUT_MS  = 3000;
const unsigned long FIRE_MS       = 500;
const unsigned long ARM_TIMEOUT   = 5000;
const unsigned long DRIVE_HOME_MS = 3000;

unsigned long stateStart = 0;   // millis() when the current state began
bool lastTrack = false;
unsigned long trackChange = 0;  // millis() when the track last changed

void enterState(State next) {
  state = next;
  stateStart = millis();        // every state gets a fresh timer
  Serial.print("State -> ");
  Serial.println(state);
}

void setup() {
  Serial.begin(9600);
  robot.debounceInputs(10);
  robot.competitionMode(true);
}

void loop() {
  bool track = robot.trackCircuit();
  bool armDone = robot.readButton(4);
  if (track != lastTrack) { lastTrack = track; trackChange = millis(); }
  unsigned long trackHeld = millis() - trackChange;  // how long the track has held its state
  unsigned long elapsed = millis() - stateStart;

  switch (state) {
    case WAIT_FOR_START:
      robot.moveMotor(1, 1, 0);
      robot.digital(1, 0);
      if (track && trackHeld >= 100) enterState(DRIVE_OUT);   // ignore short bumps
      break;

    case DRIVE_OUT:
      robot.moveMotor(1, 1, 200);
      if (elapsed >= DRIVE_OUT_MS) enterState(FIRE);
      break;

    case FIRE:
      robot.moveMotor(1, 1, 0);
      robot.digital(1, 1);
      if (elapsed >= FIRE_MS) enterState(WAIT_ARM);
      break;

    case WAIT_ARM:
      robot.digital(1, 0);
      robot.moveMotor(2, 1, 150);
      if (armDone || elapsed >= ARM_TIMEOUT) {
        robot.moveMotor(2, 1, 0);
        enterState(DRIVE_HOME);
      }
      break;

    case DRIVE_HOME:
      robot.moveMotor(1, 2, 200);
      if (elapsed >= DRIVE_HOME_MS) enterState(DONE);
      break;

    case DONE:
      robot.moveMotor(1, 1, 0);
      robot.moveMotor(2, 1, 0);
      robot.digital(1, 0);
      if (!track && trackHeld >= 1000) enterState(WAIT_FOR_START);   // match over: ready for the next one
      break;
  }
}
