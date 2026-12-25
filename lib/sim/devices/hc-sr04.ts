// An HC-SR04 ultrasonic distance sensor wired to two pins of the simulated Uno. The program
// pulses TRIG; the sensor answers with a pulse on ECHO as long as the sound took to come back.
//
// What the HC-SR04 data sheet says (the common "Ultrasonic Ranging Module HC-SR04" sheet;
// figures as quoted in Arduino's own Ping example and tutorials, read 2026-12-25, the sheet itself
// was not opened): a trigger pulse of at least 10 µs; range 2 cm to 4 m; the echo pulse is the
// time there and back, so distance in cm = microseconds / 58.
// shortcut: no 40 kHz burst and no 38 ms "nothing there" pulse: with nothing in range ECHO stays
// low and pulseIn() times out, which reads as 0, like a program on a real board treats it.
import type { UnoSimulator } from "../core";

const SOUND_M_PER_S = 343;
/** The sensor waits about this long after the trigger before ECHO goes high. */
const WAKE_US = 450;
const MIN_M = 0.02;
const MAX_M = 4;

/**
 * `distance` is asked at each trigger: metres to the nearest thing the sensor can see, or null
 * for nothing in range.
 */
export function attachUltrasonic(
  sim: UnoSimulator,
  trig: string,
  echo: string,
  distance: () => number | null,
): void {
  let busy = false;
  sim.setDigitalInput(echo, false);
  sim.onPinChange(trig, (high) => {
    // The measurement starts when the trigger pulse ends.
    if (high || busy) return;
    const d = distance();
    if (d === null || d > MAX_M) return;
    busy = true;
    const flight = ((2 * Math.max(d, MIN_M)) / SOUND_M_PER_S) * 1_000_000;
    sim.after(WAKE_US, () => sim.setDigitalInput(echo, true));
    sim.after(WAKE_US + flight, () => {
      sim.setDigitalInput(echo, false);
      busy = false;
    });
  });
}
