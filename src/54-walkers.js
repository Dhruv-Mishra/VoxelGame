try {
{
  // Reusable local pedestrian paths: explicit [x,y,z] waypoints. Everyone is a 54-rig figure: their own look up close, a shared body
  // further off, feet planted from the distance they really moved; guns, torches, luggage and wands are shared instanced props.
  const WK = AF.walkers = { paths: [], stats: { active:0, visible:0, posed:0 }, capacity:640 }, RG=AF.rig;
  const hand=new THREE.Matrix4(), local=new THREE.Matrix4(), euler=new THREE.Euler(0,0,0,'YXZ');
  let ready=false,torchLight,torchGuard=null,torchAcc=0,torchDist=0;
  WK.addPath=(name,points,{count=8,speed=1.1,mode='loop',activeRadius=180,dwell=[],luggage=0,looks=null}={})=>{
    if(!points.length||!['loop','pingpong','flow'].includes(mode)||!Number.isFinite(speed)||speed<0||!Number.isFinite(activeRadius)||activeRadius<0||!Number.isFinite(count)||count<0||!Number.isFinite(luggage)||luggage<0||luggage>1)throw new Error('Invalid walker path');
    if(WK.paths.reduce((sum,path)=>sum+path.count,0)+(count|0)>WK.capacity)throw new Error('Walker capacity exceeded');
    const pts=points.map(point=>{if(point.length!==3||!point.every(Number.isFinite))throw new Error('Walker points need [x,y,z]');return point.slice();});
    if(mode==='loop'&&pts.length>1&&pts[0].some((value,index)=>value!==pts[pts.length-1][index]))pts.push(pts[0].slice());
    const lengths=new Float64Array(pts.length),waits=new Float64Array(pts.length);
    for(let index=1;index<pts.length;index++){lengths[index]=lengths[index-1]+Math.hypot(pts[index][0]-pts[index-1][0],pts[index][1]-pts[index-1][1],pts[index][2]-pts[index-1][2]);if(lengths[index]===lengths[index-1])throw new Error('Duplicate walker waypoint');}
    for(const stop of dwell){if(!Number.isInteger(stop.i)||stop.i<0||stop.i>=pts.length||!Number.isFinite(stop.t)||stop.t<0)throw new Error('Invalid walker dwell');waits[stop.i]=stop.t;}
    const path={name,idx:WK.paths.length,points:pts,lengths,waits,length:lengths[lengths.length-1],count:count|0,speed,mode,activeRadius,active:false,enabled:true,actors:[],minX:Infinity,minY:Infinity,minZ:Infinity,maxX:-Infinity,maxY:-Infinity,maxZ:-Infinity};
    for(const point of pts){path.minX=Math.min(path.minX,point[0]);path.maxX=Math.max(path.maxX,point[0]);path.minY=Math.min(path.minY,point[1]);path.maxY=Math.max(path.maxY,point[1]+2);path.minZ=Math.min(path.minZ,point[2]);path.maxZ=Math.max(path.maxZ,point[2]);}
    const rng=AF.rng(WK.paths.length*733+541);
    for(let index=0;index<path.count;index++){
      const look=looks?.length?looks[index%looks.length]:AF.peopleKit.makeLook('traveler',index%3?'m':'f','adult',rng);
      const actor=new Actor({s:path.length*index/Math.max(1,path.count),dir:1,wait:0,gap:0,gap0:2+(index*1.7)%4,idx:index,lag:0,ph:index*1.7,x:0,y:0,z:0,yaw:0,look,bag:rng()<luggage,moving:false,frame:0});
      locate(path,actor);path.actors.push(actor);
    }
    WK.paths.push(path);return path;
  };
  function locate(path,actor){
    if(path.points.length===1){const point=path.points[0];actor.x=point[0];actor.y=point[1];actor.z=point[2];actor.yaw=actor.look.yaw??Math.PI;return;}
    let index=1;while(index<path.points.length-1&&path.lengths[index]<actor.s)index++;
    const before=path.points[index-1],at=path.points[index],fraction=AF.clamp((actor.s-path.lengths[index-1])/(path.lengths[index]-path.lengths[index-1]),0,1);
    actor.x=before[0]+(at[0]-before[0])*fraction;actor.y=before[1]+(at[1]-before[1])*fraction;actor.z=before[2]+(at[2]-before[2])*fraction;
    actor.yaw=Math.atan2((at[0]-before[0])*actor.dir,(at[2]-before[2])*actor.dir);
  }
  // Ambient progress along a path is a pure function of the shared world clock (01-core), so every co-op player sees the same
  // passengers in the same places: one pass (loop / flow) or there-and-back (pingpong) with its dwells is a timetable, each actor
  // offset by its share of it. Reactions (shoved, down, scared) are local and only shift that actor's clock (a.lag), which eases back.
  function timeline(path){
    if(path.tl)return path.tl;
    const L=path.lengths,n=L.length,t=[],s0=[],s1=[],dur=[],dc=[];let T=0,D=0;
    const seg=(a,b,d)=>{t.push(T);s0.push(a);s1.push(b);dur.push(d);dc.push(D);T+=d;D+=Math.abs(b-a);};
    for(let i=1;i<n;i++){seg(L[i-1],L[i],(L[i]-L[i-1])/path.speed);if(path.waits[i]>0)seg(L[i],L[i],path.waits[i]);}
    if(path.mode==='pingpong')for(let i=n-2;i>=0;i--){seg(L[i+1],L[i],(L[i+1]-L[i])/path.speed);if(path.waits[i]>0)seg(L[i],L[i],path.waits[i]);}
    return path.tl={t:Float64Array.from(t),s0:Float64Array.from(s0),s1:Float64Array.from(s1),dur:Float64Array.from(dur),dc:Float64Array.from(dc),T};
  }
  function placeAt(path,actor,W){
    // actor.ctl = {x,y,z,yaw,moving,ph}: someone else steers this actor (82-stealth guards investigating / chasing); the timetable waits
    if(actor.ctl){const c=actor.ctl;actor.x=c.x;actor.y=c.y;actor.z=c.z;actor.yaw=c.yaw;actor.moving=!!c.moving;actor.ph=c.ph||0;actor.gap=0;actor.wait=0;return;}
    actor.moving=false;
    if(!path.speed||!path.length){locate(path,actor);return;}
    const tl=timeline(path),P=tl.T+(path.mode==='flow'?actor.gap0:0),ph0=AF.whash(path.idx,54)*tl.T;
    const tau=((W-(actor.lag||0)+P*actor.idx/Math.max(1,path.count)+ph0)%P+P)%P;
    if(tau>=tl.T){actor.gap=P-tau;actor.s=0;actor.dir=1;locate(path,actor);return;}   // flow: off stage between passes
    actor.gap=0;
    let lo=0,hi=tl.t.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(tl.t[m]<=tau)lo=m;else hi=m-1;}
    const u=Math.min(1,(tau-tl.t[lo])/tl.dur[lo]),a=tl.s0[lo],b=tl.s1[lo];
    actor.s=a+(b-a)*u;actor.moving=b!==a;actor.dir=b<a?-1:1;actor.wait=actor.moving?0:tl.dur[lo]*(1-u);actor.ph=(tl.dc[lo]+Math.abs(b-a)*u)*4;
    locate(path,actor);
  }
  const easeLag=(a,dt)=>{if(a.lag&&!a.ctl)a.lag-=Math.sign(a.lag)*Math.min(Math.abs(a.lag),dt*0.4);};
  WK.distance2=(path,camera)=>Math.max(path.minX-camera.x,0,camera.x-path.maxX)**2+Math.max(path.minY-camera.y,0,camera.y-path.maxY)**2+Math.max(path.minZ-camera.z,0,camera.z-path.maxZ)**2;
  // reactions to the player (77-combat): shoved (stagger), knocked flat (down s, then they get up), scared (run along the path, or cower
  // in place when the path has no speed). Offsets from the path ease back once they walk on. State lives on the actor (actor.rx), made once.
  class Actor {
    constructor(o={}){
      this.s=o.s??0;this.dir=o.dir??1;this.wait=o.wait??0;this.gap=o.gap??0;this.gap0=o.gap0??2;this.idx=o.idx??0;this.lag=o.lag??0;this.ph=o.ph??0;
      this.x=o.x??0;this.y=o.y??0;this.z=o.z??0;this.yaw=o.yaw??0;this.look=o.look??null;this.fig=null;this.weapon=null;this.torch=null;this.aim=0;this.carried=false;this.bag=!!o.bag;
      this.moving=false;this.frame=0;this.dead=false;this.unconscious=false;this.rx=null;this.rxOn=false;this.tilt=0;this.lift=0;
    }
    getRx(){if(!this.rx)this.rx={down:0,fall:0,st:0,fear:0,ox:0,oz:0,vx:0,vz:0,yaw:0};this.rxOn=true;return this.rx;}
    knock(fx,fz,v,t){if(this.dead||this.unconscious)return;const R=this.getRx();R.down=Math.max(R.down,t);R.vx=fx*v;R.vz=fz*v;R.yaw=Math.atan2(-fx,-fz);R.st=0;R.fear=0;R.hold=0;}
    sleep(fx=0,fz=1,v=1.3){if(this.dead)return;this.knock(fx,fz,v,Infinity);this.unconscious=true;this.getRx().down=Infinity;}
    kill(fx=0,fz=1,v=1.3){if(this.dead)return;if(this.unconscious)this.unconscious=false;this.knock(fx,fz,v,Infinity);this.dead=true;this.unconscious=false;}
    revive(){this.dead=this.unconscious=false;if(this.rx)Object.assign(this.rx,{down:0,fall:0,st:0,fear:0,hold:0,ox:0,oz:0,vx:0,vz:0});this.rxOn=false;this.tilt=this.lift=0;}
    stagger(fx,fz){if(this.dead||this.unconscious)return;const R=this.getRx();if(R.down>0||R.fall>0)return;R.st=0.7;R.vx=fx*1.8;R.vz=fz*1.8;R.yaw=Math.atan2(-fx,-fz);R.fear=Math.max(R.fear,3);}
    scare(t){if(this.dead||this.unconscious)return;const R=this.getRx();if(!(R.down>0))R.fear=Math.max(R.fear,t);}
    hold(yaw,t){if(this.dead||this.unconscious)return;const R=this.getRx();if(R.down>0||R.fall>0)return;R.hold=Math.max(R.hold||0,t);R.yaw=yaw;}
    isDown(){return !!(this.dead||this.unconscious||(this.rxOn&&(this.rx.down>0||this.rx.fall>0.4)));}
  }
  WK.Actor=Actor;AF.Actor=Actor;
  const rx=(a)=>a.getRx?a.getRx():(!a.rx?(a.rx={down:0,fall:0,st:0,fear:0,ox:0,oz:0,vx:0,vz:0,yaw:0},a.rxOn=true,a.rx):(a.rxOn=true,a.rx));
  const reacts=(a)=>!!a.chase||a.look.pose!=='dance'&&a.look.pose!=='ride';
  WK.knock=(a,fx,fz,v,t)=>{if(a.knock)a.knock(fx,fz,v,t);else{if(a.dead||a.unconscious)return;const R=rx(a);R.down=Math.max(R.down,t);R.vx=fx*v;R.vz=fz*v;R.yaw=Math.atan2(-fx,-fz);R.st=0;R.fear=0;R.hold=0;}};
  // Persistent lifecycle is separate from a timed knock/stagger; only an explicit mission reset/spawn revives it.
  WK.sleep=(a,fx=0,fz=1,v=1.3)=>{if(a.sleep)a.sleep(fx,fz,v);else{if(a.dead)return;WK.knock(a,fx,fz,v,Infinity);a.unconscious=true;rx(a).down=Infinity;}};
  WK.kill=(a,fx=0,fz=1,v=1.3)=>{if(a.kill)a.kill(fx,fz,v);else{if(a.dead)return;if(a.unconscious)a.unconscious=false;WK.knock(a,fx,fz,v,Infinity);a.dead=true;a.unconscious=false;}};
  WK.revive=(a)=>{if(a.revive)a.revive();else{a.dead=a.unconscious=false;if(a.rx)Object.assign(a.rx,{down:0,fall:0,st:0,fear:0,hold:0,ox:0,oz:0,vx:0,vz:0});a.rxOn=false;a.tilt=a.lift=0;}};
  WK.stagger=(a,fx,fz)=>{if(a.stagger)a.stagger(fx,fz);else{if(a.dead||a.unconscious)return;const R=rx(a);if(R.down>0||R.fall>0)return;R.st=0.7;R.vx=fx*1.8;R.vz=fz*1.8;R.yaw=Math.atan2(-fx,-fz);R.fear=Math.max(R.fear,3);}};
  WK.scare=(a,t)=>{if(a.scare)a.scare(t);else{if(a.dead||a.unconscious)return;const R=rx(a);if(!(R.down>0))R.fear=Math.max(R.fear,t);}};
  // stop and face yaw for t seconds (a chat: the heist's distraction), then walk on and catch up with the schedule
  WK.hold=(a,yaw,t)=>{if(a.hold)a.hold(yaw,t);else{if(a.dead||a.unconscious)return;const R=rx(a);if(R.down>0||R.fall>0)return;R.hold=Math.max(R.hold||0,t);R.yaw=yaw;}};
  WK.isDown=(a)=>a.isDown?a.isDown():!!(a.dead||a.unconscious||a.rxOn&&(a.rx.down>0||a.rx.fall>0.4));
  // actors of active paths within r of (x, z) that can react (a shared scratch array: copy it before calling near() again)
  const NEAR=[];
  WK.near=(x,z,r)=>{
    NEAR.length=0;const r2=r*r;
    for(const path of WK.paths){if(!path.active)continue;const out=x<path.minX-r||x>path.maxX+r||z<path.minZ-r||z>path.maxZ+r;
      // an actor someone else steers (a guard off his beat, a chaser) can be anywhere: test it even outside its path's bounds
      for(const a of path.actors)if((!out||a.ctl)&&!(a.gap>0)&&(a.x-x)**2+(a.z-z)**2<r2&&reacts(a))NEAR.push(a);}
    return NEAR;
  };
  function react(path,a,dt,W){
    const R=a.rx;let still=false;
    if(a.dead||a.unconscious||R.down>0){if(!a.dead&&!a.unconscious)R.down-=dt;R.fall=Math.min(1,R.fall+dt*5);still=true;}
    else if(R.fall>0){R.fall=Math.max(0,R.fall-dt*1.4);still=true;}
    else if(R.hold>0){R.hold-=dt;still=true;}
    if(R.st>0)R.st=Math.max(0,R.st-dt);
    if(R.fear>0)R.fear-=dt;
    if(still)a.lag=(a.lag||0)+dt;else if(R.fear>0)a.lag=(a.lag||0)-dt*1.6;else easeLag(a,dt);
    placeAt(path,a,W);if(still)a.moving=false;
    const k=Math.exp(-dt*5);R.ox+=R.vx*dt;R.oz+=R.vz*dt;R.vx*=k;R.vz*=k;
    if(!still&&!(R.st>0)){const e=Math.exp(-dt*0.7);R.ox*=e;R.oz*=e;}
    a.x+=R.ox;a.z+=R.oz;
    if(still||R.st>0)a.yaw=a.ctl&&(a.dead||a.unconscious)?a.ctl.yaw:R.yaw;
    a.tilt=-R.fall*Math.PI/2-(R.st>0?Math.sin(R.st/0.7*Math.PI)*0.38:0);a.lift=0.13*R.fall;
    if(!still&&!(R.st>0)&&!(R.fear>0)&&Math.abs(R.ox)+Math.abs(R.oz)<0.02){a.rxOn=false;a.tilt=a.lift=0;R.ox=R.oz=R.vx=R.vz=0;}
  }
  // Active mission guards may be simulated by an off-site host; this evaluates only that actor, not ambient paths.
  WK.step=(path,a,dt,W)=>{if(a.dead||a.unconscious)rx(a);if(a.rxOn)react(path,a,dt,W);else{easeLag(a,dt);placeAt(path,a,W);}};
  const build=()=>{
    const bag=new AF.Model(8,18,6),dark=AF.col(0x292c32),handle=AF.col(0xbcc7ca,{metal:0.8});
    bag.box(0,1,0,8,10,6,dark);bag.box(1,10,2,2,17,3,handle);bag.box(6,10,2,7,17,3,handle);bag.box(1,17,2,7,18,3,handle);bag.box(0,0,1,2,2,5,dark);bag.box(6,0,1,8,2,5,dark);
    RG.addProp('bag',AF.meshModel(bag,{vs:1/16,anchor:[0.5,0,0.5],flat:true}),48);
    const torch=new AF.Model(4,12,4),metal=AF.col(0x29323a),lens=AF.col(0xffe6a0,{emit:0.7});
    torch.box(1,3,1,3,12,3,metal);torch.box(0,0,0,4,4,4,metal);torch.box(0,0,0,4,1,4,lens);
    RG.addProp('torch',AF.meshModel(torch,{vs:1/18,anchor:[0.5,0.75,0.5],flat:true}),16);
    const wand=new AF.Model(2,10,2),glow=AF.col(0xff8a32,{emit:1});wand.box(0,0,0,2,7,2,glow);wand.box(0,7,0,2,10,2,metal);
    RG.addProp('wand',AF.meshModel(wand,{vs:1/18,anchor:[0.5,0.85,0.5],flat:true}),12);
    for(const path of WK.paths)for(const a of path.actors)figure(a);
    WK.armed();
    AF.addLight({x:1e6,y:-1000,z:1e6,color:0xffe6a0,intensity:0,range:1.2,night:false,kind:'guard-torch',enabled:false});
    torchLight=AF.lights[AF.lights.length-1];ready=true;
  };
  const figure=(a)=>a.fig||(a.fig=AF.peopleKit.figure(a.look));
  // held models of every gun an actor carries, as shared props ('gun:' + id); 77-combat and 81 call it again after arming someone new
  const gunProp=WK.gunProp=(weapon)=>{
    const CB=AF.combat,id=CB&&CB.npcGun?CB.npcGun(weapon):null;if(!id)return null;const key='gun:'+id;
    if(!RG.hasProp(key)){const g=CB.heldGeo(id);if(!g)return null;RG.addProp(key,g,24);}return key;
  };
  WK.armed=()=>{for(const path of WK.paths)for(const a of path.actors)if(a.weapon)gunProp(a.weapon);for(const id of ['revolver','tommy','lmg'])gunProp(id);};
  const IDLE=['look',null,'hands',null,'listen',null,'look',null];
  // one actor's figure this frame: pose (when due), props, instance
  const show=(path,a,dt,t)=>{
    const f=figure(a),P=f.P,M=f.M,J=RG.J,cam=AF.camera.position,pose=a.look.pose,CB=AF.combat,R=a.rx,down=a.tilt<-0.02&&R&&R.fall>0;
    f.x=a.x;f.y=a.y+a.lift;f.z=a.z;f.yaw=a.yaw;f.pitch=a.carried?Math.PI/2:a.tilt;f.roll=0;
    const due=f.lodAt(cam,dt),id=a.idx*1.7+path.idx*0.61,aim=a.tilt||a.dead||a.unconscious?0:(a.aim||0),cls=a.weapon&&CB?CB.holdCls(CB.npcGun(a.weapon)):null;
    if(due){
      WK.stats.posed++;
      if(a.carried){   // over somebody's shoulder: folded at the hips, limbs hanging
        P.fill(0);P[J.TX]=1.25;P[J.HX]=0.5;P[J.THL]=-1.0;P[J.THR]=-1.15;P[J.KNL]=0.5;P[J.KNR]=0.35;P[J.ALX]=-1.5+Math.sin(t*5)*0.06;P[J.ARX]=-1.35+Math.sin(t*5+1)*0.06;P[J.ELL]=P[J.ELR]=-0.25;P[J.FTL]=P[J.FTR]=0.5;
      }else if(R&&a.rxOn&&(R.down>0||R.fall>0.02)){f.step(due,t,id);RG.fall(P,M,R.fall,id*10|0,a.tilt>0);f.lx=NaN;}
      else if(pose==='dance'&&!(R&&a.rxOn&&R.fear>0))RG.dance(P,M,t+a.idx*0.13,a.idx*3+path.idx);
      else if(pose==='ride'){RG.ride(P,M,t);if(cls){const H=RG.H;H.cls='pistol';H.w=1;H.aim=1;H.run=H.rk=H.pitch=H.rec=H.sway=0;RG.hold(f,H);}}
      else{
        f.crouch=RG.damp(f.crouch,a.low?0.9:0,8,due);f.step(due,t,id);const still=f.k<0.3,fear=R&&a.rxOn&&R.fear>0;
        if(fear)f.act(a.moving?null:'cower',due,t,id);
        else if(pose==='marshal'&&aim<=0)f.act(/^airport/.test(path.name)?'marshal':'work',due,t,id);
        else f.act(still&&aim<=0&&!a.torch&&!a.bag?(a.talk?'talk':IDLE[((id*7|0)+Math.floor(t/9+a.idx*0.37))&7]):null,due,t,id);
        f.aim+=(aim-f.aim)*Math.min(1,due*10);
        if(cls){const H=RG.H,two=cls!=='pistol';H.cls=cls;H.w=1;H.aim=AF.smooth(0.25,1,f.aim);H.run=two?(f.v>2?1:0)*(1-H.aim):1-Math.min(1,f.aim*2.5);H.rk=0;H.pitch=a.aimP||0;H.rec=Math.max(0,1-(AF.clock.t-(a.shotT||-9))*6);H.sway=Math.sin(t*1.7+id)*0.006;if(two||f.aim>0.05||!a.torch)RG.hold(f,H);}
        if(a.torch)RG.gesture.torch(P,M,t,1);
        if(R&&a.rxOn&&R.st>0){const k=Math.sin(Math.min(1,R.st/0.7)*Math.PI);P[J.HX]-=0.3*k;P[J.ALX]-=0.7*k;P[J.ARX]-=0.5*k;P[J.ELL]-=0.5*k;P[J.KNL]+=0.35*k;P[J.THL]-=0.2*k;P[J.HY]-=0.05*k;}
        if(a.bag){P[J.ARX]=0.42;P[J.ARZ]=-0.16;P[J.ART]=0;P[J.ELR]=-0.12;}
      }
    }
    f.draw();
    if(f.d2>8100)return;
    if(cls&&f.lod<3){const key=gunProp(a.weapon);if(key&&!a.carried)RG.prop(key,RG.hand(f,true,hand,!(a.tilt<-0.4)));}
    if(a.torch&&!down)RG.prop('torch',RG.hand(f,false,hand,false));
    if(a.bag&&!(a.lift>0.03)){const c=Math.cos(a.yaw),s=Math.sin(a.yaw);hand.makeRotationFromEuler(euler.set(-0.32,a.yaw,0));hand.setPosition(a.x-0.42*c-0.42*s,a.y,a.z+0.42*s-0.42*c);RG.prop('bag',hand);}
    if(pose==='marshal'&&f.gid==='marshal'&&f.g>0.5){RG.prop('wand',RG.hand(f,true,hand,false));RG.prop('wand',RG.hand(f,false,hand,false));}
  };
  void local;
  const update=WK.update=(dt,time)=>{
    // WK.reach (77-combat: 2.2 through a sniper scope) widens every path's active / drawn radius, so a scoped target far off is there to hit
    if(!ready)return;const camera=AF.camera.position,reach=WK.reach>1?WK.reach:1;let active=0,count=0;WK.stats.posed=0;
    for(const path of WK.paths){
      const R2=(path.activeRadius*reach)**2;
      path.active=path.enabled&&WK.distance2(path,camera)<=R2;
      if(path.enabled&&!path.active)for(const a of path.actors)if(a.ctl&&(a.ctl.x-camera.x)**2+(a.ctl.y-camera.y)**2+(a.ctl.z-camera.z)**2<=R2){path.active=true;break;}
      if(path.active)active++;
    }
    WK.stats.active=active;
    if(active)for(const path of WK.paths){if(!path.active)continue;
      const R2=(path.activeRadius*reach)**2;
      for(const actor of path.actors){
        WK.step(path,actor,dt,time);if(actor.gap>0)continue;
        const distance2=(actor.x-camera.x)**2+(actor.y-camera.y)**2+(actor.z-camera.z)**2;if(distance2>R2)continue;
        show(path,actor,dt,time);count++;
      }
    }
    WK.stats.visible=count;
  };
  AF.onBuild('path-walkers',960,build);AF.onTick('path-walkers',305,update);
  AF.onTick('walker-torch',710,(dt)=>{
    if(!torchLight)return;
    if((torchAcc-=dt)<=0){
      torchAcc=1/15;torchGuard=null;let best=90*90;const cp=AF.camera.position;
      for(const path of WK.paths)if(path.active)for(const a of path.actors)if(a.torch&&!WK.isDown(a)){
        const d=(a.x-cp.x)**2+(a.y-cp.y)**2+(a.z-cp.z)**2;if(d<best){best=d;torchGuard=a;}
      }
      if(torchGuard){
        const a=torchGuard,t=a.torch,s=Math.sin(a.yaw),c=Math.cos(a.yaw);torchDist=Math.min(3.5,(t.range??9)*0.42);
        while(torchDist>0.6&&!AF.segClear(a.x,a.y+(t.eye??1.35),a.z,a.x+s*torchDist,a.y+0.18,a.z+c*torchDist))torchDist-=0.4;
      }
    }
    const a=torchGuard;
    if(!a||WK.isDown(a)){torchLight.enabled=false;torchLight.intensity=0;torchLight.x=torchLight.z=1e6;}
    else{
      const t=a.torch,s=Math.sin(a.yaw),c=Math.cos(a.yaw),range=t.range??9,cone=AF.clamp(t.cone??0.8,0.1,0.99),d=torchDist;
      torchLight.enabled=d>0.6;torchLight.intensity=d>0.6?0.85:0;
      torchLight.x=a.x+s*d;torchLight.y=a.y+0.18;torchLight.z=a.z+c*d;
      torchLight.range=Math.min(1.2,d*Math.sqrt(1-cone*cone)*0.85/1.6,(range-d)/1.6);
      if(!torchLight.enabled)torchLight.x=torchLight.z=1e6;
    }
    // The pool only repositions a fixture when reassigning it; this one follows its existing slot without another light/program.
    if(AF.atmos&&AF.atmos.pool)for(const pl of AF.atmos.pool)if(pl.userData.src===torchLight){
      pl.position.set(torchLight.x,torchLight.y,torchLight.z);pl.distance=torchLight.range*1.6;
      if(!torchLight.enabled)pl.intensity=0;
    }
  });
  AF.test('walkers: local activation, far freeze, everyone drawn by the shared rig',()=>{
    const camera=AF.camera.position.clone(),path=WK.paths[0];if(!path)return{ok:false,info:'no paths'};
    try{AF.camera.position.set(path.minX,2,path.minZ);update(0.1,1);const active=path.active&&WK.stats.visible>0,actor=path.actors[0],before=actor.s;const queued=RG.batches.reduce((n,b)=>n+(b.mesh.castShadow?0:b.n),0),shown=WK.stats.visible;AF.camera.position.set(10000,10000,10000);update(0.1,2);return{ok:active&&!path.active&&actor.s===before&&WK.stats.visible===0&&queued>=shown,info:'near '+active+' ('+shown+' figures, '+queued+' queued), far frozen '+(actor.s===before)};}
    finally{AF.camera.position.copy(camera);update(0,AF.clock.w);}
  });
  AF.test('walkers: dwell, pingpong and flow keep the shared timetable',()=>{
    const path={idx:999,points:[[0,0,0],[1,0,0],[2,0,0]],lengths:new Float64Array([0,1,2]),waits:new Float64Array([0,1,1]),speed:1,length:2,mode:'pingpong',count:1},actor={s:0,dir:1,wait:0,gap:0,gap0:3,idx:0,lag:0,ph:0,look:{}};
    const tl=timeline(path),w0=-AF.whash(999,54)*tl.T;   // tau 0 at w0
    placeAt(path,actor,w0+0.5);const half=Math.abs(actor.s-0.5)<1e-6&&actor.moving;placeAt(path,actor,w0+1.5);const dwell=actor.s===1&&!actor.moving;
    placeAt(path,actor,w0+4.5);const reverse=actor.dir===-1&&actor.moving,s1=actor.s;placeAt(path,actor,w0+4.5);const same=actor.s===s1;
    path.mode='flow';path.tl=null;const T=timeline(path).T,w1=-AF.whash(999,54)*T;placeAt(path,actor,w1+T+1);
    return{ok:half&&dwell&&reverse&&same&&actor.gap>0,info:'mid-leg '+half+', dwell '+dwell+', reverse '+reverse+', repeatable '+same+', flow gap '+actor.gap.toFixed(2)};
  });
  AF.test('walkers: death and unconsciousness persist separately from a timed knock',()=>{
    const path={points:[[0,0,0]],speed:0,length:0},a={s:0,look:{},lag:0};
    WK.knock(a,0,1,0,0.1);for(let i=0;i<20;i++)WK.step(path,a,0.1,i/10);
    const temporary=!WK.isDown(a);
    WK.sleep(a);WK.step(path,a,100,100);const sleep=a.unconscious&&!a.dead&&WK.isDown(a);
    WK.kill(a);WK.knock(a,1,0,2,0.1);WK.stagger(a,1,0);WK.step(path,a,3600,3700);
    const dead=a.dead&&!a.unconscious&&WK.isDown(a)&&a.tilt<-1.5;
    WK.revive(a);WK.step(path,a,0.1,3700.1);
    return{ok:temporary&&sleep&&dead&&!WK.isDown(a),info:`timed ${temporary}, unconscious ${sleep}, permanent dead ${dead}, explicit revive ${!WK.isDown(a)}`};
  });
  AF.test('walkers: an airport passenger is knocked flat, gets up and rejoins the path',()=>{
    const path=WK.paths.find(p=>/^airport-/.test(p.name)&&p.speed>0&&p.actors.some(a=>!a.look.pose));if(!path)return{ok:false,info:'no airport path'};
    const camera=AF.camera.position.clone();
    try{
      AF.camera.position.set(path.minX,2,path.minZ);update(0.1,1);
      const a=path.actors.find(q=>!q.look.pose&&!(q.gap>0))||path.actors[0],found=WK.near(a.x,a.z,1).includes(a);
      WK.knock(a,1,0,3,1);for(let i=0;i<8;i++)update(0.1,1+i*0.1);const down=WK.isDown(a)&&a.tilt<-1.2;
      for(let i=0;i<90;i++)update(0.1,2+i*0.1);const up=!a.rxOn&&!a.tilt;
      return{ok:found&&down&&up,info:'near '+found+', down '+down+', back on path '+up};
    }finally{AF.camera.position.copy(camera);update(0,AF.clock.w);}
  });
}
}catch(error){AF.partError('54-walkers.js',error);}