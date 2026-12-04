import * as THREE from 'three';
import './style.css';

const canvas = document.querySelector('#scene');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(max-width: 700px)').matches;
const COUNT = mobile ? 6000 : 18000;
let renderer, scene, camera, points, material, raf = 0, resizeObserver, visible = true;
let activeShape = 0, fromShape = 0, toShape = 0, morphStart = 0, morphing = false;
let pointer = new THREE.Vector2(9, 9), pointerActive = 0;
const shapes = ['TORUS KNOT', 'ORGANIC FIGURE', 'EXPANDING RIBBONS'];
const controls = [...document.querySelectorAll('[data-shape]')];
const pauseButton = document.querySelector('#pause-motion');
let paused = false;

function seeded(i, salt = 0) {
  const x = Math.sin((i + 1) * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function torusKnot(i) {
  const t = seeded(i, 1) * Math.PI * 2, tube = (seeded(i, 2) - .5) * .25;
  const p = 2, q = 3, radius = 1.05 + .48 * Math.cos(q / p * t);
  const x = radius * Math.cos(t), y = radius * Math.sin(t), z = .48 * Math.sin(q / p * t);
  const a = seeded(i, 3) * Math.PI * 2;
  return [x + tube * Math.cos(a) * Math.cos(t), y + tube * Math.cos(a) * Math.sin(t), z + tube * Math.sin(a)];
}
function organicFigure(i) {
  const u = seeded(i, 4) * 2 - 1, angle = seeded(i, 5) * Math.PI * 2;
  const y = u * 1.65;
  // Lathed silhouette: shoulders, narrow neck and rounded head.
  const profile = y > .55 ? .48 * Math.sqrt(Math.max(.08, 1 - Math.pow((y - 1.03) / .66, 2)))
    : y > .05 ? .19 + (y - .05) * .08
    : .30 + .56 * Math.exp(-Math.pow((y + .92) / .52, 2));
  const r = Math.max(.10, profile) * (1 + .035 * Math.sin(angle * 5 + y * 4));
  return [Math.cos(angle) * r, y, Math.sin(angle) * r * .68];
}
function ribbons(i) {
  const band = Math.floor(seeded(i, 6) * 5), t = seeded(i, 7) * Math.PI * 2;
  const phase = band * Math.PI * 2 / 5;
  const radius = .35 + 1.15 * seeded(i, 8);
  const sweep = t + phase;
  const x = Math.cos(sweep) * radius;
  const y = Math.sin(t * 2 + phase) * .82 + (band - 2) * .12;
  const z = Math.sin(sweep) * radius * .56;
  return [x, y, z];
}
function buildScene() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.25 : 1.7));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(38, canvas.clientWidth / canvas.clientHeight, .1, 100);
    camera.position.z = 7.2;

    const positions = new Float32Array(COUNT * 3);
    const shape1 = new Float32Array(COUNT * 3);
    const shape2 = new Float32Array(COUNT * 3);
    const phase = new Float32Array(COUNT);
    const sizes = new Float32Array(COUNT);
    const colors = new Float32Array(COUNT * 3);
    const offWhite = new THREE.Color('#f4f6fa');
    const slate = new THREE.Color('#7b8798');
    const amber = new THREE.Color('#ff9e5e');
    for (let i = 0; i < COUNT; i++) {
      const a = torusKnot(i), b = organicFigure(i), c = ribbons(i);
      positions.set(a, i * 3); shape1.set(b, i * 3); shape2.set(c, i * 3);
      phase[i] = seeded(i, 9);
      sizes[i] = 1.2 + seeded(i, 10) * 1.3;
      const edge = seeded(i, 11);
      const color = edge > .975 ? amber : offWhite.clone().lerp(slate, seeded(i, 12) * .38);
      colors.set([color.r, color.g, color.b], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aShape1', new THREE.BufferAttribute(shape1, 3));
    geometry.setAttribute('aShape2', new THREE.BufferAttribute(shape2, 3));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uPixelRatio: { value: renderer.getPixelRatio() },
        uFrom: { value: 0 }, uTo: { value: 0 }, uMorph: { value: 1 },
        uPointer: { value: new THREE.Vector2(9, 9) }, uPointerActive: { value: 0 },
        uReduced: { value: reducedMotion ? 1 : 0 }
      },
      vertexShader: `
        attribute vec3 aShape1; attribute vec3 aShape2; attribute float aPhase; attribute float aSize; attribute vec3 color;
        varying vec3 vColor; varying float vAlpha;
        uniform float uTime; uniform float uPixelRatio; uniform float uFrom; uniform float uTo; uniform float uMorph;
        uniform vec2 uPointer; uniform float uPointerActive; uniform float uReduced;
        vec3 getShape(float index){
          if(index < .5) return position;
          if(index < 1.5) return aShape1;
          return aShape2;
        }
        void main(){
          vColor = color;
          vec3 start = getShape(uFrom), finish = getShape(uTo);
          float stagger = clamp((uMorph - aPhase * .22) / .78, 0.0, 1.0);
          float eased = stagger * stagger * (3.0 - 2.0 * stagger);
          vec3 p = mix(start, finish, eased);
          float curl = sin(eased * 3.14159265) * (1.0 - uReduced);
          p += vec3(sin(aPhase * 19.0 + eased * 6.0), cos(aPhase * 23.0 + eased * 5.0), sin(aPhase * 31.0 + eased * 4.0)) * curl * .34;
          p += normalize(p + .001) * sin(uTime * .32 + aPhase * 6.283) * .012 * (1.0 - uReduced);
          vec2 delta = p.xy - uPointer;
          float d = length(delta);
          float influence = (1.0 - smoothstep(.12, .95, d)) * uPointerActive;
          vec2 swirl = vec2(-delta.y, delta.x) / max(d, .08);
          p.xy += normalize(delta + .0001) * influence * .24 + swirl * influence * .12;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uPixelRatio * (31.0 / max(1.0, -mv.z));
          vAlpha = 1.0;
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vec2 uv = gl_PointCoord - .5;
          float d = length(uv);
          if(d > .5) discard;
          float core = 1.0 - smoothstep(.05, .5, d);
          float halo = exp(-d * 9.0) * .28;
          gl_FragColor = vec4(vColor, (core * .82 + halo) * vAlpha);
        }`
    });
    points = new THREE.Points(geometry, material);
    scene.add(points);
    const resize = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    };
    resizeObserver = new ResizeObserver(resize); resizeObserver.observe(canvas);
    return true;
  } catch (error) {
    console.warn('WebGL unavailable; showing static fallback.', error);
    canvas.classList.add('scene-fallback');
    document.querySelector('.particle-fallback')?.removeAttribute('hidden');
    return false;
  }
}
function setShape(index) {
  if (!material || index === activeShape) return;
  fromShape = activeShape; toShape = index; activeShape = index;
  morphStart = performance.now(); morphing = true;
  material.uniforms.uFrom.value = fromShape;
  material.uniforms.uTo.value = toShape;
  material.uniforms.uMorph.value = 0;
  controls.forEach((button, i) => {
    button.classList.toggle('is-active', i === index);
    button.setAttribute('aria-pressed', String(i === index));
  });
  document.querySelector('.shape-name').textContent = shapes[index];
  if (reducedMotion) { material.uniforms.uMorph.value = 1; renderer.render(scene, camera); morphing = false; }
  else if (paused) { paused = false; pauseButton.textContent = 'PAUSE'; pauseButton.setAttribute('aria-pressed', 'false'); startLoop(); }
}
controls.forEach(button => button.addEventListener('click', () => setShape(Number(button.dataset.shape))));
pauseButton?.addEventListener('click', () => {
  paused = !paused;
  pauseButton.textContent = paused ? 'RESUME' : 'PAUSE';
  pauseButton.setAttribute('aria-pressed', String(paused));
  if (!paused) startLoop();
});
function startLoop() {
  if (raf || !renderer || reducedMotion || paused || !visible) return;
  const tick = now => {
    raf = 0;
    if (!renderer || paused || !visible) return;
    if (morphing) {
      const raw = Math.min(1, (now - morphStart) / 1400);
      material.uniforms.uMorph.value = raw;
      if (raw >= 1) morphing = false;
    }
    material.uniforms.uTime.value = now * .001;
    material.uniforms.uPointer.value.copy(pointer);
    material.uniforms.uPointerActive.value += (pointerActive - material.uniforms.uPointerActive.value) * .09;
    points.rotation.y += (0 - points.rotation.y) * .035;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}
const webglReady = buildScene();
if (webglReady) {
  if (reducedMotion) renderer.render(scene, camera);
  else startLoop();
}
canvas.addEventListener('pointermove', event => {
  const rect = canvas.getBoundingClientRect();
  pointer.set(((event.clientX - rect.left) / rect.width - .5) * 4.1, -((event.clientY - rect.top) / rect.height - .5) * 3.0);
  pointerActive = 1;
}, { passive: true });
canvas.addEventListener('pointerleave', () => { pointerActive = 0; pointer.set(9, 9); });
const visibility = new IntersectionObserver(entries => {
  visible = entries[0].isIntersecting;
  if (!visible && raf) { cancelAnimationFrame(raf); raf = 0; }
  else startLoop();
}, { threshold: 0.01 });
visibility.observe(document.querySelector('.hero'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; }
  else startLoop();
});
const menu = document.querySelector('.menu-toggle'), nav = document.querySelector('.nav-links');
menu?.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') === 'true';
  menu.setAttribute('aria-expanded', String(!open)); nav.classList.toggle('is-open', !open);
});
nav?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
  nav.classList.remove('is-open'); menu.setAttribute('aria-expanded', 'false');
}));
const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
  if (entry.isIntersecting) { entry.target.classList.add('is-visible'); reveal.unobserve(entry.target); }
}), { threshold: .14 });
document.querySelectorAll('.manifesto-content,.services-heading,.service-row,.work-intro,.work-card,.contact>.eyebrow,.contact>h2,.contact-link').forEach(el => {
  el.classList.add('reveal'); reveal.observe(el);
});
const links = [...document.querySelectorAll('.nav-links a')];
const sections = [...document.querySelectorAll('main section[id]')];
const spy = new IntersectionObserver(entries => entries.forEach(entry => {
  if (entry.isIntersecting) links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + entry.target.id));
}), { rootMargin: '-35% 0px -55% 0px' });
sections.forEach(section => spy.observe(section));
window.addEventListener('pagehide', () => {
  if (raf) cancelAnimationFrame(raf);
  resizeObserver?.disconnect(); visibility.disconnect(); reveal.disconnect(); spy.disconnect();
  points?.geometry?.dispose(); material?.dispose(); renderer?.dispose();
}, { once: true });

// Scroll-driven form changes: one deliberate transition per editorial section.
const shapeStops = [{ id: 'about', shape: 1 }, { id: 'services', shape: 2 }, { id: 'work', shape: 0 }, { id: 'contact', shape: 1 }];
const scrollObserver = new IntersectionObserver(entries => entries.forEach(entry => {
  if (entry.isIntersecting) setShape(shapeStops.find(item => item.id === entry.target.id)?.shape ?? 0);
}), { threshold: .55 });
shapeStops.forEach(item => { const section = document.getElementById(item.id); if (section) scrollObserver.observe(section); });
