// =====================================================================
//  Genesis: scroll-driven story.
//  * Each scene gets --enter, --p and --exit (0 → 1) from its scroll
//    position; genesis.css turns those into the picture's window reveal,
//    slow zoom and fade-out.
//  * Text cards, titles and verses animate in when they come into view.
//  * One canvas of moving light changes with the story: rain for the
//    Flood, stars for Abraham, embers for Sodom, rising light for Jacob's
//    ladder, and so on.
// =====================================================================
(function () {
    'use strict';
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const $ = (s, r) => (r || document).querySelector(s);
    const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

    const hero = $('.g-hero');
    const scenes = $$('.g-scene');
    const story = $('.g-story-wrap');
    const rail = $('.g-rail');
    const railLinks = $$('.g-rail a');
    const now = $('.g-now');
    const nowBtn = $('.g-now-btn');
    const index = $('.g-index');
    const indexLinks = $$('.g-index a');
    const progress = $('.g-progress');

    // ---------------- split text into animated pieces ----------------
    function splitWords(el) {
        const words = el.textContent.trim().split(/\s+/);
        el.setAttribute('aria-label', el.textContent.trim());
        el.innerHTML = words.map((w, i) => `<span class="w" aria-hidden="true" style="--i:${i}">${w.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`).join(' ');
    }
    $$('.g-head h2, .g-verse blockquote').forEach(splitWords);
    const title = $('.g-hero-title');
    if (title) {
        title.innerHTML = [...title.textContent.trim()].map((c, i) => `<span class="ch" aria-hidden="true" style="--i:${i}">${c}</span>`).join('');
    }
    // light up the hero once the page has painted
    requestAnimationFrame(() => setTimeout(() => hero && hero.classList.add('lit'), 120));

    // ---------------- pictures: hide gracefully if one is missing ----------------
    $$('.g-frame img').forEach(img => {
        const fail = () => {
            img.classList.add('broken');
            const credit = img.closest('.g-scene').querySelector('.g-credit');
            if (credit) credit.classList.add('hidden');
        };
        if (img.complete && img.naturalWidth === 0 && img.currentSrc) fail();
        img.addEventListener('error', fail);
    });
    // start fetching the next pictures a little early so they are ready when the window opens
    if ('IntersectionObserver' in window) {
        const pre = new IntersectionObserver(entries => entries.forEach(en => {
            if (en.isIntersecting) { const img = en.target.querySelector('.g-frame img'); if (img) img.loading = 'eager'; pre.unobserve(en.target); }
        }), { rootMargin: '150% 0px' });
        scenes.forEach(s => pre.observe(s));
    }

    // ---------------- reveal cards / part titles / stats ----------------
    const counted = new WeakSet();
    function countUp(el) {
        if (counted.has(el)) return; counted.add(el);
        const target = +el.dataset.count;
        if (reduceMotion || !target) { el.textContent = target; return; }
        const t0 = performance.now(), dur = 1400;
        const tick = t => {
            const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
            el.textContent = Math.round(target * e) + (k === 1 && target >= 1000 ? '+' : '');
            if (k < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    }
    if ('IntersectionObserver' in window && !reduceMotion) {
        const io = new IntersectionObserver(entries => entries.forEach(en => {
            if (!en.isIntersecting) return;
            en.target.classList.add('in');
            if (en.target.dataset.count) countUp(en.target);
            io.unobserve(en.target);
        }), { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
        $$('.g-card, .g-part, [data-count]').forEach(el => io.observe(el));
    } else {
        $$('.g-card, .g-part').forEach(el => el.classList.add('in'));
        $$('[data-count]').forEach(el => { el.textContent = el.dataset.count + (+el.dataset.count >= 1000 ? '+' : ''); });
    }

    // ---------------- scroll engine ----------------
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const setVar = (el, name, v) => {
        const s = v.toFixed(3);
        if (el['_' + name] !== s) { el['_' + name] = s; el.style.setProperty(name, s); }
    };
    let current = -1, ticking = false;
    let mode = 'light';

    function update() {
        ticking = false;
        const vh = innerHeight;
        const doc = document.documentElement;
        const max = doc.scrollHeight - vh;
        if (progress) setVar(progress, '--read', max > 0 ? scrollY / max : 0);

        if (hero) {
            const r = hero.getBoundingClientRect();
            setVar(hero, '--hp', clamp(-r.top / Math.max(1, r.height), 0, 1));
        }

        let active = -1;
        scenes.forEach((s, i) => {
            const r = s.getBoundingClientRect();
            if (r.bottom < -vh || r.top > vh * 2) return;            // far away: leave it alone
            const enter = clamp((vh - r.top) / vh, 0, 1);              // picture opens as the scene rises
            const p = clamp(-r.top / Math.max(1, r.height - vh), 0, 1); // reading progress through the scene
            const exit = clamp((vh - r.bottom) / vh, 0, 1);            // dims as the next scene covers it
            setVar(s, '--enter', reduceMotion ? 1 : enter);
            setVar(s, '--p', reduceMotion ? 0 : p);
            setVar(s, '--exit', reduceMotion ? 0 : exit);
            if (r.top <= vh * .5 && r.bottom > vh * .5) { active = i; if (now) setVar(now, '--sp', p); }
        });

        // where are we? (outside the scenes the light returns to gentle gold)
        const sr = story ? story.getBoundingClientRect() : null;
        const inStory = sr && sr.top < vh * .5 && sr.bottom > vh * .5;
        if (rail) rail.classList.toggle('show', !!inStory);
        if (now) now.classList.toggle('show', !!inStory);
        if (!inStory && index && !index.hidden) toggleIndex(false);
        if (active !== current) {
            current = active;
            const s = scenes[active];
            railLinks.forEach((a, i) => a.classList.toggle('on', i === active));
            indexLinks.forEach((a, i) => a.classList.toggle('on', i === active));
            if (s && now) {
                $('.g-now-num', now).textContent = s.dataset.num;
                $('.g-now-title', now).textContent = s.dataset.title;
            }
        }
        const want = active >= 0 ? scenes[active].dataset.mode : 'light';
        if (want !== mode) { mode = want; particles.setMode(mode, active >= 0 ? getComputedStyle(scenes[active]).getPropertyValue('--accent') : ''); }
    }
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);

    // ---------------- story chip + chapter list (phones / tablets) ----------------
    function toggleIndex(open) {
        if (!index || !nowBtn) return;
        index.hidden = !open;
        nowBtn.setAttribute('aria-expanded', String(open));
        if (open) { const on = index.querySelector('a.on'); if (on) on.scrollIntoView({ block: 'nearest' }); }
    }
    if (now) {
        now.hidden = false;
        nowBtn.addEventListener('click', () => toggleIndex(index.hidden));
        indexLinks.forEach(a => a.addEventListener('click', () => toggleIndex(false)));
        document.addEventListener('click', e => { if (!index.hidden && !now.contains(e.target)) toggleIndex(false); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') toggleIndex(false); });
    }
    // jump links: land where the scene's picture is fully open and the title is showing
    $$('.g-rail a, .g-index a').forEach(a => a.addEventListener('click', e => {
        const target = document.getElementById(a.dataset.target);
        if (!target) return;
        e.preventDefault();
        const head = target.querySelector('.g-head');
        const y = head ? head.getBoundingClientRect().top + scrollY - innerHeight * .28 : target.offsetTop;
        scrollTo({ top: y, behavior: reduceMotion ? 'auto' : 'smooth' });
        history.replaceState(null, '', '#' + target.id);
    }));
    $$('.g-start, .g-totop').forEach(a => a.addEventListener('click', e => {
        const t = document.querySelector(a.getAttribute('href'));
        if (!t) return;
        e.preventDefault();
        scrollTo({ top: t === hero ? 0 : t.getBoundingClientRect().top + scrollY - 60, behavior: reduceMotion ? 'auto' : 'smooth' });
    }));

    // ---------------- moving light ----------------
    const particles = (function () {
        const canvas = $('.g-particles');
        const api = { setMode() {} };
        if (!canvas || reduceMotion) { if (canvas) canvas.remove(); return api; }
        const ctx = canvas.getContext('2d');
        const small = matchMedia('(max-width: 760px)').matches;
        let W = 0, H = 0, dpr = 1, list = [], target = 'light', tint = '#f6d98b', raf = 0, last = 0;
        const rnd = (a, b) => a + Math.random() * (b - a);
        const hexToRgb = h => { h = (h || '').trim().replace('#', ''); if (h.length === 3) h = h.replace(/./g, c => c + c); const n = parseInt(h, 16); return isNaN(n) ? [246, 217, 139] : [n >> 16 & 255, n >> 8 & 255, n & 255]; };
        let tintRgb = hexToRgb(tint);

        // how each kind of light looks and moves
        const MODES = {
            light:  p => { p.vx = rnd(-.15, .15); p.vy = rnd(-.45, -.12); p.r = rnd(.8, 2.4); p.col = tintRgb; p.a = rnd(.25, .8); },
            gold:   p => { p.vx = rnd(-.2, .2); p.vy = rnd(.15, .5); p.r = rnd(.8, 2.2); p.col = [255, 214, 120]; p.a = rnd(.3, .9); },
            embers: p => { p.vx = rnd(-.4, .4); p.vy = rnd(-1.5, -.5); p.r = rnd(.8, 2.2); p.col = Math.random() < .5 ? [255, 140, 60] : [255, 200, 110]; p.a = rnd(.4, 1); p.y = H + 10; },
            dust:   p => { p.vx = rnd(.1, .5); p.vy = rnd(-.12, .12); p.r = rnd(.6, 1.8); p.col = [235, 210, 170]; p.a = rnd(.15, .5); },
            rain:   p => { p.vx = -2.2; p.vy = rnd(13, 19); p.r = rnd(.6, 1.2); p.len = rnd(10, 22); p.col = [190, 220, 255]; p.a = rnd(.25, .55); p.y = rnd(-H, 0); },
            stars:  p => { p.vx = 0; p.vy = 0; p.r = rnd(.5, 1.8); p.col = Math.random() < .2 ? [255, 230, 170] : [225, 230, 255]; p.a = rnd(.3, 1); p.tw = rnd(1, 3); },
            rising: p => { p.vx = 0; p.vy = rnd(-3.2, -1.4); p.r = rnd(.6, 1.4); p.len = rnd(8, 20); p.col = [210, 225, 255]; p.a = rnd(.25, .7); p.y = H + 20; },
        };
        function spawn(p, fresh) {
            p.mode = target; p.x = rnd(0, W); p.y = rnd(0, H); p.len = 0; p.tw = rnd(.5, 1.5); p.ph = rnd(0, 6.28); p.life = 0;
            MODES[target](p);
            if (fresh) p.y = p.mode === 'rain' ? rnd(0, H) : rnd(0, H);
            p.fade = 0; // fades in, so a change of scene never pops
            return p;
        }
        function resize() {
            dpr = Math.min(devicePixelRatio || 1, 1.5);
            W = innerWidth; H = innerHeight;
            canvas.width = W * dpr; canvas.height = H * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const want = Math.round(clamp(W * H / (small ? 13000 : 11000), 30, small ? 70 : 140));
            while (list.length < want) list.push(spawn({}, true));
            list.length = want;
        }
        function frame(t) {
            raf = requestAnimationFrame(frame);
            const dt = Math.min(3, (t - (last || t)) / 16.67); last = t;
            ctx.clearRect(0, 0, W, H);
            // a few particles each frame switch over to the new kind of light
            let switched = 0;
            for (const p of list) {
                if (p.mode !== target && switched < Math.max(2, list.length * .04) && (p.mode === 'stars' || Math.random() < .5)) { spawn(p, true); switched++; }
                p.fade = Math.min(1, p.fade + .02 * dt);
                p.x += p.vx * dt; p.y += p.vy * dt; p.ph += .03 * dt * p.tw;
                if (p.mode === 'embers' || p.mode === 'dust') p.x += Math.sin(p.ph) * .3 * dt;
                if (p.y < -30 || p.y > H + 30 || p.x < -30 || p.x > W + 30) {
                    spawn(p, false);
                    if (p.mode === 'light' || p.mode === 'embers' || p.mode === 'rising') p.y = H + 10;
                    else if (p.mode === 'rain' || p.mode === 'gold') p.y = -20;
                    else if (p.mode === 'dust') p.x = -10;
                }
                const tw = p.mode === 'stars' ? .55 + .45 * Math.sin(p.ph * 2) : .75 + .25 * Math.sin(p.ph);
                const a = p.a * p.fade * tw;
                const [r, g, b] = p.col;
                if (p.len) {
                    ctx.strokeStyle = `rgba(${r},${g},${b},${a})`; ctx.lineWidth = p.r; ctx.lineCap = 'round';
                    const sp = Math.hypot(p.vx, p.vy) || 1;   // a streak trailing behind its direction of travel
                    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx / sp * p.len, p.y - p.vy / sp * p.len); ctx.stroke();
                } else {
                    ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
                    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
                    if (p.r > 1.6) { ctx.fillStyle = `rgba(${r},${g},${b},${a * .15})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 4, 0, 6.283); ctx.fill(); }
                }
            }
        }
        resize();
        addEventListener('resize', resize);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
            else if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
        });
        raf = requestAnimationFrame(frame);
        api.setMode = (m, accent) => { target = MODES[m] ? m : 'light'; if (accent) { tint = accent; tintRgb = hexToRgb(accent); } };
        return api;
    })();

    update();
})();
