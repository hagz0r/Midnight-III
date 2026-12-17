const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
test('one full shift, 25 different fares and 28 cast members', () => {
  const ctx = vm.createContext({});
  for (const file of ['core/math','world/roads','world/districts','game/taxi']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'src',file+'.js'),'utf8'),ctx);
  }
  const trip={onDuty:true,rides:0,earned:0};
  const taxi={x:0,z:0,yaw:0,speed:0,viaduct:null};
  const session={time:0,events:[]};
  const fares=ctx.createFares({trip,taxi,session},{playFX(){},words(){}});
  const tick=(n)=>{for(let i=0;i<n;i++){session.time+=.05;fares.jobs(.05)}};
  fares.resetJob();
  const ids=new Set(), cast=new Set();
  for(let j=0;j<25;j++) {
    tick(14);
    assert.ok(trip.target);
    const picked=trip.waiting[0].id;
    [taxi.x,taxi.z]=trip.target;
    tick(10);
    assert.ok(!trip.riding);
    trip.call=trip.target;
    trip.callTime=session.time;
    tick(40);
    assert.ok(trip.riding);
    assert.equal(trip.guest,picked);
    ids.add(trip.guest);
    trip.cast.forEach(id=>cast.add(id));
    tick(300);
    [taxi.x,taxi.z]=trip.target;
    tick(140);
    assert.equal(trip.rides,j+1);
  }
  assert.equal(ids.size,25);
  assert.equal(cast.size,28);
});
