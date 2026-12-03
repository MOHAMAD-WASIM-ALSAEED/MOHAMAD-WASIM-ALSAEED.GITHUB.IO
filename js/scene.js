/* =========================================================================
   3D SCENE — one GPU particle system that morphs between a shape per
   section (sphere → torus → helix → wave field → galaxy → ring), with
   noise turbulence during transitions, pointer repulsion and a starfield.
   ========================================================================= */
import * as THREE from 'three';

const SHAPES = 6; // must match the aP0…aP5 attributes in the shader

export function initScene(canvas, { reduced = false, gentle = false, anchor = null } = {}) {
	// gentle: keeps animating, but drifts and spins at well under half speed
	const pace = gentle ? 0.4 : 1;
	let renderer;
	try {
		renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
	} catch (e) {
		return null; // no WebGL: the CSS aurora background still shows
	}
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));

	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
	camera.position.set(0, 0, 10);

	const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	const isLight = () => document.documentElement.getAttribute('data-theme') === 'light';
	const mobile = window.innerWidth < 760;

	/* ---------- Shape targets ---------- */
	const COUNT = mobile ? 6000 : 14000;
	const targets = Array.from({ length: SHAPES }, () => new Float32Array(COUNT * 3));
	const rand = new Float32Array(COUNT);
	const golden = Math.PI * (3 - Math.sqrt(5));

	for (let i = 0; i < COUNT; i++) {
		const u = i / COUNT;
		rand[i] = Math.random();
		const set = (k, x, y, z) => { targets[k][i * 3] = x; targets[k][i * 3 + 1] = y; targets[k][i * 3 + 2] = z; };

		// 0 · sphere shell (slightly thick)
		{
			const y = 1 - u * 2;
			const r = Math.sqrt(1 - y * y);
			const a = golden * i;
			const d = 1 + (Math.random() - 0.5) * 0.06;
			set(0, Math.cos(a) * r * d, y * d, Math.sin(a) * r * d);
		}
		// 1 · torus
		{
			const a = Math.random() * Math.PI * 2;
			const b = Math.random() * Math.PI * 2;
			const R = 1, r = 0.38;
			set(1, (R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a));
		}
		// 2 · double helix with rungs
		{
			const t = u * 2 - 1;
			const turn = t * Math.PI * 4;
			const strand = i % 3;
			if (strand < 2) {
				const off = strand * Math.PI;
				const j = (Math.random() - 0.5) * 0.07;
				set(2, Math.cos(turn + off) * 0.55 + j, t * 1.5, Math.sin(turn + off) * 0.55 + j);
			} else {
				const s = Math.random() * 2 - 1;
				const step = Math.round(t * 18) / 18;
				const tr = step * Math.PI * 4;
				set(2, Math.cos(tr) * 0.55 * s, step * 1.5, Math.sin(tr) * 0.55 * s);
			}
		}
		// 3 · wave field (grid in x/z; the shader animates the waves)
		{
			const side = Math.ceil(Math.sqrt(COUNT));
			const gx = (i % side) / side - 0.5;
			const gz = Math.floor(i / side) / side - 0.5;
			set(3, gx * 3.2, 0, gz * 3.2);
		}
		// 4 · spiral galaxy
		{
			const arms = 3;
			const arm = i % arms;
			const radius = Math.pow(Math.random(), 0.7) * 1.5;
			const spin = radius * 2.6;
			const a = (arm / arms) * Math.PI * 2 + spin;
			const spread = (1 - radius / 1.6) * 0.22 + 0.04;
			set(4,
				Math.cos(a) * radius + (Math.random() - 0.5) * spread,
				(Math.random() - 0.5) * spread * 0.6,
				Math.sin(a) * radius + (Math.random() - 0.5) * spread);
		}
		// 5 · portal ring
		{
			const a = Math.random() * Math.PI * 2;
			const r = 1 + (Math.random() - 0.5) * 0.16 + (Math.random() < 0.15 ? Math.random() * 0.45 : 0);
			set(5, Math.cos(a) * r, (Math.random() - 0.5) * 0.12, Math.sin(a) * r);
		}
	}

	const geo = new THREE.BufferGeometry();
	geo.setAttribute('position', new THREE.BufferAttribute(targets[0].slice(), 3));
	targets.forEach((arr, k) => geo.setAttribute(`aP${k}`, new THREE.BufferAttribute(arr, 3)));
	geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));

	const uniforms = {
		uTime: { value: 0 },
		uMorph: { value: 0 },
		uTurb: { value: 0.04 },
		uMouse: { value: new THREE.Vector3(99, 99, 99) },
		uMouseStrength: { value: 0 },
		uScroll: { value: 0 },
		uRipple: { value: new THREE.Vector3(99, 99, 99) },
		uRippleAge: { value: 10 },
		uSize: { value: mobile ? 34 : 30 },
		uPixelRatio: { value: renderer.getPixelRatio() },
		uOpacity: { value: 1 },
		uColorA: { value: new THREE.Color(css('--accent') || '#4070F4') },
		uColorB: { value: new THREE.Color('#ffffff') },
	};

	const material = new THREE.ShaderMaterial({
		uniforms,
		transparent: true,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		vertexShader: /* glsl */`
			attribute vec3 aP0; attribute vec3 aP1; attribute vec3 aP2;
			attribute vec3 aP3; attribute vec3 aP4; attribute vec3 aP5;
			attribute float aRand;
			uniform float uTime, uMorph, uTurb, uSize, uPixelRatio, uMouseStrength, uScroll, uRippleAge;
			uniform vec3 uMouse, uRipple;
			varying float vRand;
			varying float vDepth;
			varying float vGlow;

			// Ashima simplex noise (3D)
			vec4 permute(vec4 x){ return mod(((x*34.0)+1.0)*x, 289.0); }
			vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }
			float snoise(vec3 v){
				const vec2 C = vec2(1.0/6.0, 1.0/3.0);
				const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
				vec3 i  = floor(v + dot(v, C.yyy));
				vec3 x0 = v - i + dot(i, C.xxx);
				vec3 g = step(x0.yzx, x0.xyz);
				vec3 l = 1.0 - g;
				vec3 i1 = min(g.xyz, l.zxy);
				vec3 i2 = max(g.xyz, l.zxy);
				vec3 x1 = x0 - i1 + C.xxx;
				vec3 x2 = x0 - i2 + 2.0 * C.xxx;
				vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
				i = mod(i, 289.0);
				vec4 p = permute(permute(permute(
					i.z + vec4(0.0, i1.z, i2.z, 1.0))
					+ i.y + vec4(0.0, i1.y, i2.y, 1.0))
					+ i.x + vec4(0.0, i1.x, i2.x, 1.0));
				float n_ = 1.0/7.0;
				vec3 ns = n_ * D.wyz - D.xzx;
				vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
				vec4 x_ = floor(j * ns.z);
				vec4 y_ = floor(j - 7.0 * x_);
				vec4 x = x_ * ns.x + ns.yyyy;
				vec4 y = y_ * ns.x + ns.yyyy;
				vec4 h = 1.0 - abs(x) - abs(y);
				vec4 b0 = vec4(x.xy, y.xy);
				vec4 b1 = vec4(x.zw, y.zw);
				vec4 s0 = floor(b0) * 2.0 + 1.0;
				vec4 s1 = floor(b1) * 2.0 + 1.0;
				vec4 sh = -step(h, vec4(0.0));
				vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
				vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
				vec3 p0 = vec3(a0.xy, h.x);
				vec3 p1 = vec3(a0.zw, h.y);
				vec3 p2 = vec3(a1.xy, h.z);
				vec3 p3 = vec3(a1.zw, h.w);
				vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
				p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
				vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
				m = m * m;
				return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
			}

			float w(float k){ return clamp(1.0 - abs(uMorph - k), 0.0, 1.0); }

			void main(){
				// Blend between the two neighbouring shapes
				vec3 pos = aP0 * w(0.0) + aP1 * w(1.0) + aP2 * w(2.0)
				         + aP3 * w(3.0) + aP4 * w(4.0) + aP5 * w(5.0);

				// Living waves on the field shape
				float wave = w(3.0);
				pos.y += (sin(pos.x * 3.0 + uTime * 1.2) * 0.14 + cos(pos.z * 2.6 + uTime * 0.9) * 0.14) * wave;

				// Turbulence: always a little, a lot mid-transition (staggered per particle)
				float t = uTime * 0.25 + aRand * 2.0;
				vec3 n = vec3(
					snoise(pos * 1.4 + vec3(t, 0.0, 0.0)),
					snoise(pos * 1.4 + vec3(0.0, t, 3.1)),
					snoise(pos * 1.4 + vec3(5.2, 0.0, t)));
				pos += n * uTurb * (0.6 + aRand * 0.8);

				// Scroll speed: the shape twists around its axis, stretches and frays
				float sv = uScroll;
				float tw = sv * 1.5 * pos.y;
				float cs = cos(tw), sn = sin(tw);
				pos.xz = mat2(cs, -sn, sn, cs) * pos.xz;
				pos.y *= 1.0 + abs(sv) * 0.4;
				pos += n * abs(sv) * 0.22;

				// Pointer repulsion (uMouse is already in this object's local space)
				vec3 toP = pos - uMouse;
				float d = length(toP);
				pos += normalize(toP + 1e-4) * smoothstep(0.75, 0.0, d) * 0.38 * uMouseStrength;
				vGlow = smoothstep(0.9, 0.0, d) * uMouseStrength;

				// Click / tap ripple: a ring of light expanding from where you pressed
				vec3 toR = pos - uRipple;
				float dr = length(toR);
				float ring = exp(-pow((dr - uRippleAge * 1.6) * 5.0, 2.0)) * smoothstep(2.0, 0.2, uRippleAge);
				pos += normalize(toR + 1e-4) * ring * 0.28;
				vGlow = max(vGlow, ring);

				vec4 mv = modelViewMatrix * vec4(pos, 1.0);
				gl_Position = projectionMatrix * mv;
				gl_PointSize = uSize * uPixelRatio * (0.35 + aRand * 0.9) / -mv.z;
				vRand = aRand;
				vDepth = clamp((-mv.z - 6.0) / 8.0, 0.0, 1.0);
			}
		`,
		fragmentShader: /* glsl */`
			uniform vec3 uColorA, uColorB;
			uniform float uOpacity;
			varying float vRand;
			varying float vDepth;
			varying float vGlow;
			void main(){
				float d = length(gl_PointCoord - 0.5);
				if (d > 0.5) discard;
				float core = smoothstep(0.5, 0.0, d);
				float a = pow(core, 1.6);
				vec3 col = mix(uColorA, uColorB, smoothstep(0.75, 1.0, vRand) * 0.85 + vGlow * 0.6);
				gl_FragColor = vec4(col, a * uOpacity * (1.0 - vDepth * 0.55));
			}
		`,
	});

	const swarm = new THREE.Points(geo, material);
	swarm.frustumCulled = false;
	const group = new THREE.Group();
	group.add(swarm);
	scene.add(group);

	/* ---------- Hero halo rings (fade out after the hero) ---------- */
	const ringMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
	const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.003, 6, 220), ringMat);
	const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.002, 6, 220), ringMat.clone());
	ringA.rotation.set(1.2, 0.3, 0);
	ringB.rotation.set(-0.9, 0.6, 0.4);
	group.add(ringA, ringB);

	/* ---------- Starfield ---------- */
	const STARS = mobile ? 700 : 1600;
	const starPos = new Float32Array(STARS * 3);
	for (let i = 0; i < STARS; i++) {
		const r = 8 + Math.random() * 16;
		const th = Math.random() * Math.PI * 2;
		const ph = Math.acos(2 * Math.random() - 1);
		starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
		starPos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th);
		starPos[i * 3 + 2] = r * Math.cos(ph) - 8;
	}
	const starGeo = new THREE.BufferGeometry();
	starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
	const starMat = new THREE.PointsMaterial({ size: 0.045, transparent: true, opacity: 0.5, map: dotTexture(), depthWrite: false });
	const stars = new THREE.Points(starGeo, starMat);
	scene.add(stars);

	/* ---------- Theme & accent ---------- */
	function applyTheme() {
		const light = isLight();
		material.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
		ringMat.blending = ringB.material.blending = material.blending;
		uniforms.uColorB.value.set(light ? '#0b0d14' : '#ffffff');
		starMat.color.set(light ? '#1b1f2e' : '#c9cfe6');
		starMat.opacity = light ? 0.3 : 0.5;
		material.needsUpdate = ringMat.needsUpdate = ringB.material.needsUpdate = true;
		if (reduced) render();
	}
	function setAccent(hex) {
		uniforms.uColorA.value.set(hex);
		ringMat.color.set(hex);
		ringB.material.color.set(hex);
		if (reduced) render();
	}

	/* ---------- Section poses ----------
	   Each shape has a pose: where it sits on screen (in units of the visible
	   half-width/height), how big it is (in units of visible half-height) and
	   how much it should recede behind the content. Pose 0 follows the portrait. */
	const POSES = [
		null,                                          // 0 sphere → tracks the portrait
		{ x: 0.62, y: 0.05, s: 0.42, o: 0.75, tilt: 0.5 },  // 1 torus
		{ x: 0.66, y: 0.0, s: 0.62, o: 0.75, tilt: 0.0 },   // 2 helix
		{ x: 0.0, y: -0.42, s: 1.0, o: 0.8, tilt: 0.42 },   // 3 wave field
		{ x: 0.0, y: 0.0, s: 0.95, o: 0.7, tilt: 1.0 },     // 4 galaxy
		{ x: 0.0, y: 0.1, s: 0.75, o: 0.85, tilt: 1.2 },    // 5 portal ring
	];

	let w = 0, h = 0, halfH = 0, halfW = 0;
	function resize() {
		w = window.innerWidth;
		h = window.innerHeight;
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
		halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
		halfW = halfH * camera.aspect;
		uniforms.uPixelRatio.value = renderer.getPixelRatio();
		if (reduced) render();
	}
	window.addEventListener('resize', resize);

	const heroPose = { x: 0, y: 0, s: 1, o: 1, tilt: 0 };
	function trackAnchor() {
		if (!anchor) return heroPose;
		const r = anchor.getBoundingClientRect();
		const cx = r.left + r.width / 2;
		const cy = r.top + r.height / 2;
		heroPose.x = ((cx / w) * 2 - 1) * halfW;
		heroPose.y = (-(cy / h) * 2 + 1) * halfH;
		heroPose.s = (r.width / h) * halfH * 1.12; // shell sits just outside the portrait
		return heroPose;
	}
	function pose(k) {
		if (k === 0) return trackAnchor();
		const p = POSES[k];
		const narrow = w < 1000;
		return {
			x: (narrow ? 0 : p.x) * halfW,
			y: p.y * halfH,
			s: p.s * halfH * (narrow ? 0.85 : 1),
			o: narrow ? p.o * 0.7 : p.o,
			tilt: p.tilt,
		};
	}
	function blendedPose(m) {
		const a = Math.floor(m), b = Math.min(a + 1, SHAPES - 1), f = m - a;
		const pa = pose(a), pb = pose(b);
		const mix = (x, y) => x + (y - x) * f;
		return { x: mix(pa.x, pb.x), y: mix(pa.y, pb.y), s: mix(pa.s, pb.s), o: mix(pa.o, pb.o), tilt: mix(pa.tilt, pb.tilt) };
	}

	/* ---------- Pointer ---------- */
	const pointer = { x: 0, y: 0, tx: 0, ty: 0, active: 0, tActive: 0 };
	window.addEventListener('pointermove', (e) => {
		pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
		pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
		pointer.tActive = e.pointerType === 'mouse' ? 1 : 0;
	}, { passive: true });
	document.addEventListener('pointerleave', () => { pointer.tActive = 0; });

	/* ---------- Ripple (click or tap) and scroll speed ---------- */
	const ripple = { x: 0, y: 0, start: -10 };
	window.addEventListener('pointerdown', (e) => {
		ripple.x = (e.clientX / window.innerWidth) * 2 - 1;
		ripple.y = (e.clientY / window.innerHeight) * 2 - 1;
		ripple.start = clock.elapsedTime;
	}, { passive: true });
	const rippleWorld = new THREE.Vector3();
	let lastScrollY = window.scrollY, scrollV = 0, spin = 0;

	/* ---------- Morph state (driven from outside) ---------- */
	const state = { morph: 0, target: 0 };
	const mouseWorld = new THREE.Vector3();
	const inv = new THREE.Matrix4();

	/* ---------- Loop ---------- */
	const clock = new THREE.Clock();
	let running = true;
	let smooth = null;

	function frame(t, dt) {
		const m = state.morph;
		const f = m - Math.floor(m);
		// turbulence swells mid-transition
		uniforms.uMorph.value = m;
		uniforms.uTurb.value = 0.035 + Math.sin(Math.PI * f) * 0.55;
		uniforms.uTime.value = t;

		const p = blendedPose(m);
		if (!smooth) smooth = { ...p };
		const k = reduced ? 1 : Math.min(1, dt * 6);
		for (const key of ['x', 'y', 's', 'o', 'tilt']) smooth[key] += (p[key] - smooth[key]) * k;

		group.position.set(smooth.x, smooth.y, 0);
		group.scale.setScalar(smooth.s);
		uniforms.uOpacity.value = smooth.o * (isLight() ? 0.75 : 1);

		const heroW = Math.max(0, 1 - m);
		ringMat.opacity = 0.5 * heroW;
		ringB.material.opacity = 0.3 * heroW;
		ringA.rotation.z = t * 0.35;
		ringB.rotation.z = -t * 0.25;

		pointer.x += (pointer.tx - pointer.x) * 0.06;
		pointer.y += (pointer.ty - pointer.y) * 0.06;
		pointer.active += (pointer.tActive - pointer.active) * 0.05;

		// scroll speed (px/s → -1…1), eased so it swells and settles smoothly
		const sy = window.scrollY;
		const rawV = reduced ? 0 : (sy - lastScrollY) / Math.max(dt, 1 / 120);
		lastScrollY = sy;
		const targetV = THREE.MathUtils.clamp(rawV / 2600, -1, 1) * (gentle ? 0.4 : 1);
		scrollV += (targetV - scrollV) * Math.min(1, dt * 4);
		uniforms.uScroll.value = scrollV;
		spin += scrollV * dt * 2.2;

		swarm.rotation.y = t * 0.12 + pointer.x * 0.35 + spin;
		swarm.rotation.x = smooth.tilt + pointer.y * 0.2;

		// pointer and ripple → swarm-local space, on the z = 0 plane
		mouseWorld.set(pointer.x * halfW, -pointer.y * halfH, 0);
		swarm.updateMatrixWorld();
		inv.copy(swarm.matrixWorld).invert();
		uniforms.uMouse.value.copy(mouseWorld).applyMatrix4(inv);
		uniforms.uMouseStrength.value = pointer.active;
		rippleWorld.set(ripple.x * halfW, -ripple.y * halfH, 0);
		uniforms.uRipple.value.copy(rippleWorld).applyMatrix4(inv);
		uniforms.uRippleAge.value = Math.min(10, clock.elapsedTime - ripple.start);

		// stars rush toward the camera while scrolling fast
		const rush = Math.abs(scrollV);
		stars.position.z += (rush * 4 - stars.position.z) * Math.min(1, dt * 5);
		starMat.size = 0.045 * (1 + rush * 1.2);
		stars.rotation.y = t * 0.01 + pointer.x * 0.08;
		stars.rotation.x = pointer.y * 0.05 + sy * 0.00008;
		camera.position.x += (pointer.x * 0.35 - camera.position.x) * 0.04;
		camera.position.y += (-pointer.y * 0.25 - camera.position.y) * 0.04;
		camera.lookAt(0, 0, 0);

		renderer.render(scene, camera);
	}

	function render() { frame(0, 1); }

	function tick() {
		if (!running) return;
		const dt = Math.min(clock.getDelta(), 0.05);
		frame(clock.elapsedTime * pace, dt);
		requestAnimationFrame(tick);
	}

	applyTheme();
	resize();
	if (reduced) {
		render();
		window.addEventListener('scroll', render, { passive: true });
	} else {
		requestAnimationFrame(tick);
		document.addEventListener('visibilitychange', () => {
			running = !document.hidden;
			if (running) { clock.getDelta(); requestAnimationFrame(tick); }
		});
	}

	return {
		setAccent,
		setTheme: applyTheme,
		/* m: 0…5 (fractional values blend neighbouring shapes) */
		setMorph(m) { state.morph = THREE.MathUtils.clamp(m, 0, SHAPES - 1); if (reduced) render(); },
		get morph() { return state.morph; },
	};
}

/* Soft round sprite so stars render as dots instead of squares */
function dotTexture() {
	const c = document.createElement('canvas');
	c.width = c.height = 64;
	const g = c.getContext('2d');
	const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
	grad.addColorStop(0, 'rgba(255,255,255,1)');
	grad.addColorStop(0.4, 'rgba(255,255,255,.85)');
	grad.addColorStop(1, 'rgba(255,255,255,0)');
	g.fillStyle = grad;
	g.fillRect(0, 0, 64, 64);
	const tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	return tex;
}
