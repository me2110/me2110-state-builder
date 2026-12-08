// Full robot: four machines
// Made with the ME2110 Logic Sandbox State Builder.
// 4 state machines run side by side. Every pass through loop() reads
// the inputs once, then each machine checks the arrows out of its current state.
#include <me2110.h>

me2110 robot;

// ---------- Inputs: read once at the top of every loop() ----------
int track = 0;                        // track circuit: 1 = closed, 0 = open
unsigned long trackChanged = 0;       // millis() when track circuit last opened or closed
int button2 = 0;                      // switch 2: 1 = closed, 0 = open
unsigned long button2Changed = 0;     // millis() when switch 2 last opened or closed
int button4 = 0;                      // switch 4: 1 = closed, 0 = open
unsigned long button4Changed = 0;     // millis() when switch 4 last opened or closed
int button5 = 0;                      // switch 5: 1 = closed, 0 = open
unsigned long button5Changed = 0;     // millis() when switch 5 last opened or closed
int button6 = 0;                      // switch 6: 1 = closed, 0 = open
unsigned long button6Changed = 0;     // millis() when switch 6 last opened or closed
int ultrasonic = 0;                   // ultrasonic distance in cm (-1 means no echo), averaged over 5 readings

// ---------- Smoothing: moving average of the last 5 ultrasonic readings ----------
const int ULTRASONIC_AVG_N = 5;       // how many readings to average
int ultrasonicBuf[ULTRASONIC_AVG_N];  // the most recent readings
int ultrasonicCount = 0;              // readings stored so far, up to ULTRASONIC_AVG_N
int ultrasonicNext = 0;               // slot for the next reading
int ultrasonicFails = 0;              // failed reads in a row

// Store a new reading and return the average. Failed reads (-1) are skipped,
// and 5 failures in a row clear the average and return -1.
int smoothUltrasonic(int raw) {
  if (raw < 0) {
    ultrasonicFails = ultrasonicFails + 1;
    if (ultrasonicFails >= ULTRASONIC_AVG_N) ultrasonicCount = 0;
  } else {
    ultrasonicFails = 0;
    ultrasonicBuf[ultrasonicNext] = raw;
    ultrasonicNext = (ultrasonicNext + 1) % ULTRASONIC_AVG_N;
    if (ultrasonicCount < ULTRASONIC_AVG_N) ultrasonicCount = ultrasonicCount + 1;
  }
  if (ultrasonicCount == 0) return -1;
  long sum = 0;
  for (int i = 0; i < ultrasonicCount; i++) sum = sum + ultrasonicBuf[i];
  return sum / ultrasonicCount;
}

// ---------- Variables ----------
int pushes = 0;
bool liftFault = false;

// ---------- States: one list per machine ----------
enum MatchState { MATCH_IDLE, MATCH_RUNNING, MATCH_SHUTDOWN };
MatchState matchState = MATCH_IDLE;  // MATCH: current state
unsigned long matchSince = 0;     // MATCH: millis() when that state began

enum DriveState { DRIVE_PARKED, DRIVE_TO_WALL, DRIVE_CREEP, DRIVE_HOLD, DRIVE_BACK_UP, DRIVE_DONE };
DriveState driveState = DRIVE_PARKED;  // DRIVE: current state
unsigned long driveSince = 0;     // DRIVE: millis() when that state began

enum LiftState { LIFT_STOWED, LIFT_RAISING, LIFT_UP, LIFT_LOWERING, LIFT_FAULT };
LiftState liftState = LIFT_STOWED;  // LIFT: current state
unsigned long liftSince = 0;      // LIFT: millis() when that state began

enum PusherState { PUSHER_READY, PUSHER_PUSH, PUSHER_RETRACT, PUSHER_EMPTY };
PusherState pusherState = PUSHER_READY;  // PUSHER: current state
unsigned long pusherSince = 0;    // PUSHER: millis() when that state began

// ========== Machine: MATCH ==========
// Switch to a new state: restart its timer and run its one-time actions.
void enterMatch(MatchState next) {
  matchState = next;
  matchSince = millis();
  switch (next) {
    case MATCH_IDLE:
      Serial.println("MATCH -> IDLE");
      pushes = 0;
      liftFault = false;
      break;
    case MATCH_RUNNING:
      Serial.println("MATCH -> RUNNING");
      break;
    case MATCH_SHUTDOWN:
      Serial.println("MATCH -> SHUTDOWN");
      Serial.println("Time is almost up: every machine parks");
      break;
  }
}

// Check the arrows out of the current state. Runs on every loop().
void runMatch() {
  unsigned long timeInState = millis() - matchSince;  // ms in the current state
  // Arrows from ANY_STATE: checked first, on every loop(), whatever the current state
  // ANY_STATE -> IDLE: track open for 1000 ms
  if (track == 0 && millis() - trackChanged >= 1000 && matchState != MATCH_IDLE) {
    enterMatch(MATCH_IDLE);
    return;
  }
  switch (matchState) {
    case MATCH_IDLE:
      // IDLE -> RUNNING: track closed for 100 ms
      if (track == 1 && millis() - trackChanged >= 100) {
        enterMatch(MATCH_RUNNING);
      }
      break;
    case MATCH_RUNNING:
      // RUNNING -> SHUTDOWN: after 38 s
      if (timeInState >= 38000) {
        enterMatch(MATCH_SHUTDOWN);
      }
      break;
    case MATCH_SHUTDOWN:
      // no arrows out: the machine stays here
      break;
  }
}

// ========== Machine: DRIVE ==========
// Switch to a new state: restart its timer and run its one-time actions.
void enterDrive(DriveState next) {
  driveState = next;
  driveSince = millis();
  switch (next) {
    case DRIVE_PARKED:
      Serial.println("DRIVE -> PARKED");
      break;
    case DRIVE_TO_WALL:
      Serial.println("DRIVE -> TO_WALL");
      break;
    case DRIVE_CREEP:
      Serial.println("DRIVE -> CREEP");
      break;
    case DRIVE_HOLD:
      Serial.println("DRIVE -> HOLD");
      break;
    case DRIVE_BACK_UP:
      Serial.println("DRIVE -> BACK_UP");
      break;
    case DRIVE_DONE:
      Serial.println("DRIVE -> DONE");
      break;
  }
}

// Set this machine's outputs for the current state. Runs on every loop(),
// so competition mode can stop them the moment the track opens.
void outputsDrive() {
  switch (driveState) {
    case DRIVE_PARKED:
      robot.moveMotor(1, 1, 0);   // Motor 1 stopped
      break;
    case DRIVE_TO_WALL:
      robot.moveMotor(1, 1, 220); // Motor 1 forward, speed 220
      break;
    case DRIVE_CREEP:
      robot.moveMotor(1, 1, 110); // Motor 1 forward, speed 110
      break;
    case DRIVE_HOLD:
      robot.moveMotor(1, 1, 0);   // Motor 1 stopped
      break;
    case DRIVE_BACK_UP:
      robot.moveMotor(1, 2, 180); // Motor 1 reverse, speed 180
      break;
    case DRIVE_DONE:
      robot.moveMotor(1, 1, 0);   // Motor 1 stopped
      break;
  }
}

// Check the arrows out of the current state. Runs on every loop().
void runDrive() {
  unsigned long timeInState = millis() - driveSince;  // ms in the current state
  // Arrows from ANY_STATE: checked first, on every loop(), whatever the current state
  // ANY_STATE -> PARKED: MATCH is not in RUNNING
  if (matchState != MATCH_RUNNING && driveState != DRIVE_PARKED) {
    enterDrive(DRIVE_PARKED);
    return;
  }
  switch (driveState) {
    case DRIVE_PARKED:
      // PARKED -> TO_WALL: MATCH is in RUNNING
      if (matchState == MATCH_RUNNING) {
        enterDrive(DRIVE_TO_WALL);
      }
      break;
    case DRIVE_TO_WALL:
      // TO_WALL -> CREEP: ultrasonic < 30 cm
      if (ultrasonic >= 0 && ultrasonic < 30) {
        enterDrive(DRIVE_CREEP);
      }
      // TO_WALL -> HOLD: after 6 s
      else if (timeInState >= 6000) {
        enterDrive(DRIVE_HOLD);
      }
      break;
    case DRIVE_CREEP:
      // CREEP -> HOLD: switch 2 closed for 20 ms or after 3 s
      if ((button2 == 1 && millis() - button2Changed >= 20) || timeInState >= 3000) {
        enterDrive(DRIVE_HOLD);
      }
      break;
    case DRIVE_HOLD:
      // HOLD -> BACK_UP: pushes >= 3 or liftFault is true or after 15 s
      if (pushes >= 3 || liftFault == true || timeInState >= 15000) {
        enterDrive(DRIVE_BACK_UP);
      }
      break;
    case DRIVE_BACK_UP:
      // BACK_UP -> DONE: after 2 s
      if (timeInState >= 2000) {
        enterDrive(DRIVE_DONE);
      }
      break;
    case DRIVE_DONE:
      // no arrows out: the machine stays here
      break;
  }
}

// ========== Machine: LIFT ==========
// Switch to a new state: restart its timer and run its one-time actions.
void enterLift(LiftState next) {
  liftState = next;
  liftSince = millis();
  switch (next) {
    case LIFT_STOWED:
      Serial.println("LIFT -> STOWED");
      break;
    case LIFT_RAISING:
      Serial.println("LIFT -> RAISING");
      break;
    case LIFT_UP:
      Serial.println("LIFT -> UP");
      break;
    case LIFT_LOWERING:
      Serial.println("LIFT -> LOWERING");
      break;
    case LIFT_FAULT:
      Serial.println("LIFT -> FAULT");
      liftFault = true;
      Serial.println("LIFT: top switch not reached in 3 s");
      break;
  }
}

// Set this machine's outputs for the current state. Runs on every loop(),
// so competition mode can stop them the moment the track opens.
void outputsLift() {
  switch (liftState) {
    case LIFT_STOWED:
      robot.moveMotor(2, 1, 0);   // Motor 2 stopped
      break;
    case LIFT_RAISING:
      robot.moveMotor(2, 1, 160); // Motor 2 forward, speed 160
      break;
    case LIFT_UP:
      robot.moveMotor(2, 1, 0);   // Motor 2 stopped
      break;
    case LIFT_LOWERING:
      robot.moveMotor(2, 2, 140); // Motor 2 reverse, speed 140
      break;
    case LIFT_FAULT:
      robot.moveMotor(2, 1, 0);   // Motor 2 stopped
      break;
  }
}

// Check the arrows out of the current state. Runs on every loop().
void runLift() {
  unsigned long timeInState = millis() - liftSince;  // ms in the current state
  // Arrows from ANY_STATE: checked first, on every loop(), whatever the current state
  // ANY_STATE -> STOWED: MATCH is not in RUNNING
  if (matchState != MATCH_RUNNING && liftState != LIFT_STOWED) {
    enterLift(LIFT_STOWED);
    return;
  }
  switch (liftState) {
    case LIFT_STOWED:
      // STOWED -> RAISING: DRIVE is in HOLD
      if (driveState == DRIVE_HOLD) {
        enterLift(LIFT_RAISING);
      }
      break;
    case LIFT_RAISING:
      // RAISING -> UP: switch 4 closed for 20 ms
      if (button4 == 1 && millis() - button4Changed >= 20) {
        enterLift(LIFT_UP);
      }
      // RAISING -> FAULT: after 3 s
      else if (timeInState >= 3000) {
        enterLift(LIFT_FAULT);
      }
      break;
    case LIFT_UP:
      // UP -> LOWERING: DRIVE is in BACK_UP
      if (driveState == DRIVE_BACK_UP) {
        enterLift(LIFT_LOWERING);
      }
      break;
    case LIFT_LOWERING:
      // LOWERING -> STOWED: switch 5 closed for 20 ms or after 3 s
      if ((button5 == 1 && millis() - button5Changed >= 20) || timeInState >= 3000) {
        enterLift(LIFT_STOWED);
      }
      break;
    case LIFT_FAULT:
      // no arrows out: the machine stays here
      break;
  }
}

// ========== Machine: PUSHER ==========
// Switch to a new state: restart its timer and run its one-time actions.
void enterPusher(PusherState next) {
  pusherState = next;
  pusherSince = millis();
  switch (next) {
    case PUSHER_READY:
      Serial.println("PUSHER -> READY");
      break;
    case PUSHER_PUSH:
      Serial.println("PUSHER -> PUSH");
      pushes = pushes + 1;
      break;
    case PUSHER_RETRACT:
      Serial.println("PUSHER -> RETRACT");
      break;
    case PUSHER_EMPTY:
      Serial.println("PUSHER -> EMPTY");
      break;
  }
}

// Set this machine's outputs for the current state. Runs on every loop(),
// so competition mode can stop them the moment the track opens.
void outputsPusher() {
  switch (pusherState) {
    case PUSHER_READY:
      robot.digital(1, 0);        // DO1 off
      robot.digital(2, 0);        // DO2 off
      break;
    case PUSHER_PUSH:
      robot.digital(1, 1);        // DO1 on
      robot.digital(2, 0);        // DO2 off
      break;
    case PUSHER_RETRACT:
      robot.digital(1, 0);        // DO1 off
      robot.digital(2, 1);        // DO2 on
      break;
    case PUSHER_EMPTY:
      robot.digital(1, 0);        // DO1 off
      robot.digital(2, 0);        // DO2 off
      break;
  }
}

// Check the arrows out of the current state. Runs on every loop().
void runPusher() {
  unsigned long timeInState = millis() - pusherSince;  // ms in the current state
  // Arrows from ANY_STATE: checked first, on every loop(), whatever the current state
  // ANY_STATE -> READY: MATCH is not in RUNNING
  if (matchState != MATCH_RUNNING && pusherState != PUSHER_READY) {
    enterPusher(PUSHER_READY);
    return;
  }
  switch (pusherState) {
    case PUSHER_READY:
      // READY -> PUSH: LIFT is in UP and switch 6 closed for 50 ms
      if (liftState == LIFT_UP && button6 == 1 && millis() - button6Changed >= 50) {
        enterPusher(PUSHER_PUSH);
      }
      break;
    case PUSHER_PUSH:
      // PUSH -> RETRACT: after 0.3 s
      if (timeInState >= 300) {
        enterPusher(PUSHER_RETRACT);
      }
      break;
    case PUSHER_RETRACT:
      // RETRACT -> EMPTY: after 0.8 s and pushes >= 3
      if (timeInState >= 800 && pushes >= 3) {
        enterPusher(PUSHER_EMPTY);
      }
      // RETRACT -> PUSH: after 0.8 s and switch 6 closed
      else if (timeInState >= 800 && button6 == 1) {
        enterPusher(PUSHER_PUSH);
      }
      // RETRACT -> READY: after 0.8 s
      else if (timeInState >= 800) {
        enterPusher(PUSHER_READY);
      }
      break;
    case PUSHER_EMPTY:
      // no arrows out: the machine stays here
      break;
  }
}

void setup() {
  Serial.begin(9600);
  robot.debounceInputs(10);           // a switch must hold steady 10 ms to count
  robot.competitionMode(true);        // outputs run only while the track is closed
  enterMatch(MATCH_IDLE);             // MATCH starts in IDLE
  enterDrive(DRIVE_PARKED);           // DRIVE starts in PARKED
  enterLift(LIFT_STOWED);             // LIFT starts in STOWED
  enterPusher(PUSHER_READY);          // PUSHER starts in READY
}

void loop() {
  // 1. Read every input once
  int newTrack = robot.trackCircuit();
  if (newTrack != track) trackChanged = millis();
  track = newTrack;
  int newButton2 = robot.readButton(2);
  if (newButton2 != button2) button2Changed = millis();
  button2 = newButton2;
  int newButton4 = robot.readButton(4);
  if (newButton4 != button4) button4Changed = millis();
  button4 = newButton4;
  int newButton5 = robot.readButton(5);
  if (newButton5 != button5) button5Changed = millis();
  button5 = newButton5;
  int newButton6 = robot.readButton(6);
  if (newButton6 != button6) button6Changed = millis();
  button6 = newButton6;
  ultrasonic = smoothUltrasonic(robot.readUltrasonic());

  // 2. Each machine checks its arrows
  runMatch();
  runDrive();
  runLift();
  runPusher();

  // 3. Set the outputs for each machine's current state
  outputsDrive();
  outputsLift();
  outputsPusher();
}

/* ME2110 State Builder diagram. Paste this whole sketch into the Logic Sandbox to reopen it.
SB1:eyJ2IjoxLCJuYW1lIjoiRnVsbCByb2JvdDogZm91ciBtYWNoaW5lcyIsInNldHRpbmdzIjp7ImNvbXBNb2RlIjp0cnVl
LCJkZWJvdW5jZSI6MTAsInByaW50U3RhdGVzIjp0cnVlLCJkZWJvdW5jZU9uIjp0cnVlfSwidmFycyI6W3siaWQiOiJ2NTQi
LCJuYW1lIjoicHVzaGVzIiwidHlwZSI6ImludCIsImluaXQiOjB9LHsiaWQiOiJ2NTUiLCJuYW1lIjoibGlmdEZhdWx0Iiwi
dHlwZSI6ImJvb2wiLCJpbml0IjowfV0sIm1hY2hpbmVzIjpbeyJpZCI6Im01OSIsIm5hbWUiOiJNQVRDSCIsInN0YXRlcyI6
W3siaWQiOiJzNTYiLCJuYW1lIjoiSURMRSIsIngiOjQwLCJ5Ijo0MCwibm90ZSI6IiIsImFjdGlvbnMiOlt7ImsiOiJzZXQi
LCJ2IjoidjU0IiwiZnJvbSI6Im51bSIsInZhbCI6MH0seyJrIjoic2V0IiwidiI6InY1NSIsImZyb20iOiJudW0iLCJ2YWwi
OjB9XX0seyJpZCI6InM1NyIsIm5hbWUiOiJSVU5OSU5HIiwieCI6MzAwLCJ5Ijo0MCwibm90ZSI6IiIsImFjdGlvbnMiOltd
fSx7ImlkIjoiczU4IiwibmFtZSI6IlNIVVRET1dOIiwieCI6NTYwLCJ5Ijo0MCwibm90ZSI6IiIsImFjdGlvbnMiOlt7Imsi
OiJwcmludCIsInRleHQiOiJUaW1lIGlzIGFsbW9zdCB1cDogZXZlcnkgbWFjaGluZSBwYXJrcyIsInZhbCI6IiJ9XX1dLCJ0
cmFucyI6W3siaWQiOiJ0NjIiLCJmcm9tIjoiKiIsInRvIjoiczU2Iiwiam9pbiI6ImFuZCIsImNvbmRzIjpbeyJrIjoidHJh
Y2siLCJpcyI6Im9wZW4iLCJtcyI6MTAwMH1dfSx7ImlkIjoidDYwIiwiZnJvbSI6InM1NiIsInRvIjoiczU3Iiwiam9pbiI6
ImFuZCIsImNvbmRzIjpbeyJrIjoidHJhY2siLCJpcyI6ImNsb3NlZCIsIm1zIjoxMDB9XX0seyJpZCI6InQ2MSIsImZyb20i
OiJzNTciLCJ0byI6InM1OCIsImpvaW4iOiJhbmQiLCJjb25kcyI6W3siayI6InRpbWUiLCJzZWMiOjM4fV19XSwiaW5pdCI6
InM1NiIsImFueSI6eyJpZCI6IioiLCJuYW1lIjoiQU5ZX1NUQVRFIiwieCI6MzAwLCJ5IjoxOTAsImFjdGlvbnMiOltdfX0s
eyJpZCI6Im02OSIsIm5hbWUiOiJEUklWRSIsInN0YXRlcyI6W3siaWQiOiJzNjMiLCJuYW1lIjoiUEFSS0VEIiwieCI6NDAs
InkiOjQwLCJub3RlIjoiIiwiYWN0aW9ucyI6W119LHsiaWQiOiJzNjQiLCJuYW1lIjoiVE9fV0FMTCIsIngiOjI4MCwieSI6
NDAsIm5vdGUiOiIiLCJhY3Rpb25zIjpbeyJrIjoibW90b3IiLCJvIjoiTTEiLCJkaXIiOiJmd2QiLCJzcGQiOjIyMH1dfSx7
ImlkIjoiczY1IiwibmFtZSI6IkNSRUVQIiwieCI6NTIwLCJ5Ijo0MCwibm90ZSI6IiIsImFjdGlvbnMiOlt7ImsiOiJtb3Rv
ciIsIm8iOiJNMSIsImRpciI6ImZ3ZCIsInNwZCI6MTEwfV19LHsiaWQiOiJzNjYiLCJuYW1lIjoiSE9MRCIsIngiOjc2MCwi
eSI6NDAsIm5vdGUiOiIiLCJhY3Rpb25zIjpbXX0seyJpZCI6InM2NyIsIm5hbWUiOiJCQUNLX1VQIiwieCI6NTIwLCJ5Ijoy
MTAsIm5vdGUiOiIiLCJhY3Rpb25zIjpbeyJrIjoibW90b3IiLCJvIjoiTTEiLCJkaXIiOiJyZXYiLCJzcGQiOjE4MH1dfSx7
ImlkIjoiczY4IiwibmFtZSI6IkRPTkUiLCJ4Ijo3NjAsInkiOjIxMCwibm90ZSI6IiIsImFjdGlvbnMiOltdfV0sInRyYW5z
IjpbeyJpZCI6InQ3NiIsImZyb20iOiIqIiwidG8iOiJzNjMiLCJqb2luIjoiYW5kIiwiY29uZHMiOlt7ImsiOiJtYWNoaW5l
IiwibSI6Im01OSIsImlzIjoibm90aW4iLCJzdCI6InM1NyJ9XX0seyJpZCI6InQ3MCIsImZyb20iOiJzNjMiLCJ0byI6InM2
NCIsImpvaW4iOiJhbmQiLCJjb25kcyI6W3siayI6Im1hY2hpbmUiLCJtIjoibTU5IiwiaXMiOiJpbiIsInN0IjoiczU3In1d
fSx7ImlkIjoidDcxIiwiZnJvbSI6InM2NCIsInRvIjoiczY1Iiwiam9pbiI6ImFuZCIsImNvbmRzIjpbeyJrIjoic2Vuc29y
IiwicyI6InVzIiwib3AiOiI8IiwidmFsIjozMH1dfSx7ImlkIjoidDcyIiwiZnJvbSI6InM2NCIsInRvIjoiczY2Iiwiam9p
biI6ImFuZCIsImNvbmRzIjpbeyJrIjoidGltZSIsInNlYyI6Nn1dfSx7ImlkIjoidDczIiwiZnJvbSI6InM2NSIsInRvIjoi
czY2Iiwiam9pbiI6Im9yIiwiY29uZHMiOlt7ImsiOiJidXR0b24iLCJuIjoyLCJpcyI6ImNsb3NlZCIsIm1zIjoyMH0seyJr
IjoidGltZSIsInNlYyI6M31dfSx7ImlkIjoidDc0IiwiZnJvbSI6InM2NiIsInRvIjoiczY3Iiwiam9pbiI6Im9yIiwiY29u
ZHMiOlt7ImsiOiJ2YXIiLCJ2IjoidjU0Iiwib3AiOiI+PSIsInZhbCI6M30seyJrIjoidmFyIiwidiI6InY1NSIsIm9wIjoi
PT0iLCJ2YWwiOjF9LHsiayI6InRpbWUiLCJzZWMiOjE1fV19LHsiaWQiOiJ0NzUiLCJmcm9tIjoiczY3IiwidG8iOiJzNjgi
LCJqb2luIjoiYW5kIiwiY29uZHMiOlt7ImsiOiJ0aW1lIiwic2VjIjoyfV19XSwiaW5pdCI6InM2MyIsImFueSI6eyJpZCI6
IioiLCJuYW1lIjoiQU5ZX1NUQVRFIiwieCI6NDAsInkiOjIxMCwiYWN0aW9ucyI6W119fSx7ImlkIjoibTgyIiwibmFtZSI6
IkxJRlQiLCJzdGF0ZXMiOlt7ImlkIjoiczc3IiwibmFtZSI6IlNUT1dFRCIsIngiOjQwLCJ5Ijo0MCwibm90ZSI6IiIsImFj
dGlvbnMiOltdfSx7ImlkIjoiczc4IiwibmFtZSI6IlJBSVNJTkciLCJ4IjoyODAsInkiOjQwLCJub3RlIjoiIiwiYWN0aW9u
cyI6W3siayI6Im1vdG9yIiwibyI6Ik0yIiwiZGlyIjoiZndkIiwic3BkIjoxNjB9XX0seyJpZCI6InM3OSIsIm5hbWUiOiJV
UCIsIngiOjUyMCwieSI6NDAsIm5vdGUiOiIiLCJhY3Rpb25zIjpbXX0seyJpZCI6InM4MCIsIm5hbWUiOiJMT1dFUklORyIs
IngiOjUyMCwieSI6MjEwLCJub3RlIjoiIiwiYWN0aW9ucyI6W3siayI6Im1vdG9yIiwibyI6Ik0yIiwiZGlyIjoicmV2Iiwi
c3BkIjoxNDB9XX0seyJpZCI6InM4MSIsIm5hbWUiOiJGQVVMVCIsIngiOjI4MCwieSI6MjEwLCJub3RlIjoiIiwiYWN0aW9u
cyI6W3siayI6InNldCIsInYiOiJ2NTUiLCJmcm9tIjoibnVtIiwidmFsIjoxfSx7ImsiOiJwcmludCIsInRleHQiOiJMSUZU
OiB0b3Agc3dpdGNoIG5vdCByZWFjaGVkIGluIDMgcyIsInZhbCI6IiJ9XX1dLCJ0cmFucyI6W3siaWQiOiJ0ODgiLCJmcm9t
IjoiKiIsInRvIjoiczc3Iiwiam9pbiI6ImFuZCIsImNvbmRzIjpbeyJrIjoibWFjaGluZSIsIm0iOiJtNTkiLCJpcyI6Im5v
dGluIiwic3QiOiJzNTcifV19LHsiaWQiOiJ0ODMiLCJmcm9tIjoiczc3IiwidG8iOiJzNzgiLCJqb2luIjoiYW5kIiwiY29u
ZHMiOlt7ImsiOiJtYWNoaW5lIiwibSI6Im02OSIsImlzIjoiaW4iLCJzdCI6InM2NiJ9XX0seyJpZCI6InQ4NCIsImZyb20i
OiJzNzgiLCJ0byI6InM3OSIsImpvaW4iOiJhbmQiLCJjb25kcyI6W3siayI6ImJ1dHRvbiIsIm4iOjQsImlzIjoiY2xvc2Vk
IiwibXMiOjIwfV19LHsiaWQiOiJ0ODUiLCJmcm9tIjoiczc4IiwidG8iOiJzODEiLCJqb2luIjoiYW5kIiwiY29uZHMiOlt7
ImsiOiJ0aW1lIiwic2VjIjozfV19LHsiaWQiOiJ0ODYiLCJmcm9tIjoiczc5IiwidG8iOiJzODAiLCJqb2luIjoiYW5kIiwi
Y29uZHMiOlt7ImsiOiJtYWNoaW5lIiwibSI6Im02OSIsImlzIjoiaW4iLCJzdCI6InM2NyJ9XX0seyJpZCI6InQ4NyIsImZy
b20iOiJzODAiLCJ0byI6InM3NyIsImpvaW4iOiJvciIsImNvbmRzIjpbeyJrIjoiYnV0dG9uIiwibiI6NSwiaXMiOiJjbG9z
ZWQiLCJtcyI6MjB9LHsiayI6InRpbWUiLCJzZWMiOjN9XX1dLCJpbml0Ijoiczc3IiwiYW55Ijp7ImlkIjoiKiIsIm5hbWUi
OiJBTllfU1RBVEUiLCJ4Ijo0MCwieSI6MjEwLCJhY3Rpb25zIjpbXX19LHsiaWQiOiJtOTMiLCJuYW1lIjoiUFVTSEVSIiwi
c3RhdGVzIjpbeyJpZCI6InM4OSIsIm5hbWUiOiJSRUFEWSIsIngiOjQwLCJ5Ijo0MCwibm90ZSI6IiIsImFjdGlvbnMiOltd
fSx7ImlkIjoiczkwIiwibmFtZSI6IlBVU0giLCJ4IjoyODAsInkiOjQwLCJub3RlIjoiIiwiYWN0aW9ucyI6W3siayI6ImRv
dXQiLCJvIjoiRDEifSx7ImsiOiJjaGFuZ2UiLCJ2IjoidjU0IiwidmFsIjoxfV19LHsiaWQiOiJzOTEiLCJuYW1lIjoiUkVU
UkFDVCIsIngiOjUyMCwieSI6NDAsIm5vdGUiOiIiLCJhY3Rpb25zIjpbeyJrIjoiZG91dCIsIm8iOiJEMiJ9XX0seyJpZCI6
InM5MiIsIm5hbWUiOiJFTVBUWSIsIngiOjc2MCwieSI6NDAsIm5vdGUiOiIiLCJhY3Rpb25zIjpbXX1dLCJ0cmFucyI6W3si
aWQiOiJ0OTkiLCJmcm9tIjoiKiIsInRvIjoiczg5Iiwiam9pbiI6ImFuZCIsImNvbmRzIjpbeyJrIjoibWFjaGluZSIsIm0i
OiJtNTkiLCJpcyI6Im5vdGluIiwic3QiOiJzNTcifV19LHsiaWQiOiJ0OTQiLCJmcm9tIjoiczg5IiwidG8iOiJzOTAiLCJq
b2luIjoiYW5kIiwiY29uZHMiOlt7ImsiOiJtYWNoaW5lIiwibSI6Im04MiIsImlzIjoiaW4iLCJzdCI6InM3OSJ9LHsiayI6
ImJ1dHRvbiIsIm4iOjYsImlzIjoiY2xvc2VkIiwibXMiOjUwfV19LHsiaWQiOiJ0OTUiLCJmcm9tIjoiczkwIiwidG8iOiJz
OTEiLCJqb2luIjoiYW5kIiwiY29uZHMiOlt7ImsiOiJ0aW1lIiwic2VjIjowLjN9XX0seyJpZCI6InQ5NiIsImZyb20iOiJz
OTEiLCJ0byI6InM5MiIsImpvaW4iOiJhbmQiLCJjb25kcyI6W3siayI6InRpbWUiLCJzZWMiOjAuOH0seyJrIjoidmFyIiwi
diI6InY1NCIsIm9wIjoiPj0iLCJ2YWwiOjN9XX0seyJpZCI6InQ5NyIsImZyb20iOiJzOTEiLCJ0byI6InM5MCIsImpvaW4i
OiJhbmQiLCJjb25kcyI6W3siayI6InRpbWUiLCJzZWMiOjAuOH0seyJrIjoiYnV0dG9uIiwibiI6NiwiaXMiOiJjbG9zZWQi
fV19LHsiaWQiOiJ0OTgiLCJmcm9tIjoiczkxIiwidG8iOiJzODkiLCJqb2luIjoiYW5kIiwiY29uZHMiOlt7ImsiOiJ0aW1l
Iiwic2VjIjowLjh9XX1dLCJpbml0Ijoiczg5IiwiYW55Ijp7ImlkIjoiKiIsIm5hbWUiOiJBTllfU1RBVEUiLCJ4Ijo0MCwi
eSI6MjEwLCJhY3Rpb25zIjpbXX19XSwic2NyaXB0IjpbeyJyZWYiOiJtYXRjaCIsInQiOjAsImlucHV0IjoiVVMiLCJhY3Rp
b24iOiJzZXQiLCJ2YWx1ZSI6MTAwfSx7InJlZiI6Im1hdGNoIiwidCI6MCwiaW5wdXQiOiJCNiIsImFjdGlvbiI6Im9mZiJ9
LHsicmVmIjoibWF0Y2giLCJ0IjowLjUsImlucHV0IjoiVVMiLCJhY3Rpb24iOiJyYW1wIiwidmFsdWUiOjUsImR1ciI6NTAw
MH0seyJyZWYiOiJtYXRjaCIsInQiOjUsImlucHV0IjoiQjIiLCJhY3Rpb24iOiJwdWxzZSIsImR1ciI6MzAwfSx7InJlZiI6
InRyaWdnZXIiLCJ0cmlnZ2VyIjp7InNpZyI6Ik0yIiwiY29uZCI6ImZ3ZCJ9LCJkZWxheSI6MTIwMCwiaW5wdXQiOiJCNCIs
ImFjdGlvbiI6Im9uIn0seyJyZWYiOiJ0cmlnZ2VyIiwidHJpZ2dlciI6eyJzaWciOiJNMiIsImNvbmQiOiJyZXYifSwiZGVs
YXkiOjEwMCwiaW5wdXQiOiJCNCIsImFjdGlvbiI6Im9mZiJ9LHsicmVmIjoidHJpZ2dlciIsInRyaWdnZXIiOnsic2lnIjoi
TTIiLCJjb25kIjoicmV2In0sImRlbGF5Ijo5MDAsImlucHV0IjoiQjUiLCJhY3Rpb24iOiJvbiJ9LHsicmVmIjoidHJpZ2dl
ciIsInRyaWdnZXIiOnsic2lnIjoiTTIiLCJjb25kIjoiZndkIn0sImRlbGF5IjoxMDAsImlucHV0IjoiQjUiLCJhY3Rpb24i
OiJvZmYifSx7InJlZiI6Im1hdGNoIiwidCI6Ni41LCJpbnB1dCI6IkI2IiwiYWN0aW9uIjoib24ifV0sInNtb290aCI6eyJ1
cyI6NX19
*/
