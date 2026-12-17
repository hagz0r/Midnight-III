'use strict';

function createSampleBank(getContext) {
  const { min, sqrt, max } = Math;
  const { clamp } = GameMath;
  const bank = {};
  let sfxDB,
    fetching = false;
  const clips = {
    horn: 'https://upload.wikimedia.org/wikipedia/commons/8/8c/Car_Horn.wav',
    engine: 'https://upload.wikimedia.org/wikipedia/commons/7/71/M70.ogg',
    drive: 'https://upload.wikimedia.org/wikipedia/commons/e/eb/Starting_a_car_and_driving.ogg',
    metal: 'https://upload.wikimedia.org/wikipedia/commons/5/58/Metal_Clanging_Noises.ogg',
    door: 'https://upload.wikimedia.org/wikipedia/commons/c/c2/Garage_door_closing.ogg',
    rubber: 'https://upload.wikimedia.org/wikipedia/commons/6/6e/Rubber_squeaking.ogg',
    rain: 'https://upload.wikimedia.org/wikipedia/commons/3/3d/Rain.ogg',
    ring: 'https://upload.wikimedia.org/wikipedia/commons/e/e7/Model_500_Telephone_British_ring.ogg',
    bell: 'https://upload.wikimedia.org/wikipedia/commons/e/e4/Churchbells.ogg',
    clap: 'https://upload.wikimedia.org/wikipedia/commons/5/5b/Applause_i.ogg',
    breath: 'https://upload.wikimedia.org/wikipedia/commons/6/63/Heavy_breathing_2.ogg',
    boom: 'https://upload.wikimedia.org/wikipedia/commons/7/71/Fireworks.ogg',
  };
  function dbRead(url) {
    return new Promise((resolve) => {
      if (!sfxDB) return resolve(null);
      try {
        let q = sfxDB.transaction('clips').objectStore('clips').get(url);
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  async function loadFX() {
    const ac = getContext();
    if (fetching) return;
    fetching = true;
    if (!sfxDB && window.indexedDB)
      await new Promise((resolve) => {
        try {
          let q = indexedDB.open('midnight-samples-v2', 1);
          q.onupgradeneeded = () => q.result.createObjectStore('clips');
          q.onsuccess = () => {
            sfxDB = q.result;
            resolve();
          };
          q.onerror = q.onblocked = () => resolve();
        } catch {
          resolve();
        }
      });
    const status = () => {
      $('sampleCount').textContent =
        'Записи эффектов   ' + Object.keys(bank).length + ' / ' + Object.keys(clips).length;
    };
    let jobs = Object.entries(clips).filter(([k]) => !bank[k]);
    async function loadOne() {
      while (jobs.length) {
        let [k, url] = jobs.shift();
        try {
          let bytes = await dbRead(url),
            cached = !!bytes;
          if (!bytes) {
            let res = await fetch(url, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(22000) });
            if (!res.ok) throw Error(res.status);
            bytes = await res.arrayBuffer();
          }
          let data = await ac.decodeAudioData(bytes.slice(0));
          if (!cached && sfxDB)
            try {
              sfxDB.transaction('clips', 'readwrite').objectStore('clips').put(bytes, url);
            } catch {}
          let ch = data.getChannelData(0),
            peak = 0,
            first = -1,
            envelope = [],
            len = Math.round(data.sampleRate * 0.012);
          for (let j = 0; j < ch.length; j += len) {
            let rms = 0;
            for (let i = j; i < min(j + len, ch.length); i += 5) rms += ch[i] ** 2;
            rms = sqrt((rms * 5) / len);
            peak = max(peak, rms);
            envelope.push(rms);
          }
          first = max(0, envelope.findIndex((v) => v > peak * (k === 'horn' ? 0.41 : 0.68)) - 2);
          if (['boom', 'door', 'metal', 'breath'].includes(k)) first = max(0, envelope.indexOf(peak) - 5);
          bank[k] = { data, offset: first * 0.012, amp: clamp(0.187 / max(peak, 0.003), 0.28, 9) };
          status();
        } catch (e) {
          console.warn('Audio', k, e.message);
        }
      }
    }
    await Promise.all([loadOne(), loadOne(), loadOne()]);
    fetching = false;
    status();
    if (Object.keys(bank).length < Object.keys(clips).length)
      $('sampleCount').textContent += '  ·  Повторить';
  }
  $('sampleCount').onclick = () => {
    if (getContext()?.decodeAudioData) loadFX();
  };
  return { bank, loadFX };
}
