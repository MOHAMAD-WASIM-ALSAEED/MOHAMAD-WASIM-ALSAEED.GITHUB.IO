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
	let el = typeof target === 'string' ? $(target) : target;
	if (!el) return;
	// a pinned section moves inside its spacer, so aim for the spacer's top instead
	if (el.parentElement?.classList.contains('pin-spacer')) el = el.parentElement;
	if (lenis) lenis.scrollTo(el, { offset: el.id === 'home' ? -200 : el.classList.contains('pin-spacer') ? 0 : -20, duration: 1.4 });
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
// Only wide screens hide the header: on phones and tablets it stays put (the dock is there too),
// because sliding a frosted-glass bar during touch scrolling left it half-drawn on Android.
const hideHeader = matchMedia('(min-width: 1001px)');
let lastY = window.scrollY;
let travel = 0; // distance scrolled in the current direction
function onScroll() {
	const y = window.scrollY;
	const max = document.documentElement.scrollHeight - innerHeight;
	progress.style.setProperty('--p', max > 0 ? (y / max).toFixed(4) : 0);
	const dy = y - lastY;
	lastY = y;
	if (!hideHeader.matches || y < 300 || $('#palette').open) {
		header.classList.remove('is-hidden');
		travel = 0;
		return;
	}
	// a tiny jitter in the opposite direction no longer flips the header back and forth
	travel = (dy > 0) === (travel > 0) ? travel + dy : dy;
	if (travel > 40) header.classList.add('is-hidden');
	else if (travel < -16) header.classList.remove('is-hidden');
}
hideHeader.addEventListener('change', onScroll);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

const indicator = $('.nav_indicator');
function moveIndicator(link) {
	if (!link) { indicator.style.opacity = '0'; return; }
	if (getComputedStyle(link.parentElement).display === 'none') return;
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

/* Wrap every word of a heading in a mask so lines can rise into view.
   Walks child nodes so inline markup like <em> and <br> survives. */
function splitWords(el) {
	const inners = [];
	const walk = (node) => {
		[...node.childNodes].forEach((child) => {
			if (child.nodeType === Node.TEXT_NODE) {
				const frag = document.createDocumentFragment();
				child.textContent.split(/(\s+)/).forEach((part) => {
					if (!part) return;
					if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
					const mask = document.createElement('span');
					mask.className = 'wmask';
					const inner = document.createElement('span');
					inner.className = 'winner';
					inner.textContent = part;
					mask.appendChild(inner);
					frag.appendChild(mask);
					inners.push(inner);
				});
				child.replaceWith(frag);
			} else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'BR') {
				walk(child);
			}
		});
	};
	walk(el);
	return inners;
}

/* Decode effect: characters resolve left to right out of random glyphs */
const GLYPHS = '!<>-_\\/[]{}=+*^?#ABCDEF0123456789';
function scramble(el, duration = 700) {
	if (el.dataset.scrambled) return;
	el.dataset.scrambled = '1';
	const final = el.textContent;
	const start = performance.now();
	const step = (now) => {
		const p = Math.min((now - start) / duration, 1);
		const solved = Math.floor(final.length * p);
		let out = final.slice(0, solved);
		for (let i = solved; i < final.length; i++) {
			out += final[i] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0];
		}
		el.textContent = out;
		if (p < 1) requestAnimationFrame(step);
		else el.textContent = final;
	};
	requestAnimationFrame(step);
}

/* =========================================================================
   3D SCENE ↔ SECTIONS — each section owns a particle shape
   ========================================================================= */
const SECTION_SHAPES = { home: 0, about: 1, skills: 2, work: 3, experience: 4, awards: 4, contact: 5 };
const morphState = { v: 0 };

function morphTo(k) {
	if (!hasGsap) { morphState.v = k; scene?.setMorph(k); return; }
	const span = Math.abs(k - morphState.v);
	gsap.to(morphState, {
		v: k,
		duration: reduced ? 2.6 : Math.min(1.4 + span * 0.35, 2.8),
		ease: 'power2.inOut',
		overwrite: true,
		onUpdate: () => scene?.setMorph(morphState.v),
	});
}

// Works with or without GSAP: the section crossing the middle of the screen wins
const morphObserver = new IntersectionObserver((entries) => {
	entries.forEach((entry) => {
		if (entry.isIntersecting && entry.target.id in SECTION_SHAPES) morphTo(SECTION_SHAPES[entry.target.id]);
	});
}, { rootMargin: '-45% 0px -45% 0px' });
$$('main section[id]').forEach((s) => morphObserver.observe(s));

/* =========================================================================
   INTRO SEQUENCE — once per session
   ========================================================================= */
function playIntro() {
	const intro = $('.intro');
	let seen = false;
	try { seen = sessionStorage.getItem('mw-intro') === '1'; sessionStorage.setItem('mw-intro', '1'); } catch (e) {}
	if (!intro || seen) { intro?.remove(); return Promise.resolve(); }

	if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
	window.scrollTo(0, 0);
	lenis?.stop();
	$('.logo', intro)?.classList.add('is-in');
	const count = $('.intro_count', intro);
	const counter = { v: 0 };
	return new Promise((resolve) => {
		gsap.timeline({
			defaults: { ease: 'expo.out' },
			onComplete: () => { intro.remove(); lenis?.start(); },
		})
			.from('.intro_mark', { scale: 0.4, opacity: 0, rotate: -20, duration: 0.9 })
			.from('.intro_name .winner', { yPercent: 110, duration: 0.8, stagger: 0.06 }, 0.15)
			.to(counter, {
				v: 100, duration: 1.2, ease: 'power2.inOut',
				onUpdate: () => { count.textContent = String(Math.round(counter.v)).padStart(3, '0'); },
			}, 0.1)
			.to('.intro_bar i', { scaleX: 1, duration: 1.2, ease: 'power2.inOut' }, 0.1)
			.to('.intro_inner', { y: -40, opacity: 0, duration: 0.6, ease: 'power3.in' }, 1.35)
			.add(resolve, 1.65)
			.to('.intro_panel', { yPercent: -100, duration: 1.1, ease: 'expo.inOut', stagger: 0.08 }, 1.5);
	});
}

/* =========================================================================
   GSAP MOTION
   ========================================================================= */
function initMotion() {
	gsap.registerPlugin(ScrollTrigger);
	root.classList.add('motion-ready');

	// --- Selected work: pinned horizontal gallery on wide screens (created first so later triggers measure the pin spacer)
	const mm = gsap.matchMedia();
	mm.add('(min-width: 1001px)', () => {
		const section = $('#work');
		const track = $('.work_grid', section);
		const bar = $('.work_progress i', section);
		section.classList.add('is-h');
		// how far the track must travel so its last card lands at the container's right edge
		const distance = () => Math.max(0, track.scrollWidth - track.clientWidth);
		// cards lean into the direction of travel (CSS `rotate` composes with the tilt transform)
		const lean = gsap.quickTo(track, '--lean', { duration: 0.8, ease: 'power3' });
		gsap.to(track, {
			x: () => -distance(),
			ease: 'none',
			scrollTrigger: {
				trigger: section,
				start: 'top top',
				end: () => '+=' + distance(),
				pin: true,
				scrub: 1,
				invalidateOnRefresh: true,
				onUpdate: (self) => {
					if (bar) bar.style.transform = `scaleX(${self.progress})`;
					lean(gsap.utils.clamp(-12, 12, self.getVelocity() / -200));
				},
				onLeave: () => lean(0),
				onLeaveBack: () => lean(0),
			},
		});
		return () => { section.classList.remove('is-h'); track.style.removeProperty('--lean'); };
	});

	// --- Hero entrance (waits for the intro)
	const chars = $$('[data-split]').flatMap(splitChars);
	gsap.set('[data-split]', { opacity: 1 });
	const hero = gsap.timeline({ paused: true, defaults: { ease: 'expo.out' } });
	hero
		.from(chars, { yPercent: 120, rotateX: -90, opacity: 0, duration: 1.3, stagger: 0.03, transformOrigin: '50% 100%', clearProps: 'transform,transformOrigin' })
		.fromTo('[data-hero]', { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 1, stagger: 0.08, clearProps: 'transform' }, 0.3)
		.fromTo('[data-hero-visual]', { opacity: 0 }, { opacity: 1, duration: 0.6 }, 0.1)
		.fromTo('.portrait img', { clipPath: 'circle(0% at 50% 60%)', scale: 1.25 }, { clipPath: 'circle(50% at 50% 50%)', scale: 1, duration: 1.8, ease: 'expo.inOut', clearProps: 'clipPath,scale' }, 0.05)
		.from('.portrait_ring', { rotate: -180, opacity: 0, duration: 1.6 }, 0.4)
		.from('.float_chip', { scale: 0, opacity: 0, y: 30, duration: 0.9, stagger: 0.12, ease: 'back.out(2)' }, 0.9);
	playIntro().then(() => {
		hero.play();
		$$('.logo:not(.is-in)').forEach((l) => l.classList.add('is-in'));
	});

	// Hero parallax on scroll, desktop with a mouse only. It reads the real scroll
	// position on every scroll event (and when scrolling ends), so it can't get stuck
	// half-faded the way it did on phones and tablets after a fast swipe back to the top.
	// Offsets are whole pixels, and near the top the inline styles are removed entirely,
	// so the text never rests at a sub-pixel offset or partial opacity (which looks blurry).
	const heroEl = $('.hero');
	const heroCopy = $('.hero_copy');
	const heroVisual = $('.hero_visual');
	const parallaxOn = matchMedia('(min-width: 1001px) and (hover: hover) and (pointer: fine)');
	let heroQueued = false;
	const resetHero = () => {
		heroCopy.style.transform = heroCopy.style.opacity = '';
		heroVisual.style.transform = '';
	};
	const updateHero = () => {
		heroQueued = false;
		const h = heroEl.offsetHeight || 1;
		const p = Math.min(Math.max((scrollY - heroEl.offsetTop) / h, 0), 1);
		if (!parallaxOn.matches || p < 0.004) return resetHero();
		heroCopy.style.transform = `translate3d(0, ${Math.round(-p * 0.14 * heroCopy.offsetHeight)}px, 0)`;
		heroCopy.style.opacity = (1 - p * 0.85).toFixed(3);
		heroVisual.style.transform = `translate3d(0, ${Math.round(p * 0.22 * heroVisual.offsetHeight)}px, 0) scale(${(1 - p * 0.08).toFixed(4)})`;
	};
	const queueHero = () => {
		if (heroQueued) return;
		heroQueued = true;
		requestAnimationFrame(updateHero);
	};
	addEventListener('scroll', queueHero, { passive: true });
	addEventListener('scrollend', updateHero);
	addEventListener('resize', queueHero);
	parallaxOn.addEventListener('change', updateHero);
	updateHero();

	// --- Section headings: words rise out of masks; labels decode
	$$('.section_head').forEach((head) => {
		const h2 = $('h2', head);
		const words = h2 ? splitWords(h2) : [];
		const label = $('.mono_label', head);
		gsap.from(words, {
			yPercent: 115, rotate: 6, duration: 1.2, ease: 'expo.out', stagger: 0.05, clearProps: 'transform',
			scrollTrigger: { trigger: head, start: 'top 85%', once: true, onEnter: () => label && scramble(label) },
		});
	});

	// --- Cards tip forward out of depth; other blocks fade up
	ScrollTrigger.batch('.card[data-reveal]', {
		start: 'top 90%',
		once: true,
		onEnter: (els) => {
			gsap.fromTo(els,
				{ opacity: 0, y: 90, z: -120, rotateX: -32, transformPerspective: 1100, transformOrigin: '50% 0%' },
				{ opacity: 1, y: 0, z: 0, rotateX: 0, duration: 1.4, ease: 'expo.out', stagger: 0.09, clearProps: 'transform' });
			els.forEach((el, i) => $$('.work_top .mono_label, .award_top .mono_label, .tl_top .mono_label', el)
				.forEach((l) => setTimeout(() => scramble(l, 600), 200 + i * 90)));
		},
	});
	ScrollTrigger.batch('[data-reveal]:not(.card)', {
		start: 'top 88%',
		once: true,
		onEnter: (els) => {
			gsap.fromTo(els,
				{ y: 48, opacity: 0, filter: 'blur(8px)' },
				{ y: 0, opacity: 1, filter: 'blur(0px)', duration: 1.1, ease: 'expo.out', stagger: 0.09, clearProps: 'filter,transform' });
			els.forEach((el) => $$('.tl_top .mono_label', el).forEach((l) => setTimeout(() => scramble(l, 600), 250)));
		},
	});

	// --- Timeline: a glowing comet draws the line, dots light up as it passes,
	//     cards swing in and then lean back in 3D as they travel through the screen
	const rail = $('.timeline_rail');
	const dots = $$('.tl_dot');
	const lightDots = (p) => {
		const top = rail.getBoundingClientRect().top;
		const h = rail.offsetHeight || 1;
		dots.forEach((d) => {
			const r = d.getBoundingClientRect();
			d.classList.toggle('is-lit', (r.top + r.height / 2 - top) / h <= p + 0.005);
		});
	};
	ScrollTrigger.create({
		trigger: '.timeline',
		start: 'top 70%',
		end: 'bottom 60%',
		onUpdate: (self) => {
			rail.style.setProperty('--fill', self.progress.toFixed(4));
			lightDots(self.progress);
		},
		onRefresh: (self) => lightDots(self.progress),
	});
	$$('.tl_card').forEach((card) => {
		const setLean = gsap.quickSetter(card, 'rotateX', 'deg');
		ScrollTrigger.create({
			trigger: card,
			start: 'top bottom',
			end: 'bottom top',
			onUpdate: (self) => setLean(((0.5 - self.progress) * 22)),
		});
	});
	$$('.tl_item').forEach((item, i) => {
		gsap.from($('.tl_card', item), {
			rotateY: i % 2 ? -35 : 35, x: i % 2 ? 60 : -60, transformOrigin: i % 2 ? 'left center' : 'right center',
			duration: 1.4, ease: 'expo.out',
			scrollTrigger: { trigger: item, start: 'top 85%', once: true },
		});
		gsap.from($('.tl_dot', item), {
			scale: 0, duration: 0.8, ease: 'back.out(3)', clearProps: 'all',
			scrollTrigger: { trigger: item, start: 'top 75%', once: true },
		});
	});

	// --- Awards: cards flip up like certificates being presented
	gsap.from('.award_icon', {
		rotateY: 180, scale: 0.4, duration: 1.4, ease: 'expo.out', stagger: 0.12,
		scrollTrigger: { trigger: '.awards_grid', start: 'top 80%', once: true },
	});
	ScrollTrigger.create({
		trigger: '.awards_grid', start: 'top 75%', once: true,
		onEnter: () => $$('.award_card').forEach((c, i) => setTimeout(() => c.classList.add('is-shining'), 600 + i * 220)),
	});

	// --- Marquee skews with scroll velocity
	const marquee = $('.marquee_track');
	const skewTo = gsap.quickTo(marquee, '--skew', { duration: 0.5, ease: 'power3' });
	ScrollTrigger.create({
		onUpdate: (self) => skewTo(gsap.utils.clamp(-8, 8, self.getVelocity() / -300) + 'deg'),
	});
}

/* Fallback when GSAP is unavailable or motion is reduced */
function showAllStatic() {
	root.classList.add('motion-ready');
	$('.intro')?.remove();
	$$('.logo').forEach((l) => l.classList.add('is-in'));
	$$('[data-reveal], [data-hero], [data-hero-visual], [data-split]').forEach((el) => { el.style.opacity = 1; });
	const rail = $('.timeline_rail');
	if (rail) rail.style.setProperty('--fill', 1);
	$$('.tl_dot').forEach((d) => d.classList.add('is-lit'));
}

/* Gentle motion for visitors whose system asks for reduced motion:
   soft fades and a slow 3D scene, but no intro, parallax, pinning, flips or smooth-scroll. */
function initGentleMotion() {
	gsap.registerPlugin(ScrollTrigger);
	root.classList.add('motion-ready', 'gentle');
	$('.intro')?.remove();
	$$('.logo').forEach((l) => l.classList.add('is-in'));

	gsap.timeline({ defaults: { ease: 'power2.out', duration: 1.2 } })
		.fromTo('[data-split]', { opacity: 0 }, { opacity: 1, stagger: 0.15 })
		.fromTo('[data-hero]', { opacity: 0, y: 8 }, { opacity: 1, y: 0, stagger: 0.08, clearProps: 'transform' }, 0.2)
		.fromTo('[data-hero-visual]', { opacity: 0 }, { opacity: 1, duration: 1.6 }, 0.1);

	gsap.set('[data-reveal]', { opacity: 0 });
	ScrollTrigger.batch('[data-reveal]', {
		start: 'top 92%',
		once: true,
		onEnter: (els) => gsap.fromTo(els,
			{ opacity: 0, y: 10 },
			{ opacity: 1, y: 0, duration: 1, ease: 'power2.out', stagger: 0.08, clearProps: 'transform' }),
	});

	const rail = $('.timeline_rail');
	const dots = $$('.tl_dot');
	if (rail) ScrollTrigger.create({
		trigger: '.timeline',
		start: 'top 70%',
		end: 'bottom 60%',
		onUpdate: (self) => {
			rail.style.setProperty('--fill', self.progress.toFixed(4));
			const top = rail.getBoundingClientRect().top, h = rail.offsetHeight || 1;
			dots.forEach((d) => {
				const r = d.getBoundingClientRect();
				d.classList.toggle('is-lit', (r.top + r.height / 2 - top) / h <= self.progress + 0.005);
			});
		},
	});
}

if (hasGsap && !reduced) initMotion();
else if (hasGsap) initGentleMotion();
else showAllStatic();

/* =========================================================================
   IN-VIEW HELPERS: counters
   ========================================================================= */
const inView = (els, cb, opts = { threshold: 0.4 }) => {
	const io = new IntersectionObserver((entries) => {
		entries.forEach((e) => { if (e.isIntersecting) { cb(e.target); io.unobserve(e.target); } });
	}, opts);
	els.forEach((el) => io.observe(el));
};

inView($$('[data-count]'), (el) => {
	const end = +el.dataset.count;
	if (reduced && !hasGsap) { el.textContent = end; return; }
	const start = performance.now();
	const dur = 1600;
	const step = (now) => {
		const p = Math.min((now - start) / dur, 1);
		el.textContent = Math.round(end * (1 - Math.pow(1 - p, 4)));
		if (p < 1) requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
});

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
	const idle = reduced ? { x: 0.0006, y: 0.001 } : { x: 0.0015, y: 0.0025 }; // slower drift in gentle mode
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
	if (reduced && !hasGsap) return;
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
		const max = el.classList.contains('award_card') ? 11 : 6;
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

/* 3D portrait: the photo and chips tilt toward the mouse, or with the device's own tilt
   on phones and tablets; with no input they sway gently. Runs only while the hero is visible. */
(function heroDepth() {
	const stage = $('.hero_stage');
	const portrait = $('.portrait');
	if (!stage || reduced) return;
	const MAX_X = 12, MAX_Y = 16; // degrees
	let tx = 0, ty = 0, x = 0, y = 0, lastInput = -1e4, visible = false;
	let baseB = null, baseG = null;
	const clamp = (v) => Math.max(-1, Math.min(1, v));

	if (finePointer) {
		$('.hero').addEventListener('pointermove', (e) => {
			const r = stage.getBoundingClientRect();
			tx = clamp((e.clientX - (r.left + r.width / 2)) / (r.width * 0.9));
			ty = clamp((e.clientY - (r.top + r.height / 2)) / (r.height * 0.9));
			lastInput = performance.now();
		}, { passive: true });
		$('.hero').addEventListener('pointerleave', () => { tx = ty = 0; });
	}
	window.addEventListener('deviceorientation', (e) => {
		if (e.beta == null || e.gamma == null) return;
		// map the device's tilt to the screen's left/right and up/down, whatever the orientation
		const angle = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
		let lr = e.gamma, fb = e.beta;
		if (angle === 90) { lr = e.beta; fb = -e.gamma; }
		else if (angle === -90 || angle === 270) { lr = -e.beta; fb = e.gamma; }
		if (baseB === null) { baseB = fb; baseG = lr; }
		// the resting position slowly re-centres, so however the device is held it starts level
		baseB += (fb - baseB) * 0.02;
		baseG += (lr - baseG) * 0.02;
		tx = clamp((lr - baseG) / 20);
		ty = clamp((fb - baseB) / 20);
		lastInput = performance.now();
	}, { passive: true });

	function loop(now) {
		if (!visible) return;
		const idle = now - lastInput > 2500;
		const gx = idle ? Math.sin(now / 2600) * 0.45 : tx;
		const gy = idle ? Math.cos(now / 3400) * 0.35 : ty;
		x += (gx - x) * 0.07;
		y += (gy - y) * 0.07;
		stage.style.setProperty('--ry', (x * MAX_Y).toFixed(2) + 'deg');
		stage.style.setProperty('--rx', (-y * MAX_X).toFixed(2) + 'deg');
		portrait.style.setProperty('--gx', (50 + x * 45).toFixed(1) + '%');
		portrait.style.setProperty('--gy', (50 + y * 45).toFixed(1) + '%');
		portrait.style.setProperty('--go', Math.min(1, Math.hypot(x, y) * 1.6).toFixed(2));
		requestAnimationFrame(loop);
	}
	new IntersectionObserver(([e]) => {
		const was = visible;
		visible = e.isIntersecting;
		if (visible && !was) requestAnimationFrame(loop);
	}).observe(stage);
})();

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
	const words = ['ASP.NET Core APIs', 'Microservices', 'Azure Cloud Solutions', 'React Interfaces'];
	let i = 0;
	if (reduced && !hasGsap) return;
	const shift = reduced ? 0 : 100; // gentle mode cross-fades without sliding
	setInterval(() => {
		i = (i + 1) % words.length;
		if (hasGsap) {
			gsap.to(el, {
				yPercent: -shift, opacity: 0, duration: 0.4, ease: 'power3.in',
				onComplete: () => {
					el.textContent = words[i];
					gsap.fromTo(el, { yPercent: shift, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.6, ease: 'expo.out' });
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
		{ group: 'Navigate', label: 'Expertise', icon: icon('i-code'), run: go('#skills') },
		{ group: 'Navigate', label: 'Selected work', icon: icon('i-star'), run: go('#work') },
		{ group: 'Navigate', label: 'Experience', icon: icon('i-brief'), run: go('#experience') },
		{ group: 'Navigate', label: 'Honors & awards', icon: icon('i-award'), run: go('#awards') },
		{ group: 'Navigate', label: 'Contact', icon: icon('i-chat'), run: go('#contact') },
		{ group: 'Actions', label: 'Copy email address', icon: icon('i-copy'), hint: 'wasim.alsaeed@outlook.com', run: () => copyText('wasim.alsaeed@outlook.com') },
		{ group: 'Actions', label: 'Send an email', icon: icon('i-mail'), run: () => { location.href = 'mailto:wasim.alsaeed@outlook.com'; } },
		{ group: 'Actions', label: 'Download résumé (PDF)', icon: icon('i-download'), run: () => {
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
		// reduced-motion visitors get the slow "gentle" scene; fully static only if GSAP failed to load
		scene = initScene($('#scene'), { reduced: reduced && !hasGsap, gentle: reduced, anchor: $('.portrait') });
		scene?.setAccent(getComputedStyle(root).getPropertyValue('--accent').trim());
		scene?.setMorph(morphState.v);
	})
	.catch((err) => console.warn('3D scene unavailable:', err));
