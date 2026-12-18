'use strict';

const directorStorage = 'midnight.director.v2';

function loadArtSettings(art) {
  try {
    const saved = localStorage.getItem(directorStorage);
    if (saved) Object.assign(art, ArtProfiles.decode(saved));
  } catch {
    // A file:// window may only allow settings for this session.
  }
}

function bindDirector({ art, weather, camera, session, bonus }, audio, restoreView) {
  const panel = $('director');
  const status = $('artStatus');
  const toggles = panel.querySelectorAll('[data-option]');
  const sliders = new Map();
  let originalCamera, originalGlare;

  function persist(message = '') {
    status.textContent = message;
    try {
      localStorage.setItem(directorStorage, ArtProfiles.encode(art));
    } catch {
      status.textContent = localize('Для переноса настроек сохраните JSON.', 'Export a JSON file to transfer your settings.');
    }
  }

  Districts.names.forEach((name, index) => $('artRegion').add(new Option(name, index)));
  CameraModes.forEach((name, index) => $('artView').add(new Option(name, index)));
  const cameraKeys = [
    'cameraShake',
    'cameraInertia',
    'dynamicFov',
    'collisionRoll',
    'impactBlink',
    'tunnelVision',
    'windStreaks',
  ];
  for (const [key, title] of Object.entries(ArtProfiles.labels)) {
    const label = document.createElement('label');
    label.className = 'tuning';
    const input = document.createElement('input');
    const output = document.createElement('output');
    input.type = 'range';
    input.min = 0;
    input.max = 2;
    input.step = 0.01;
    input.id = 'gain-' + key;
    output.htmlFor.add(input.id);
    input.oninput = () => {
      art.profiles[art.preview.region][key] = +input.value;
      output.value = (+input.value).toFixed(2);
      persist();
    };
    label.append(title, input, output);
    $(cameraKeys.includes(key) ? 'artCamera' : 'artCity').append(label);
    sliders.set(key, { label, input, output });
  }
  function refresh() {
    const { region } = art.preview;
    $('artRegion').value = region;
    $('artCues').hidden = region !== 6 && region !== 3;
    $('artCues').querySelector('[data-cue="drift"]').hidden = region !== 6;
    $('artQuality').value = art.options.quality;
    for (const toggle of toggles) {
      const key = toggle.dataset.option;
      toggle.disabled = art.options.reducedMotion && ['blink', 'strongShake', 'blur'].includes(key);
      toggle.checked = !toggle.disabled && art.options[key];
    }
    for (const [key, { label, input, output }] of sliders) {
      const owner = ArtProfiles.exclusive[key];
      label.hidden = owner !== undefined && owner !== region;
      input.min = ArtProfiles.minimum(region, key);
      input.value = art.profiles[region][key];
      output.value = (+input.value).toFixed(2);
    }
  }

  $('openDirector').onclick = () => {
    originalCamera = { ...camera };
    originalGlare = bonus.glare;
    art.preview = { region: weather.region, speed: 0, nitro: false, sound: false, turn: 0 };
    $('menu').hidden = true;
    $('previewLocation').textContent = localize('Предпросмотр на текущей улице', 'Current street preview') +
      ' · ' + Districts.names[weather.region];
    $('artSpeed').value = Math.round(camera.speed * 100);
    $('artSpeed').oninput();
    $('artView').value = camera.mode;
    $('artBoost').checked = $('artSound').checked = $('artTurn').checked = false;
    status.textContent = '';
    refresh();
    panel.showModal();
    $('directorBody').scrollTop = 0;
  };
  $('closeDirector').onclick = () => panel.close();
  panel.onclose = () => {
    audio.audition(false);
    art.preview = null;
    Object.assign(camera, originalCamera, { cut: true });
    bonus.glare = originalGlare;
    session.events.length = 0;
    restoreView();
    $('menu').hidden = false;
    $('openDirector').focus({ preventScroll: true });
  };

  $('artRegion').onchange = (e) => {
    art.preview.region = +e.target.value;
    status.textContent = '';
    refresh();
  };
  $('artView').onchange = (e) => (camera.mode = +e.target.value);
  $('artSpeed').oninput = () => {
    art.preview.speed = $('artSpeed').value / 100;
    $('artVelocity').value = $('artSpeed').value + '%';
  };
  $('artBoost').onchange = (e) => (art.preview.nitro = e.target.checked);
  $('artTurn').onchange = (e) => (art.preview.turn = Number(e.target.checked));
  $('artSound').onchange = (e) => {
    art.preview.sound = e.target.checked;
    audio.audition(art.preview.sound);
  };
  for (const btn of panel.querySelectorAll('[data-impact]')) {
    btn.onclick = () => {
      const side = +btn.dataset.impact;
      session.events.push({ type: 'impact', impulse: 22, side, frontal: side === 0 ? 1 : 0 });
    };
  }
  for (const btn of panel.querySelectorAll('[data-cue]')) {
    btn.onclick = () => session.events.push({ type: btn.dataset.cue, amount: 50 });
  }
  $('artQuality').onchange = (e) => {
    art.options.quality = e.target.value;
    persist();
  };
  for (const toggle of toggles) {
    toggle.onchange = () => {
      art.options[toggle.dataset.option] = toggle.checked;
      refresh();
      persist();
    };
  }
  $('artReset').onclick = () => {
    const index = art.preview.region;
    art.profiles[index] = ArtProfiles.defaults(index);
    refresh();
    persist(localize('Восстановлен профиль', 'Profile restored') + ' · ' + Districts.names[index]);
  };
  $('artExport').onclick = () => {
    const file = new Blob([ArtProfiles.encode(art)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'midnight-iii-profiles.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  };
  $('artImport').onclick = () => $('artFile').click();
  $('artFile').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const preview = art.preview;
    try {
      if (file.size > 256 * 1024) throw Error(localize('Размер файла превышает 256 КБ', 'File exceeds 256 KB'));
      const { profiles, options } = ArtProfiles.decode(await file.text());
      if (preview !== art.preview) return;
      Object.assign(art, { profiles, options });
      refresh();
      persist(localize('Загружены все профили и настройки.', 'All profiles and settings loaded.'));
    } catch (error) {
      const message = error instanceof SyntaxError
        ? localize('Проверьте формат JSON', 'Check the JSON format')
        : error.message;
      status.textContent = localize('Ошибка импорта', 'Import failed') + ' · ' + message;
    }
  };
}
