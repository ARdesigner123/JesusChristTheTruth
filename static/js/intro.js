// =====================================================================
//  ENTRY PAGE — cinematic intro sequence + login / register portal
// =====================================================================
(function () {
    'use strict';
    const J = window.JCT;
    const $ = id => document.getElementById(id);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const params = new URLSearchParams(location.search);

    const intro = $('intro'), gate = $('intro-gate'), textBox = $('intro-text'), ref = $('intro-ref');
    const cracks = $('intro-cracks'), core = $('intro-core'), bolt = $('intro-bolt'), shardsBox = $('intro-shards');
    const flash = $('intro-flash'), skipBtn = $('intro-skip'), clouds = $('clouds');
    const portal = $('portal'), video = $('portal-video'), audio = $('intro-audio'), soundBtn = $('sound-toggle');

    const PHRASES = ['I AM THE ALPHA', 'AND THE OMEGA', 'THE FIRST', 'AND THE LAST', 'THE BEGINNING', 'AND THE END'];

    $('year').textContent = new Date().getFullYear();

    // ---------------- helpers ----------------
    let skipped = false, started = false, finished = false;
    const sleepers = new Set();
    function sleep(ms) {
        return new Promise(res => {
            if (skipped) return res();
            const t = setTimeout(() => { sleepers.delete(done); res(); }, ms);
            const done = () => { clearTimeout(t); res(); };
            sleepers.add(done);
        });
    }
    function wakeAll() { sleepers.forEach(fn => fn()); sleepers.clear(); }

    function splitChars(el, startIndex) {
        let i = startIndex || 0;
        const text = el.textContent;
        el.textContent = '';
        for (const c of text) {
            const s = document.createElement('span');
            s.className = c === ' ' ? 'ch sp' : 'ch';
            s.textContent = c === ' ' ? ' ' : c;
            s.style.setProperty('--i', i++);
            s.setAttribute('aria-hidden', 'true');
            el.appendChild(s);
        }
        return i;
    }
    // Title: letters animate individually but each word stays unbroken.
    let idx = 0;
    document.querySelectorAll('#portal-h1 .line').forEach(line => {
        const words = line.textContent.trim().split(/\s+/);
        line.textContent = '';
        words.forEach((w, wi) => {
            const word = document.createElement('span');
            word.className = 'word';
            word.textContent = w;
            idx = splitChars(word, idx);
            line.appendChild(word);
            if (wi < words.length - 1) line.appendChild(document.createTextNode(' '));
        });
    });

    // =================================================================
    //  INTRO CANVAS: drifting dust -> converges into the core -> explodes
    // =================================================================
    const ic = $('intro-canvas'), ictx = ic.getContext('2d');
    let iw, ih, idpr, dust = [], mode = 'idle', rafIntro = 0;
    function sizeIntro() {
        idpr = Math.min(devicePixelRatio || 1, 1.5);
        iw = ic.clientWidth; ih = ic.clientHeight;
        ic.width = iw * idpr; ic.height = ih * idpr;
        ictx.setTransform(idpr, 0, 0, idpr, 0, 0);
        const n = Math.min(420, Math.round((iw * ih) / 3800));
        dust = Array.from({ length: n }, () => ({
            x: Math.random() * iw, y: Math.random() * ih,
            vx: (Math.random() - .5) * .2, vy: (Math.random() - .5) * .2,
            r: Math.random() * 1.6 + .3, a: Math.random() * .7 + .2, p: Math.random() * 6.28,
            gold: Math.random() < .55
        }));
    }
    function introFrame(t) {
        const cx = iw / 2, cy = ih / 2;
        ictx.clearRect(0, 0, iw, ih);
        for (const d of dust) {
            if (mode === 'converge') {
                const dx = cx - d.x, dy = cy - d.y, dist = Math.hypot(dx, dy) || 1;
                // spiral inward
                d.vx += (dx / dist) * 0.045 + (-dy / dist) * 0.03;
                d.vy += (dy / dist) * 0.045 + (dx / dist) * 0.03;
                d.vx *= 0.985; d.vy *= 0.985;
                if (dist < 26) { const a = Math.random() * 6.28, r = Math.max(iw, ih) * (.5 + Math.random() * .3); d.x = cx + Math.cos(a) * r; d.y = cy + Math.sin(a) * r; d.vx = d.vy = 0; }
            } else if (mode === 'explode') {
                d.vx *= 1.04; d.vy *= 1.04;
            }
            d.x += d.vx; d.y += d.vy;
            if (mode === 'idle') {
                if (d.x < 0) d.x = iw; if (d.x > iw) d.x = 0; if (d.y < 0) d.y = ih; if (d.y > ih) d.y = 0;
            }
            const tw = .5 + .5 * Math.sin(t / 600 + d.p);
            ictx.globalAlpha = d.a * (mode === 'idle' ? tw : 1);
            ictx.fillStyle = d.gold ? '#ffe4a0' : '#ffffff';
            const sp = Math.hypot(d.vx, d.vy);
            if (sp > 2.2) {
                ictx.strokeStyle = ictx.fillStyle; ictx.lineWidth = d.r;
                ictx.beginPath(); ictx.moveTo(d.x, d.y); ictx.lineTo(d.x - d.vx * 3, d.y - d.vy * 3); ictx.stroke();
            } else {
                ictx.beginPath(); ictx.arc(d.x, d.y, d.r, 0, 6.283); ictx.fill();
            }
        }
        ictx.globalAlpha = 1;
        if (!finished) rafIntro = requestAnimationFrame(introFrame);
    }
    function explodeDust() {
        const cx = iw / 2, cy = ih / 2;
        dust.forEach(d => {
            const a = Math.random() * 6.28, sp = Math.random() * 9 + 3;
            d.x = cx + (Math.random() - .5) * 40; d.y = cy + (Math.random() - .5) * 40;
            d.vx = Math.cos(a) * sp; d.vy = Math.sin(a) * sp; d.a = 1;
        });
        mode = 'explode';
    }

    // =================================================================
    //  SEQUENCE
    // =================================================================
    function showPhrase(text) {
        textBox.classList.remove('out');
        textBox.textContent = text;
        splitChars(textBox, 0);
        return sleep(1050).then(() => {
            if (skipped) return;
            textBox.classList.add('out');
            return sleep(380);
        });
    }

    async function start() {
        if (started) return;
        started = true;
        J.store.sset('jct_intro_seen', '1');
        audio.volume = 0.9;
        audio.play().then(updateSoundIcon).catch(updateSoundIcon);
        gate.classList.add('gone');
        mode = 'converge';
        setTimeout(() => { if (!skipped) { core.classList.add('grow'); ref.classList.add('show'); skipBtn.classList.add('show'); } }, 400);
        await sleep(700);
        for (const p of PHRASES) { if (skipped) break; await showPhrase(p); }
        if (skipped) return;
        textBox.textContent = '';
        cracks.classList.add('active');
        intro.classList.add('shake');
        setTimeout(() => intro.classList.remove('shake'), 520);
        await sleep(1100);
        intro.classList.add('shake');
        await sleep(1100);
        intro.classList.remove('shake');
        if (skipped) return;
        climax(false);
    }

    function climax(fast) {
        if (finished) return;
        finished = true;
        ref.classList.remove('show');
        skipBtn.classList.remove('show');
        textBox.textContent = '';
        if (!fast) {
            bolt.classList.add('strike');
            explodeDust();
            rafIntro = requestAnimationFrame(introFrame);
            setTimeout(() => { core.classList.add('blast'); shatter(); }, 120);
        }
        clouds.classList.add('on');
        flash.classList.add('on');
        setTimeout(() => {
            showPortal(false);
            intro.classList.add('done');
            cracks.style.display = 'none';
            setTimeout(() => clouds.classList.add('part'), fast ? 100 : 350);
            setTimeout(() => { clouds.remove(); intro.remove(); cancelAnimationFrame(rafIntro); }, 4200);
        }, fast ? 250 : 420);
    }

    function shatter() {
        const n = innerWidth < 600 ? 34 : 60;
        for (let i = 0; i < n; i++) {
            const s = document.createElement('div');
            s.className = 'shard';
            const size = Math.random() * 22 + 8;
            s.style.width = size + 'vmax'; s.style.height = size + 'vmax';
            const r = () => (Math.random() * 100).toFixed(1) + '%';
            s.style.clipPath = `polygon(${r()} ${r()}, ${r()} ${r()}, ${r()} ${r()})`;
            shardsBox.appendChild(s);
            void s.offsetWidth;
            const a = Math.random() * Math.PI * 2, dist = Math.random() * 90 + 90;
            s.style.transform = `translate(${Math.cos(a) * dist}vw, ${Math.sin(a) * dist}vh) rotate(${Math.random() * 1080 - 540}deg) scale(${.6 + Math.random()})`;
            setTimeout(() => { s.style.opacity = '0'; }, 250);
        }
    }

    function skip() {
        if (finished) return;
        skipped = true;
        wakeAll();
        if (!started) { started = true; J.store.sset('jct_intro_seen', '1'); }
        climax(true);
    }

    // ---------------- Portal ----------------
    let portalShown = false;
    function showPortal(instant) {
        if (portalShown) return;
        portalShown = true;
        portal.classList.add('ready');
        portal.removeAttribute('aria-hidden');
        document.body.classList.add('portal-ready');
        video.play().catch(() => { });
        startPortalCanvas();
        if (instant) {
            intro.remove(); clouds.remove();
            finished = true;
        }
        updateSoundIcon();
        setTimeout(() => { const u = $('username'); if (u && !$('view-auth').hidden && matchMedia('(pointer:fine)').matches) u.focus({ preventScroll: true }); }, 2200);
    }

    function startPortalCanvas() {
        if (reduceMotion) return;
        const c = $('portal-canvas'), ctx = c.getContext('2d');
        let w, h, motes;
        function size() {
            const dpr = Math.min(devicePixelRatio || 1, 1.5);
            w = c.clientWidth; h = c.clientHeight; c.width = w * dpr; c.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            motes = Array.from({ length: Math.min(90, Math.round(w * h / 16000)) }, () => mk(true));
        }
        function mk(any) { return { x: Math.random() * w, y: any ? Math.random() * h : h + 10, r: Math.random() * 2.2 + .5, vy: -(Math.random() * .5 + .15), p: Math.random() * 6.28, a: Math.random() * .6 + .25 }; }
        size();
        addEventListener('resize', size);
        let t = 0;
        (function loop() {
            t += .016;
            ctx.clearRect(0, 0, w, h);
            for (const m of motes) {
                m.y += m.vy; m.x += Math.sin(t + m.p) * .25;
                if (m.y < -10) Object.assign(m, mk(false));
                const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 4);
                g.addColorStop(0, `rgba(255,232,170,${m.a})`); g.addColorStop(1, 'rgba(255,232,170,0)');
                ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, m.r * 4, 0, 6.283); ctx.fill();
            }
            requestAnimationFrame(loop);
        })();
    }

    // ---------------- Sound toggle ----------------
    function updateSoundIcon() {
        const playing = !audio.paused && !audio.ended;
        soundBtn.innerHTML = `<i class="fas ${playing ? 'fa-volume-high' : 'fa-volume-xmark'}"></i>`;
    }
    soundBtn.addEventListener('click', () => {
        if (audio.paused || audio.ended) { if (audio.ended) audio.currentTime = 0; audio.play().catch(() => { }); }
        else audio.pause();
        setTimeout(updateSoundIcon, 50);
    });
    audio.addEventListener('ended', updateSoundIcon);
    audio.addEventListener('pause', updateSoundIcon);
    audio.addEventListener('play', updateSoundIcon);

    // ---------------- Boot ----------------
    const skipIntro = params.has('skip') || J.store.sget('jct_intro_seen') === '1' || reduceMotion;
    sizeIntro();
    addEventListener('resize', sizeIntro);
    if (skipIntro) {
        showPortal(true);
    } else {
        rafIntro = requestAnimationFrame(introFrame);
        intro.addEventListener('click', e => {
            if (e.target.closest('#intro-skip')) return;
            if (!started) start(); else skip();
        });
        skipBtn.addEventListener('click', e => { e.stopPropagation(); skip(); });
        document.addEventListener('keydown', e => {
            if (finished) return;
            if (e.key === 'Escape') skip();
            else if ((e.key === 'Enter' || e.key === ' ') && !started) { e.preventDefault(); start(); }
        });
    }

    // =================================================================
    //  AUTH
    // =================================================================
    const form = $('auth-form'), msg = $('auth-msg'), submitBtn = $('submit-btn');
    const userIn = $('username'), passIn = $('password'), rules = $('rules');
    const tabs = document.querySelector('.auth-tabs');
    let registerMode = false;

    function showView(name) {
        ['saved', 'auth', 'forgot'].forEach(v => { $('view-' + v).hidden = v !== name; });
        const el = $('view-' + name);
        el.classList.remove('view-in'); void el.offsetWidth; el.classList.add('view-in');
    }
    function shake() {
        $('auth-card').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-10px)' }, { transform: 'translateX(10px)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(0)' }], { duration: 420 });
    }
    function setMsg(text, type, el) { el = el || msg; el.textContent = text || ''; el.className = 'form-msg ' + (type || ''); }
    function setMode(reg) {
        registerMode = reg;
        tabs.classList.toggle('register', reg);
        $('tab-login').classList.toggle('active', !reg);
        $('tab-register').classList.toggle('active', reg);
        $('tab-login').setAttribute('aria-selected', !reg);
        $('tab-register').setAttribute('aria-selected', reg);
        $('auth-heading').textContent = reg ? 'Begin your journey' : 'Enter the gates';
        $('auth-sub').textContent = reg ? 'Create an account to earn Holy Power, ranks and quests.' : 'Log in to continue your spiritual journey.';
        submitBtn.querySelector('span').textContent = reg ? 'Create Account' : 'Login';
        submitBtn.querySelector('i').className = reg ? 'fas fa-dove' : 'fas fa-key';
        passIn.autocomplete = reg ? 'new-password' : 'current-password';
        rules.hidden = !reg;
        $('btn-forgot').hidden = reg;
        setMsg('');
        checkRules();
    }
    $('tab-login').onclick = () => setMode(false);
    $('tab-register').onclick = () => setMode(true);

    function checkRules() {
        if (!registerMode) return;
        const u = userIn.value.trim(), p = passIn.value;
        const set = (k, ok) => rules.querySelector(`[data-rule=${k}]`).classList.toggle('ok', ok);
        set('ulen', !J.validateUsername(u));
        set('plen', p.length >= 8 && p.length <= 30);
        set('pcase', /[A-Z]/.test(p) && /[a-z]/.test(p));
        set('pnum', /\d/.test(p));
        set('pspec', /[^A-Za-z0-9]/.test(p));
    }
    userIn.addEventListener('input', checkRules);
    passIn.addEventListener('input', checkRules);
    $('pw-toggle').onclick = () => {
        const show = passIn.type === 'password';
        passIn.type = show ? 'text' : 'password';
        $('pw-toggle').innerHTML = `<i class="fas ${show ? 'fa-eye-slash' : 'fa-eye'}"></i>`;
    };

    async function getCountry() {
        try {
            const ctl = new AbortController();
            const t = setTimeout(() => ctl.abort(), 2500);
            const r = await fetch('https://ipapi.co/json/', { signal: ctl.signal });
            clearTimeout(t);
            const d = await r.json();
            return d.country_name || 'Unknown';
        } catch (e) { return 'Unknown'; }
    }

    function enterSite() {
        const target = J.store.sget('jct_after_login') || 'main.html';
        try { sessionStorage.removeItem('jct_after_login'); } catch (e) { /* ignore */ }
        const veil = document.createElement('div');
        veil.className = 'page-veil';
        veil.style.opacity = '0';
        document.body.appendChild(veil);
        requestAnimationFrame(() => { veil.style.transition = 'opacity .7s ease'; veil.style.opacity = '1'; });
        setTimeout(() => { location.href = /^[\w./?=&-]+$/.test(target) ? target.replace(/^\//, '') : 'main.html'; }, 700);
    }

    // Successful sign-in: store session, optionally remember the account, offer the browser's password save.
    async function signedIn(data, password, remember) {
        J.setSession(data, remember);
        if (remember && !data.is_guest) {
            J.saveAccount({ username: data.username, token: data.token, is_admin: data.is_admin });
            J.rpc('jct_user_profile', { p_username: data.username })
                .then(u => J.saveAccount({ username: data.username, token: data.token, is_admin: data.is_admin, avatar_url: u.avatar_url })).catch(() => { });
            if (password && window.PasswordCredential && navigator.credentials) {
                try { await navigator.credentials.store(new PasswordCredential({ id: data.username, password, name: data.username })); } catch (e) { /* user declined */ }
            }
        }
    }

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const username = userIn.value.trim();
        const password = passIn.value.trim();
        const remember = $('remember').checked;
        if (!username || !password) return setMsg('Please enter your username and password.', 'error');
        if (registerMode) {
            const err = J.validateUsername(username) || J.validatePassword(password);
            if (err) return setMsg(err, 'error');
        }
        J.setLoading(submitBtn, true);
        setMsg(registerMode ? 'Preparing your place in the Kingdom…' : 'Opening the gates…', 'info');
        try {
            const data = registerMode
                ? await J.rpc('jct_register', { p_username: username, p_password: password, p_country: await getCountry(), p_remember: remember })
                : await J.rpc('jct_login', { p_username: username, p_password: password, p_remember: remember });
            await signedIn(data, password, remember);
            setMsg(registerMode ? 'Welcome to the family! Entering…' : `Welcome back, ${data.username}!`, 'success');
            enterSite();
        } catch (err) {
            setMsg(err.message, 'error');
            J.setLoading(submitBtn, false);
            shake();
        }
    });

    $('btn-guest').addEventListener('click', async () => {
        const btn = $('btn-guest');
        J.setLoading(btn, true);
        setMsg('Entering as a guest…', 'info');
        try {
            const data = await J.rpc('jct_guest_login', { p_country: await getCountry() });
            J.setSession(data, true);
            setMsg(`Welcome, ${data.username}!`, 'success');
            enterSite();
        } catch (err) {
            setMsg(err.message, 'error');
            J.setLoading(btn, false);
        }
    });

    // ---------------- Saved accounts (one tap) ----------------
    function renderSaved(list, activeToken) {
        $('saved-list').innerHTML = list.map(a => `
            <div class="saved-acc ${a.token === activeToken ? 'active' : ''}" data-user="${J.esc(a.username)}">
                <button type="button" class="saved-go" aria-label="Continue as ${J.esc(a.username)}">
                    ${J.avatarHTML({ avatar_url: a.avatar_url, avatar_frame: 'shape-circle', avatar_color: a.is_guest ? 'color-silver' : 'color-gold' }, 'sm')}
                    <span class="saved-name">${J.esc(a.username)}${a.is_admin ? ' <i class="fas fa-crown"></i>' : ''}</span>
                    <span class="saved-sub">${a.token === activeToken ? 'Signed in' : a.is_guest ? 'Guest' : 'Tap to continue'}</span>
                    <i class="fas fa-chevron-right saved-arrow"></i>
                </button>
                ${a.is_guest ? '' : `<button type="button" class="icon-btn sm saved-x" title="Remove from this device" aria-label="Remove ${J.esc(a.username)} from this device"><i class="fas fa-xmark"></i></button>`}
            </div>`).join('');
    }
    $('saved-list').addEventListener('click', async e => {
        const row = e.target.closest('.saved-acc');
        if (!row) return;
        const name = row.dataset.user;
        const acc = J.savedAccounts().find(a => a.username === name);
        const current = J.getSession();
        if (e.target.closest('.saved-x')) {
            if (!await J.confirmDialog(`Remove ${name} from this device?`, 'You will need the password to log in again here.', { ok: 'Remove', danger: true })) return;
            if (acc) { try { await J.rpc('jct_logout', { p_token: acc.token }); } catch (err) { /* ignore */ } }
            J.forgetAccount(name);
            if (current && acc && current.token === acc.token) J.clearSession();
            return checkExisting();
        }
        const go = row.querySelector('.saved-go');
        go.classList.add('is-loading');
        if (current && current.username === name && (!acc || current.token === acc.token)) return enterSite();
        try {
            const me = await J.rpc('jct_whoami', { p_token: acc.token });
            if (!me) throw new Error('expired');
            J.setSession({ token: acc.token, username: me.username, is_guest: me.is_guest, is_admin: me.is_admin }, true);
            J.saveAccount(Object.assign({}, acc, { username: me.username, is_admin: me.is_admin }));
            enterSite();
        } catch (err) {
            J.forgetAccount(name);
            go.classList.remove('is-loading');
            J.toast(`The saved login for ${name} has expired. Please log in with your password.`, 'error');
            showView('auth'); setMode(false);
            userIn.value = name; passIn.focus();
        }
    });
    $('btn-other-account').onclick = () => { showView('auth'); setMode(false); userIn.value = ''; userIn.focus(); };

    // Returning visitor? Show the account chooser when we know them.
    async function checkExisting() {
        const s = J.getSession();
        let list = J.savedAccounts();
        let active = null;
        if (s) {
            try {
                const me = await J.rpc('jct_whoami', { p_token: s.token });
                if (!me) { J.clearSession(); }
                else {
                    J.updateSessionUser({ username: me.username, is_guest: me.is_guest, is_admin: me.is_admin });
                    if (me.is_guest && params.has('register')) { showView('auth'); setMode(true); return; }
                    active = s.token;
                    if (params.has('app')) return enterSite();   // opened from the home-screen app
                    if (!list.some(a => a.token === s.token)) list = [{ username: me.username, token: s.token, is_admin: me.is_admin, is_guest: me.is_guest }].concat(list);
                }
            } catch (e) { /* offline / not configured */ }
        }
        if (!list.length) { showView('auth'); return; }
        renderSaved(list, active);
        showView('saved');
        // refresh avatars quietly
        list.filter(a => !a.is_guest).forEach(a => J.rpc('jct_user_profile', { p_username: a.username }).then(u => {
            const img = document.querySelector(`.saved-acc[data-user="${CSS.escape(a.username)}"] img`);
            if (img && u) img.src = J.safeImg(u.avatar_url);
        }).catch(() => { }));
    }

    // ---------------- Forgot password ----------------
    $('btn-forgot').onclick = () => {
        showView('forgot');
        $('reset-user').value = userIn.value.trim();
        $('req-user').value = userIn.value.trim();
        setFTab('code');
    };
    document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { showView('auth'); setMode(false); });
    function setFTab(t) {
        document.querySelectorAll('[data-ftab]').forEach(x => x.classList.toggle('active', x.dataset.ftab === t));
        $('reset-form').hidden = t !== 'code';
        $('request-form').hidden = t !== 'request';
        setTimeout(() => (t === 'code' ? ($('reset-user').value ? $('reset-code') : $('reset-user')) : $('req-user')).focus(), 50);
    }
    document.querySelectorAll('[data-ftab]').forEach(x => x.onclick = () => setFTab(x.dataset.ftab));
    // format code as XXXX-XXXX-XXXX while typing
    $('reset-code').addEventListener('input', e => {
        const raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
        e.target.value = raw.match(/.{1,4}/g) ? raw.match(/.{1,4}/g).join('-') : '';
    });

    $('reset-form').addEventListener('submit', async e => {
        e.preventDefault();
        const m = $('reset-msg');
        const user = $('reset-user').value.trim(), code = $('reset-code').value.trim();
        const p1 = $('reset-pass').value, p2 = $('reset-pass2').value;
        if (!user || !code) return setMsg('Enter your username and the reset code.', 'error', m);
        if (code.replace(/[^A-Za-z0-9]/g, '').length !== 12) return setMsg('The code has 12 letters and numbers, like K7QM-29XF-HD3P.', 'error', m);
        const perr = J.validatePassword(p1);
        if (perr) return setMsg(perr, 'error', m);
        if (p1 !== p2) return setMsg('The two passwords do not match.', 'error', m);
        J.setLoading($('reset-btn'), true);
        setMsg('Restoring your access…', 'info', m);
        try {
            const data = await J.rpc('jct_reset_password', { p_username: user, p_code: code, p_new_password: p1, p_remember: true });
            await signedIn(data, p1, true);
            setMsg('Your password has been renewed. Welcome back!', 'success', m);
            if (data.used_recovery_code) J.store.sset('jct_notice', 'Your recovery code has been used. Create a new one in Profile → Security.');
            setTimeout(enterSite, 900);
        } catch (err) {
            setMsg(err.message, 'error', m);
            J.setLoading($('reset-btn'), false);
            shake();
        }
    });

    $('request-form').addEventListener('submit', async e => {
        e.preventDefault();
        const m = $('req-msg');
        const user = $('req-user').value.trim();
        if (!user) return setMsg('Please enter your username.', 'error', m);
        J.setLoading($('req-btn'), true);
        try {
            await J.rpc('jct_request_password_reset', { p_username: user, p_note: $('req-note').value.trim() || null });
            setMsg('Request sent! When the owner gives you your code, come back here and choose “I have a code”.', 'success', m);
            $('reset-user').value = user;
        } catch (err) { setMsg(err.message, 'error', m); }
        J.setLoading($('req-btn'), false);
    });

    // ---------------- Install as an app ----------------
    let installEvt = null;
    const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    window.addEventListener('beforeinstallprompt', e => {
        e.preventDefault();
        installEvt = e;
        if (!isStandalone) $('install-box').hidden = false;
    });
    if (isIOS && !isStandalone) {
        $('install-box').hidden = false;
        $('install-text').innerHTML = 'Tap <i class="fas fa-arrow-up-from-bracket"></i> Share, then “Add to Home Screen”.';
        $('install-btn').hidden = true;
    }
    $('install-btn').onclick = async () => {
        if (!installEvt) return;
        installEvt.prompt();
        try { await installEvt.userChoice; } catch (e) { /* ignore */ }
        installEvt = null;
        $('install-box').hidden = true;
    };
    window.addEventListener('appinstalled', () => { $('install-box').hidden = true; J.toast('Installed! Open Jesus Christ The Truth from your home screen.', 'success'); });

    if (params.has('register')) setMode(true); else setMode(false);
    if (params.has('expired')) setMsg('Your session expired. Please log in again.', 'info');
    if (params.has('forgot')) { showView('forgot'); setFTab('code'); }
    if (!J.configured) setMsg('Site not connected to Supabase yet — add your keys to static/js/config.js.', 'error');
    if (!params.has('register') && !params.has('forgot')) checkExisting();
})();
