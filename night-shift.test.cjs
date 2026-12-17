const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
test('one full shift, 10 V5 solo stories without repeats', () => {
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
  for(let j=0;j<10;j++) {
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
    assert.equal(fares.stories[picked].v5,true);
    assert.equal(trip.cast.length,1);
    ids.add(trip.guest);
    trip.cast.forEach(id=>cast.add(id));
    tick(300);
    [taxi.x,taxi.z]=trip.target;
    tick(140);
    assert.equal(trip.rides,j+1);
  }
  assert.equal(ids.size,10);
  assert.equal(cast.size,10);
});

test('V5 mirror samples every story, respects silent beats and masks the driver',()=>{
  const samples=[];
  const canvas=()=>({style:{},getContext(){
    return new Proxy({canvas:this,createLinearGradient:()=>({addColorStop(){}}),
      drawImage(img,...args){
        assert.ok(args.every(Number.isFinite));
        if(img.src==='faces-v5.png'){
          const [x,y,w,h]=args;
          assert.ok(x>=0&&y>=0&&x+w<=1448&&y+h<=1086);
          samples.push(w);
        }
      }},{get:(o,k)=>o[k]||(()=>{})});
  }});
  const ctx=vm.createContext({document:{createElement:canvas},$:canvas,Image:class{naturalWidth=1448}});
  for(const file of ['core/math','world/roads','world/districts','game/taxi','ui/mirror'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'src',file+'.js'),'utf8'),ctx);
  const state={taxi:{x:0,z:0,steer:0},trip:{riding:true,seatAt:0},session:{running:true},
    weather:{region:0},camera:{mirrorOn:true,impact:0}};
  const {stories}=ctx.createFares(state,{});
  const {mirrorImage}=ctx.createMirror(state,stories);
  for(const [guest,s] of stories.entries()){
    if(!s.v5)continue;
    samples.length=0;
    for(let n=0;n<400;n++){
      state.session.time=n*.04;
      state.weather.region=n%8;
      const line=s.lines.length?1+Math.floor(n/80)%s.lines.length:0;
      Object.assign(state.trip,{guest,line,spokeAt:Math.floor(n/80)*3.2,mouthUntil:Math.floor(n/80)*3.2+1.8});
      mirrorImage();
    }
    assert.equal(samples.filter(w=>w>50).length,400);
    assert.equal(samples.some(w=>w<50),s.id!=='STRANGER');
  }
});

test('Bruges deck clears the parapets and Kowloon has two independent splits', () => {
  const ctx = vm.createContext({});
  for (const file of ['core/math','world/roads','render/materials','render/geometry','world/district-builder','physics/collision'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'src',file+'.js'),'utf8'),ctx);
  const roads = vm.runInContext('Roads',ctx);
  const gl = new Proxy({ bufferData(_,data){ assert.ok(data.every(Number.isFinite)); } },
    {get:(o,k)=>o[k]||(()=>{})});
  const {district} = ctx.createDistrictBuilder(ctx.createGeometry(gl));
  const fixtures = [district(0,17),district(0,18)].flatMap(t=>t.fixtures);
  for(let z=2200;z<=2280;z++){
    const deck=roads.crossing(0,z);
    const xAt=p=>roads.crossing(0,p)?.x??roads.warp(p);
    const r=Math.atan((xAt(z+1)-xAt(z-1))/2);
    for(const side of [-1,1]){
      const car={x:deck.x+side*1.82,z,r};
      assert.ok(!fixtures.some(ob=>ctx.penetration(car,ob)), 'blocked lane at '+z);
    }
  }
  assert.equal(roads.crossing(0,2200).h,0);
  assert.equal(Math.abs(roads.crossing(0,2280).shift),0);
  district(0,36);
  assert.ok(roads.fork(248)>0 && roads.fork(380)===0 && roads.fork(524)>0);
});
