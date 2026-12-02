// main.js — Ember Circuit bootstrap: builds the track, the race and the
// renderer, runs the frame loop, and wires input to the race states.
// URL scenes (?scene=title|countdown|race|finish) set up a fixed moment of
// the game for screenshots; they freeze the race clock so the frame is
// exactly the moment asked for.

import { Track } from './track.js';
import { Race, TOTAL_LAPS } from './race.js';
import { Car, CAR_CHOICES } from './car.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';

const canvas = document.getElementById('game');
const track = new Track();
const input = new Input(canvas);
const sound = new SoundEngine();
input.onFirstGesture = () => sound.ensure();

const game = {
  track,
  input,
  sound,
  carChoices: CAR_CHOICES,
  selectedCar: 0,
  race: new Race(track, CAR_CHOICES[0]),
  renderer: null,
  paused: false,
  scene: null,
  demoFreeze: false,
  lastBeep: '',
};
game.renderer = new Renderer(canvas, track);

/** Put the race into a fixed, screenshot-ready moment. */
function applyScene(scene) {
  game.scene = scene;
  const race = game.race;
  if (scene === 'title') {
    game.demoFreeze = false;
    game.renderer.snapCamera(race.player);
    return;
  }
  if (scene === 'countdown') {
    race.state = 'countdown';
    race.countdownT = 1.4; // holds on "2"
    game.demoFreeze = true;
    game.renderer.snapCamera(race.player);
    return;
  }
  if (scene === 'race' || scene === 'finish') {
    race.state = 'racing';
    race.raceTime = scene === 'race' ? 67.4 : 158.2;
    race.lapStartTime = scene === 'race' ? 52.1 : 148.6;
    race.lapTimes = scene === 'race' ? [34.9] : [34.9, 33.8];
    race.bestLap = scene === 'race' ? 34.9 : 33.8;
    race.lastLap = scene === 'race' ? 34.9 : 33.8;
    game.demoFreeze = true;
    // Place the field mid-race: the player chasing the leader through a
    // corner, a rival right beside them.
    const s = scene === 'race' ? track.length * 0.42 : track.length * 0.985;
    const lap = scene === 'race' ? 1 : 2;
    race.cars.forEach((car, i) => {
      const offsets = [
        { ds: 95, lat: -30 },
        { ds: 55, lat: 34 },
        { ds: -25, lat: -38 },
        { ds: -70, lat: 30 },
      ];
      const o = offsets[i];
      car.placeOnTrack(track, s + o.ds, o.lat);
      car.lap = lap;
      car.speed = i === 3 ? 560 : 500 + i * 18;
      car.angle = track.pointAt(s + o.ds).angle + (i === 2 ? 0.12 : 0);
      car.progress = lap * track.length + track.wrap(s + o.ds);
      car.passedHalf = true;
    });
    // A couple of skid marks and sparks where the player just drifted.
    const p = track.pointAt(s - 60);
    for (let i = 0; i < 14; i++) {
      game.renderer.skids.add(p.x - p.tx * i * 9, p.y - p.ty * i * 9, p.angle, 0.9);
    }
    game.renderer.particles.burst(p.x, p.y, '#ffb020', 8);
    game.renderer.snapCamera(race.player);
  }
}

const params = new URLSearchParams(window.location.search);
const scene = params.get('scene');
if (scene) applyScene(scene);

let lastT = performance.now();
let lastCountdownLabel = '';

function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;

  const race = game.race;

  // Global keys.
  if (input.wasPressed('m')) sound.toggleMute();
  if (input.wasPressed('p') && (race.state === 'racing' || race.state === 'countdown')) {
    game.paused = !game.paused;
  }

  if (!game.paused) {
    if (race.state === 'title') {
      if (input.wasPressed('1')) game.selectedCar = 0;
      if (input.wasPressed('2')) game.selectedCar = 1;
      if (input.wasPressed('3')) game.selectedCar = 2;
      if (input.wasPressed('Enter', ' ')) startRace();
      for (const r of game.renderer && game.carCardRects ? game.carCardRects : []) {
        if (input.clickedIn(r.x, r.y, r.w, r.h)) game.selectedCar = r.index;
      }
      if (game.startButtonRect && input.clickedIn(game.startButtonRect.x, game.startButtonRect.y, game.startButtonRect.w, game.startButtonRect.h)) {
        startRace();
      }
      // Rebuild the race when the chosen car changes, so the grid matches.
      if (race.playerChoice !== CAR_CHOICES[game.selectedCar]) {
        game.race = new Race(track, CAR_CHOICES[game.selectedCar]);
      }
    } else if (race.state === 'finished') {
      if (input.wasPressed('r') || input.clicked) {
        game.race = new Race(track, CAR_CHOICES[game.selectedCar]);
        game.race.startCountdown();
        sound.beep(false);
      }
    } else {
      if (input.wasPressed('r')) {
        game.race = new Race(track, CAR_CHOICES[game.selectedCar]);
        game.race.startCountdown();
      }
    }

    if (!game.demoFreeze) {
      race.step(dt, input.drive());
    }
    // Countdown beeps on each number change.
    if (race.state === 'countdown') {
      const label = race.countdownLabel();
      if (label !== lastCountdownLabel) {
        lastCountdownLabel = label;
        sound.beep(label === 'GO!');
      }
    }
    if (race.state === 'finished' && !game._fanfare) {
      game._fanfare = true;
      sound.fanfare();
    }
    if (race.state !== 'finished') game._fanfare = false;

    // Skid marks, sparks and sound follow the player.
    const player = race.player;
    if (race.state === 'racing' && !game.demoFreeze) {
      if (player.drifting) {
        game.renderer.skids.add(player.x, player.y, player.angle, 0.9);
        if (Math.random() < 0.5) {
          game.renderer.particles.burst(player.x, player.y, '#ffb020', 2);
        }
      } else if (player.offTrack && Math.abs(player.speed) > 150) {
        game.renderer.skids.add(player.x, player.y, player.angle, 0.4);
        if (Math.random() < 0.3) {
          game.renderer.particles.burst(player.x, player.y, '#9c7a4a', 2);
        }
      }
    }
    game.renderer.skids.step(dt);
    game.renderer.particles.step(dt);
    game.renderer.updateCamera(player, dt);
    const speed01 = Math.min(1, Math.abs(player.speed) / player.topSpeed);
    sound.update(speed01, player.skid, race.state === 'racing');
  }

  game.renderer.draw(game);
  input.endFrame();
  requestAnimationFrame(frame);
}

function startRace() {
  game.race = new Race(track, CAR_CHOICES[game.selectedCar]);
  game.race.startCountdown();
  game.renderer.snapCamera(game.race.player);
  lastCountdownLabel = '';
  sound.ensure();
}

requestAnimationFrame(frame);
