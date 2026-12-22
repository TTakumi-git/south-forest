import {clamp} from "./world.js";

const vertexSource=`#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec2 texCoord;
layout(location=2) in vec2 billboard;
layout(location=3) in vec4 vertexColor;
layout(location=4) in vec3 instancePos;
out vec3 world,anchor;
out vec2 uv0;
out vec4 tint;
uniform vec3 eye,offset,right,up,forward;
uniform float kind,clock,day,scale;
uniform vec2 rotation,gradient;
void main(){
    vec3 p=position*scale;
    p.y+=dot(gradient,p.xz);
    p.xz=mat2(rotation.x,-rotation.y,rotation.y,rotation.x)*p.xz;
    p+=offset;
    if(kind==9.0) p+=instancePos;
    anchor=p;
    if(kind==6.0) p+=eye;
    vec2 size=billboard*scale;
    if(kind==10.0){
        float t=clock*1.45+p.z*5.7+p.x;
        size*=smoothstep(.68,.98,day)*clamp(.5+.62*sin(t),0.,1.);
        p+=vec3(.38*cos(t*.63),.23*sin(t*.76),.21*cos(t*.51));
    }
    p+=right*size.x+((kind==5.0 || kind==9.0)?up:vec3(0,1,0))*size.y;
    world=p;
    uv0=texCoord;
    tint=vertexColor;
    vec3 ray=p-eye;
    float z=dot(forward,ray);
    float f=1.0/tan(radians(29.0));
    const float n=.045,h=158.;
    gl_Position=vec4(dot(ray,right)*f*.5625,dot(ray,up)*f,((h+n)*z-2.0*h*n)/(h-n),z);
}`;
// Adapted from Assets/ForestTrial/Forest.shader. All textures are sampled in gamma space.
const fragmentSource=`#version 300 es
precision highp float;
in vec3 world, anchor;
in vec2 uv0;
in vec4 tint;
uniform sampler2D atlas;
uniform float kind, clock, day, lanterns;
uniform vec3 eye, walker;
uniform vec4 crop;
out vec4 color;

float hash(vec2 p) { return fract(52.982*fract(dot(p,vec2(.06711,.005837)))); }
vec3 tile(vec2 uv,vec2 cell) {
  vec2 tc=(floor(fract(uv)*96.0)+.5)/96.0;
  return texture(atlas,cell+.01+tc*.48).rgb;
}
void cut(float a) { if (a < 0.0) discard; }
void main() {
    vec3 p=world;
    vec3 col=tint.rgb;
    float dawn=1.0-smoothstep(0.0,.38,day);
    float dusk=smoothstep(.55,.99,day);
    vec3 mist=mix(vec3(.46,.82,.88),vec3(1.0,.87,.73),dawn);
    mist=mix(mist,vec3(.96,.49,.43),dusk);
    if (kind==10.0) {
        cut(.47-length(uv0-.5));
        color=vec4(col,1.0); return;
    }
    if (kind==1.0) {
        // R is signed distance from a curved path, G is slope lighting,
        // B exposes rock on steep banks and A marks the shadow of a crossing.
        vec2 q=floor(p.xz*13.0)/13.0;
        float edge=.5+.042*sin(q.y*2.1+q.x)+.026*cos(q.x*4.3-q.y*2.7)+(hash(q)-.5)*.137;
        vec3 green=tile(uv0,vec2(0.0,.5));
        vec3 soil=tile(uv0,vec2(.5,.5));
        float trail=step(tint.r,edge);
        float cliff=step(.38+.27*hash(q),tint.b)*(1.0-trail);
        col=mix(mix(green,soil,trail),tile(uv0,vec2(0.0,0.0)),cliff);
        col*=.57+.69*tint.g;
        if(p.y<-.025) col*=vec3(.67,.87,.88);
    } else if (kind==2.0) {
        col*=tile(uv0,vec2(0.0,0.0));
        if(fract(uv0.y)>0.91) col*=vec3(.89,1.15,.72);
    } else if (kind==3.0) {
        float t=floor(clock*9.0);
        vec2 uv=p.xz*.25+vec2(.038*sin(p.z*2.0+t*.28),t*.012);
        col*=tile(uv,vec2(.5,0.0));
        float bend=smoothstep(-8.0,2.0,p.z);
        float center=2.9+bend*(5.3*sin((p.z+9.0)*.158)+1.75*sin((p.z-1.0)*.234));
        float radius=2.35+.34*sin(p.z*.39)+1.48*(1.0-smoothstep(0.0,6.0,abs(p.z-20.5)))+
            .98*(1.0-smoothstep(0.0,5.0,abs(p.z-56.0)));
        float shore=radius-abs(p.x-center);
        if(shore<.30+.15*sin(17.0*p.z+t*.2) || hash(floor(p.xz*vec2(4.0,18.0))+floor(t*.33))>.996)
            col=mix(col,vec3(.80,1.0,1.0),.8);
    } else if (kind==4.0 || kind==5.0 || kind==8.0 || kind==9.0) {
        vec4 art=texture(atlas,uv0*crop.zw+crop.xy);
        cut(art.a-0.48);
        col*=art.rgb;
    } else if (kind==6.0) {
        vec3 sky=texture(atlas,uv0).rgb;
        float high=smoothstep(.37,.79,uv0.y);
        float cloud=smoothstep(.55,1.0,sky.r);
        // Pink streaks at sunrise and amber cloud banks at dusk.
        vec3 sunlit=mix(vec3(1.0,.71,.49),vec3(.51,.69,.97),high);
        vec3 sunset=mix(vec3(1.0,.48,.24),vec3(.34,.22,.59),high);
        vec3 cloudColor=mix(vec3(1.0,.95,.77),vec3(1.0,.67,.44),dusk);
        vec3 warm=mix(mix(sunlit,sunset,dusk),cloudColor,cloud);
        warm*=mix(vec3(.45,.49,.66)+sky*.6,vec3(1.0,1.0,1.0),smoothstep(.3,.44,uv0.y));
        sky=mix(sky,warm,dawn*.74+dusk);
        vec3 sun=normalize(vec3(.55-1.18*day,.17+.74*sin(day*3.14159),1.0));
        float r=length(normalize(p-eye)-sun);
        sky+=vec3(.54,.41,.19)*(1.0-smoothstep(0.0,.23,r));
        if(r<.046) sky=vec3(1.0,1.0,.84);
        color=vec4(sky,1.0); return;
    } else if (kind==7.0) {
        float grain=hash(floor(uv0*vec2(6.0,10.0)));
        float border=min(uv0.y,1.0-uv0.y);
        col*=.92+.2*grain;
        if(uv0.x>0.0 && uv0.x<1.0) {
            if(border<.068) col*=.55;
            else if(uv0.y<.2) col*=1.21;
            if(abs(uv0.y-.5)<.08 && abs(abs(uv0.x-.5)-.41)<.017) col*=.43;
        }
    }
    if(kind==9.0){
        float pulse=.8+.2*sin(clock*4.0+p.x+p.z);
        col=mix(col,vec3(1.0,.94,.36),dusk*.39);
        col+=vec3(.23,.18,.04)*pulse;
        col=mix(col,mist,.65*smoothstep(19.0,53.0,length(p-eye)));
    } else if(kind!=5.0){
        // Fade foreground obstructions along the perspective sightline to the child.
        vec3 ray=walker+vec3(0.0,.69,0.0)-eye;
        vec3 delta=p-eye;
        float t=dot(delta,ray)/max(dot(ray,ray),.01);
        if(kind==4.0 || kind==8.0) {
            // Remove a whole foreground card rather than cutting a hole in a trunk.
            vec2 baseOffset=anchor.xz-eye.xz;
            float a=dot(baseOffset,ray.xz)/max(.01,dot(ray.xz,ray.xz));
            if(a<1.0 && a>-.01) {
                float edge=length(baseOffset-ray.xz*a);
                float radius=mix(1.5,4.3,1.0-a)+(kind==8.0?1.8:0.0);
                cut(smoothstep(radius,radius+.65,edge)-hash(floor(gl_FragCoord.xy))-.001);
            }
            cut(length(delta)-1.85);
        }
        if(kind!=1.0 && kind!=3.0 && t<1.01 && (p.y>walker.y+.035 || kind==4.0 || kind==8.0)){
            float gap=length(delta-t*ray);
            float fade=smoothstep(.88,1.18,gap-1.35*(1.0-clamp(t,0.0,1.0)));
            if(fade<1.0) cut(fade-hash(floor(gl_FragCoord.xy))-.001);
        }
        vec2 r=floor(p.xz*9.0)/9.0;
        vec2 s=r+vec2(7.0*day,3.0*day);
        float light=sin(s.x*1.9+s.y)+cos(s.y*1.82-s.x*.91)+.56*sin(4.0*s.x+3.0*s.y)+.27*hash(r);
        float shade=light<-.48 ? .58 : (light<.6 ? .22 : 0.0);
        if(kind==7.0) shade*=.48;
        if(kind==8.0) shade*=.32;
        if(kind==1.0) shade=mix(shade,.88,tint.a);
        col*=mix(vec3(1.04,1.0,.97),vec3(.52,.71,.87),shade);
        vec3 daylight=mix(vec3(1.0,1.0,1.0),vec3(1.11,.94,.8),dawn);
        vec3 amber=mix(vec3(1.15,.58,.42),vec3(.63,.38,.65),shade);
        // The windows and lanterns stay bright as the surrounding woods darken.
        float windows=kind==8.0 ? smoothstep(.67,.98,col.r)*smoothstep(.34,.7,col.g) : 0.0;
        col=col*mix(daylight,amber,dusk)+vec3(.08,.03,.09)*dusk;
        col+=vec3(.19,.32,.05)*windows*dusk;
        if(lanterns>0.0 && kind==1.0 && r.y<-5.0){
            float row=abs(r.x+1.85)-1.1;
            float trail=smoothstep(-15.0,-14.0,r.y)*(1.0-smoothstep(-14.0+min(24.0,lanterns)*.32,-12.0+min(24.0,lanterns)*.32,r.y));
            col+=vec3(.48,.44,.06)*trail*(1.0-smoothstep(0.0,.95,abs(row)));
        }
        col=mix(col,mist,smoothstep(14.0,56.0,length(delta))*.84);
    }
    color=vec4(col,1.0); return;
}`;

const deg=Math.PI/180;
const boots=[
  [[177,300],[479,300],[775,300],[1073,271]],
  [[175,599],[482,598],[785,595],[1080,571]],
  [[176,900],[483,900],[781,896],[1080,871]],
  [[184,1218],[485,1219],[784,1222],[1086,1185]]
];

export function camera(game,dt) {
  const p=game.player;
  if(game.stage!=="walk") return {eye:[-2.1,3.05,-4.1], yaw:201*deg, pitch:6.5*deg};
  const yaw=game.yaw*deg, pitch=game.pitch*deg;
  game.followY+=(p.y-game.followY)*(1-Math.exp(-(p.grounded?16:6)*dt));
  const y=p.y+2.35+clamp(game.followY-p.y,-.6,.34), arm=Math.cos(pitch)*10.2;
  const eye=[p.x-Math.sin(yaw)*arm,y+Math.sin(pitch)*10.2,p.z-Math.cos(yaw)*arm];
  let lift=0;
  for(let j=1;j<=12;j++) {
    const t=j/12;
    const ground=game.world.sample(p.x+(eye[0]-p.x)*t,p.z+(eye[2]-p.z)*t);
    lift=Math.max(lift,(ground+.42-((p.y+.46)*(1-t)+eye[1]*t))/t);
  }
  game.lift=Math.max(lift,game.lift-dt*7);
  eye[1]+=game.lift;
  return {eye,yaw,pitch:Math.atan2(eye[1]-y,arm)};
}

export function makeRenderer(canvas,world,images) {
  const gl=canvas.getContext("webgl2",{alpha:false,antialias:false,depth:true});
  if(!gl) throw Error("WebGL 2 が無効です。ブラウザのグラフィック設定を確認してください。");
  const program=gl.createProgram();
  for(const [type,src] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const u={};
  for(const k of ["kind","clock","day","lanterns","eye","walker","crop","scale","offset",
                   "right","up","forward","gradient","rotation"]) u[k]=gl.getUniformLocation(program,k);

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  const textures={};
  for(const [name,img] of Object.entries(images)){
    const tex=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,tex);
    if(img) gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
    else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
    for(const field of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,field,gl.NEAREST);
    for(const field of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,field,gl.CLAMP_TO_EDGE);
    textures[name]=tex;
  }

  const atlas=["white","Land","Land","Land","Grove","white","Valley","white","Landmarks","Grove","white"];
  const batches=world.data.meshes;
  const instances=new Float32Array(72*3);
  const leaves=gl.createBuffer();
  for(const m of Object.values(batches)){
    m.vao=gl.createVertexArray();
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,m.vertices,gl.STATIC_DRAW);
    for(const [i,count,type,offset] of [[0,3,gl.FLOAT,0],[1,2,gl.FLOAT,12],[2,2,gl.FLOAT,20],[3,4,gl.UNSIGNED_BYTE,28]]){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,count,type,i===3,32,offset);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,m.indices,gl.STATIC_DRAW);
    if(m.kind===9){
      gl.bindBuffer(gl.ARRAY_BUFFER,leaves);
      gl.bufferData(gl.ARRAY_BUFFER,instances.byteLength,gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4,3,gl.FLOAT,false,12,0);
      gl.vertexAttribDivisor(4,1);
    }
  }
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clearColor(.52,.81,.95,1);
  const full=[0,0,1,1], flat=[0,0];
  function draw(label,x=0,y=0,z=0,scale=1,angle=0,crop=full,gradient=flat,n=1) {
    const m=batches[label];
    gl.bindVertexArray(m.vao);
    gl.uniform1f(u.kind,m.kind);
    gl.uniform3f(u.offset,x,y,z);
    gl.uniform2f(u.rotation,Math.cos(angle),Math.sin(angle));
    gl.uniform2fv(u.gradient,gradient);
    gl.uniform1f(u.scale,scale);
    gl.uniform4fv(u.crop,crop);
    gl.bindTexture(gl.TEXTURE_2D,textures[label==="Chibi"?"Boy-Chibi":atlas[m.kind]]);
    gl.drawElementsInstanced(gl.TRIANGLES,m.length,gl.UNSIGNED_SHORT,0,n);
  }
  return (game,dt)=>{
    const p=game.player, {eye,yaw,pitch}=camera(game,dt);
    const sx=Math.sin(yaw),cx=Math.cos(yaw),sy=Math.sin(pitch),cy=Math.cos(pitch);
    const home=game.stage==="return" || game.stage==="results";
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(u.eye,eye);
    gl.uniform3f(u.right,cx,0,-sx);
    gl.uniform3f(u.up,sx*sy,cy,cx*sy);
    gl.uniform3f(u.forward,sx*cy,-sy,cx*cy);
    gl.uniform3f(u.walker,p.x,p.y,p.z);
    gl.uniform1f(u.day,game.elapsed/180);
    gl.uniform1f(u.lanterns,home?game.collected:0);
    gl.uniform1f(u.clock,game.clock);
    for(const name of ["Forest floor","Brook","Tree shadows","Footbridges","Rock","Landmarks","Understory","Valley skyline"])
      draw(name);
    if(game.elapsed>122) draw("Fireflies");

    let n=0;
    for(const [i,l] of game.leaves.entries()){
      if(l.taken) continue;
      instances[n++]=l.x;
      instances[n++]=l.y+(home?0:.17+.085*Math.sin(game.elapsed*3+i));
      instances[n++]=l.z;
    }
    if(n) {
      gl.bindBuffer(gl.ARRAY_BUFFER,leaves);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,instances,0,n);
      draw("Leaf 1",0,0,0,home ? .58:1,0,full,flat,n/3);
    }

    const ground=world.floor(p.x,p.z,p.y+.1,.18);
    const slope=Math.abs(ground-world.sample(p.x,p.z))<.03 && ground>-.12 ? world.gradient(p.x,p.z) : flat;
    draw("Landing marker",p.x,Math.max(-.094,ground+.023),p.z,clamp(1.14-(p.y-ground)*.24,.55,1.14),0,full,slope);
    if(game.dash>0)draw("Dash streaks",p.x,p.y,p.z,1,p.heading*deg);
    const a=((p.heading-game.yaw)%360+540)%360-180, abs=Math.abs(a);
    const row=abs<33?2:abs<113?1:abs<158?3:0;
    const frame=!p.grounded?3:Math.hypot(p.vx,p.vz)<.18?0:[1,0,2,0][Math.floor(game.phase)%4];
    const [ox,oy]=boots[row][frame], w=a<0 && (row===1 || row===3)?-280:280;
    const boy=images["Boy-Chibi"];
    const crop=[(ox-w*.5)/boy.width,1-(oy+6)/boy.height,w/boy.width,280/boy.height];
    draw("Chibi",p.x,p.y+(p.grounded && frame ? .052:0),p.z,1,0,crop);
    const s=game.spark;
    if(s && s.t>0)draw("Twin leaf sparkles",s.x,s.y+(.47-s.t)*1.7,s.z,.42+Math.sin(Math.PI*s.t/.47));
  };
}
