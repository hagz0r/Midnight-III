'use strict';

function bindPhysicsFiles({ taxi, trafficState }) {
  const picker = $('physicsFiles');
  const status = $('physicsStatus');
  const load = $('loadPhysics');
  const reset = $('resetPhysics');
  const initial = status.textContent;
  const original = taxi.hull;
  let active = {};

  function apply(files) {
    const table = VehicleSurfaces.create(files.matrix, files.materials);
    taxi.hull = files.hull ?? original;
    taxi.boundRadius = taxi.hull.boundRadius;
    taxi.surfaces = table;
    for (const vehicle of trafficState.yieldingCars.values()) {
      if (vehicle.npc) vehicle.surfaces = table;
    }
    active = files;
    reset.hidden = !Object.keys(active).length;
    const names = [files.modelName, files.matrix && 'surface.dat', files.materials && 'surfinfo.dat'];
    status.textContent = reset.hidden ? initial : 'Подключено · ' + names.filter(Boolean).join(', ');
  }

  load.onclick = () => picker.click();
  reset.onclick = () => apply({});
  picker.onchange = async () => {
    const files = [...picker.files];
    picker.value = '';
    if (!files.length) return;
    load.disabled = reset.disabled = true;
    try {
      // Validate the entire selection before replacing any live contacts.
      const next = { ...active };
      for (const file of files) {
        const name = file.name.toLowerCase();
        if (file.size > 16 * 1024 * 1024) throw Error('Размер файла превышает 16 МБ.');
        if (name === 'surface.dat') next.matrix = VehicleSurfaces.readLimits(await file.text());
        else if (name === 'surfinfo.dat') next.materials = VehicleSurfaces.readInfo(await file.text());
        else if (/\.(dff|col)$/.test(name)) {
          next.hull = ColReader.read(await file.arrayBuffer());
          next.modelName = file.name;
        } else throw Error('Выбери taxi.dff, COL2/3, surface.dat или surfinfo.dat.');
      }
      apply(next);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      load.disabled = reset.disabled = false;
    }
  };
}
