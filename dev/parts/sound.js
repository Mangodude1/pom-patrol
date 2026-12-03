// =====================================================================
// sound.js - synthesized sound effects for Pom Patrol: Jungle Defense
// =====================================================================
// Every sound in this file is made by code, not loaded from a file.
// It uses the Web Audio API, the browser's built-in sound engine.
//
// Three ideas you need to understand this file:
//
// 1. OSCILLATOR: a tiny generator that makes a repeating wave.
//    "sine" is smooth and round (good for thumps and soft blips),
//    "square" is buzzy and retro (good for chiptune notes),
//    "triangle" is between the two (soft, flute-like),
//    "sawtooth" is bright and rich (good for the cat "mrow").
//    Its frequency (in Hz) sets the pitch. Higher Hz = higher note.
//
// 2. GAIN ENVELOPE: a GainNode is a volume knob. An envelope moves the
//    knob over time so a sound starts quickly and fades out, like a
//    real object being struck. We do: ramp up to "peak" (attack),
//    then ramp down to almost silent by the end of the sound.
//    We ramp exponentially because the ear hears volume on a log scale.
//
// 3. FILTER: a BiquadFilterNode removes some frequencies from a sound.
//    "lowpass" keeps the low sounds and removes the high ones (dull, dark).
//    "highpass" does the opposite (thin, clicky). "bandpass" keeps only a
//    band around one frequency (nasal, telephone-like). Sweeping the filter
//    cutoff over time makes sounds "open up" or "close down".
//
// All sounds are scheduled on the AudioContext clock (ctx.currentTime),
// which is more precise than setTimeout. "start" means "seconds from now".
//
// Public API (see the bottom of the file):
//   Sfx.init()            create the audio engine (call on a click first)
//   Sfx.play('bark')      play one sound by name
//   Sfx.setMuted(true)    silence everything (true) or restore (false)
//   Sfx.setVolume(0.3)    master volume, 0 to 1
// =====================================================================


// ---------------------------------------------------------------------
// CONFIG - tunable numbers
// ---------------------------------------------------------------------
// Max plays per second for ONE sound name. Towers fire very often, and
// without this the same sound would stack hundreds of times and get loud.
// 1000 / 12 means "at least about 83 ms between two plays of the same sound".
const SFX_MIN_GAP_MS = 1000 / 12;

// The quietest a gain envelope can go. Exponential ramps cannot reach 0,
// so we use a tiny number that the ear cannot hear.
const SFX_SILENCE = 0.0001;


// ---------------------------------------------------------------------
// SFX OBJECT - the one thing the game talks to
// ---------------------------------------------------------------------
const Sfx = {
  // The AudioContext is the whole sound engine. It stays null until
  // init() runs, because browsers block audio until the player clicks.
  ctx: null,

  // The master GainNode is the main volume knob. Every sound connects
  // to it, so changing it changes everything at once.
  master: null,

  // Mute and volume state. These are read by init() and setMuted().
  muted: false,
  volume: 0.5,

  // Internal: when each sound last played, keyed by name (for throttling).
  _last: {},

  // Internal: a cached buffer of random noise. Noise is used for crashes,
  // breaths and "air" sounds. We make it once and reuse it.
  _noiseBuf: null,


  // -------------------------------------------------------------------
  // SECTION: SETUP
  // -------------------------------------------------------------------

  // Creates the AudioContext and the master volume knob.
  // Safe to call many times: after the first call it only wakes the
  // engine up again if the browser had paused it.
  // Call this from a click or key handler, because browsers only allow
  // audio to start after the player has interacted with the page.
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }

    // Older Safari only has the prefixed name webkitAudioContext.
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null; // No Web Audio support: the game runs silently.

    this.ctx = new AC();

    // A compressor sits between the master knob and the speakers. When
    // many sounds overlap (lots of pops at once) it stops the mix from
    // clipping into harsh distortion.
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.connect(this.ctx.destination);

    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(limiter);

    return this.ctx;
  },

  // Turns all sound on or off. Uses setTargetAtTime for a smooth fade,
  // so toggling mute does not cause a click.
  setMuted(bool) {
    this.muted = !!bool;
    this._applyVolume();
  },

  // Sets the master volume. Accepts 0 (silent) to 1 (full).
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    this._applyVolume();
  },

  // Internal: pushes the current mute and volume state to the master knob.
  _applyVolume() {
    if (!this.master) return;
    const target = this.muted ? 0 : this.volume;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
  },


  // -------------------------------------------------------------------
  // SECTION: PLAYING SOUNDS
  // -------------------------------------------------------------------

  // Plays one sound by name, e.g. Sfx.play('bark').
  // Does nothing if audio is not started, muted, too frequent, or unknown.
  play(name) {
    if (!this.ctx || this.muted) return;

    // If the browser paused the engine, wake it up.
    if (this.ctx.state === 'suspended') this.ctx.resume();

    // Throttle: skip this play if the same sound played too recently.
    // A sound that has never played has no entry, so it is never throttled.
    const now = performance.now();
    const last = this._last[name];
    if (last !== undefined && now - last < SFX_MIN_GAP_MS) return;

    // Look up the recipe for this name. hasOwnProperty stops names like
    // "toString" from accidentally matching built-in object properties.
    if (!Object.prototype.hasOwnProperty.call(this._recipes, name)) return;

    this._last[name] = now;

    // Run the recipe. "call(this)" makes "this" inside the recipe be Sfx.
    this._recipes[name].call(this);
  },


  // -------------------------------------------------------------------
  // SECTION: BUILDING BLOCKS
  // -------------------------------------------------------------------
  // These helpers make the sound recipes short and readable. Each one
  // creates a small audio graph:
  //    source (oscillator or noise) -> optional filter -> envelope -> master

  // Internal: gives the envelope its shape. "param" is a gain's volume
  // setting. We start silent, rise to "peak" over "attack" seconds, then
  // fall back to silence by the end of "dur" seconds.
  _envelope(param, t0, dur, peak, attack) {
    param.setValueAtTime(SFX_SILENCE, t0);
    param.exponentialRampToValueAtTime(peak, t0 + attack);
    param.exponentialRampToValueAtTime(SFX_SILENCE, t0 + dur);
  },

  // Internal: connects a source through an optional filter and an
  // envelope, then into the master volume. Returns the envelope node.
  // o.filter is { type, freq, endFreq (optional), Q (optional) }.
  _chain(source, o, t0, dur) {
    let node = source;

    if (o.filter) {
      const f = this.ctx.createBiquadFilter();
      f.type = o.filter.type;                    // "lowpass", "highpass", "bandpass"
      f.frequency.setValueAtTime(o.filter.freq, t0);
      if (o.filter.endFreq) {
        // Sweep the cutoff from freq to endFreq over the sound's length.
        f.frequency.exponentialRampToValueAtTime(o.filter.endFreq, t0 + dur);
      }
      f.Q.value = o.filter.Q || 1;               // Q: how sharp the filter edge is
      node.connect(f);
      node = f;
    }

    const env = this.ctx.createGain();
    this._envelope(env.gain, t0, dur, o.peak, o.attack || 0.005);
    node.connect(env);
    env.connect(this.master);
    return env;
  },

  // Internal: plays one oscillator note.
  // o = { type, freq, endFreq?, start?, dur, peak, attack?, filter? }
  //   freq      pitch in Hz at the start of the note
  //   endFreq   if given, the pitch glides to this value (a "slide")
  //   start     seconds to wait before playing (default 0)
  //   dur       how long the note lasts, in seconds
  //   peak      loudest volume, 0 to 1 (keep this under about 0.9)
  _tone(o) {
    const t0 = this.ctx.currentTime + (o.start || 0);

    const osc = this.ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.endFreq) {
      // Glide the pitch: "exponential" sounds natural for musical slides.
      osc.frequency.exponentialRampToValueAtTime(o.endFreq, t0 + o.dur);
    }

    osc.start(t0);
    osc.stop(t0 + o.dur + 0.05); // stop a hair after the envelope ends
    this._chain(osc, o, t0, o.dur);
  },

  // Internal: plays a burst of random noise. Noise sounds like wind,
  // breath, or a crack. Shaping it with a filter gives it a character.
  // o = { dur, peak, attack?, filter? }
  _noise(o) {
    const t0 = this.ctx.currentTime + (o.start || 0);

    const src = this.ctx.createBufferSource();
    src.buffer = this._getNoise();
    src.loop = true;                       // the buffer is 1 second, loop it if needed
    src.start(t0, Math.random() * 0.8);    // random offset so repeats differ
    src.stop(t0 + o.dur + 0.05);
    this._chain(src, o, t0, o.dur);
  },

  // Internal: returns the shared 1-second buffer of white noise, creating
  // it the first time. White noise = every frequency at equal strength.
  _getNoise() {
    if (!this._noiseBuf) {
      const len = this.ctx.sampleRate;     // number of samples in one second
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;   // random value between -1 and 1
      }
      this._noiseBuf = buf;
    }
    return this._noiseBuf;
  },

  // Internal: a random multiplier near 1.0 (about 0.94 to 1.06).
  // Used so repeated sounds do not sound identical.
  _jitter() {
    return 0.94 + Math.random() * 0.12;
  },


  // -------------------------------------------------------------------
  // SECTION: SOUND RECIPES
  // -------------------------------------------------------------------
  // Each recipe is a small list of tones and noise bursts. "start" values
  // place them in time. Each recipe runs with "this" set to Sfx.

  _recipes: {

    // Barker Pom: a punchy bark. A filtered noise burst is the "bite",
    // and a low square blip under it is the body of the sound.
    bark() {
      const p = this._jitter();
      this._noise({
        dur: 0.09, peak: 0.45, attack: 0.002,
        filter: { type: 'bandpass', freq: 1400 * p, Q: 1.2 },
      });
      this._tone({
        type: 'square', freq: 240 * p, endFreq: 150 * p,
        dur: 0.08, peak: 0.12, attack: 0.002,
      });
    },

    // Sniper: a sharp crack. Very short high-pitched noise, then a
    // quick falling sine that gives the crack a tail.
    snipe() {
      this._noise({
        dur: 0.03, peak: 0.7, attack: 0.001,
        filter: { type: 'highpass', freq: 2200, Q: 0.7 },
      });
      this._tone({
        type: 'sine', freq: 900, endFreq: 180,
        dur: 0.06, peak: 0.25, attack: 0.001,
      });
    },

    // Snow Pom frost: a soft, airy swell. A slow fade-in of band-passed
    // noise. The long attack is what makes it feel like a breath of cold.
    frost() {
      this._noise({
        dur: 0.7, peak: 0.25, attack: 0.18,
        filter: { type: 'bandpass', freq: 2800, endFreq: 4500, Q: 0.6 },
      });
    },

    // Alpha Pom ground pound: a low thump. A sine that drops fast,
    // plus a little dull noise for the "impact" on the ground.
    pound() {
      this._tone({
        type: 'sine', freq: 130, endFreq: 38,
        dur: 0.3, peak: 0.9, attack: 0.004,
      });
      this._noise({
        dur: 0.05, peak: 0.2, attack: 0.001,
        filter: { type: 'lowpass', freq: 400, Q: 0.5 },
      });
    },

    // Tiny click, used when a shot lands on a cat. Very short, so it
    // does not get annoying when there are many hits.
    hit() {
      this._noise({
        dur: 0.012, peak: 0.35, attack: 0.001,
        filter: { type: 'highpass', freq: 3000, Q: 0.5 },
      });
    },

    // Cat defeated: a quick rising blip (a "pop" with pitch going up).
    pop() {
      this._tone({
        type: 'triangle', freq: 420, endFreq: 1300,
        dur: 0.12, peak: 0.3, attack: 0.004,
      });
    },

    // Cat reached the den: a two-note descending "mrow". Two sawtooth
    // voices, each one with a lowpass filter that closes over time. The
    // closing filter makes the sawtooth sound like a voice, not a buzz.
    leak() {
      this._tone({
        type: 'sawtooth', freq: 560, endFreq: 470,
        dur: 0.16, peak: 0.25, attack: 0.01,
        filter: { type: 'lowpass', freq: 2200, endFreq: 700, Q: 2 },
      });
      this._tone({
        type: 'sawtooth', freq: 430, endFreq: 300, start: 0.17,
        dur: 0.26, peak: 0.25, attack: 0.01,
        filter: { type: 'lowpass', freq: 1800, endFreq: 400, Q: 2 },
      });
    },

    // Coin: two quick high square notes, like a small coin ping.
    coin() {
      this._tone({ type: 'square', freq: 988, dur: 0.07, peak: 0.1, attack: 0.002 });
      this._tone({ type: 'square', freq: 1319, start: 0.07, dur: 0.12, peak: 0.1, attack: 0.002 });
    },

    // Placing a tower: a wooden "thunk". A sine that drops in pitch,
    // with a short dull noise on top for the knock.
    place() {
      this._tone({
        type: 'sine', freq: 190, endFreq: 80,
        dur: 0.1, peak: 0.6, attack: 0.002,
      });
      this._noise({
        dur: 0.025, peak: 0.25, attack: 0.001,
        filter: { type: 'lowpass', freq: 900, Q: 0.8 },
      });
    },

    // Upgrade: three ascending notes (C5, E5, G5 - a major chord climb).
    upgrade() {
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((f, i) => {
        this._tone({ type: 'triangle', freq: f, start: i * 0.08, dur: 0.14, peak: 0.25, attack: 0.005 });
      });
    },

    // Selling: two quick falling notes, like coins going into a pocket.
    sell() {
      this._tone({ type: 'triangle', freq: 988, dur: 0.06, peak: 0.22, attack: 0.003 });
      this._tone({ type: 'triangle', freq: 659, start: 0.06, dur: 0.12, peak: 0.22, attack: 0.003 });
    },

    // Round start: three rising notes, the last one held a little longer.
    roundStart() {
      const notes = [392, 523.25, 659.25];
      notes.forEach((f, i) => {
        const last = i === notes.length - 1;
        this._tone({
          type: 'triangle', freq: f, start: i * 0.1,
          dur: last ? 0.3 : 0.14, peak: 0.25, attack: 0.005,
        });
      });
    },

    // Game over: slow falling notes (G4, E4, C4, G3). Spaced far apart
    // so each note has room to ring out.
    gameOver() {
      const notes = [392, 330, 262, 196];
      notes.forEach((f, i) => {
        this._tone({ type: 'triangle', freq: f, start: i * 0.45, dur: 0.5, peak: 0.3, attack: 0.02 });
      });
    },

    // Victory: a short major arpeggio (C5 E5 G5 C6) and a held final note.
    victory() {
      const arp = [523.25, 659.25, 783.99, 1046.5];
      arp.forEach((f, i) => {
        this._tone({ type: 'triangle', freq: f, start: i * 0.09, dur: 0.12, peak: 0.22, attack: 0.005 });
      });
      this._tone({ type: 'triangle', freq: 1046.5, start: 0.36, dur: 0.5, peak: 0.3, attack: 0.01 });
    },
  },
};


// ---------------------------------------------------------------------
// NOTES
// ---------------------------------------------------------------------
// - Nothing here makes sound until Sfx.init() has run after a click.
//   Calling play() earlier is harmless: it just does nothing.
// - Throttling is per sound name, so "bark" and "snipe" do not block
//   each other.
// - Pitch jitter is applied to "bark" only. Add it to other recipes
//   by multiplying their freq values with this._jitter().
