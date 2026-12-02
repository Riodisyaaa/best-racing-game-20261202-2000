// race.js — the race itself: countdown start, lap counting, timing (total,
// current lap, best lap), live positions and the finish. Three laps, four
// cars, one winner.

import { Car, AI_DRIVERS, driveAi } from './car.js';

export const TOTAL_LAPS = 3;
export const COUNTDOWN_SECONDS = 3;

/** Format seconds as M:SS.mmm. */
export function formatTime(t) {
  if (t === null || t === undefined || !Number.isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

/** A whole race: the player, three AI rivals, the clock and the standings. */
export class Race {
  constructor(track, playerChoice) {
    this.track = track;
    this.playerChoice = playerChoice;
    this.state = 'title'; // title | countdown | racing | finished
    this.countdownT = 0;
    this.raceTime = 0;
    this.lapStartTime = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.lastLap = null;
    this.cars = [];
    this.message = '';
    this.messageT = 0;
    this.buildGrid(playerChoice);
  }

  buildGrid(playerChoice) {
    const track = this.track;
    const startS = 0;
    const grid = [
      { car: null, s: startS - 30, lateral: -42 },
      { car: null, s: startS - 30, lateral: 42 },
      { car: null, s: startS - 100, lateral: -42 },
      { car: null, s: startS - 100, lateral: 42 },
    ];
    // Player starts at the back of the four: the fight through the field is
    // the race. AI fill the front three slots.
    const player = new Car({
      name: 'You',
      color: playerChoice.color,
      dark: playerChoice.dark,
      topSpeed: playerChoice.topSpeed,
      accel: playerChoice.accel,
      grip: playerChoice.grip,
      isPlayer: true,
    });
    const rivals = AI_DRIVERS.map(
      (d) =>
        new Car({
          name: d.name,
          color: d.color,
          dark: d.dark,
          topSpeed: 625,
          accel: 450,
          grip: 1.0,
          skill: d.skill,
          lineOffset: d.lineOffset,
        }),
    );
    const all = [rivals[0], rivals[1], rivals[2], player];
    all.forEach((car, i) => {
      car.placeOnTrack(track, grid[i].s, grid[i].lateral);
      car.lap = 0;
      car.onLapCrossed = () => this.onCarLap(car);
      this.cars.push(car);
    });
    this.player = player;
  }

  get playerLap() {
    // Lap shown is 1-based while racing; the player starts lap 1.
    return Math.min(TOTAL_LAPS, this.player.lap + 1);
  }

  startCountdown() {
    this.state = 'countdown';
    this.countdownT = COUNTDOWN_SECONDS + 0.9; // a beat of "3" before it ticks
    this.raceTime = 0;
    this.lapStartTime = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.lastLap = null;
  }

  /** Countdown number on screen: 3, 2, 1, then GO. */
  countdownLabel() {
    if (this.countdownT > 2.9) return '3';
    if (this.countdownT > 1.9) return '2';
    if (this.countdownT > 0.9) return '1';
    if (this.countdownT > 0) return 'GO!';
    return '';
  }

  onCarLap(car) {
    if (car.isPlayer) {
      const lapTime = this.raceTime - this.lapStartTime;
      this.lapStartTime = this.raceTime;
      this.lastLap = lapTime;
      this.lapTimes.push(lapTime);
      if (this.bestLap === null || lapTime < this.bestLap) this.bestLap = lapTime;
      if (this.player.lap >= TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = this.raceTime;
        this.finishRace();
      } else {
        this.flash(`LAP ${this.playerLap}`);
      }
    } else if (!car.finished && car.lap >= TOTAL_LAPS) {
      car.finished = true;
      car.finishTime = this.raceTime;
    }
  }

  finishRace() {
    this.state = 'finished';
    this.message = '';
  }

  flash(text) {
    this.message = text;
    this.messageT = 1.6;
  }

  /** Live positions, best first, by total progress along the race. */
  standings() {
    return [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
  }

  playerPosition() {
    return this.standings().indexOf(this.player) + 1;
  }

  step(dt, playerDrive) {
    if (this.state === 'countdown') {
      this.countdownT -= dt;
      if (this.countdownT <= 0) {
        this.state = 'racing';
        this.flash('GO!');
      }
      return;
    }
    if (this.state !== 'racing') return;
    this.raceTime += dt;
    if (this.messageT > 0) this.messageT -= dt;
    const playerProgress = this.player.progress;
    for (const car of this.cars) {
      const drive = car.isPlayer ? playerDrive : driveAi(car, this.track, playerProgress, dt);
      // Finished cars cruise the line slowly; the race goes on for the rest.
      if (car.finished) car.step(this.track, dt, { throttle: 0.25, steer: 0 });
      else car.step(this.track, dt, drive);
    }
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        this.cars[i].collideWith(this.cars[j]);
      }
    }
    // Everyone home: end once the player has finished and the field settles.
    if (this.player.finished && this.cars.every((c) => c.finished)) {
      this.finishRace();
    }
  }

  /** Reset the same cars and choices for another race. */
  reset() {
    const choice = this.playerChoice;
    this.cars = [];
    this.state = 'title';
    this.countdownT = 0;
    this.raceTime = 0;
    this.lapStartTime = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.lastLap = null;
    this.message = '';
    this.messageT = 0;
    this.buildGrid(choice);
  }
}
