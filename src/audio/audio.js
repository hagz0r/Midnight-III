'use strict';

function createAudio(state) {
  const { trip, session, taxi, bonus, trafficState, weather, camera, art } = state;
  const { min, max, abs, exp, floor } = Math;
  const { clamp, lerp, smooth, mod, rnd } = GameMath;
  const { names } = Districts;

  let ac,
    mix,
    fxBus,
    ambience,
    ambientBus,
    muted = false,
    playing = true,
    motorLoad = 0,
    speechUntil = 0;
  const { bank, loadFX } = createSampleBank(() => ac);
  const loops = {};

  function words(s, seconds = 4, voice = true) {
    if (!s) return;
    trip.subtitle = s;
    trip.subtitleTime = session.time + seconds;
    if (
      !voice ||
      !window.speechSynthesis ||
      muted ||
      !$('voices').checked ||
      !session.running ||
      session.paused
    )
      return;
    try {
      speechSynthesis.cancel();
      let a = new SpeechSynthesisUtterance(s);
      a.lang = 'ru-RU';
      a.pitch = [0.97, 1.01, 0.94, 1.04][trip.rides % 4];
      a.rate = [0.97, 1.03, 0.95, 1][trip.rides % 4];
      const actor = trip.riding ? trip.speaker : -1;
      if (actor >= 0) {
        a.pitch = [0,2,7,8,12,14,16,18,20,24,26].includes(actor) ? 1.09 : .9;
        a.rate = .89 + (actor % 5)*.042;
      }
      a.volume = 0.52 * ($('sfx').value / 100);
      let vs = speechSynthesis.getVoices().filter((t) => t.lang?.startsWith('ru') && t.localService);
      if (vs.length) a.voice = vs[Math.max(0,actor) % vs.length];
      speechSynthesis.speak(a);
      speechUntil = session.time + min(seconds, s.length * 0.064 + 0.74);
    } catch {}
  }
  function cabinMute() { return 1; }
  function cabinVolume() {
    return trip.riding && trip.guest===0 && trip.line>0 ? .42 : 1;
  }
  function gain(v, out) {
    let g = ac.createGain();
    g.gain.value = v;
    g.connect(out);
    return g;
  }
  function startAudio() {
    if (ac) {
      ac.resume();
      return;
    }
    if (window.AudioContext || window.webkitAudioContext) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      let limit = ac.createDynamicsCompressor();
      limit.threshold.value = -14;
      limit.knee.value = 12;
      limit.ratio.value = 4;
      limit.connect(ac.destination);
      mix = gain(muted ? 0 : 0.82, limit);
      fxBus = gain(0.76, mix);
      ambientBus = gain(0, mix);
      ambience = createAmbience(ac, state, ambientBus, gain, bed, playFX);
      ac.resume();
      if (ac.decodeAudioData) loadFX();
    }
    audioLevels();
    openRadio();
  }
  function playFX(k, level = 1, rate = 1, delay = 0, seconds = 0.47, pan = 0, hz = 14000, output = fxBus) {
    if (!ac || muted || (session.paused && output !== ambientBus) || !bank[k]) return;
    let { data, offset, amp } = bank[k],
      src = ac.createBufferSource(),
      out = gain(0.00001, output),
      at = ac.currentTime + delay;
    src.buffer = data;
    src.playbackRate.value = rate;
    let cut = ac.createBiquadFilter();
    cut.type = 'lowpass';
    cut.frequency.value = hz;
    cut.Q.value = 0.59;
    src.connect(cut);
    let pos = pan && ac.createStereoPanner ? ac.createStereoPanner() : null;
    if (pos) {
      pos.pan.value = clamp(pan, -1, 1);
      cut.connect(pos);
      pos.connect(out);
    } else cut.connect(out);
    let t = max(0.025, min(seconds, (data.duration - offset) / rate));
    out.gain.setValueAtTime(0.00001, at);
    out.gain.linearRampToValueAtTime(level * amp, at + 0.009);
    out.gain.setValueAtTime(level * amp, at + t * 0.65);
    out.gain.exponentialRampToValueAtTime(0.00001, at + t);
    src.start(at, offset);
    src.stop(at + t + 0.01);
    src.onended = () => {
      out.disconnect();
      src.disconnect();
      cut.disconnect();
      pos?.disconnect();
    };
  }
  function bed(k, level, pitch, hz, a = 0, b = 1, id = k, mode = 'lowpass', output = fxBus) {
    if (!bank[k]) return;
    let { data, amp } = bank[k],
      l = loops[id],
      now = ac.currentTime;
    if (!l) {
      let source = ac.createBufferSource(),
        cut = ac.createBiquadFilter(),
        bus = gain(0, output);
      source.buffer = data;
      source.loop = true;
      source.loopStart = a * data.duration;
      source.loopEnd = b * data.duration;
      cut.type = mode;
      cut.Q.value = mode === 'bandpass' ? 0.96 : 0.61;
      source.connect(cut);
      cut.connect(bus);
      source.start(now, source.loopStart);
      l = loops[id] = { source, cut, bus };
    }
    l.bus.gain.setTargetAtTime(level * amp, now, 0.039);
    l.source.playbackRate.setTargetAtTime(pitch, now, 0.058);
    l.cut.frequency.setTargetAtTime(hz, now, 0.094);
  }
  let prevPedal = 0,
    prevBoost = 0,
    exhaustAt = -1;
  function sound(dt, gas, slide, nos) {
    musicLevel();
    if (!ac || session.paused) return;
    let s = abs(taxi.speed),
      r = clamp((taxi.engineRPM - 840) / 6100),
      texture = +$('roadSound').value / 100;
    motorLoad = lerp(motorLoad, gas * (taxi.shiftDelay ? 0.28 : 1), 1 - exp(-dt * 15));
    let quiet = cabinMute() * impactGain();
    ambience(dt, texture * ($('sfx').value / 100) * quiet);
    fxBus.gain.setTargetAtTime(
      ($('sfx').value / 100) * (1 - 0.21 * bonus.flowFX) * quiet * (1 - weather.ice * 0.21),
      ac.currentTime,
      0.079,
    );
    let pull = motorLoad,
      rev = smooth(r),
      motion = clamp(s / 31),
      overrun = motion * (1 - pull);
    if (prevPedal && !gas && r > 0.52 && session.time > exhaustAt) {
      exhaustAt = session.time + 0.72;
      playFX('engine', 0.19 * r, 0.84 + 0.25 * r, 0.023, 0.33, -0.23, 1280);
    }
    if (prevBoost > 0.77 && nos < prevBoost && nos < 0.94) playFX('drive', 0.17, 1.24, 0, 0.33, 0.21, 2600);
    prevPedal = gas;
    prevBoost = nos;
    bed(
      'engine',
      0.215 + 0.172 * pull + 0.09 * rev,
      0.81 + 1.69 * r,
      525 + 1370 * pull + 1220 * rev,
      0.12,
      0.86,
    );
    bed(
      'engine',
      0.038 + 0.21 * pull * rev + 0.118 * overrun,
      0.56 + 1.23 * r,
      180 + 390 * rev,
      0.27,
      0.72,
      'low',
      'bandpass',
    );
    bed(
      'drive',
      0.021 + 0.19 * rev + 0.158 * pull + 0.092 * trafficState.rumble,
      0.64 + 1.03 * r,
      650 + 1850 * r + 930 * pull,
      0.48,
      0.81,
    );
    bed(
      'drive',
      nos * (0.22 + rev * 0.09),
      1.24 + 0.73 * r,
      1480 + 1720 * nos,
      0.58,
      0.88,
      'boost',
      'bandpass',
    );
    bed(
      'rubber',
      texture * clamp((slide - 0.18) * 1.35 + (taxi.brake ? 0.16 * motion : 0)) * 0.89,
      0.68 + 0.41 * slide + 0.21 * motion,
      1400 + 1960 * slide,
      0.17,
      0.71,
    );
  }
  function impactGain() {
    return 1 - 0.69 * smooth((camera.impact - 0.26) / 0.74);
  }
  function audition(enabled) {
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
    }
  }
  function audioLevels() {
    $('wave').setAttribute('d', muted ? 'M16 9l6 6m0-6-6 6' : 'M16 8q4 4 0 8m3-11q7 7 0 14');
    $('track').textContent = playing ? nowTitle : 'Выкл.';
    $('eq').classList.toggle('play', playing && !muted && !session.paused && +$('music').value > 0);
    if (!ac) return;
    mix.gain.setTargetAtTime(muted ? 0 : 0.82, ac.currentTime, 0.032);
    fxBus.gain.setTargetAtTime($('sfx').value / 100, ac.currentTime, 0.05);
  }
  let deck = $('song'), tail = new Audio(), fade = 1, duck = 1, stamp = 0;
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
  ];
  let songIndex = 0,
    nowTitle = library[0].title;
  for (let title of [
    '高橋 洋子 — The Cruel Angel’s Thesis (Director’s Edit)',
    'SEATBELTS — Rush',
    'Кино — Спокойная ночь',
    "Ozoda — Ko'k jiguli",
    'Bu Qala — Samarqand Osh',
    'fakemink — Blow Me',
    'Dean Blunt, TYSON — Rinsed',
  ])
    library.push({ title });
  function musicLevel() {
    let v = playing && !muted ? +$('music').value * 0.0074 : 0;
    const dt = Math.max(0,Math.min(.1,session.time-stamp));
    stamp = session.time;
    const talking = speechUntil > session.time;
    duck += ((talking ? .32 : 1)-duck)*(1-Math.exp(-dt*(talking ? 10 : 2.8)));
    if (fade<1 && deck.readyState>=2 && !deck.paused) {
      fade = Math.min(1,fade+dt/2.6);
      if (fade===1) tail.pause();
    }
    const level = clamp(v*duck*cabinVolume()*impactGain());
    deck.volume = level*Math.sin(fade*Math.PI/2);
    tail.volume = level*Math.cos(fade*Math.PI/2);
  }
  function playSong() {
    if (!playing || session.paused) return;
    musicLevel();
    let requested = songIndex;
    deck.play()?.catch((e) => {
      if (e.name === 'AbortError' || session.paused || !playing || requested !== songIndex) return;
      session.hint('Запись не открылась · попробуй Chrome', 4);
    });
  }
  function openRadio() {
    deck.src = mediaURL(songIndex);
    playSong();
  }
  function switchSong(n, dj = true) {
    if (playing && !deck.paused && !deck.ended && !session.paused) {
      if (fade >= .5) [deck,tail] = [tail,deck];
      deck.pause();
      tail.onended = null;
      deck.onended = nextDJ;
      fade = 0;
    } else {
      tail.pause();
      fade = 1;
    }
    songIndex = mod(n, library.length);
    selection.value = String(songIndex);
    nowTitle = library[songIndex].title;
    deck.src = mediaURL(songIndex);
    if (
      dj && !trip.riding &&
      playing &&
      !session.paused &&
      session.running &&
      trip.subtitleTime < session.time &&
      $('dj').checked
    ) {
      words(
        [
          'Полночь. Вы на волне девяносто семь и семь.',
          'Тем, кто ещё в пути. Следующая запись для вас.',
          'За окном ' + names[weather.region] + '. Оставайтесь с нами.',
        ][floor(rnd() * 3)],
        4.6,
      );
    }
    audioLevels();
    playSong();
  }
  deck.onended = nextDJ;
  $('files').onchange = (e) => {
    let count = 0;
    for (let f of e.target.files) {
      if (!f.type.startsWith('audio/') && !/\.(mp3|aac|wav|m4a|ogg|flac)$/i.test(f.name)) continue;
      library.push({ url: URL.createObjectURL(f), title: f.name.replace(/\.[^.]+$/, '') });
      count++;
    }
    $('fileinfo').textContent = count ? 'В эфире · записей ' + library.length : 'Выбери аудиофайлы';
    fillStation();
    if (count) switchSong(library.length - count, false);
    e.target.value = '';
  };
  function musicToggle() {
    playing = !playing;
    startAudio();
    if (!playing) { deck.pause(); tail.pause(); }
    else { playSong(); if (fade<1) tail.play().catch(()=>{}); }
    audioLevels();
    musicLevel();
  }
  function mute() {
    muted = !muted;
    audioLevels();
    musicLevel();
    if (muted) window.speechSynthesis?.cancel();
  }
  const selection = $('station');
  function fillStation() {
    selection.textContent = '';
    library.forEach(({ title }, i) => {
      let option = document.createElement('option');
      option.value = i;
      option.textContent = String(i + 1).padStart(2, '0') + '   ' + title;
      selection.appendChild(option);
    });
    selection.value = String(songIndex);
  }
  function mediaURL(index) {
    return library[index].url || 'assets/music/track-' + index + '.m4a';
  }
  const lists = [
      [0, 1, 2, 5],
      [19, 20, 4],
      [3, 6, 1],
      [8, 7, 2],
      [16, 13, 10, 9, 11],
      [12, 11, 3],
      [14, 15],
      [17, 18],
    ],
    visits = Array(8).fill(0);
  function nextDJ() {
    let q = lists[weather.region],
      i = q.indexOf(songIndex);
    switchSong(q[(i + 1) % q.length]);
  }
  selection.onchange = () => {
    playing = true;
    switchSong(+selection.value, false);
  };
  fillStation();
  let lastArea = 0;
  function regional(force = false) {
    if (!force && weather.region === lastArea) return;
    lastArea = weather.region;
    let q = lists[weather.region],
      n = q[visits[weather.region]++ % q.length];
    if (n !== songIndex || force) switchSong(n, false);
    if (!force && playing && !session.paused && !trip.riding && !trip.boarding &&
        session.time >= trip.subtitleTime && $('dj').checked) {
      words([
        'Голливуд. У последнего сеанса опять полный зал.',
        'В Брюгге пробили три. Часы на площади всё ещё спешат.',
        'Гонконг. На верхнем ярусе моста сегодня видны звёзды.',
        'Это Вегас. Оставьте пару фишек на такси.',
        'На выезде из города метель. Держитесь следов впереди.',
        'Куросава. Послушаем, как звучит тишина между нотами.',
        'Япония. Кто сегодня видел рассвет с крыши поезда?',
        'Ташкент, две тысячи пятый. Откройте окна пошире.',
      ][weather.region],5);
    }
  }

  function setPaused(paused) {
    if (paused) {
      deck.pause();
      tail.pause();
      ac?.suspend();
      window.speechSynthesis?.cancel();
    } else {
      ac?.resume();
      if (playing && fade<1) tail.play().catch(()=>{});
      playSong();
    }
    audioLevels();
  }

  return {
    resume() {
      if (ac?.state === 'suspended') ac.resume();
    },
    mute,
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
