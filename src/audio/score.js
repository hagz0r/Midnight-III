'use strict';

const MidnightScore = (() => {
  // One arrangement per district. Chords contain a bass note and four
  // upper voices, in MIDI pitches. Phrases use [sixteenth, pitch, length].
  const tracks = [
    {
      title: localize('Второй сигнал', 'Second Signal'), bpm: 89, swing: 0.13, lead: 'reed',
      chords: [
        [38, 53, 57, 60, 64], [34, 53, 57, 60, 62],
        [29, 52, 55, 57, 60], [36, 52, 55, 57, 62],
      ],
      melody: [
        [[2, 69, 3], [6, 72, 2], [9, 76, 5], [15, 74, 3]],
        [[5, 69, 5], [12, 65, 3]],
        [[0, 67, 2], [3, 69, 3], [8, 72, 3], [12, 76, 2], [14, 79, 2]],
        [[2, 76, 4], [8, 74, 4], [14, 67, 1]],
      ],
      kick: [0, 6, 10], snare: [4, 12], bass: [0, 6, 8, 14], pulse: [2, 1, 4, 3],
    },
    {
      title: localize('За каналом', 'Across the Canal'), bpm: 78, swing: 0.32, lead: 'keys',
      chords: [
        [36, 52, 55, 59, 62], [33, 52, 55, 59, 60],
        [38, 53, 57, 60, 64], [31, 53, 57, 59, 62],
      ],
      melody: [
        [[0, 76, 4], [6, 79, 1], [8, 83, 4], [14, 81, 2]],
        [[3, 79, 2], [6, 76, 5], [13, 72, 3]],
        [[2, 74, 2], [5, 76, 1], [7, 77, 3], [11, 81, 2], [14, 76, 2]],
        [[0, 74, 2], [4, 71, 3], [9, 69, 2], [12, 67, 2]],
      ],
      kick: [0, 7, 10], snare: [4, 12], bass: [0, 7, 10, 13], pulse: [3, 4, 1, 2],
    },
    {
      title: localize('Порт Коулун', 'Kowloon Harbor'), bpm: 116, swing: 0.04, lead: 'saw',
      chords: [
        [39, 54, 58, 61, 65], [35, 54, 58, 61, 63],
        [30, 53, 56, 58, 61], [37, 53, 56, 58, 63],
      ],
      melody: [
        [[0, 75, 4], [7, 78, 2], [10, 82, 2], [14, 80, 2]],
        [[2, 78, 3], [6, 75, 2], [10, 70, 5]],
        [[3, 73, 2], [6, 78, 4], [12, 80, 1], [14, 82, 4]],
        [[6, 80, 2], [10, 75, 2], [12, 73, 3]],
      ],
      kick: [0, 4, 8, 12], snare: [4, 12], bass: [2, 5, 6, 10, 13, 14], pulse: [1, 3, 2, 4],
    },
    {
      title: localize('Семь на красное', 'Seven on Red'), bpm: 102, swing: 0.23, lead: 'reed',
      chords: [
        [37, 52, 56, 59, 63], [40, 51, 54, 56, 59],
        [33, 52, 56, 59, 61], [32, 51, 54, 60, 63],
      ],
      melody: [
        [[1, 68, 3], [7, 71, 1], [8, 73, 2], [12, 76, 3]],
        [[0, 75, 2], [4, 71, 2], [7, 68, 2], [14, 66, 3]],
        [[4, 68, 3], [8, 73, 1], [11, 76, 3], [15, 73, 1]],
        [[2, 72, 2], [6, 75, 3], [11, 68, 3]],
      ],
      kick: [0, 3, 7, 10, 14], snare: [4, 12], bass: [0, 3, 6, 9, 11, 15], pulse: [4, 2, 3, 1],
    },
    {
      title: localize('Следы на льду', 'Tracks on Ice'), bpm: 71, swing: 0.08, lead: 'glass',
      chords: [
        [33, 52, 55, 59, 60], [29, 52, 57, 60, 64],
        [38, 53, 57, 60, 64], [40, 52, 56, 59, 62],
      ],
      melody: [
        [[2, 76, 6], [12, 71, 3]],
        [[2, 72, 6], [10, 69, 4]],
        [[0, 65, 3], [6, 69, 3], [11, 74, 6]],
        [[4, 71, 4], [10, 68, 4]],
      ],
      kick: [0, 10], snare: [8], bass: [0, 10], pulse: [1, 2, 4, 2],
    },
    {
      title: localize('Шорох тростника', 'Rustling Reeds'), bpm: 84, swing: 0.16, lead: 'pluck',
      chords: [
        [40, 52, 55, 59, 64], [38, 52, 57, 59, 62],
        [36, 52, 55, 59, 64], [35, 54, 57, 59, 64],
      ],
      melody: [
        [[0, 71, 2], [4, 76, 2], [7, 79, 1], [8, 81, 1], [10, 79, 4]],
        [[4, 76, 3], [10, 74, 2], [13, 71, 3]],
        [[2, 67, 2], [5, 71, 1], [8, 76, 3], [13, 79, 2]],
        [[0, 78, 2], [3, 76, 4], [9, 71, 2]],
      ],
      kick: [0, 6, 8, 14], snare: [10], bass: [0, 8, 14], pulse: [2, 3, 4, 1],
    },
    {
      title: localize('Белый провод', 'White Wire'), bpm: 123, swing: 0.06, lead: 'keys',
      chords: [
        [31, 54, 57, 59, 62], [30, 52, 57, 61, 64],
        [35, 54, 57, 62, 66], [33, 52, 57, 59, 61],
      ],
      melody: [
        [[0, 74, 2], [3, 78, 2], [6, 81, 2], [10, 83, 4]],
        [[2, 81, 2], [5, 78, 3], [10, 76, 2], [14, 73, 2]],
        [[0, 74, 3], [4, 78, 2], [7, 81, 2], [12, 83, 1], [14, 86, 2]],
        [[0, 85, 3], [4, 81, 2], [7, 76, 2], [11, 73, 2], [14, 69, 2]],
      ],
      kick: [0, 4, 8, 11, 14], snare: [4, 12], bass: [0, 3, 6, 8, 11, 14], pulse: [3, 1, 2, 4],
    },
    {
      title: localize('Летний трамвай', 'Summer Streetcar'), bpm: 96, swing: 0.21, lead: 'pluck',
      chords: [
        [35, 51, 54, 59, 63], [36, 52, 55, 59, 64],
        [33, 52, 55, 60, 64], [35, 51, 54, 57, 63],
      ],
      melody: [
        [[0, 71, 2], [3, 72, 1], [5, 75, 2], [9, 78, 4]],
        [[0, 79, 2], [3, 76, 4], [8, 72, 2], [12, 71, 2]],
        [[2, 69, 1], [4, 72, 1], [6, 76, 3], [10, 79, 1], [13, 76, 2]],
        [[0, 75, 3], [6, 72, 1], [7, 71, 3], [13, 66, 2]],
      ],
      kick: [0, 6, 9, 12], snare: [4, 10, 14], bass: [0, 5, 8, 12], pulse: [1, 4, 2, 3],
    },
  ];

  function create(ac, output, bank) {
    // Band-limited wavetables. The browser chooses the appropriate mip
    // level for every note as the voices move through the arrangement.
    function wave(harmonics) {
      return ac.createPeriodicWave(new Float32Array(harmonics.length + 1), new Float32Array([0, ...harmonics]));
    }
    const waves = {
      bass: wave([1, 0.29, 0.21, 0.11, 0.058]),
      pad: wave([1, 0.26, 0.19, 0.04, 0.07, 0, 0.025]),
      keys: wave([1, 0.35, 0.1, 0.02, 0, 0.08]),
      reed: wave([1, 0.23, 0.32, 0.05, 0.08, 0.01, 0.025]),
      saw: wave([1, 0.52, 0.33, 0.25, 0.16, 0.12, 0.09, 0.05, 0.035]),
      glass: wave([1, 0, 0.03, 0.28, 0, 0, 0.11]),
      pluck: wave([1, 0.36, 0.52, 0.15, 0.24, 0.18, 0.1]),
    };
    function bus(destination, level, pan = 0) {
      const node = ac.createGain();
      node.gain.value = level;
      if (pan) {
        const stereo = ac.createStereoPanner();
        stereo.pan.value = pan;
        node.connect(stereo).connect(destination);
      } else node.connect(destination);
      return node;
    }
    function play(track) {
      const beat = 60 / track.bpm;
      const tick = beat / 4;
      const start = ac.currentTime + 0.028;
      const out = bus(output, 0);
      out.gain.setTargetAtTime(1, start, 0.09);
      const left = bus(out, 1, -0.56);
      const right = bus(out, 1, 0.56);
      const melody = bus(out, 1);
      const pulse = bus(melody, 0.1);
      for (const [beats, destination, level] of [[0.75, left, 0.29], [1.5, right, 0.16]]) {
        const delay = ac.createDelay(2);
        delay.delayTime.value = beats * beat;
        const cut = ac.createBiquadFilter();
        cut.frequency.value = 2300;
        melody.connect(delay).connect(cut).connect(bus(destination, level));
      }

      function note(tone, midi, at, duration, level, destination, detune = 0) {
        const source = ac.createOscillator();
        source.setPeriodicWave(waves[tone]);
        source.frequency.value = 440 * 2 ** ((midi - 69) / 12);
        source.detune.value = detune;
        const voice = bus(destination, 0);
        const envelope = voice.gain;
        const soft = tone === 'pad';
        const sustain = tone === 'bass' || soft || tone === 'reed' || tone === 'saw';
        const attack = soft ? 0.24 : tone === 'reed' ? 0.044 : 0.009;
        const release = soft ? 0.75 : tone === 'bass' ? 0.043 : 0.22;
        const end = at + duration + release;
        envelope.setValueAtTime(0, at);
        envelope.linearRampToValueAtTime(level, at + attack);
        envelope.exponentialRampToValueAtTime(level * (sustain ? 0.68 : 0.088), at + duration);
        envelope.exponentialRampToValueAtTime(0.00001, end);
        source.connect(voice);
        source.start(at);
        source.stop(end);
      }

      function drum(name, at, amplitude, pitch, destination = out) {
        const source = ac.createBufferSource();
        source.buffer = bank[name];
        source.playbackRate.value = pitch;
        source.connect(bus(destination, amplitude));
        source.start(at);
      }

      function arrange(step, at) {
        const bar = Math.floor(step / 16);
        const pos = step % 16;
        const phrase = bar % 4;
        const part = Math.floor(bar / 4);
        const chord = track.chords[phrase];
        const breakdown = part === 3 || part === 7;
        const full = part === 2 || part === 5 || part === 8;
        if (pos === 0) {
          for (let i = 1; i < chord.length; i++) {
            const pitch = chord[i] + (breakdown && i === 1 ? 12 : 0);
            note('pad', pitch, at, beat * 3.8, 0.058, left, -5);
            note('pad', pitch, at, beat * 3.8, 0.058, right, 5);
          }
        }
        if (track.bass.includes(pos) && (!breakdown || pos === 0)) {
          const octave = pos >= 12 || (pos === 6 && full);
          const length = breakdown ? 11 : full ? 1.65 : 2.85;
          note('bass', chord[0] + (octave ? 12 : 0), at, tick * length, 0.28, out);
        }
        if (!breakdown) {
          if (track.kick.includes(pos)) drum('kick', at, pos ? 0.46 : 0.55, 1);
          if (track.snare.includes(pos)) drum('snare', at, 0.34, 0.9 + track.swing, left);
          if (pos % 2 === 0) drum('hat', at, pos % 4 ? 0.11 : 0.064, pos === 14 ? 0.74 : 1.25, right);
          if (pos % 4 === 3) drum('hat', at, 0.078, 1.41, pulse);
          if (full && phrase === 3 && pos >= 13) drum('snare', at, 0.095 + 0.028 * (pos - 13), 1.15);
        }
        if (pos % 2 === 0) {
          const index = track.pulse[(pos / 2 + phrase) % 4];
          note('keys', chord[index] + 12, at, tick * 1.21, 0.12, pulse);
        }
        // Every other eight bars the lead hands the tune to a quieter
        // counter-melody, then returns an octave lower before the reprise.
        if (part === 1 || part === 4 || part === 7) {
          if (pos === 3 || pos === 10) note('glass', chord[pos === 3 ? 4 : 2] + 12, at, tick * 4, 0.11, melody);
        } else {
          for (const [when, pitch, length] of track.melody[phrase]) {
            if (when !== pos) continue;
            const key = pitch - (part === 6 ? 12 : 0);
            note(track.lead, key, at, tick * length, 0.145, melody);
            if (full) note('keys', key - 12, at, tick * length, 0.056, melody);
          }
        }
      }

      let step = 0;
      const length = 40 * 16;
      function chordAt(time) {
        // The scheduler runs ahead. Match live cues to the audible bar.
        const bar = Math.floor(Math.max(0, time - start) / (4 * beat));
        return track.chords[bar % track.chords.length];
      }
      function update(energy) {
        const now = ac.currentTime;
        pulse.gain.setTargetAtTime(0.082 + energy * 0.92, now, 0.28);
        // Schedule against the audio clock, independent of display refresh
        // rate. Skip missed beats after a stall instead of stacking them.
        while (step < length) {
          const at = start + (step + (step % 2) * track.swing) * tick;
          if (at > now + 0.48) break;
          if (at >= now) arrange(step, at);
          step++;
        }
        return now >= start + length * tick - 0.028;
      }
      function stop(immediate = false) {
        if (immediate) out.disconnect();
        else {
          out.gain.cancelScheduledValues(ac.currentTime);
          out.gain.setTargetAtTime(0, ac.currentTime, 0.13);
        }
      }
      // The first game frame can block on scene uploads. Queue the downbeat now.
      update(0);
      return { update, stop, chordAt };
    }
    return { play };
  }
  return { tracks, create };
})();
