import * as THREE from 'three';
import './style.css';

const canvas=document.querySelector('#scene');
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile=window.matchMedia('(max-width:650px)').matches;
const COUNT=mobile?3000:5000;
const clamp=THREE.MathUtils.clamp;
let renderer,scene,camera,points,material,raf=0,visible=!document.hidden;
const pointer=new THREE.Vector2(9,9),pointerTarget=new THREE.Vector2(9,9);
let pointerActive=0,scrollTarget=0,scrollCurrent=0;
const rand=(i,s=0)=>{const n=Math.sin((i+1)*127.1+s*311.7)*43758.5453;return n-Math.floor(n)};
function orb(i){const y=1-2*(i+.5)/COUNT,r=Math.sqrt(1-y*y),a=i*2.399963;const radius=1.22+(rand(i,1)-.5)*.16;return [Math.cos(a)*r*radius,y*radius,Math.sin(a)*r*radius]}
function galaxy(i){const radius=Math.pow(rand(i,2),.64)*2.65,arm=i%4,a=radius*2.15+arm*Math.PI/2+(rand(i,3)-.5)*.38;return [Math.cos(a)*radius,(rand(i,4)-.5)*(.035+radius*.055),Math.sin(a)*radius*.62]}
function brain(i){const u=rand(i,5)*Math.PI*2,v=Math.acos(2*rand(i,6)-1),ny=Math.cos(v),r=Math.sin(v),side=rand(i,7)>.5?1:-1;const folds=.06*Math.sin(u*13+v*8)+.025*Math.sin(u*21-v*12);let x=Math.cos(u)*r*1.08+folds*Math.cos(u*3),y=ny*.82+folds*Math.sin(u*2.4),z=Math.sin(u)*r*.59+side*.08*(1-Math.exp(-Math.pow(Math.sin(u)*r/.12,2)));if(rand(i,8)>.92){x*=.55;y-=.62;z*=.8}return [x,y,z]}
function colorFor(p,q,i){const c=new THREE.Color('#8b5cf6'),mint=new THREE.Color('#2ef2b8'),lav=new THREE.Color('#a78bfa'),blue=new THREE.Color('#62c9d7');const t=clamp((p[1]+.7)/1.5,0,1);c.lerp(blue,t*.5).lerp(mint,clamp((q[1]+.1)*.85,0,.85));c.lerp(lav,rand(i,9)*.22);c.multiplyScalar(.7+rand(i,10)*.5);return [c.r,c.g,c.b]}
function init(){try{renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:!mobile,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio||1,mobile?1.25:1.6));renderer.setSize(innerWidth,innerHeight,false);renderer.outputColorSpace=THREE.SRGBColorSpace;scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(38,innerWidth/innerHeight,.1,60);camera.position.z=7;
const orbA=new Float32Array(COUNT*3),galA=new Float32Array(COUNT*3),brainA=new Float32Array(COUNT*3),colors=new Float32Array(COUNT*3),sizes=new Float32Array(COUNT),seeds=new Float32Array(COUNT);
for(let i=0;i<COUNT;i++){const o=orb(i),g=galaxy(i),b=brain(i);orbA.set(o,i*3);galA.set(g,i*3);brainA.set(b,i*3);colors.set(colorFor(g,b,i),i*3);sizes[i]=.9+rand(i,11)*1.65;seeds[i]=rand(i,12)}
const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(orbA,3));geo.setAttribute('aGalaxy',new THREE.BufferAttribute(galA,3));geo.setAttribute('aBrain',new THREE.BufferAttribute(brainA,3));geo.setAttribute('aColor',new THREE.BufferAttribute(colors,3));geo.setAttribute('aSize',new THREE.BufferAttribute(sizes,1));geo.setAttribute('aSeed',new THREE.BufferAttribute(seeds,1));
material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{uTime:{value:0},uMorph:{value:0},uPixelRatio:{value:renderer.getPixelRatio()},uPointer:{value:new THREE.Vector2(9,9)},uPointerActive:{value:0},uReduced:{value:reduced?1:0}},vertexShader:`
attribute vec3 aGalaxy;attribute vec3 aBrain;attribute vec3 aColor;attribute float aSize;attribute float aSeed;
uniform float uTime,uMorph,uPixelRatio,uPointerActive,uReduced;uniform vec2 uPointer;varying vec3 vColor;varying float vAlpha;
void main(){vColor=aColor;float m=clamp(uMorph,0.0,2.0);vec3 p=m<1.0?mix(position,aGalaxy,smoothstep(0.0,1.0,m)):mix(aGalaxy,aBrain,smoothstep(1.0,2.0,m));float breath=sin(uTime*.9+aSeed*6.283)*.012*(1.0-uReduced);p+=normalize(p+vec3(.0001))*breath;
float d=distance(p.xy,uPointer);float front=smoothstep(-.08,.42,p.z);float influence=(1.0-smoothstep(.04,.7,d))*uPointerActive*front;p.xy+=normalize(p.xy-uPointer+vec2(.0001))*influence*.2;p.z-=influence*.1;
vec4 mv=modelViewMatrix*vec4(p,1.0);gl_Position=projectionMatrix*mv;float persp=7.0/max(1.0,-mv.z);gl_PointSize=aSize*uPixelRatio*persp*(1.0+influence);vAlpha=.76+.24*aSeed;}`,
fragmentShader:`varying vec3 vColor;varying float vAlpha;void main(){vec2 uv=gl_PointCoord-.5;float d=length(uv);if(d>.5)discard;float core=1.0-smoothstep(.03,.48,d);float glow=exp(-d*10.0)*.32;gl_FragColor=vec4(vColor,(core*.78+glow)*vAlpha);}`});
points=new THREE.Points(geo,material);scene.add(points);resize();return true}catch(e){console.error('VESPER WebGL error',e);canvas.style.display='none';return false}}
function resize(){if(!renderer)return;renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();material.uniforms.uPixelRatio.value=renderer.getPixelRatio()}
function readScroll(){const max=Math.max(1,document.documentElement.scrollHeight-innerHeight);const p=clamp(scrollY/max,0,1);scrollTarget=p<.32?0:p<.67?(p-.32)/.35:1+(p-.67)/.33;scrollTarget=clamp(scrollTarget,0,2);const label=scrollTarget<.5?'ORB / BREATHING':scrollTarget<1.5?'GALAXY / EXPANDING':'BRAIN / THINKING';document.querySelector('#state-label').textContent=label}
function animate(now){raf=0;if(!visible||!renderer)return;const t=now*.001;scrollCurrent+=(scrollTarget-scrollCurrent)*(reduced?1:.035);pointer.lerp(pointerTarget,.09);material.uniforms.uTime.value=t;material.uniforms.uMorph.value=scrollCurrent;material.uniforms.uPointer.value.copy(pointer);material.uniforms.uPointerActive.value=pointerActive;points.rotation.y=Math.sin(t*.17)*.12;points.rotation.x=.12+Math.sin(t*.11)*.025;points.rotation.z=Math.sin(t*.09)*.025;points.scale.setScalar(1+Math.sin(t*.65)*.012);renderer.render(scene,camera);if(!reduced)raf=requestAnimationFrame(animate)}
function start(){if(!renderer||raf||!visible)return;if(reduced){material.uniforms.uMorph.value=scrollTarget;renderer.render(scene,camera);return}raf=requestAnimationFrame(animate)}
canvas.addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;pointerTarget.set(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1);pointerActive=1},{passive:true});canvas.addEventListener('pointerleave',()=>{pointerActive=0;pointerTarget.set(9,9)});
window.addEventListener('scroll',()=>{readScroll();if(reduced&&renderer){material.uniforms.uMorph.value=scrollTarget;renderer.render(scene,camera)}},{passive:true});window.addEventListener('resize',resize,{passive:true});document.addEventListener('visibilitychange',()=>{visible=!document.hidden;if(!visible&&raf){cancelAnimationFrame(raf);raf=0}else start()});
const menu=document.querySelector('.menu-toggle'),nav=document.querySelector('.nav-links');menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')==='true';menu.setAttribute('aria-expanded',String(!open));nav.classList.toggle('is-open',!open)});nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('is-open');menu.setAttribute('aria-expanded','false')}));
const steps=[...document.querySelectorAll('.workflow-step')];const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){steps.forEach(s=>s.classList.toggle('active',s===e.target));}}),{threshold:.65});steps.forEach(s=>observer.observe(s));
init();readScroll();start();window.addEventListener('pagehide',()=>{if(raf)cancelAnimationFrame(raf);observer.disconnect();points?.geometry.dispose();material?.dispose();renderer?.dispose()},{once:true});
