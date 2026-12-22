import {readForest, World, clamp} from "./world.js";
import {Day} from "./day.js";
import {makeRenderer} from "./render.js";

const $=id=>document.getElementById(id);
const root=$("game"), view=$("view");
const pad=$("pad"), stick=pad.firstElementChild;
const keys=new Set();
const input={x:0,z:0,turn:0};
let stickX=0,stickZ=0,drag=null,stickId=null;
let game, renderer, previous, lastStage;
const assets=globalThis.forestFiles || {};
const path=name=>assets[name] || "./"+name;
const show=(id,visible)=>$(id).hidden=!visible;
const two=n=>String(n).padStart(2,"0");
const mapCtx=$("map").getContext("2d");
const mapBase=document.createElement("canvas");
mapBase.width=140; mapBase.height=160;
mapCtx.imageSmoothingEnabled=false;

function updateMap() {
  mapCtx.drawImage(mapBase,0,0,280,320);
  mapCtx.fillStyle="#c4fc83";
  for(const l of game.leaves)if(!l.taken)
    mapCtx.fillRect(Math.round((l.x+34)*4)-3,Math.round((62-l.z)*4)-3,6,6);
  const x=(game.player.x+34)*4,z=(62-game.player.z)*4,yaw=game.yaw*Math.PI/180;
  mapCtx.fillStyle="#112e33";mapCtx.fillRect(x-11,z-11,22,22);
  mapCtx.fillStyle="#ffd077";mapCtx.fillRect(x+17*Math.sin(yaw)-6,z-17*Math.cos(yaw)-6,12,12);
  mapCtx.fillStyle="#fff";mapCtx.fillRect(x-7,z-7,14,14);
}
function ui() {
  const stage=game.paused?"rest":game.stage;
  if(stage!==lastStage){
    root.className=stage;
    for(const id of ["rest","return","results"])show(id,stage===id);
    show("tools",stage!=="rest" && stage!=="return");
    show("hud",stage==="walk");
    show("opening",stage==="morning");
    if(stage==="results"){
      $("total").textContent="双葉　"+game.collected+" 本";
      $("ending").textContent=game.ending();
      $("best").textContent=(game.record?"新記録！　":"")+"最高の収穫　"+game.best+" 本";
    }
    lastStage=stage;
  }
  if(stage!=="walk")return;
  const remaining=Math.ceil(180-game.elapsed), minutes=Math.min(1079,360+Math.floor(game.elapsed*4));
  $("countdown").textContent=Math.floor(remaining/60)+":"+two(remaining%60);
  $("countdown").parentElement.classList.toggle("urgent",remaining<=20);
  $("time").textContent=(minutes<600?"朝":minutes<900?"昼":"夕")+"　"+two(Math.floor(minutes/60))+":"+two(minutes%60);
  $("progress").style.width=(game.elapsed/1.8)+"%";
  $("score").textContent=game.collected+" 本";
  $("score").style.color=game.spark?.t>0?"var(--gold)":"";
  const text=game.message();
  show("message",!!text);$("message").textContent=text;
  show("guide",game.elapsed<9 || keys.has("KeyH"));
  updateMap();
}
function release(){
  keys.clear();stickX=stickZ=0;drag=stickId=null;stick.style.transform="";
}
function act(name) {
  if(!game)return;
  if(name==="screen"){
    const req=document.fullscreenElement?document.exitFullscreen():root.requestFullscreen();
    req.catch(()=>show("screen",false));
    return;
  }
  if(["start","pause","restart"].includes(name)) {release();previous=performance.now();}
  game.action(name);
  view.focus({preventScroll:true});
  ui();
}
const bindings={KeyR:"restart",Tab:"pause",Escape:"pause",KeyC:"center",ShiftLeft:"dash",ShiftRight:"dash",
                Space:"jump",Enter:"start",NumpadEnter:"start"};
const moves=new Set(["ArrowUp","ArrowRight","ArrowLeft","ArrowDown","KeyW","KeyA","KeyS","KeyD","KeyQ","KeyE","KeyH"]);
function register() {
  show("screen",!!document.fullscreenEnabled);
  for(const btn of document.querySelectorAll("[data-do]")){
    const action=btn.dataset.do;
    btn.addEventListener("click",()=>act(action));
  }
  window.addEventListener("keydown",e=>{
    if(e.metaKey || e.ctrlKey || e.altKey || (!moves.has(e.code) && !bindings[e.code]))return;
    if(e.code==="Escape" && document.fullscreenElement)return;
    if(e.code==="Enter" && game.paused){e.preventDefault();if(!e.repeat)act("pause");return;}
    e.preventDefault();
    if(e.repeat)return;
    keys.add(e.code);
    if(bindings[e.code])act(e.code==="Space" && game.stage==="morning"?"start":bindings[e.code]);
  });
  window.addEventListener("keyup",e=>keys.delete(e.code));
  function suspend(){
    release();previous=performance.now();
    if(game.stage==="walk" && !game.paused){game.action("pause");ui();}
  }
  window.addEventListener("blur",suspend);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)suspend();previous=performance.now();});
  view.addEventListener("contextmenu",e=>e.preventDefault());
  view.addEventListener("pointerdown",e=>{
    if(e.button!==2 && e.pointerType==="mouse")return;
    view.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  view.addEventListener("pointermove",e=>{
    if(drag?.id!==e.pointerId)return;
    const k=180/view.clientWidth;
    game.rotate((e.clientX-drag.x)*k,(e.clientY-drag.y)*k);
    drag.x=e.clientX;drag.y=e.clientY;
  });
  view.onlostpointercapture=()=>drag=null;
  function steer(e){
    if(e.pointerId!==stickId)return;
    const r=pad.getBoundingClientRect();
    const x=e.clientX-r.left-r.width*.5,z=r.top+r.height*.5-e.clientY;
    const max=r.width*.31, mag=Math.max(max,Math.hypot(x,z));
    stickX=x/mag;stickZ=z/mag;
    stick.style.transform="translate("+(stickX*max)+"px,"+(-stickZ*max)+"px)";
  }
  pad.onpointerdown=e=>{stickId=e.pointerId;pad.setPointerCapture(stickId);steer(e);};
  pad.onpointermove=steer;
  pad.onlostpointercapture=()=>{stickId=null;stickX=stickZ=0;stick.style.transform="";};
}
function loop(now) {
  const dt=Math.max(0,(now-previous)/1000);previous=now;
  const held=(a,b)=>Number(keys.has(a)||keys.has(b));
  input.x=stickX+held("KeyD","ArrowRight")-held("KeyA","ArrowLeft");
  input.z=stickZ+held("KeyW","ArrowUp")-held("KeyS","ArrowDown");
  input.turn=Number(keys.has("KeyE"))-Number(keys.has("KeyQ"));
  game.tick(dt,input);
  if(!game.paused)renderer(game,Math.min(dt,.05));
  ui();
  requestAnimationFrame(loop);
}
async function boot(){
  const images={white:null};
  const files=["Boy-Chibi","Grove","Land","Landmarks","Valley","ForestBoy-v1"];
  const data=assets["forest.bin"]?Promise.resolve(Uint8Array.from(atob(assets["forest.bin"]),c=>c.charCodeAt(0)).buffer):
    fetch(path("forest.bin")).then(r=>{if(!r.ok)throw Error("forest.bin "+r.status);return r.arrayBuffer();});
  const [buffer]=await Promise.all([data,...files.map(async name=>{
    const img=new Image();
    img.src=path("art/"+name+".png");
    await img.decode();
    if(name==="ForestBoy-v1")$("portrait").src=img.src;
    else images[name]=img;
  })]);
  const world=new World(readForest(buffer));
  game=new Day(world);
  mapBase.getContext("2d").putImageData(new ImageData(world.mapPixels(),140,160),0,0);
  renderer=makeRenderer(view,world,images);
  view.addEventListener("webglcontextlost",()=>fail(Error("描画が中断されました。")));
  register();
  renderer(game,0);
  ui();
  show("loading",false);
  previous=performance.now();
  requestAnimationFrame(loop);
}
function fail(error){
  console.error(error);
  show("loading",true);
  $("status").textContent=location.protocol==="file:" && !assets["forest.bin"]?
    "ローカルでは SouthForest-Preview.html を開いてください。":
    "森を表示できませんでした。"+String(error.message || error).slice(0,180);
  show("reload",true);
}
$("reload").onclick=()=>location.reload();
boot().catch(fail);