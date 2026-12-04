import * as THREE from 'three';
import './style.css';

const canvas = document.querySelector('#scene');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(max-width: 700px)').matches;
const COUNT = mobile ? 6000 : 18000;
let renderer, scene, camera, points, material, raf = 0, resizeObserver, visible = true, paused = false;
let pointer = new THREE.Vector3(9, 9, 9), pointerActive = 0;
const pointerRaycaster = new THREE.Raycaster();
const pointerHit = new THREE.Vector3();
let pointerSurface;

function seeded(i, salt = 0) {
  const x = Math.sin((i + 1) * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Organic toroidal particle surface: a rounded, softly irregular ring
// with a clear open centre, matching the supplied reference.
const RING_RADIUS = 1.02;
const TUBE_RADIUS = .56;
function ringPoint(i) {
  const u = i * Math.PI * (3 - Math.sqrt(5));
  const v = seeded(i, 1) * Math.PI * 2;
  const tube = TUBE_RADIUS + .035 * Math.sin(3 * u + .7) + .018 * Math.cos(5 * u - 2 * v);
  const major = RING_RADIUS + .025 * Math.sin(4 * u + v);
  const radial = major + tube * Math.cos(v);
  return [
    Math.cos(u) * radial,
    Math.sin(u) * radial,
    tube * Math.sin(v)
  ];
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
    const phase = new Float32Array(COUNT);
    const sizes = new Float32Array(COUNT);
    const colors = new Float32Array(COUNT * 3);
    const ringViolet = new THREE.Color('#9A78F4');
    const ringBlue = new THREE.Color('#536FE8');
    const ringCyan = new THREE.Color('#42BDEB');
    const ringMint = new THREE.Color('#70E8D5');

    for (let i = 0; i < COUNT; i++) {
      const point = ringPoint(i);
      positions.set(point, i * 3);
      phase[i] = seeded(i, 2);
      sizes[i] = 1.2 + seeded(i, 3) * 1.3;
      const gradient = THREE.MathUtils.clamp((point[1] / 1.62 + 1) * .5, 0, 1);
      const color = ringViolet.clone()
        .lerp(ringBlue, THREE.MathUtils.smoothstep(gradient, .08, .34))
        .lerp(ringCyan, THREE.MathUtils.smoothstep(gradient, .34, .66))
        .lerp(ringMint, THREE.MathUtils.smoothstep(gradient, .66, .94));
      color.multiplyScalar(1.85 + seeded(i, 5) * .18);
      colors.set([color.r, color.g, color.b], i * 3);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uPixelRatio: { value: renderer.getPixelRatio() },
        uPointer: { value: new THREE.Vector3(9, 9, 9) }, uPointerActive: { value: 0 },
        uReduced: { value: reducedMotion ? 1 : 0 }
      },
      vertexShader: `
        attribute float aPhase; attribute float aSize; attribute vec3 color;
        varying vec3 vColor; varying float vAlpha;
        uniform float uTime; uniform float uPixelRatio;
        uniform vec3 uPointer; uniform float uPointerActive; uniform float uReduced;
        void main(){
          vColor = color;
          vec3 p = position;
          float pulse = sin(uTime * .65 + aPhase * 6.283) * .012 * (1.0 - uReduced);
          p += normalize(p) * pulse;
          // Use the torus tube normal so pointer interaction stays on the ring surface.
          vec2 ringDirection = normalize(p.xy);
          vec3 tubeCenter = vec3(ringDirection * 1.02, 0.0);
          vec3 surfaceNormal = normalize(p - tubeCenter);
          vec4 initialViewPos = modelViewMatrix * vec4(p, 1.0);
          vec3 viewNormal = normalize(mat3(modelViewMatrix) * surfaceNormal);
          float facingCamera = dot(viewNormal, normalize(-initialViewPos.xyz));
          float frontFace = smoothstep(.02, .28, facingCamera);
          float d = distance(p, uPointer);
          float influence = (1.0 - smoothstep(.015, .58, d)) * uPointerActive * frontFace;
          float cavity = pow(influence, 1.35);
          float rim = smoothstep(.12, .34, d) * (1.0 - smoothstep(.34, .62, d)) * uPointerActive * frontFace;

          // Push nearby particles sideways across the sphere surface,
          // creating a small moving clearance that follows the pointer.
          vec3 tangentAway = p - uPointer;
          tangentAway -= surfaceNormal * dot(tangentAway, surfaceNormal);
          float tangentLength = length(tangentAway);
          vec3 pushDirection = tangentAway / max(tangentLength, 0.0001);
          float clearance = (1.0 - smoothstep(.025, .43, d)) * uPointerActive * frontFace;
          p += pushDirection * clearance * .46;

          // Keep a subtle central depression and a soft particle ridge.
          // Both effects stay on the camera-facing hemisphere only.
          p -= surfaceNormal * (cavity * .24 - rim * .075);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uPixelRatio * (7.2 / max(1.0, -mv.z));
          vAlpha = .92 + .08 * (1.0 - smoothstep(-1.7, 1.7, p.z));
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main(){
          vec2 uv = gl_PointCoord - .5;
          float d = length(uv);
          if(d > .5) discard;
          float core = 1.0 - smoothstep(.08, .5, d);
          float glow = exp(-d * 10.0) * .22;
          gl_FragColor = vec4(vColor, (core * .88 + glow) * vAlpha);
        }`
    });

    points = new THREE.Points(geometry, material);
    points.position.x = mobile ? 0 : .72;
    scene.add(points);

    // Invisible torus collider keeps pointer interaction aligned to the hollow ring.
    pointerSurface = new THREE.Mesh(
      new THREE.TorusGeometry(RING_RADIUS, TUBE_RADIUS, 32, 120),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false, side: THREE.DoubleSide })
    );
    pointerSurface.position.copy(points.position);
    scene.add(pointerSurface);

    const resize = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
      points.position.x = w < 700 ? 0 : .72;
      pointerSurface.position.copy(points.position);
    };
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    return true;
  } catch (error) {
    console.warn('WebGL unavailable; showing static fallback.', error);
    canvas.classList.add('scene-fallback');
    document.querySelector('.particle-fallback')?.removeAttribute('hidden');
    return false;
  }
}

const pauseButton = document.querySelector('#pause-motion');
pauseButton?.addEventListener('click', () => {
  paused = !paused;
  pauseButton.textContent = paused ? 'RESUME' : 'PAUSE MOTION';
  pauseButton.setAttribute('aria-pressed', String(paused));
  if (!paused) startLoop();
});

function startLoop() {
  if (raf || !renderer || reducedMotion || paused || !visible) return;
  const tick = now => {
    raf = 0;
    if (!renderer || paused || !visible) return;
    material.uniforms.uTime.value = now * .001;
    material.uniforms.uPointer.value.copy(pointer);
    material.uniforms.uPointerActive.value = pointerActive;
    points.rotation.y = now * .000075;
    points.rotation.x = Math.sin(now * .00011) * .075;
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
  if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  );
  pointerRaycaster.setFromCamera(ndc, camera);
  // Raycast the same torus surface used by the particle sculpture.
  points.updateMatrixWorld(true);
  pointerSurface.rotation.copy(points.rotation);
  pointerSurface.updateMatrixWorld(true);
  const hits = pointerRaycaster.intersectObject(pointerSurface, false);
  if (hits.length) {
    const inverse = new THREE.Matrix4().copy(points.matrixWorld).invert();
    pointer.copy(hits[0].point).applyMatrix4(inverse);
    pointerActive = 1;
  } else {
    pointerActive = 0;
    pointer.set(9, 9, 9);
  }
}, { passive: true });
canvas.addEventListener('pointerleave', () => { pointerActive = 0; pointer.set(9, 9, 9); });

const visibility = new IntersectionObserver(entries => {
  visible = entries[0].isIntersecting;
  if (!visible && raf) { cancelAnimationFrame(raf); raf = 0; }
  else startLoop();
}, { threshold: .01 });
visibility.observe(document.querySelector('.hero'));

document.addEventListener('visibilitychange', () => {
  if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; }
  else startLoop();
});

const menu = document.querySelector('.menu-toggle');
const nav = document.querySelector('.nav-links');
menu?.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') === 'true';
  menu.setAttribute('aria-expanded', String(!open));
  nav.classList.toggle('is-open', !open);
});
nav?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
  nav.classList.remove('is-open');
  menu.setAttribute('aria-expanded', 'false');
}));

const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
  if (entry.isIntersecting) { entry.target.classList.add('is-visible'); reveal.unobserve(entry.target); }
}), { threshold: .14 });
document.querySelectorAll('.manifesto-content,.services-heading,.service-row,.work-intro,.work-card,.contact>.eyebrow,.contact>h2,.contact-link').forEach(el => {
  el.classList.add('reveal');
  reveal.observe(el);
});
const links = [...document.querySelectorAll('.nav-links a')];
const sections = [...document.querySelectorAll('main section[id]')];
const spy = new IntersectionObserver(entries => entries.forEach(entry => {
  if (entry.isIntersecting) links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + entry.target.id));
}), { rootMargin: '-35% 0px -55% 0px' });
sections.forEach(section => spy.observe(section));

window.addEventListener('pagehide', () => {
  if (raf) cancelAnimationFrame(raf);
  resizeObserver?.disconnect();
  visibility.disconnect();
  reveal.disconnect();
  spy.disconnect();
  points?.geometry?.dispose();
  material?.dispose();
  renderer?.dispose();
}, { once: true });

