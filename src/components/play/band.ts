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

  constructor(private audio: AudioContext) {
    this.out = audio.createGain();
    this.out.gain.value = 0.8;
    this.squash = audio.createDynamicsCompressor();
    this.squash.threshold.value = -14;
    this.squash.ratio.value = 5;
    this.out.connect(this.squash).connect(audio.destination);
    this.hiss = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.3), audio.sampleRate);
    const data = this.hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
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
  own(mark: Mark, t: number) {
    this.stone(mark.midi, t, 0.55, mark.hold);
  }

  /** Lets what still sounds fade and takes the instruments down. */
  end() {
    this.out.gain.setTargetAtTime(0, this.audio.currentTime, 0.03);
    setTimeout(() => this.squash.disconnect(), 300);
  }
}
