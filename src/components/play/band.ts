import type { Mark } from "@/lib/play/score";
import type { Song } from "@/lib/play/songs";

/*
 * The instruments. Every sound is made in the browser at the moment it is heard, so no recording is
 * loaded and none belongs to anyone.
 */

const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export class Band {
  private out: GainNode;
  private squash: DynamicsCompressorNode;
  private hiss: AudioBuffer;
  /** Bends the deep bass a little, so that a phone's speaker lets it be heard too. */
  private drive: WaveShaperNode;

  constructor(private audio: AudioContext) {
    this.out = audio.createGain();
    this.out.gain.value = 0.8;
    this.squash = audio.createDynamicsCompressor();
    this.squash.threshold.value = -14;
    this.squash.ratio.value = 5;
    // Loud moments are rounded off instead of cut, whatever plays at once.
    const half = audio.createGain();
    half.gain.value = 0.5;
    const soft = audio.createWaveShaper();
    soft.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = (i / 1024 - 1) * 2;
      const over = Math.abs(x) - 0.6;
      return over <= 0 ? x : Math.sign(x) * (0.6 + 0.38 * Math.tanh(over / 0.38));
    });
    this.out.connect(this.squash).connect(half).connect(soft).connect(audio.destination);
    this.hiss = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.3), audio.sampleRate);
    const data = this.hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.drive = audio.createWaveShaper();
    this.drive.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 3) * 0.55);
    this.drive.connect(this.out);
  }

  private tone(type: OscillatorType, freq: number, t: number, volume: number, length: number, to?: number) {
    const o = this.audio.createOscillator();
    const g = this.audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + length * 0.7);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + length + 0.02);
  }

  private noise(t: number, volume: number, length: number, freq: number, q = 0.8, type: BiquadFilterType = "bandpass") {
    const s = this.audio.createBufferSource();
    const f = this.audio.createBiquadFilter();
    const g = this.audio.createGain();
    s.buffer = this.hiss;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.05);
    s.stop(t + length);
  }

  /** A struck slab of stone: the note, two partials that do not quite fit, and the knock. */
  stone(midi: number, t: number, volume: number, hold: number) {
    const f = hertz(midi);
    const length = Math.max(0.45, Math.min(1.8, hold * 1.5));
    this.tone("sine", f, t, 0.42 * volume, length);
    this.tone("triangle", f, t, 0.16 * volume, length * 0.8);
    this.tone("sine", f * 2.76, t, 0.11 * volume, 0.22);
    this.tone("sine", f * 5.4, t, 0.05 * volume, 0.09);
    this.noise(t, 0.22 * volume, 0.035, 3200);
  }

  /** The melody of a song, on what it is written for. */
  lead(song: Song, midi: number, t: number, volume: number, hold: number) {
    this.stone(midi, t, song.voice ? volume * 0.6 : volume, hold);
    const f = hertz(midi);
    if (song.voice === "bell") {
      this.tone("sine", f * 2, t, 0.2 * volume, 1.1);
      this.tone("sine", f * 4.01, t, 0.08 * volume, 0.5);
      this.tone("triangle", f, t, 0.14 * volume, 0.9);
    }
    if (song.voice === "pluck") {
      this.filtered(f, t, 0.13 * volume, 0.32, 3600);
      this.filtered(f * 1.006, t, 0.13 * volume, 0.32, 3600);
    }
  }

  /** A bright tone that closes as it fades. */
  private filtered(freq: number, t: number, volume: number, length: number, open: number) {
    const o = this.audio.createOscillator();
    const f = this.audio.createBiquadFilter();
    const g = this.audio.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(freq, t);
    f.type = "lowpass";
    f.frequency.setValueAtTime(open, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(200, open / 8), t + length);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.006);
    g.gain.setValueAtTime(volume, t + length * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    o.connect(f).connect(g).connect(this.out);
    o.start(t);
    o.stop(t + length + 0.02);
  }

  /** The long bass of a drum machine. `to` is where it slides. */
  private deep(midi: number, t: number, length: number, to?: number) {
    const o = this.audio.createOscillator();
    const g = this.audio.createGain();
    o.frequency.setValueAtTime(hertz(midi) * 2.2, t);
    o.frequency.exponentialRampToValueAtTime(hertz(midi), t + 0.04);
    if (to) {
      o.frequency.setValueAtTime(hertz(midi), t + length * 0.35);
      o.frequency.exponentialRampToValueAtTime(hertz(to), t + length * 0.7);
    }
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.75, t + 0.006);
    g.gain.setValueAtTime(0.75, t + length * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    o.connect(g).connect(this.drive);
    o.start(t);
    o.stop(t + length + 0.02);
  }

  private snare(t: number) {
    this.noise(t, 0.55, 0.17, 2100, 0.6);
    this.noise(t + 0.01, 0.3, 0.12, 5200, 0.7);
    this.tone("triangle", 210, t, 0.26, 0.1, 150);
  }

  /** Two sixteenths of a written beat. `length` is how long a whole beat lasts. */
  private groove(song: Song, groove: NonNullable<Song["groove"]>, step: number, t: number, length: number) {
    const beat = step / 2;
    const bar = Math.floor(beat / 4);
    const chord = song.chords[bar];
    const [rest, back] = song.pause ?? [0, 0];
    const beatOn = beat >= song.drums && !(beat >= rest && beat < back);
    if (step % 8 === 0) for (const m of chord.tones) this.filtered(hertz(48 + (m % 12)), t, 0.035, length * 4, beatOn ? 700 : 1500);
    if (!beatOn) return;
    // The last note stands alone.
    if (beat >= song.beats - 4 && step % 8) return;
    for (const k of [0, 1]) {
      const at = (step % 8) * 2 + k;
      const when = t + (k * length) / 4;
      const sign = (bars: string[]) => bars[bar % bars.length][at];
      if (sign(groove.kick) === "x") this.kick(when, 0.95);
      if (sign(groove.snare) === "x") this.snare(when);
      const hat = sign(groove.hat);
      if (hat === "x") this.hat(when, at % 4 ? 1.5 : 2.1);
      if (hat === "o") this.noise(when, 0.2, 0.16, 8500, 0.7, "highpass");
      if (hat === "r") for (let i = 0; i < 3; i++) this.hat(when + (i * length) / 12, 1.1 + i * 0.4);
      const bass = sign(groove.bass);
      if (bass === ".") continue;
      const line = groove.bass[bar % groove.bass.length];
      const next = line.slice(at + 1).search(/[^.]/);
      const lasts = (((next < 0 ? 16 - at : next + 1) * length) / 4) * 0.96;
      const low = 29 + ((chord.root + 7) % 12);
      if (bass === "/") this.deep(low, when, lasts, low + 12);
      else this.deep(low + (bass === "5" ? 7 : bass === "8" ? 12 : 0), when, lasts);
    }
  }

  tick(t: number, first: boolean) {
    this.tone("sine", first ? 1320 : 880, t, 0.3, 0.09);
    this.noise(t, 0.2, 0.03, 4000);
  }

  miss(t: number) {
    this.noise(t, 0.1, 0.06, 400);
  }

  private kick(t: number, volume = 1) {
    this.tone("sine", 150, t, 0.8 * volume, 0.24, 44);
  }

  private clap(t: number) {
    this.noise(t, 0.3, 0.13, 1500, 0.9);
    this.noise(t + 0.012, 0.2, 0.1, 1900);
  }

  private hat(t: number, volume = 1) {
    this.noise(t, 0.1 * volume, 0.045, 8000, 0.7, "highpass");
  }

  private bass(midi: number, t: number, length: number) {
    this.tone("triangle", hertz(midi), t, 0.42, length);
    this.tone("sine", hertz(midi), t, 0.22, length);
  }

  /** The accompaniment of half a beat. `step` counts them from the start, `length` is how long a whole beat lasts here. */
  accompany(song: Song, step: number, t: number, length: number) {
    if (song.groove) return this.groove(song, song.groove, step, t, length);
    const beat = (step * song.grid) / 2;
    const n = step / 2;
    const chord = song.chords[Math.floor(beat / song.per + 1e-6)];
    const inBar = beat % song.per;
    const drums = beat >= song.drums;
    if (step % 2) {
      if (drums) this.hat(t);
      return;
    }
    const low = 32 + ((chord.root + 8) % 12);
    const downbeat = inBar < 1e-6;
    if (song.walking) this.bass(low + (n % 2 ? 7 : 0), t, length * 0.8);
    else if (downbeat || (song.per >= 4 && Math.abs(inBar - song.per / 2) < 1e-6)) this.bass(low + (downbeat ? 0 : 7), t, length * 1.6);
    else for (const m of chord.tones) this.tone("triangle", hertz(60 + (m % 12)), t, 0.055, length * 0.7);
    if (!drums) return;
    if (song.per === 1.5) {
      if (downbeat) this.kick(t, 0.8);
      else this.hat(t, 1.3);
    } else if (n % 2) this.clap(t);
    else this.kick(t);
  }

  /** A note the player does not have to hit. */
  own(song: Song, mark: Mark, t: number) {
    this.lead(song, mark.midi, t, 0.55, mark.hold);
  }

  /** Lets what still sounds fade and takes the instruments down. */
  end() {
    this.out.gain.setTargetAtTime(0, this.audio.currentTime, 0.03);
    setTimeout(() => this.squash.disconnect(), 300);
  }
}
