/* =========================================================================
   3D SCENE — a wireframe "core" that orbits the hero portrait, plus a
   particle field that drifts with the pointer and the scroll position.
   ========================================================================= */
import * as THREE from 'three';

export function initScene(canvas, { reduced = false, anchor = null } = {}) {
	let renderer;
	try {
		renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
	} catch (e) {
		return null; // no WebGL: the CSS aurora background still shows
	}
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));

	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
	camera.position.set(0, 0, 10);

	const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	const accent = new THREE.Color(css('--accent') || '#4070F4');

	/* ---------- Core group (follows the portrait) ---------- */
	const core = new THREE.Group();
	scene.add(core);

	const shellGeo = new THREE.IcosahedronGeometry(2.2, 1);
	const shell = new THREE.LineSegments(
		new THREE.EdgesGeometry(shellGeo),
		new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.32 })
	);
	core.add(shell);

	const nodes = new THREE.Points(
		shellGeo,
		new THREE.PointsMaterial({ color: accent, size: 0.09, transparent: true, opacity: 0.95, map: dotTexture(), depthWrite: false })
	);
	core.add(nodes);

	const outer = new THREE.LineSegments(
		new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(2.9, 0)),
		new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.16 })
	);
	core.add(outer);

	const ringMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.55 });
	const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.006, 8, 220), ringMat);
	const ringB = new THREE.Mesh(new THREE.TorusGeometry(3.15, 0.004, 8, 220), ringMat.clone());
	ringB.material.opacity = 0.3;
	ringA.rotation.set(1.2, 0.3, 0);
	ringB.rotation.set(-0.9, 0.6, 0.4);
	core.add(ringA, ringB);

	// Small satellites riding the rings
	const satGeo = new THREE.SphereGeometry(0.06, 12, 12);
	const satMat = new THREE.MeshBasicMaterial({ color: accent });
	const satA = new THREE.Mesh(satGeo, satMat);
	const satB = new THREE.Mesh(satGeo, satMat);
	ringA.add(satA);
	ringB.add(satB);

	/* ---------- Particle field ---------- */
	const COUNT = window.innerWidth < 700 ? 900 : 1800;
	const positions = new Float32Array(COUNT * 3);
	for (let i = 0; i < COUNT; i++) {
		const r = 6 + Math.random() * 14;
		const theta = Math.random() * Math.PI * 2;
		const phi = Math.acos(2 * Math.random() - 1);
		positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
		positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
		positions[i * 3 + 2] = r * Math.cos(phi) - 6;
	}
	const fieldGeo = new THREE.BufferGeometry();
	fieldGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	const fieldMat = new THREE.PointsMaterial({
		size: 0.05, transparent: true, opacity: 0.55, map: dotTexture(), depthWrite: false, sizeAttenuation: true,
	});
	const field = new THREE.Points(fieldGeo, fieldMat);
	scene.add(field);

	/* ---------- Theme ---------- */
	function applyTheme() {
		const light = document.documentElement.getAttribute('data-theme') === 'light';
		fieldMat.color.set(light ? '#1b1f2e' : '#c9cfe6');
		fieldMat.opacity = light ? 0.35 : 0.55;
		shell.material.userData.base = light ? 0.5 : 0.32;
	}
	function setAccent(hex) {
		accent.set(hex);
		[shell.material, nodes.material, outer.material, ringA.material, ringB.material, satMat].forEach((m) => m.color.set(accent));
		if (reduced) render();
	}
	const faders = [shell, nodes, outer, ringA, ringB];
	faders.forEach((o) => { o.material.userData.base = o.material.opacity; });
	applyTheme();

	/* ---------- Sizing & anchor tracking ---------- */
	const tmp = new THREE.Vector3();
	const target = { x: 0, y: 0, s: 1, o: 1 };
	let w = 0, h = 0;
	function resize() {
		w = window.innerWidth;
		h = window.innerHeight;
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
		if (reduced) render();
	}
	resize();
	window.addEventListener('resize', resize);

	function trackAnchor() {
		const worldH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
		const perPx = worldH / h;
		if (!anchor) { target.x = 0; target.y = 0; target.s = 1; return; }
		const r = anchor.getBoundingClientRect();
		const cx = r.left + r.width / 2;
		const cy = r.top + r.height / 2;
		tmp.set((cx / w) * 2 - 1, -(cy / h) * 2 + 1, 0.5).unproject(camera);
		tmp.sub(camera.position).normalize();
		const dist = -camera.position.z / tmp.z;
		target.x = camera.position.x + tmp.x * dist;
		target.y = camera.position.y + tmp.y * dist;
		// the portrait image is 88% of the anchor; wrap the shell just outside it
		target.s = (r.width * perPx * 0.5) / 2.2 * 1.02;
		// fade the core as the hero scrolls away
		target.o = THREE.MathUtils.clamp(1 - (h / 2 - cy) / (h * 0.9), 0.12, 1);
	}

	/* ---------- Pointer ---------- */
	const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
	window.addEventListener('pointermove', (e) => {
		pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
		pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
	}, { passive: true });

	/* ---------- Loop ---------- */
	const clock = new THREE.Clock();
	let running = true;
	let first = true;

	function render() {
		trackAnchor();
		core.position.set(target.x, target.y, 0);
		core.scale.setScalar(target.s);
		renderer.render(scene, camera);
	}

	function tick() {
		if (!running) return;
		const t = clock.getElapsedTime();
		const k = first ? 1 : 0.08;
		first = false;

		pointer.x += (pointer.tx - pointer.x) * 0.05;
		pointer.y += (pointer.ty - pointer.y) * 0.05;

		trackAnchor();
		core.position.x += (target.x - core.position.x) * k * 2;
		core.position.y += (target.y - core.position.y) * k * 2;
		const s = core.scale.x + (target.s - core.scale.x) * k;
		core.scale.setScalar(s);

		shell.rotation.y = t * 0.18 + pointer.x * 0.4;
		shell.rotation.x = t * 0.1 + pointer.y * 0.3;
		nodes.rotation.copy(shell.rotation);
		outer.rotation.y = -t * 0.08;
		outer.rotation.z = t * 0.05;
		ringA.rotation.z = t * 0.35;
		ringB.rotation.z = -t * 0.25;
		satA.position.set(Math.cos(t * 1.1) * 2.6, Math.sin(t * 1.1) * 2.6, 0);
		satB.position.set(Math.cos(-t * 0.8) * 3.15, Math.sin(-t * 0.8) * 3.15, 0);

		faders.forEach((o) => { o.material.opacity = o.material.userData.base * target.o; });

		const scrollY = window.scrollY;
		field.rotation.y = t * 0.02 + pointer.x * 0.12 + scrollY * 0.0002;
		field.rotation.x = pointer.y * 0.08 + scrollY * 0.0001;
		camera.position.x += (pointer.x * 0.4 - camera.position.x) * 0.04;
		camera.position.y += (-pointer.y * 0.3 - camera.position.y) * 0.04;
		camera.lookAt(0, 0, 0);

		renderer.render(scene, camera);
		requestAnimationFrame(tick);
	}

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
		setTheme() { applyTheme(); if (reduced) render(); },
	};
}

/* Soft round sprite so points render as dots instead of squares */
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
