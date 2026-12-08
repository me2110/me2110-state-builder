// ME2110 Logic Sandbox demo: the same robot with common bugs.
// Run a match, then run the stress tests, and use the findings and
// the timeline to locate each one.
#include <me2110.h>

me2110 robot(1);

enum State { WAIT_FOR_START, DRIVE_OUT, FIRE, WAIT_ARM, DRIVE_HOME, DONE };
State state = WAIT_FOR_START;

const unsigned long DRIVE_OUT_MS  = 3000;
const unsigned long FIRE_MS       = 500;
const unsigned long ARM_TIMEOUT   = 5000;
const unsigned long DRIVE_HOME_MS = 3000;

unsigned long stateStart = 0;
int armAtBoot = 0;

void setup() {
  Serial.begin(9600);
  robot.debounceInputs(10);
  robot.competitionMode(true);
  armAtBoot = robot.readButton(4);
}

void loop() {
  switch (state) {
    case WAIT_FOR_START:
      if (robot.trackCircuit()) {
        state = DRIVE_OUT;
        stateStart = millis();
      }
      break;

    case DRIVE_OUT:
      robot.moveMotor(1, 1, 200);
      if (millis() - stateStart >= DRIVE_OUT_MS) {
        state = FIRE;
      }
      break;

    case FIRE:
      robot.moveMotor(1, 1, 0);
      robot.digital(1, 1);
      if (millis() - stateStart >= FIRE_MS) {
        state = WAIT_ARM;
        stateStart = millis();
      }
      break;

    case WAIT_ARM:
      robot.digital(1, 0);
      robot.moveMotor(2, 1, 150);
      if (robot.readButton(4) != armAtBoot || millis() - stateStart >= ARM_TIMEOUT) {
        robot.moveMotor(2, 1, 0);
        state = DRIVE_HOME;
        stateStart = millis();
      }
      break;

    case DRIVE_HOME:
      robot.moveMotor(1, 2, 200);
      delay(DRIVE_HOME_MS);
      robot.moveMotor(1, 1, 0);
      state = DONE;
      break;

    case DONE:
      break;
  }
}
