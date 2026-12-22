import {clamp} from "./world.js";

const deg=Math.PI/180;
const homeX=-1.85;
const landmarks=[
  [-22,7.6,22,6,"風車の丘　　ここから家の屋根が見えるかな。"],
  [23,8.25,39,6,"鈴の木　　風が吹くたび、ちりん、ちりん。"],
  [-10.8,4.05,55,4,"森の門　　ふたりもこの道を通って帰るんだ。"]
];

export class Day {
  constructor(world) {
    this.world=world;
    this.best=0;
    this.clock=0;
    this.morning();
  }
  reset(z,yaw,heading) {
    this.player={x:homeX,y:.025,z,heading,vx:0,vy:0,vz:0,grounded:true};
    this.yaw=yaw;
    this.pitch=12;
    this.phase=this.dash=this.cooldown=this.jumpBuffer=this.lift=this.followY=0;
    this.dashQueued=false;
    this.grace=.1;
    this.spark=null;
    this.paused=false;
  }
  morning() {
    this.stage="morning";
    this.elapsed=this.collected=this.walkTime=0;
    this.leaves=[];
    this.visited=new Set();
    this.noteUntil=0;
    this.reset(-13.8,180,0);
  }
  begin() {
    if(this.stage!=="morning" && this.stage!=="results")return;
    this.morning();
    this.leaves=this.world.scatter();
    this.reset(-5.8,0,0);
    this.stage="walk";
  }
  returnHome() {
    this.stage="return";
    this.elapsed=180;
    this.record=this.collected>this.best;
    this.best=Math.max(this.collected,this.best);
    this.reset(-8.56,180,180);
    this.player.vz=-2.6;
    this.leaves=Array.from({length:this.collected},(_,i)=>{
      const row=Math.floor(i/24);
      return {x:homeX+(i%2===0?1:-1)*(1.08+row*.63),y:.13,
              z:-14.28+(Math.floor(i/2)%12)*.64+.24*row};
    });
  }
  action(name) {
    if(name==="restart") {this.morning();return;}
    if(name==="pause" && this.stage!=="return") {this.paused=!this.paused;return;}
    if(this.paused)return;
    if(name==="start")this.begin();
    if(this.stage!=="walk")return;
    if(name==="jump")this.jumpBuffer=.14;
    if(name==="center"){this.yaw=this.player.heading;this.pitch=12;}
    if(name==="dash" && this.cooldown<=0 && this.player.grounded)this.dashQueued=true;
  }
  rotate(x,y) {
    if(this.stage!=="walk" || this.paused)return;
    this.yaw+=x;
    this.pitch=clamp(this.pitch+y,-1,47);
  }
  tick(dt,input) {
    if(this.paused)return;
    this.clock+=dt;
    if(this.stage==="walk") {
      const duration=Math.min(dt,180-this.elapsed);
      // Substep movement for low frame rates while keeping real time on the clock.
      this.elapsed+=duration;
      let simulation=Math.min(duration,.25);
      while(simulation>0){
        const step=Math.min(1/90,simulation);
        this.move(step,input);
        simulation-=step;
      }
      if(this.elapsed<180)return;
      dt-=duration;
      this.returnHome();
    }
    if(this.stage==="return") {
      this.walkTime+=dt;
      const u=clamp(this.walkTime/2.55,0,1);
      this.player.z=-8.56-5.24*u;
      this.phase=this.walkTime*8;
      if(u>=1){
        this.stage="results";
        this.player.heading=this.player.vz=0;
      }
    }
  }
  move(dt,input) {
    const p=this.player;
    this.yaw+=input.turn*115*dt;
    const yaw=this.yaw*deg, length=Math.max(1,Math.hypot(input.x,input.z));
    let dx=(input.x*Math.cos(yaw)+input.z*Math.sin(yaw))/length;
    let dz=(-input.x*Math.sin(yaw)+input.z*Math.cos(yaw))/length;
    this.cooldown-=dt;
    if(this.dashQueued){
      this.dashQueued=false;
      const a=Math.hypot(dx,dz)>.1?Math.atan2(dx,dz):p.heading*deg;
      this.dash=.14;this.cooldown=.55;
      this.burstX=Math.sin(a);this.burstZ=Math.cos(a);
    }
    if(this.dash>0){dx=this.burstX;dz=this.burstZ;}
    if(dx*dx+dz*dz>.002)p.heading=Math.atan2(dx,dz)/deg;
    if(p.grounded)this.grace=.1;
    if(this.jumpBuffer>0 && this.grace>0){
      p.vy=7.6;p.grounded=false;this.jumpBuffer=this.grace=0;
    }
    this.jumpBuffer-=dt;this.grace-=dt;
    const ax=dx*5.25-p.vx,az=dz*5.25-p.vz;
    const accel=Math.min(1,(p.grounded?38:19)*dt/Math.max(1e-6,Math.hypot(ax,az)));
    p.vx+=ax*accel;p.vz+=az*accel;
    const burst=Math.min(this.dash,dt);
    this.dash-=burst;
    this.world.move(p,p.vx*(dt-burst)+dx*12*burst,p.vz*(dt-burst)+dz*12*burst,dt);
    this.phase+=dt*Math.hypot(p.vx,p.vz)*2.8+burst*9;
    if(this.spark)this.spark.t-=dt;
    for(const leaf of this.leaves){
      if(leaf.taken || (p.x-leaf.x)**2+(p.y-leaf.y)**2+(p.z-leaf.z)**2>=1.23)continue;
      this.spark={x:leaf.x,y:leaf.y+.48,z:leaf.z,t:.47};
      leaf.taken=true;
      this.collected++;
    }
    if(this.noteUntil<=this.elapsed)for(const [x,y,z,r,caption] of landmarks){
      if(this.visited.has(caption) || Math.hypot(x-p.x,y-p.y,z-p.z)>=r)continue;
      this.visited.add(caption);
      this.note=caption; this.noteUntil=this.elapsed+3.6; break;
    }
  }
  message() {
    if(this.elapsed>=170)return "帰宅まで　"+Math.ceil(180-this.elapsed)+" 秒";
    if(this.elapsed>=135 && this.elapsed<139)return "空が茜色に染まってきた。";
    if(this.elapsed>=90 && this.elapsed<94)return "お昼だ。丘の上まで行ってみよう。";
    return this.elapsed<this.noteUntil ? this.note : "";
  }
  ending() {
    const n=this.collected;
    return n===0?"玄関に、ふたりのための灯りをつけた。":
      n<10?"小さな灯りが、玄関を照らした。":
      n<24?"家の前に、光の小道ができた。":
      n<48?"夜道が、星の川みたいに輝いた。":
      n<72?"光の向こうで、ふたりが手を振った。":
      "森じゅうの星を、家に連れて帰った！";
  }
}
