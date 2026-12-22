// The binary contains Unity's baked vertices, collision boxes and traversable spawn pools.
export function readForest(buffer) {
  const view = new DataView(buffer);
  let at = 0;
  const int = () => { at += 4; return view.getUint32(at - 4, true); };
  const f = () => { at += 4; return view.getFloat32(at - 4, true); };
  const vec = () => [f(), f(), f()];
  const list = read => Array.from({length: int()}, () => read());
  function name() {
    const n = view.getUint8(at++);
    at += n;
    return new TextDecoder().decode(new Uint8Array(buffer, at - n, n));
  }
  if (int() !== 0x53463201) throw Error("森のデータの形式を確認してください。");
  const meshes = {};
  for (const mesh of list(() => {
    const label = name(), kind = int(), count = int(), length = int();
    const vertices = new Uint8Array(buffer, at, count * 32); at += vertices.length;
    const indices = new Uint8Array(buffer, at, length * 2); at += indices.length;
    return {label, kind, vertices, indices, count, length};
  })) meshes[mesh.label] = mesh;

  const boxes = list(() => {
    const label = name(), [x, y, z] = vec(), [rx, ry, rz] = vec();
    const right = vec(), up = vec(), forward = vec();
    // All tilted boxes in the scene are planks or railings, pitched about their local X axis.
    const a = right[0], b = right[2], slope = forward[1] / up[1];
    return {label, x, y, z, a, b, rx, ry: ry/up[1], rz: rz*up[1], slope};
  });
  const bridges = list(() => {
    const [x,,z] = vec(), [x2,,z2] = vec();
    const length = Math.hypot(x2-x, z2-z);
    return {x, z, length, ax: (x2-x)/length, az: (z2-z)/length};
  });
  const stones = list(() => list(vec));
  const pools = {};
  for (const k of ["entrance","high","paths","clearings","all"]) pools[k] = list(() => [f(),f()]);
  if (at !== buffer.byteLength || meshes["Forest floor"].count !== 201*226)
    throw Error("森のデータを読み込めませんでした。");
  return {meshes, boxes, bridges, stones, pools};
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const range = (a,b) => a + Math.random() * (b-a);
const pick = pool => pool[Math.floor(Math.random()*pool.length)];
const key = (x,z) => Math.floor(x/5)*100 + Math.floor(z/5);

export class World {
  constructor(data) {
    this.data = data;
    const {vertices, count} = data.meshes["Forest floor"];
    const view = new DataView(vertices.buffer, vertices.byteOffset, vertices.length);
    this.heights = new Float32Array(count);
    this.trail = new Float32Array(count);
    for (let i=0;i<count;i++) {
      this.heights[i] = view.getFloat32(i*32+4,true);
      this.trail[i] = (view.getUint8(i*32+28)/255-.5)/.33;
    }
    this.cells = new Map();
    this.empty = [];
    for (const box of data.boxes) {
      const r = Math.hypot(box.rx,box.rz) + 1.2;
      if (r > 25) continue; // outer walls use the playable bounds in move()
      for (let i=Math.floor((box.x-r)/5);i<=Math.floor((box.x+r)/5);i++)
        for (let j=Math.floor((box.z-r)/5);j<=Math.floor((box.z+r)/5);j++) {
          const id = i*100+j;
          if (!this.cells.has(id)) this.cells.set(id,[]);
          this.cells.get(id).push(box);
        }
    }
  }
  nearby(x,z) { return this.cells.get(key(x,z)) || this.empty; }

  // Interpolate the same triangle diagonal as ForestTerrain.Sample.
  sample(x,z,field=this.heights) {
    const px=clamp((x+39)*2.5,0,200), pz=clamp((z+23)*2.5,0,225);
    const i=Math.min(199, Math.floor(px)), j=Math.min(224,Math.floor(pz));
    const u=px-i, v=pz-j, n=j*201+i;
    return u+v<=1 ? field[n]*(1-u-v)+field[n+1]*u+field[n+201]*v :
      field[n+202]*(u+v-1)+field[n+1]*(1-v)+field[n+201]*(1-u);
  }
  gradient(x,z) {
    return [(this.sample(x+.4,z)-this.sample(x-.4,z))/.8,
            (this.sample(x,z+.4)-this.sample(x,z-.4))/.8];
  }
  // Highest surface reachable from the current height. Passing under a deck keeps the river floor.
  floor(x,z,maxY=Infinity,radius=.02) {
    let h=this.sample(x,z);
    for(const b of this.nearby(x,z)) {
      if(b.label!=="Bridge deck" && b.label!=="Stepping stone") continue;
      const dx=x-b.x, dz=z-b.z, d=-b.b*dx+b.a*dz;
      if(Math.abs(dx*b.a+dz*b.b)>b.rx+radius || Math.abs(d)>b.rz+radius) continue;
      const top=b.y+b.ry+d*b.slope;
      if(top>h && top<=maxY) h=top;
    }
    return h;
  }
  collision(x,y,z,radius=.29,height=1.2) {
    for(const b of this.nearby(x,z)) {
      const dx=x-b.x, dz=z-b.z, d=-b.b*dx+b.a*dz;
      const v=Math.max(0,Math.abs(d)-b.rz);
      const u=Math.max(0,Math.abs(b.a*dx+b.b*dz)-b.rx);
      if(u*u+v*v>radius*radius) continue;
      const center=b.y+b.slope*d;
      if(center-b.ry>=y+height || center+b.ry<=y+.005) continue;
      if((b.label==="Stepping stone" || b.label==="Bridge deck") && center+b.ry<=y+.34) continue;
      return true;
    }
    return false;
  }

  move(p,dx,dz,dt) {
    const step=p.grounded ? .34 : .085;
    const tryMove=(x,z)=>{
      if(x< -33.71 || x>35.71 || z< -17.71 || z>61.71) return false;
      const base=this.sample(x,z), old=this.sample(p.x,p.z);
      const delta=Math.hypot(x-p.x,z-p.z);
      if(base>p.y+step || (base>p.y+.006 && base-old>delta*1.08)) return false;
      const ground=this.floor(x,z,p.y+step,.2);
      if(this.collision(x,Math.max(p.y,ground),z)) return false;
      p.x=x; p.z=z;
      if(ground>p.y) p.y=ground;
      return true;
    };
    if((dx || dz) && !tryMove(p.x+dx,p.z+dz)) {
      if(dx) tryMove(p.x+dx,p.z);
      if(dz) tryMove(p.x,p.z+dz);
    }
    const ground=this.floor(p.x,p.z,p.y+.08,.2);
    const wasGrounded=p.grounded;
    const vy=p.vy;
    p.vy=Math.max(-24,p.vy-21*dt);
    let next=p.y+.5*(p.vy+vy)*dt;
    if(p.vy>0) {
      for(const b of this.nearby(p.x,p.z)){
        if(b.label!=="Bridge deck") continue;
        const dx=p.x-b.x, dz=p.z-b.z, d=-b.b*dx+b.a*dz;
        if(Math.abs(dx*b.a+dz*b.b)>b.rx+.2 || Math.abs(d)>b.rz+.2) continue;
        const ceiling=b.y-b.ry+d*b.slope-1.2;
        if(p.y<=ceiling && next>ceiling) { next=ceiling; p.vy=0; }
      }
    }
    p.grounded=next<=ground+.001 || (wasGrounded && ground>=next-.18);
    if(p.grounded) {p.y=ground; p.vy=0;} else p.y=next;
  }
  onBridge(x,z,margin=0) {
    return this.data.bridges.some(b=>{
      const dx=x-b.x,dz=z-b.z,d=dx*b.ax+dz*b.az;
      return d>=-margin && d<=b.length+margin && Math.abs(dx*b.az-dz*b.ax)<1.24+margin;
    });
  }
  mapPixels() {
    const out=new Uint8ClampedArray(140*160*4);
    for(let j=0;j<160;j++) for(let i=0;i<140;i++){
      const x=-34+(i+.5)*.5,z=62-(j+.5)*.5,h=this.sample(x,z),u=clamp(h/8,0,1);
      let c=[29+74*u,72+67*u,63+24*u];
      if(this.sample(x,z,this.trail)<-.27) c=c.map((a,k)=>a*.6+[195,157,98][k]*.4);
      if(h<-.1) c=[67,149,181];
      if(this.onBridge(x,z)) c=[192,142,88];
      out.set([...c,255],4*(j*140+i));
    }
    return out;
  }
  scatter() {
    const leaves=[], {bridges,stones,pools}=this.data;
    const put=(x,y,z,gap)=>{
      if(leaves.some(l=>(l.x-x)**2+(l.z-z)**2<gap**2))return false;
      leaves.push({x,y,z,taken:false});
      return true;
    };
    for(const b of bridges) {
      const t=range(.16,.84)*b.length, v=range(-.38,.38);
      const x=b.x+t*b.ax-v*b.az,z=b.z+t*b.az+v*b.ax;
      put(x,this.floor(x,z),z,3.6);
    }
    for(const row of stones) {
      const [x,y,z]=pick(row);
      put(x+range(-.18,.18),y,z+range(-.18,.18),3.4);
    }
    const fill=(pool,target,gap)=>{
      for(let tries=0;tries<1800 && leaves.length<target;tries++){
        const q=pick(pool), x=q[0]+range(-.35,.35), z=q[1]+range(-.35,.35), h=this.sample(x,z);
        if(h<-.01 || this.onBridge(x,z,1) || Math.hypot(...this.gradient(x,z))>.72 ||
           this.collision(x,h,z,.66) || this.floor(x,z) > h+.02) continue;
        put(x,h,z,gap);
      }
    };
    fill(pools.entrance,10,3.2);
    fill(pools.high,24,4.2);
    fill(pools.paths,49,4);
    fill(pools.clearings,72,4.3);
    fill(pools.all,72,3.15);
    if(leaves.length!==72) throw Error("双葉の配置に失敗しました。もう一度お試しください。");
    return leaves;
  }
}
