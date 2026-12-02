/* =========================================================================
   MAIN — motion, interactions and UX helpers
   ========================================================================= */
const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(pointer: fine)').matches;
const hasGsap = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

let scene = null;
let lenis = null;

/* ---------- Storage helpers (may throw in private mode) ---------- */
const store = {
	get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
	set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
};

/* ---------- Toast ---------- */
const toastEl = $('.toast');
let toastTimer;
function toast(msg) {
	toastEl.textContent = msg;
	toastEl.classList.add('is-show');
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => toastEl.classList.remove('is-show'), 2200);
}

/* =========================================================================
   THEME & ACCENT
   ========================================================================= */
function setTheme(next, origin) {
	const apply = () => {
		root.setAttribute('data-theme', next);
		store.set('mw-theme', next);
		$('meta[name="theme-color"]').setAttribute('content', next === 'light' ? '#f5f6fa' : '#07080c');
		scene?.setTheme();
	};
	if (!document.startViewTransition || reduced) return apply();

	// Circular reveal from the toggle button
	const r = origin?.getBoundingClientRect();
	const x = r ? r.left + r.width / 2 : innerWidth / 2;
	const y = r ? r.top + r.height / 2 : 0;
	const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
	document.startViewTransition(apply).ready.then(() => {
		root.animate(
			{ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
			{ duration: 650, easing: 'cubic-bezier(.16,1,.3,1)', pseudoElement: '::view-transition-new(root)' }
		);
	});
}
const toggleTheme = (origin) => setTheme(root.getAttribute('data-theme') === 'light' ? 'dark' : 'light', origin);
$('.theme_toggle').addEventListener('click', (e) => toggleTheme(e.currentTarget));

// Dark text on light accents (mint, amber…), white text on deep ones
function onAccent(hex) {
	const n = parseInt(hex.replace('#', ''), 16);
	const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
	const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
	return L > 0.3 ? '#07080c' : '#ffffff';
}

function setAccent(hex) {
	root.style.setProperty('--accent', hex);
	root.style.setProperty('--on-accent', onAccent(hex));
	store.set('mw-accent', hex);
	$$('.swatches button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.accent.toLowerCase() === hex.toLowerCase())));
	scene?.setAccent(hex);
}
$$('.swatches button').forEach((b) => b.addEventListener('click', () => setAccent(b.dataset.accent)));
setAccent(store.get('mw-accent') || getComputedStyle(root).getPropertyValue('--accent').trim() || '#4070F4');

/* =========================================================================
   SMOOTH SCROLL (Lenis) + anchor handling
   ========================================================================= */
if (!reduced && typeof window.Lenis !== 'undefined') {
	lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
	if (hasGsap) {
		lenis.on('scroll', ScrollTrigger.update);
		gsap.ticker.add((t) => lenis.raf(t * 1000));
		gsap.ticker.lagSmoothing(0);
	} else {
		const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
		requestAnimationFrame(raf);
	}
}

function scrollToTarget(target) {
	const el = typeof target === 'string' ? $(target) : target;
	if (!el) return;
	if (lenis) lenis.scrollTo(el, { offset: el.id === 'home' ? -200 : -20, duration: 1.4 });
	else el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
}
document.addEventListener('click', (e) => {
	const a = e.target.closest('a[href^="#"]');
	if (!a || a.getAttribute('href') === '#') return;
	const el = $(a.getAttribute('href'));
	if (!el) return;
	e.preventDefault();
	scrollToTarget(el);
	history.replaceState(null, '', a.getAttribute('href'));
});
$('.to_top').addEventListener('click', () => scrollToTarget('#home'));

/* =========================================================================
   HEADER: hide on scroll down, active section indicator, progress bar
   ========================================================================= */
const header = $('#site_header');
const progress = $('.scroll_progress span');
let lastY = window.scrollY;
function onScroll() {
	const y = window.scrollY;
	const max = document.documentElement.scrollHeight - innerHeight;
	progress.style.setProperty('--p', max > 0 ? (y / max).toFixed(4) : 0);
	const paletteOpen = $('#palette').open;
	header.classList.toggle('is-hidden', y > 300 && y > lastY + 2 && !paletteOpen);
	if (y < lastY - 2 || y < 300) header.classList.remove('is-hidden');
	lastY = y;
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

const indicator = $('.nav_indicator');
function moveIndicator(link) {
	if (!link || getComputedStyle(link.parentElement).display === 'none') return;
	indicator.style.width = link.offsetWidth + 'px';
	indicator.style.transform = `translateX(${link.offsetLeft}px)`;
	indicator.style.opacity = '1';
}
const sections = $$('main section[id]');
const sectionObserver = new IntersectionObserver((entries) => {
	entries.forEach((entry) => {
		if (!entry.isIntersecting) return;
		const id = entry.target.id;
		$$('[data-section]').forEach((a) => a.classList.toggle('is-active', a.dataset.section === id));
		moveIndicator($(`.nav_links a[data-section="${id}"]`));
	});
}, { rootMargin: '-45% 0px -50% 0px' });
sections.forEach((s) => sectionObserver.observe(s));
window.addEventListener('resize', () => moveIndicator($('.nav_links a.is-active')));

/* =========================================================================
   TEXT SPLITTING for the hero title
   ========================================================================= */
function splitChars(el) {
	const text = el.textContent;
	el.textContent = '';
	el.setAttribute('aria-hidden', 'true');
	text.split(' ').forEach((word, wi, arr) => {
		const w = document.createElement('span');
		w.className = 'word';
		[...word].forEach((ch) => {
			const c = document.createElement('span');
			c.className = 'char';
			c.textContent = ch;
			w.appendChild(c);
		});
		el.appendChild(w);
		if (wi < arr.length - 1) el.appendChild(document.createTextNode(' '));
	});
	return $$('.char', el);
}

/* =========================================================================
   GSAP MOTION
   ========================================================================= */
function initMotion() {
	gsap.registerPlugin(ScrollTrigger);
	root.classList.add('motion-ready');

	const chars = $$('[data-split]').flatMap(splitChars);
	gsap.set('[data-split]', { opacity: 1 });
	const intro = gsap.timeline({ defaults: { ease: 'expo.out' } });
	intro
		.from(chars, { yPercent: 110, rotateX: -80, opacity: 0, duration: 1.2, stagger: 0.025 })
		.fromTo('[data-hero]', { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 1, stagger: 0.08 }, 0.25)
		.fromTo('[data-hero-visual]', { scale: 0.85, opacity: 0, rotate: -6 }, { scale: 1, opacity: 1, rotate: 0, duration: 1.6 }, 0.1)
		.from('.float_chip', { scale: 0, opacity: 0, duration: 0.8, stagger: 0.12, ease: 'back.out(2)' }, 0.8);

	// Hero parallax on scroll
	gsap.to('.hero_copy', {
		yPercent: -12, opacity: 0.2, ease: 'none',
		scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
	});
	gsap.to('.hero_visual', {
		yPercent: 18, ease: 'none',
		scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
	});

	// Generic reveals, batched so siblings stagger together
	ScrollTrigger.batch('[data-reveal]', {
		start: 'top 88%',
		once: true,
		onEnter: (els) => gsap.fromTo(els,
			{ y: 48, opacity: 0, filter: 'blur(8px)' },
			{ y: 0, opacity: 1, filter: 'blur(0px)', duration: 1.1, ease: 'expo.out', stagger: 0.09, clearProps: 'filter,transform' }),
	});

	// Timeline fill + 3D swing-in for cards
	const fill = $('.timeline_fill');
	ScrollTrigger.create({
		trigger: '.timeline',
		start: 'top 70%',
		end: 'bottom 60%',
		scrub: true,
		onUpdate: (self) => fill.style.setProperty('--fill', self.progress.toFixed(3)),
	});
	$$('.tl_item').forEach((item, i) => {
		gsap.from($('.tl_card', item), {
			rotateY: i % 2 ? -25 : 25, transformOrigin: i % 2 ? 'left center' : 'right center',
			duration: 1.2, ease: 'expo.out',
			scrollTrigger: { trigger: item, start: 'top 85%', once: true },
		});
	});

	// Marquee skews with scroll velocity
	const marquee = $('.marquee_track');
	const skewTo = gsap.quickTo(marquee, '--skew', { duration: 0.5, ease: 'power3' });
	ScrollTrigger.create({
		onUpdate: (self) => skewTo(gsap.utils.clamp(-8, 8, self.getVelocity() / -300) + 'deg'),
	});
}

/* Fallback when GSAP is unavailable or motion is reduced */
function showAllStatic() {
	root.classList.add('motion-ready');
	$$('[data-reveal], [data-hero], [data-hero-visual], [data-split]').forEach((el) => { el.style.opacity = 1; });
	const fill = $('.timeline_fill');
	if (fill) fill.style.setProperty('--fill', 1);
}

if (hasGsap && !reduced) initMotion();
else showAllStatic();

/* =========================================================================
   IN-VIEW HELPERS: counters, rings, meters
   ========================================================================= */
const inView = (els, cb, opts = { threshold: 0.4 }) => {
	const io = new IntersectionObserver((entries) => {
		entries.forEach((e) => { if (e.isIntersecting) { cb(e.target); io.unobserve(e.target); } });
	}, opts);
	els.forEach((el) => io.observe(el));
};

inView($$('[data-count]'), (el) => {
	const end = +el.dataset.count;
	if (reduced) { el.textContent = end; return; }
	const start = performance.now();
	const dur = 1600;
	const step = (now) => {
		const p = Math.min((now - start) / dur, 1);
		el.textContent = Math.round(end * (1 - Math.pow(1 - p, 4)));
		if (p < 1) requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
});

inView($$('.ring'), (el) => el.classList.add('is-in'));

/* =========================================================================
   SKILL ACCORDION
   ========================================================================= */
$$('.skill_head').forEach((btn) => {
	btn.addEventListener('click', () => {
		const group = btn.closest('.skill_group');
		const willOpen = !group.classList.contains('is_open');
		$$('.skill_group').forEach((g) => {
			g.classList.remove('is_open');
			$('.skill_head', g).setAttribute('aria-expanded', 'false');
		});
		if (willOpen) {
			group.classList.add('is_open');
			btn.setAttribute('aria-expanded', 'true');
		}
		setTimeout(() => window.ScrollTrigger?.refresh(), 550);
	});
});
// Meters animate in on first view, not on load
const firstGroup = $('.skill_group.is_open');
if (firstGroup) {
	firstGroup.classList.remove('is_open');
	inView([firstGroup], (g) => g.classList.add('is_open'), { threshold: 0.3 });
}

/* =========================================================================
   3D SKILL SPHERE (drag / inertia)
   ========================================================================= */
(function skillSphere() {
	const sphere = $('#skill_sphere');
	if (!sphere) return;
	const tags = $$('span', sphere);
	const n = tags.length;
	const pts = tags.map((_, i) => {
		// Fibonacci sphere distribution
		const y = 1 - (i / (n - 1)) * 2;
		const r = Math.sqrt(1 - y * y);
		const a = Math.PI * (3 - Math.sqrt(5)) * i;
		return { x: Math.cos(a) * r, y, z: Math.sin(a) * r };
	});

	let radius = 160;
	let vx = 0.003, vy = 0.004; // angular velocity (radians/frame)
	const idle = { x: 0.0015, y: 0.0025 };
	let dragging = false, lastX = 0, lastY = 0, visible = false;

	const measure = () => { radius = sphere.clientWidth * 0.38; };
	measure();
	window.addEventListener('resize', measure);

	function rotate(ax, ay) {
		const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay);
		pts.forEach((p) => {
			const y1 = p.y * cx - p.z * sx;
			const z1 = p.y * sx + p.z * cx;
			const x2 = p.x * cy + z1 * sy;
			const z2 = -p.x * sy + z1 * cy;
			p.x = x2; p.y = y1; p.z = z2;
		});
	}
	function draw() {
		tags.forEach((tag, i) => {
			const p = pts[i];
			const depth = (p.z + 1) / 2; // 0 back … 1 front
			const scale = 0.55 + depth * 0.65;
			tag.style.transform = `translate(-50%, -50%) translate3d(${p.x * radius}px, ${p.y * radius}px, 0) scale(${scale})`;
			tag.style.opacity = (0.18 + depth * 0.82).toFixed(2);
			tag.style.zIndex = Math.round(depth * 100);
			tag.classList.toggle('near', depth > 0.88);
		});
	}
	function loop() {
		if (!visible) return;
		if (!dragging) {
			vx += (idle.x - vx) * 0.02;
			vy += (idle.y - vy) * 0.02;
		}
		rotate(vx, vy);
		draw();
		requestAnimationFrame(loop);
	}

	sphere.addEventListener('pointerdown', (e) => {
		dragging = true; lastX = e.clientX; lastY = e.clientY;
		sphere.setPointerCapture(e.pointerId);
	});
	sphere.addEventListener('pointermove', (e) => {
		if (!dragging) return;
		vy = (e.clientX - lastX) * 0.004;
		vx = -(e.clientY - lastY) * 0.004;
		lastX = e.clientX; lastY = e.clientY;
	});
	const end = () => { dragging = false; };
	sphere.addEventListener('pointerup', end);
	sphere.addEventListener('pointercancel', end);

	draw();
	if (reduced) return;
	new IntersectionObserver(([entry]) => {
		const was = visible;
		visible = entry.isIntersecting;
		if (visible && !was) requestAnimationFrame(loop);
	}).observe(sphere);
})();

/* =========================================================================
   TILT, SPOTLIGHT, MAGNETIC, CURSOR (fine pointers only)
   ========================================================================= */
if (finePointer && !reduced) {
	$$('[data-tilt]').forEach((el) => {
		const max = el.classList.contains('portrait') ? 14 : 6;
		el.addEventListener('pointermove', (e) => {
			const r = el.getBoundingClientRect();
			const px = (e.clientX - r.left) / r.width;
			const py = (e.clientY - r.top) / r.height;
			el.style.transform = `rotateX(${(0.5 - py) * max}deg) rotateY(${(px - 0.5) * max}deg)`;
			el.style.setProperty('--gx', px * 100 + '%');
			el.style.setProperty('--gy', py * 100 + '%');
			el.style.setProperty('--go', 1);
		});
		el.addEventListener('pointerleave', () => {
			el.style.transform = '';
			el.style.setProperty('--go', 0);
		});
	});

	$$('[data-magnetic]').forEach((el) => {
		el.addEventListener('pointermove', (e) => {
			const r = el.getBoundingClientRect();
			const x = e.clientX - r.left - r.width / 2;
			const y = e.clientY - r.top - r.height / 2;
			el.style.transform = `translate(${x * 0.25}px, ${y * 0.35}px)`;
		});
		el.addEventListener('pointerleave', () => {
			el.style.transition = 'transform .6s cubic-bezier(.16,1,.3,1)';
			el.style.transform = '';
			setTimeout(() => { el.style.transition = ''; }, 600);
		});
	});

	// Custom cursor
	root.classList.add('has-cursor');
	const dot = $('.cursor_dot');
	const ring = $('.cursor_ring');
	const cursor = $('.cursor');
	let mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my;
	window.addEventListener('pointermove', (e) => {
		mx = e.clientX; my = e.clientY;
		dot.style.transform = `translate(${mx}px, ${my}px)`;
	}, { passive: true });
	(function follow() {
		rx += (mx - rx) * 0.18;
		ry += (my - ry) * 0.18;
		ring.style.transform = `translate(${rx}px, ${ry}px)`;
		requestAnimationFrame(follow);
	})();
	document.addEventListener('pointerover', (e) => {
		cursor.classList.toggle('is-hover', !!e.target.closest('a, button, [data-magnetic], .sphere span, .tags li'));
	});
	document.addEventListener('pointerdown', () => cursor.classList.add('is-down'));
	document.addEventListener('pointerup', () => cursor.classList.remove('is-down'));
	document.addEventListener('pointerleave', () => { cursor.style.opacity = 0; });
	document.addEventListener('pointerenter', () => { cursor.style.opacity = 1; });
}

// Spotlight works for any pointer (cheap)
$$('[data-spotlight]').forEach((el) => {
	el.addEventListener('pointermove', (e) => {
		const r = el.getBoundingClientRect();
		el.style.setProperty('--mx', e.clientX - r.left + 'px');
		el.style.setProperty('--my', e.clientY - r.top + 'px');
	});
});

/* =========================================================================
   ROTATING ROLE WORDS
   ========================================================================= */
(function rotator() {
	const el = $('.rotator_word');
	const words = ['Scalable APIs', 'Cloud on Azure', 'Microservices', 'React Interfaces', 'Clean Architecture'];
	let i = 0;
	if (reduced) return;
	setInterval(() => {
		i = (i + 1) % words.length;
		if (hasGsap) {
			gsap.to(el, {
				yPercent: -100, opacity: 0, duration: 0.4, ease: 'power3.in',
				onComplete: () => {
					el.textContent = words[i];
					gsap.fromTo(el, { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.6, ease: 'expo.out' });
				},
			});
		} else {
			el.textContent = words[i];
		}
	}, 2600);
})();

/* =========================================================================
   COPY EMAIL
   ========================================================================= */
async function copyText(text) {
	try {
		await navigator.clipboard.writeText(text);
		toast('Email copied to clipboard ✓');
	} catch (e) {
		toast(text);
	}
}
$$('[data-copy]').forEach((b) => b.addEventListener('click', () => copyText(b.dataset.copy)));

/* =========================================================================
   LIVE DUBAI TIME + YEAR
   ========================================================================= */
const timeEl = $('#dubai_time');
const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
const tickTime = () => { timeEl.textContent = fmt.format(new Date()); };
tickTime();
setInterval(tickTime, 15000);
$('#year').textContent = new Date().getFullYear();

/* =========================================================================
   COMMAND PALETTE  (Ctrl/Cmd + K, or "/")
   ========================================================================= */
(function palette() {
	const dialog = $('#palette');
	const input = $('#palette_input');
	const list = $('#palette_list');
	const icon = (id) => `<svg><use href="#${id}"/></svg>`;
	const jam = (name) => `<span class="jam jam-${name}" aria-hidden="true"></span>`;
	const go = (sel) => () => scrollToTarget(sel);
	const open = (url) => () => window.open(url, '_blank', 'noopener');

	const accents = $$('.swatches button').map((b) => ({
		group: 'Accent colour', label: `Accent: ${b.getAttribute('aria-label')}`,
		icon: `<span class="dot" style="--c:${b.dataset.accent}"></span>`, run: () => setAccent(b.dataset.accent),
	}));

	const commands = [
		{ group: 'Navigate', label: 'Home', icon: icon('i-home'), run: go('#home') },
		{ group: 'Navigate', label: 'About', icon: icon('i-user'), run: go('#about') },
		{ group: 'Navigate', label: 'Skills', icon: icon('i-code'), run: go('#skills') },
		{ group: 'Navigate', label: 'Experience', icon: icon('i-brief'), run: go('#experience') },
		{ group: 'Navigate', label: 'Contact', icon: icon('i-chat'), run: go('#contact') },
		{ group: 'Actions', label: 'Copy email address', icon: icon('i-copy'), hint: 'WasimAlsaeed@outlook.com', run: () => copyText('WasimAlsaeed@outlook.com') },
		{ group: 'Actions', label: 'Send an email', icon: icon('i-mail'), run: () => { location.href = 'mailto:WasimAlsaeed@outlook.com'; } },
		{ group: 'Actions', label: 'Download CV', icon: icon('i-download'), run: () => {
			const a = document.createElement('a');
			a.href = 'Files/Mohamad-Wasim-Alsaeed-Resume.pdf'; a.download = ''; a.click();
		} },
		{ group: 'Actions', label: 'Toggle light / dark theme', icon: icon('i-sun'), run: () => toggleTheme($('.theme_toggle')) },
		{ group: 'Links', label: 'LinkedIn', icon: jam('linkedin'), run: open('https://www.linkedin.com/in/wasimalsaeed') },
		{ group: 'Links', label: 'GitHub', icon: jam('github'), run: open('https://github.com/MOHAMAD-WASIM-ALSAEED') },
		{ group: 'Links', label: 'UpWork', icon: icon('i-brief'), run: open('https://www.upwork.com/freelancers/mohamadwasimalsaeed') },
		...accents,
	];

	let filtered = commands;
	let active = 0;

	function render() {
		const q = input.value.trim().toLowerCase();
		filtered = commands.filter((c) => (c.label + ' ' + c.group + ' ' + (c.hint || '')).toLowerCase().includes(q));
		active = Math.min(active, Math.max(filtered.length - 1, 0));
		if (!filtered.length) {
			list.innerHTML = `<li class="palette_empty">No results for “${input.value.replace(/[<>&]/g, '')}”</li>`;
			return;
		}
		let html = '';
		let group = '';
		filtered.forEach((c, i) => {
			if (c.group !== group) { group = c.group; html += `<li class="palette_group" role="presentation">${group}</li>`; }
			html += `<li class="palette_item" role="option" id="pi_${i}" data-i="${i}" aria-selected="${i === active}">${c.icon}<span>${c.label}</span>${c.hint ? `<span class="hint">${c.hint}</span>` : ''}</li>`;
		});
		list.innerHTML = html;
		input.setAttribute('aria-activedescendant', `pi_${active}`);
	}
	function highlight(i) {
		active = (i + filtered.length) % filtered.length;
		$$('.palette_item', list).forEach((el) => el.setAttribute('aria-selected', String(+el.dataset.i === active)));
		$(`#pi_${active}`)?.scrollIntoView({ block: 'nearest' });
		input.setAttribute('aria-activedescendant', `pi_${active}`);
	}
	function run(i) {
		const cmd = filtered[i];
		if (!cmd) return;
		close();
		setTimeout(cmd.run, 60);
	}
	function show() {
		if (dialog.open) return;
		input.value = '';
		active = 0;
		render();
		dialog.showModal();
		lenis?.stop();
		input.focus();
	}
	function close() {
		if (dialog.open) dialog.close();
	}
	dialog.addEventListener('close', () => lenis?.start());
	dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });

	input.addEventListener('input', () => { active = 0; render(); });
	input.addEventListener('keydown', (e) => {
		if (e.key === 'ArrowDown') { e.preventDefault(); highlight(active + 1); }
		else if (e.key === 'ArrowUp') { e.preventDefault(); highlight(active - 1); }
		else if (e.key === 'Enter') { e.preventDefault(); run(active); }
	});
	list.addEventListener('click', (e) => {
		const item = e.target.closest('.palette_item');
		if (item) run(+item.dataset.i);
	});
	list.addEventListener('pointermove', (e) => {
		const item = e.target.closest('.palette_item');
		if (item && +item.dataset.i !== active) highlight(+item.dataset.i);
	});

	$$('[data-open-palette]').forEach((b) => b.addEventListener('click', show));
	document.addEventListener('keydown', (e) => {
		const typing = /INPUT|TEXTAREA/.test(document.activeElement?.tagName) && document.activeElement !== input;
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			dialog.open ? close() : show();
		} else if (e.key === '/' && !dialog.open && !typing) {
			e.preventDefault();
			show();
		}
	});

	// Show the right shortcut for the platform
	if (/Mac|iPhone|iPad/.test(navigator.platform)) $$('kbd').forEach((k) => { k.textContent = k.textContent.replace('Ctrl', '⌘'); });
	$$('.palette_foot span').forEach((s) => { if (/Mac/.test(navigator.platform)) s.textContent = s.textContent.replace('Ctrl', '⌘'); });
})();

/* =========================================================================
   THREE.JS SCENE (loaded last so a failure never blocks the page)
   ========================================================================= */
import('./scene.js')
	.then(({ initScene }) => {
		scene = initScene($('#scene'), { reduced, anchor: $('.portrait') });
		scene?.setAccent(getComputedStyle(root).getPropertyValue('--accent').trim());
	})
	.catch((err) => console.warn('3D scene unavailable:', err));
