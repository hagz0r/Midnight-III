'use strict';

function createAudio(state) {
  const { trip, session, taxi, bonus, trafficState, weather, camera, art } = state;
  const { min, max, abs, exp } = Math;
  const { clamp, lerp, smooth, mod } = GameMath;
  const deck = $('song');
  const selection = $('station');
  const library = [
    { title: 'Bernard Herrmann — Main Title' },
    { title: 'berlioz, Ted Jasper — deep in it' },
    { title: 'MF DOOM, Pebbles The Invisible Girl — Doomsday' },
    { title: 'Aphex Twin — Xtal' },
    { title: 'Jonny Greenwood — House of Woodcock' },
    { title: 'Big Brother & The Holding Company, Janis Joplin — Summertime' },
    { title: 'Aphex Twin — Pulsewidth' },
    { title: 'The Game, 50 Cent — Hate It Or Love It' },
    { title: 'A$AP Rocky — Tailor Swif' },
    { title: 'Funkadelic — Maggot Brain' },
    { title: 'Radiohead — Everything In Its Right Place' },
    { title: 'Aphex Twin — Flim' },
    { title: 'Sachiko Kanenobu — 青い魚' },
    { title: 'Yuriy Loza — Плот' },
    { title: '高橋 洋子 — The Cruel Angel’s Thesis (Director’s Edit)' },
    { title: 'SEATBELTS — Rush' },
    { title: 'Кино — Спокойная ночь' },
    { title: "Ozoda — Ko'k jiguli" },
    { title: 'Bu Qala — Samarqand Osh' },
    { title: 'fakemink — Blow Me' },
    { title: 'Dean Blunt, TYSON — Rinsed' },
  ];
  const lists = [
    [0, 1, 2, 5],
    [19, 20, 4],
    [3, 6, 1],
    [8, 7, 2],
    [16, 13, 10, 9, 11],
    [12, 11, 3],
    [14, 15],
    [17, 18],
  ];
  const visits = Array(lists.length).fill(0);
  let lastArea = state.career?.region ?? weather.region;
  let songIndex = lists[lastArea][0];
  let playing = true;
  let muted = false;
  let speechUntil = 0;
  let ac, mix, fxBus, driveFilter, ambientBus, bank, ambience;
  const loops = {};

  const settingKey = 'midnight.audio.v1';
  const levels = ['sfx', 'music', 'roadSound'];
  const switches = ['voices', 'dj', 'hails'];
  const voiceLanguage = english ? /^en([-_]|$)/i : /^ru([-_]|$)/i;
  try {
    const saved = JSON.parse(localStorage.getItem(settingKey)) || {};
    muted = saved.muted === true;
    playing = saved.playing !== false;
    for (const id of levels) {
      if (Number.isFinite(saved[id])) $(id).value = clamp(saved[id], 0, 100);
    }
    for (const id of switches) {
      if (typeof saved[id] === 'boolean') $(id).checked = saved[id];
    }
  } catch {
    // The local file can also run with browser storage disabled.
  }
  function saveSettings() {
    const settings = { muted, playing };
    for (const id of levels) settings[id] = +$(id).value;
    for (const id of switches) settings[id] = $(id).checked;
    try {
      localStorage.setItem(settingKey, JSON.stringify(settings));
    } catch {}
  }
  for (const id of [...levels, ...switches]) $(id).addEventListener('change', saveSettings);

  function silenceVoice() {
    speechUntil = 0;
    try {
      window.speechSynthesis?.cancel();
    } catch {}
  }
  function narrate(text, speaker = 0) {
    if (!text || muted || !$('voices').checked || +$('sfx').value === 0) return false;
    try {
      const voices = window.speechSynthesis?.getVoices().filter((v) => v.localService && voiceLanguage.test(v.lang));
      if (!voices?.length) return false;
      silenceVoice();
      const line = new SpeechSynthesisUtterance(text);
      line.voice = voices[speaker % voices.length];
      line.lang = line.voice.lang;
      line.pitch = [1.01, 0.9, 0.81, 1.07, 0.95, 1.13, 0.87, 0.99][speaker % 8];
      line.rate = [0.96, 1.02, 0.92, 0.99][speaker % 4];
      line.volume = 0.64 * ($('sfx').value / 100);
      window.speechSynthesis.speak(line);
      return true;
    } catch {
      return false;
    }
  }
  function words(text, seconds = 4, voice = true) {
    if (!text) return;
    trip.subtitle = text;
    trip.subtitleTime = session.time + seconds;
    if (!voice || !session.running || session.paused) return;
    const speaker = trip.riding && trip.guest >= 0 ? trip.guest : trip.rides;
    if (narrate(text, speaker)) speechUntil = session.time + min(seconds, text.length * 0.071 + 0.8);
  }
  function gain(value, destination) {
    const node = ac.createGain();
    node.gain.value = value;
    node.connect(destination);
    return node;
  }
  function startAudio() {
    if (ac) {
      ac.resume();
      audioLevels();
      playSong();
      return;
    }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (Context) {
      try {
        ac = new Context();
      } catch {
        session.hint(localize('Устройство звука недоступно', 'Audio device unavailable'));
      }
    }
    if (ac) {
      const limit = ac.createDynamicsCompressor();
      limit.threshold.value = -15;
      limit.knee.value = 12;
      limit.ratio.value = 6;
      limit.attack.value = 0.001;
      limit.release.value = 0.21;
      // Several impacts can land inside the compressor's attack window. Leave
      // 6 dB at the shaper input and round just the peaks above 0.65.
      const peaks = ac.createWaveShaper();
      peaks.curve = Float32Array.from({ length: 1025 }, (_, i) => {
        const x = i / 256 - 2;
        const excess = abs(x) - 0.65;
        return excess <= 0 ? x : Math.sign(x) * (0.65 + 0.25 * Math.tanh(excess / 0.25));
      });
      peaks.connect(ac.destination);
      limit.connect(gain(0.5, peaks));
      mix = gain(muted ? 0 : 0.88, limit);
      fxBus = gain($('sfx').value / 100, mix);
      driveFilter = ac.createBiquadFilter();
      driveFilter.frequency.value = ac.sampleRate / 2;
      driveFilter.Q.value = -2;
      driveFilter.connect(fxBus);
      ambientBus = gain(0, mix);
      bank = createSampleBank(ac);
      ambience = createAmbience(ac, state, ambientBus, gain, bed, playFX);
      ac.resume();
    }
    audioLevels();
    playSong();
  }
  function playFX(k, level = 1, rate = 1, delay = 0, seconds = 0.47, pan = 0, hz = 14000, output = fxBus) {
    if (!ac || muted || (session.paused && output !== ambientBus) || !bank[k]) return;
    const source = ac.createBufferSource();
    const out = gain(0, output);
    const at = ac.currentTime + delay;
    source.buffer = bank[k];
    source.playbackRate.value = rate;
    const cut = ac.createBiquadFilter();
    cut.frequency.value = hz;
    cut.Q.value = 0.59;
    source.connect(cut);
    if (pan) {
      const position = ac.createStereoPanner();
      position.pan.value = clamp(pan, -1, 1);
      cut.connect(position).connect(out);
    } else cut.connect(out);
    const duration = min(seconds, source.buffer.duration / rate);
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(level, at + 0.004);
    out.gain.setValueAtTime(level, at + duration * 0.65);
    out.gain.exponentialRampToValueAtTime(0.00001, at + duration);
    source.start(at);
    source.stop(at + duration);
  }
  function bed(key, volume, pitch, hz, output = driveFilter, id = key, mode = 'lowpass') {
    const now = ac.currentTime;
    let loop = loops[id];
    if (!loop) {
      const source = ac.createBufferSource();
      const cut = ac.createBiquadFilter();
      const bus = gain(0, output);
      source.buffer = bank[key];
      source.loop = true;
      source.playbackRate.value = pitch;
      cut.type = mode;
      cut.Q.value = mode === 'bandpass' ? 0.96 : 0.61;
      source.connect(cut).connect(bus);
      source.start(now);
      loop = loops[id] = { source, cut, bus };
    }
    loop.bus.gain.setTargetAtTime(volume, now, 0.039);
    loop.source.playbackRate.setTargetAtTime(pitch, now, 0.04);
    loop.cut.frequency.setTargetAtTime(hz, now, 0.094);
  }

  let offered = null;
  let passenger = false;
  function chimes(notes, level, output) {
    notes.forEach((note, i) => playFX('chime', level, 2 ** (note / 12), 0.105 * i, 0.65, 0, 3600, output));
  }
  let phasing = false;
  let diveAt = -Infinity;
  let nextShift = 0;
  let nextPass = 0;
  function shiftFrequency() {
    const now = ac.currentTime;
    phasing = Boolean(session.phantom);
    const cutoff = driveFilter.frequency;
    cutoff.cancelScheduledValues(now);
    if (phasing) {
      diveAt = now;
      cutoff.setTargetAtTime(175, now, 0.016);
      cutoff.setTargetAtTime(730, now + 0.21, 0.3);
    } else cutoff.setTargetAtTime(ac.sampleRate / 2, now, 0.035);
    if (now < nextShift) return;
    nextShift = now + 0.14;
    if (phasing) playFX('dive', 0.23, 1, 0, 0.48, -0.18, 4300);
    else playFX('relay', 0.21, 1.49, 0, 0.22, 0.26, 5200);
  }
  function phasePass(chain = 1) {
    const now = ac.currentTime;
    if (now < nextPass || muted || +$('sfx').value === 0) return;
    nextPass = now + 0.09;
    playFX('relay', 0.2, 1.4, 0, 0.18, chain % 2 ? -0.54 : 0.54, 5100);
  }
  function cues(preview = false) {
    const bus = preview ? ambientBus : fxBus;
    if (!preview) {
      if (phasing !== Boolean(session.phantom)) shiftFrequency();
      const offer = !trip.riding && !trip.boarding && !trip.leaving && trip.target;
      if (offer && offered !== offer) {
        playFX('relay', 0.32, 1, 0, 0.33, -0.22, 3700);
        chimes([-5, 2], 0.16, bus);
      }
      if (!passenger && trip.riding) chimes([2, -5], 0.12, bus);
      offered = offer;
      passenger = trip.riding;
    }
    for (const event of session.events) {
      if (!preview && event.type === 'phasePass') phasePass(event.chain);
      if (event.type === 'rewind') {
        const speed = clamp(5 / (session.tapeSeconds || 5), 1, 2.1);
        playFX('relay', 0.34, 1.23, 0, 0.24, -0.3, 3800, bus);
        playFX('rewind', 0.22, speed, 0.03, 1.28, 0, 4900, bus);
      }
      if (event.type === 'choice') playFX('relay', 0.37, event.choice ? 0.83 : 1.22, 0, 0.34, -0.28, 3800, bus);
      if (event.type === 'fare') chimes([2, 6, 9], 0.19, bus);
      if (event.type === 'victory') chimes([-5, 2, 6, 9, 14], 0.21, bus);
      if (event.type === 'drift') chimes([2, 9], 0.096, bus);
      if (event.type === 'landing' && event.clean) chimes([2, 6], 0.11, bus);
    }
  }
  function impactGain() {
    return 1 - 0.69 * smooth((camera.impact - 0.26) / 0.74);
  }
  let prevPedal = 0;
  let prevBoost = 0;
  let exhaustAt = -1;
  let motorLoad = 0;
  const stroke = taxi.wheels.map((wheel) => wheel.compression);
  let nextBump = 0;
  let sirenPan;
  function suspension(texture) {
    let impact = 0;
    let side = 0;
    for (const [i, wheel] of taxi.wheels.entries()) {
      const travel = (wheel.compression - stroke[i]) * taxi.handling.springTravel;
      stroke[i] = wheel.compression;
      if (travel > impact) {
        side = Math.sign(wheel.x);
        impact = travel;
      }
    }
    if (session.rewinding || taxi.airHeight || !texture || ac.currentTime < nextBump) return;
    const force = smooth((impact - 0.034) / 0.095) * smooth(abs(taxi.speed) / 5);
    if (force < 0.05) return;
    nextBump = ac.currentTime + 0.07;
    playFX('damper', force * texture * 0.28, 1.21 - 0.36 * force, 0, 0.31, side * 0.32, 1250, driveFilter);
  }

  function patrolSound(cabin) {
    const level = clamp(session.siren || 0);
    if (!level && !sirenPan) return;
    if (!sirenPan) {
      sirenPan = ac.createStereoPanner();
      sirenPan.connect(fxBus);
    }
    let pitch = 1;
    const car = state.patrol?.car;
    if (car) {
      const bearing = Math.atan2(car.x - taxi.x, car.z - taxi.z);
      const pan = 0.76 * Math.sin(bearing - camera.camYaw - camera.view);
      sirenPan.pan.setTargetAtTime(pan, ac.currentTime, 0.08);
      const closing = taxi.speed * Math.cos(bearing - taxi.heading) - car.speed * Math.cos(bearing - car.heading);
      pitch += clamp(closing / 343, -0.13, 0.13);
    }
    const cutoff = (cabin ? 640 : 900) + 1250 * level;
    bed('siren', 0.11 * level, pitch, cutoff, sirenPan);
  }

  function sound(dt, gas, slide, nos) {
    musicLevel();
    if (!ac || session.paused) return;
    const motion = clamp(abs(taxi.speed) / 31);
    const pitch = taxi.engineRPM / 2400;
    const rev = smooth((taxi.engineRPM - 840) / 6100);
    const texture = $('roadSound').value / 100;
    const quiet = impactGain() * ($('sfx').value / 100);
    const clutch = 1 - 0.76 * smooth(taxi.shiftDelay / 0.095);
    motorLoad = lerp(motorLoad, gas * clutch, 1 - exp(-dt * 22));
    ambience(dt, texture * quiet);
    cues();
    suspension(texture);
    fxBus.gain.setTargetAtTime(quiet * (1 - 0.21 * bonus.flowFX) * (1 - weather.ice * 0.21), ac.currentTime, 0.079);
    if (prevPedal > 0.25 && gas <= 0.25 && rev > 0.47 && session.time > exhaustAt && !session.rewinding) {
      exhaustAt = session.time + 0.72;
      playFX('boom', 0.21 * rev, 1.8, 0.023, 0.23, -0.23, 1280);
    }
    if (prevBoost > 0.77 && nos <= 0.77) playFX('drive', 0.22, 1.24, 0, 0.33, 0.21, 2600);
    prevPedal = gas;
    prevBoost = nos;
    const cabin = camera.mode === 3;
    const exhaust = 0.137 + 0.13 * motorLoad + 0.052 * rev;
    bed('engine', cabin ? exhaust * 0.78 : exhaust, pitch, 430 + 1050 * motorLoad + 720 * rev);
    const intake = 0.025 + motorLoad * (0.084 + 0.18 * rev);
    bed('intake', cabin ? intake * 1.18 : intake, pitch, 330 + 1420 * motorLoad + 1650 * rev);
    const contact = taxi.airHeight || !taxi.contacts ? 0 : 1;
    const roll = contact * motion * (0.26 + 0.18 * weather.wetRoad) + 0.16 * trafficState.rumble;
    bed('drive', roll * texture, 0.61 + 0.95 * motion, 730 + 1740 * motion);
    bed('drive', nos * (0.32 + rev * 0.1), 1.42 + 0.83 * rev, 1480 + 1720 * nos, driveFilter, 'boost', 'bandpass');
    const cornering = smooth((abs(taxi.lateralAcceleration) - 9) / 17);
    const slip = contact * max(taxi.tireSlip, 0.2 * cornering, taxi.brake * 0.14);
    const squeal = texture * smooth(motion * 5) * (0.54 * slip + 0.18 * slide);
    const slick = max(weather.wetRoad * 0.54, weather.icyRoad);
    bed('rubber', squeal * (1 - 0.74 * slick), 0.64 + 0.28 * slip + 0.24 * motion, 1450 + 2290 * slip);
    bed('rain', squeal * slick, 0.82 + 0.48 * motion, 1300 + 1600 * slip, driveFilter, 'spray', 'bandpass');
    patrolSound(cabin);
  }
  function audition(enabled) {
    if (enabled && !ac) startAudio();
    if (!ac) return;
    fxBus.gain.cancelScheduledValues(ac.currentTime);
    fxBus.gain.setValueAtTime(0, ac.currentTime);
    ambientBus.gain.setTargetAtTime(0, ac.currentTime, 0.027);
    if (enabled) ac.resume();
    else ac.suspend();
  }
  function preview(dt) {
    if (ac && art.preview.sound) {
      ambience(dt, ($('roadSound').value / 100) * ($('sfx').value / 100) * impactGain());
      cues(true);
    }
  }

  function audioLevels() {
    $('wave').setAttribute('d', muted ? 'M16 9l6 6m0-6-6 6' : 'M16 8q4 4 0 8m3-11q7 7 0 14');
    $('track').textContent = playing ? library[songIndex].title : localize('Выкл.', 'Off');
    $('eq').classList.toggle('play', playing && !muted && session.running && !session.paused && +$('music').value > 0);
    if (!ac) return;
    mix.gain.setTargetAtTime(muted ? 0 : 0.88, ac.currentTime, 0.032);
    fxBus.gain.setTargetAtTime($('sfx').value / 100, ac.currentTime, 0.05);
  }
  function musicLevel() {
    const level = playing && !muted ? $('music').value / 100 : 0;
    const duck = speechUntil > session.time || session.rewinding ? 0.31 : 1;
    const dive = phasing ? (1 - smooth((ac.currentTime - diveAt) / 0.82)) * ($('sfx').value / 100) : 0;
    const volume = level * duck * impactGain() * (1 - 0.28 * (state.sunrise?.dawn || 0)) * (1 - 0.48 * dive);
    deck.volume = clamp(volume * 0.74);
  }
  function mediaURL(index) {
    return library[index].url || 'assets/music/track-' + index + '.m4a';
  }
  function playSong() {
    if (!playing || session.paused || !session.running) return;
    musicLevel();
    if (!deck.src) deck.src = mediaURL(songIndex);
    const requested = songIndex;
    deck.play()?.catch((error) => {
      if (error.name === 'AbortError' || session.paused || !playing || requested !== songIndex) return;
      if (library[requested].url) {
        session.hint(localize('Запись не открылась · включён городской эфир', 'Couldn’t play that track · Back to city radio'), 4);
        switchSong(lists[weather.region][0], false);
      } else {
        session.hint(localize('Запись не открылась · N — следующая', 'Couldn’t play that track · N for next'), 4);
      }
    });
  }
  function switchSong(index, dj = true) {
    deck.pause();
    songIndex = mod(index, library.length);
    selection.value = String(songIndex);
    deck.src = mediaURL(songIndex);
    if (dj && playing && !session.paused && session.running && !trip.riding &&
        !trip.leaving && trip.subtitleTime < session.time && $('dj').checked) {
      const lines = english ? [
        'Beacon here. Two short honks if you can hear me.',
        'For everyone still on the road, this next one’s yours.',
        'That’s ' + Districts.names[weather.region] + ' outside your window. Stay with us.',
      ] : [
        'Позывной «Маяк». Дайте два коротких, если слышите.',
        'Тем, кто ещё в пути. Следующая запись для вас.',
        'За окном ' + Districts.names[weather.region] + '. Оставайтесь с нами.',
      ];
      words(lines[songIndex % lines.length], 4.6);
    }
    audioLevels();
    playSong();
  }
  function nextDJ() {
    const queue = lists[weather.region];
    switchSong(queue[(queue.indexOf(songIndex) + 1) % queue.length]);
  }
  function regional(force = false) {
    if (!force && weather.region === lastArea) return;
    if (force) silenceVoice();
    lastArea = weather.region;
    const queue = lists[lastArea];
    const index = queue[visits[lastArea]++ % queue.length];
    if (index !== songIndex || force) switchSong(index, false);
  }
  function musicToggle() {
    playing = !playing;
    if (playing) playSong();
    else deck.pause();
    audioLevels();
    musicLevel();
    saveSettings();
  }
  function mute() {
    muted = !muted;
    audioLevels();
    musicLevel();
    if (muted) silenceVoice();
    saveSettings();
  }
  function fillStation() {
    selection.textContent = '';
    library.forEach(({ title }, i) => {
      const option = document.createElement('option');
      option.value = i;
      option.textContent = String(i + 1).padStart(2, '0') + '   ' + title;
      selection.appendChild(option);
    });
    selection.value = String(songIndex);
  }
  deck.onended = nextDJ;
  $('files').onchange = (event) => {
    let count = 0;
    for (const file of event.target.files) {
      if (!file.type.startsWith('audio/') && !/\.(mp3|aac|wav|m4a|ogg|flac)$/i.test(file.name)) continue;
      library.push({ url: URL.createObjectURL(file), title: file.name.replace(/\.[^.]+$/, '') });
      count++;
    }
    $('fileinfo').textContent = count
      ? localize('В эфире · записей ' + library.length, 'On air · ' + library.length + ' tracks')
      : localize('Выбери аудиофайлы', 'Choose audio files');
    if (count) {
      fillStation();
      selection.value = String(library.length - count);
      selection.onchange();
    }
    event.target.value = '';
  };
  selection.onchange = () => {
    playing = true;
    switchSong(+selection.value, false);
    saveSettings();
  };
  fillStation();
  audioLevels();

  function setPaused(paused) {
    if (paused) {
      deck.pause();
      ac?.suspend();
      silenceVoice();
    } else {
      ac?.resume();
      playSong();
    }
    audioLevels();
  }

  return {
    resume() {
      if (ac?.state === 'suspended') ac.resume();
    },
    mute,
    narrate,
    silenceVoice,
    words,
    startAudio,
    playFX,
    sound,
    audioLevels,
    musicLevel,
    musicToggle,
    nextDJ,
    regional,
    setPaused,
    audition,
    preview,
  };
}
