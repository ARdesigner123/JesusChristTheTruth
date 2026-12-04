// =====================================================================
//  THE GOOD SHEPHERD: interactive 3D scene (Three.js, loaded lazily)
//  "I am the good shepherd; I know my sheep and my sheep know me." John 10:14
//
//  A floating meadow island drifting in the website's own heavenly sky
//  (the canvas is transparent and fades into the page). Jesus walks where
//  you tap and His flock follows. There are still waters, a waterfall, doves,
//  a campfire, a day/night cycle, lost sheep, prowling wolves and
//  12 scrolls of Scripture to collect.
// =====================================================================
const stage = document.getElementById('shepherd-stage');
if (stage) {
    const io = new IntersectionObserver(entries => {
        if (entries.some(e => e.isIntersecting)) { io.disconnect(); boot(); }
    }, { rootMargin: '500px 0px' });
    io.observe(stage);
}

function webglOK() {
    try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
    catch (e) { return false; }
}

async function boot() {
    const status = stage.querySelector('.sh-loading');
    if (!webglOK()) {
        stage.classList.add('no-webgl');
        if (status) status.innerHTML = '<i class="fas fa-dove"></i><p>Your device cannot show 3D scenes, but the Good Shepherd still knows His sheep. (John 10:14)</p>';
        return;
    }
    let THREE, OrbitControls, FX = null;
    try {
        THREE = await import('../vendor/three/three.module.min.js');
        ({ OrbitControls } = await import('../vendor/three/OrbitControls.js'));
    } catch (e) {
        if (status) status.innerHTML = '<i class="fas fa-cloud"></i><p>The 3D scene could not load. Please refresh the page.</p>';
        return;
    }
    try { FX = await import('../vendor/three/postfx.js'); } catch (e) { FX = null; /* glow is optional */ }
    const names = await loadNames();
    start(THREE, OrbitControls, FX, names);
}

// Every sheep is one of our believers (names from the public leaderboard).
async function loadNames() {
    const J = window.JCT;
    const fallback = ['Hope', 'Grace', 'Faith', 'Joy', 'Peace', 'Mercy', 'Shiloh', 'Selah', 'Eden', 'Zion', 'Noel', 'Ruth', 'Gideon', 'Abel'];
    const me = J && J.getSession && J.getSession();
    let list = [];
    try { if (J && J.configured) list = ((await J.rpc('jct_leaderboard', { p_category: 'xp', p_period: 'all_time' })).users || []).map(u => u.username); }
    catch (e) { /* offline: use fallback names */ }
    const mine = me && !me.is_guest ? me.username : null;
    list = list.filter(n => n !== mine);
    const mobile = innerWidth < 700;
    const count = Math.max(8, Math.min(mobile ? 9 : 14, list.length + (mine ? 1 : 0)));
    const out = [];
    if (mine) out.push({ name: mine, me: true });
    for (const n of list) { if (out.length >= count) break; out.push({ name: n }); }
    for (const n of fallback) { if (out.length >= count) break; out.push({ name: n, lamb: true }); }
    return out;
}

const VERSES = [
    ['The LORD is my shepherd, I lack nothing.', 'Psalm 23:1'],
    ['He tends his flock like a shepherd: He gathers the lambs in his arms and carries them close to his heart.', 'Isaiah 40:11'],
    ['I am the good shepherd. The good shepherd lays down his life for the sheep.', 'John 10:11'],
    ['We are his people, the sheep of his pasture.', 'Psalm 100:3'],
    ['I will search for the lost and bring back the strays.', 'Ezekiel 34:16'],
    ['For you were like sheep going astray, but now you have returned to the Shepherd and Overseer of your souls.', '1 Peter 2:25'],
    ['Even though I walk through the darkest valley, I will fear no evil, for you are with me.', 'Psalm 23:4'],
    ['I give them eternal life, and they shall never perish; no one will snatch them out of my hand.', 'John 10:28'],
    ['The Lamb at the center of the throne will be their shepherd; he will lead them to springs of living water.', 'Revelation 7:17'],
    ['Will he not leave the ninety-nine on the hills and go to look for the one that wandered off?', 'Matthew 18:12'],
    ['Surely your goodness and love will follow me all the days of my life.', 'Psalm 23:6'],
    ['I am the gate; whoever enters through me will be saved. They will come in and go out, and find pasture.', 'John 10:9']
];

const ACHIEVEMENTS = [
    ['found', 'fa-heart', 'Seeker of the Lost', 'Find a lost sheep and bring it home'],
    ['wolf', 'fa-shield-halved', 'Protector of the Flock', 'Drive away a prowling wolf'],
    ['walk', 'fa-shoe-prints', 'Follow Me', 'Walk with Jesus across the meadow 3 times'],
    ['waters', 'fa-water', 'Beside Still Waters', 'Lead the flock to the quiet waters'],
    ['dove', 'fa-dove', 'Spirit like a Dove', 'Touch one of the white doves'],
    ['fire', 'fa-fire', 'Keeping Watch by Night', 'Kindle the shepherds’ campfire'],
    ['night', 'fa-moon', 'In Peace I Will Sleep', 'Watch the flock sleep under the stars'],
    ['bless', 'fa-hand-holding-heart', 'Blessing Every Sheep', 'Bless every sheep in the flock'],
    ['scrolls', 'fa-scroll', 'Keeper of the Word', 'Collect all 12 scrolls of Scripture']
];

function start(THREE, OrbitControls, FX, flockNames) {
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mobile = innerWidth < 700 || matchMedia('(pointer: coarse)').matches;
    const forceHQ = /[?&]hq3d\b/.test(location.search); // testing aid: keep full quality
    const lowEnd = !forceHQ && (mobile || (navigator.hardwareConcurrency || 8) <= 4);
    const canvas = stage.querySelector('canvas');
    const $ = s => stage.querySelector(s);
    const ui = {
        loading: $('.sh-loading'), caption: $('.sh-caption'), labels: $('.sh-labels'), tip: $('.sh-tip'), award: $('.sh-award'),
        count: $('[data-sh="count"]'), found: $('[data-sh="found"]'), scrolls: $('[data-sh="scrolls"]'), status: $('[data-sh="status"]'),
        journal: $('.sh-journal'), ach: $('.sh-ach'), verses: $('.sh-verses'), done: $('[data-sh="done"]'), total: $('[data-sh="total"]'),
        timeBtn: $('[data-sh-act="time"]'), meBtn: $('[data-sh-act="me"]'), findBtn: $('[data-sh-act="find"]')
    };

    // ---------------- saved progress ----------------
    // Kept on the device per user, and synced to the account for signed-in
    // (registered) users so it follows them to every device.
    const API = window.JCT;
    const session = API && API.getSession ? API.getSession() : null;
    const account = session && !session.is_guest && API.configured ? session.username : null;
    const SAVE_KEY = 'jct_shepherd_v1:' + (session ? session.username : 'visitor');
    const blank = () => ({ ach: {}, scrolls: [], found: 0, wolves: 0, walks: 0 });
    // Same rules as the server: only ever grows.
    const merge = (a, b) => {
        const out = blank();
        for (const src of [a, b]) {
            if (!src || typeof src !== 'object') continue;
            if (src.ach && typeof src.ach === 'object') {
                for (const [k, v] of Object.entries(src.ach)) {
                    if (ACHIEVEMENTS.some(x => x[0] === k) && Number.isFinite(+v) && (!out.ach[k] || +v < out.ach[k])) out.ach[k] = +v;
                }
            }
            if (Array.isArray(src.scrolls)) for (const i of src.scrolls) if (Number.isInteger(i) && i >= 0 && i < VERSES.length && !out.scrolls.includes(i)) out.scrolls.push(i);
            for (const k of ['found', 'wolves', 'walks']) out[k] = Math.max(out[k], Math.floor(+src[k]) || 0);
        }
        out.scrolls.sort((x, y) => x - y);
        return out;
    };
    const readLocal = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } };
    let save = merge(readLocal(SAVE_KEY));
    // Progress saved by the older version (one shared slot per device) goes to whoever plays first.
    const legacy = readLocal('jct_shepherd_v1');
    if (legacy) { save = merge(save, legacy); try { localStorage.removeItem('jct_shepherd_v1'); } catch (e) { /* ignore */ } }
    const writeLocal = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } };
    writeLocal();

    let syncTimer = 0, dirty = !!legacy, syncing = false;
    async function pushProgress(keepalive) {
        if (!account || !dirty || syncing) return;
        dirty = false; syncing = !keepalive;
        try {
            const merged = await API.call('jct_shepherd_save', { p_progress: save }, { keepalive });
            if (merged && typeof merged === 'object') { save = merge(save, merged); writeLocal(); refreshProgress(); }
        } catch (e) { dirty = true; } // offline: try again next time
        finally { syncing = false; }
    }
    const persist = () => {
        writeLocal();
        if (!account) return;
        dirty = true;
        clearTimeout(syncTimer);
        syncTimer = setTimeout(() => pushProgress(false), 2500);
    };
    function refreshProgress() {
        renderJournal();
        try { updateHud(); } catch (e) { /* scene still starting */ }
    }
    if (account) {
        API.call('jct_shepherd_get').then(remote => {
            save = merge(save, remote);
            writeLocal();
            refreshProgress();
            // this device had something the account didn't: send it up
            if (JSON.stringify(merge(remote)) !== JSON.stringify(save)) { dirty = true; pushProgress(false); }
        }).catch(() => { /* offline or database not updated yet: keep playing locally */ });
        addEventListener('pagehide', () => pushProgress(true));
        document.addEventListener('visibilitychange', () => { if (document.hidden) pushProgress(true); });
    }

    // ---------------- renderer / scene / camera ----------------
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    let pixelRatio = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = !mobile;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog('#c9a98a', 60, 170);

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600);
    const HOME_DIR = new THREE.Vector3(0.55, 0.31, 0.78).normalize();
    let homeDist = 36;
    camera.position.copy(HOME_DIR).multiplyScalar(homeDist).add(new THREE.Vector3(0, 1.2, 0));

    const controls = new OrbitControls(camera, canvas);
    controls.target.set(0, 1.2, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 8;
    controls.maxDistance = 60;
    controls.minPolarAngle = 0.3;
    controls.maxPolarAngle = 1.45;
    controls.rotateSpeed = 0.6;
    controls.zoomSpeed = 0.7;
    controls.autoRotate = !reduceMotion;
    controls.autoRotateSpeed = 0.3;
    canvas.style.touchAction = 'pan-y'; // vertical swipes still scroll the page on phones
    controls.enableZoom = false;         // no wheel hijacking until the visitor interacts with the scene
    let idleT = 0, dragging = false;
    controls.addEventListener('start', () => { controls.autoRotate = false; idleT = 0; controls.enableZoom = true; dragging = true; fly = null; });
    controls.addEventListener('end', () => { dragging = false; });

    // post-processing glow (desktop only; the canvas stays transparent)
    let composer = null, bloom = null;
    function setupBloom() {
        if (!FX || lowEnd || !renderer.capabilities.isWebGL2) return;
        try {
            const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
            composer = new FX.EffectComposer(renderer, rt);
            const rp = new FX.RenderPass(scene, camera);
            rp.clearAlpha = 0;
            composer.addPass(rp);
            bloom = new FX.UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.55, 0.82);
            composer.addPass(bloom);
            composer.addPass(new FX.OutputPass());
        } catch (e) { composer = null; bloom = null; }
    }
    setupBloom();

    // ---------------- helpers ----------------
    const rand = (a, b) => a + Math.random() * (b - a);
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
    const pickOne = arr => arr[Math.floor(Math.random() * arr.length)];
    const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // ---------------- island shape: meadow, still waters and a stream ----------------
    const R = 24;                         // island radius
    const WL = -0.2;                      // water level
    const PC = { x: -9, z: 7.5 }, PR = 3.4; // the pond ("quiet waters")
    const EA = Math.atan2(PC.z, PC.x) + 0.25;
    const E = { x: Math.cos(EA) * (R + 0.3), z: Math.sin(EA) * (R + 0.3) }; // where the stream falls off the island
    function streamDist(x, z) {
        const vx = E.x - PC.x, vz = E.z - PC.z;
        const t = clamp(((x - PC.x) * vx + (z - PC.z) * vz) / (vx * vx + vz * vz), 0, 1);
        return Math.hypot(x - (PC.x + vx * t), z - (PC.z + vz * t));
    }
    function wetAt(x, z) {
        const dp = Math.hypot(x - PC.x, z - PC.z), ds = streamDist(x, z);
        return Math.max(1 - smooth(PR - 1.4, PR + 0.1, dp), 1 - smooth(0.45, 1.0, ds));
    }
    function bankAt(x, z) {
        const dp = Math.hypot(x - PC.x, z - PC.z), ds = streamDist(x, z);
        return Math.max(1 - smooth(PR + 0.3, PR + 3, dp), 1 - smooth(1.1, 2.6, ds));
    }
    function groundH(x, z) {
        const r = Math.hypot(x, z);
        let h = 0.55 * Math.sin(x * 0.17) * Math.cos(z * 0.14) + 0.32 * Math.sin(x * 0.41 + z * 0.33) + 0.18 * Math.cos(z * 0.55 - x * 0.2);
        h *= smooth(2.2, 6, r);
        h += 0.9 * smooth(4, 13, r) * Math.sin(r * 0.32 + 1.2) * 0.5;
        const bank = bankAt(x, z);
        h -= smooth(R - 3, R, r) * 1.2 * (1 - bank);
        h = lerp(h, WL + 0.18, bank);
        h = lerp(h, WL - 0.55, wetAt(x, z));
        return h;
    }
    const inPond = (x, z, pad) => Math.hypot(x - PC.x, z - PC.z) < PR + (pad || 0);
    function keepOutOfPond(o, pad) {
        const dx = o.x - PC.x, dz = o.z - PC.z, d = Math.hypot(dx, dz), lim = PR + (pad || 0.4);
        if (d < lim) { const k = d > 0.001 ? lim / d : 1; o.x = PC.x + (d > 0.001 ? dx : 1) * k; o.z = PC.z + (d > 0.001 ? dz : 0) * k; }
    }

    function texFromCanvas(w, h, draw) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        draw(c.getContext('2d'), w, h);
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    }
    const glowTex = texFromCanvas(128, 128, (g, w) => {
        const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        gr.addColorStop(0, 'rgba(255,250,230,1)'); gr.addColorStop(.25, 'rgba(255,230,170,.65)'); gr.addColorStop(1, 'rgba(255,220,150,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, w);
    });
    const heartTex = texFromCanvas(64, 64, (g) => {
        g.fillStyle = '#ffd76a'; g.shadowColor = '#fff3cf'; g.shadowBlur = 8;
        g.beginPath(); g.moveTo(32, 54); g.bezierCurveTo(4, 34, 10, 8, 32, 22); g.bezierCurveTo(54, 8, 60, 34, 32, 54); g.fill();
    });
    const moonTex = texFromCanvas(256, 256, (g, w) => {
        const gr = g.createRadialGradient(w / 2, w / 2, w * .16, w / 2, w / 2, w / 2);
        gr.addColorStop(0, 'rgba(220,230,255,.55)'); gr.addColorStop(1, 'rgba(200,215,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, w);
        g.fillStyle = '#f4f2ff'; g.beginPath(); g.arc(w / 2, w / 2, w * .17, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(170,175,215,.45)';
        [[.46, .45, .035], [.55, .54, .025], [.5, .58, .018], [.43, .55, .015]].forEach(([x, y, r]) => { g.beginPath(); g.arc(w * x, w * y, w * r, 0, Math.PI * 2); g.fill(); });
    });

    // ---------------- sky objects (no sky dome: the page's own sky shows through) ----------------
    const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#fff1cf', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sunSprite.position.set(-85, 2, -115); sunSprite.scale.set(70, 70, 1);
    scene.add(sunSprite);
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
    moon.position.set(-70, 7, -105); moon.scale.set(34, 34, 1);
    scene.add(moon);
    const starN = mobile ? 450 : 900;
    const starGeo = new THREE.BufferGeometry(), starPos = new Float32Array(starN * 3);
    for (let i = 0; i < starN; i++) {
        const u = Math.random() * Math.PI * 2, v = rand(0.06, 1), rr = 190;
        const y = v, k = Math.sqrt(1 - y * y);
        starPos.set([Math.cos(u) * k * rr, y * rr * 0.8 + 6, Math.sin(u) * k * rr], i * 3);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ map: glowTex, color: '#fff6dc', size: 2.6, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // ---------------- light ----------------
    const hemi = new THREE.HemisphereLight('#ffe9c8', '#4a5d3a', 1.05);
    scene.add(hemi);
    const sunLight = new THREE.DirectionalLight('#ffd49a', 2.5);
    sunLight.position.set(-20, 18, -12);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(lowEnd ? 1024 : 2048, lowEnd ? 1024 : 2048);
    Object.assign(sunLight.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 90 });
    sunLight.shadow.bias = -0.0008;
    scene.add(sunLight);
    const fill = new THREE.DirectionalLight('#9fb6ff', 0.5); fill.position.set(20, 10, 18); scene.add(fill);

    // ---------------- the meadow ----------------
    const seg = mobile ? 90 : 140;
    const gGeo = new THREE.PlaneGeometry(R * 2, R * 2, seg, seg);
    gGeo.rotateX(-Math.PI / 2);
    const pos = gGeo.attributes.position, colors = [];
    const cA = new THREE.Color('#5f9f45'), cB = new THREE.Color('#9cc95e'), cC = new THREE.Color('#d8cf7a'), cSand = new THREE.Color('#dccb98'), cBed = new THREE.Color('#5e6f4c'), tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i), z = pos.getZ(i);
        const r = Math.hypot(x, z);
        if (r > R) { x *= R / r; z *= R / r; }
        pos.setXYZ(i, x, groundH(x, z), z);
        const n = 0.5 + 0.5 * Math.sin(x * 0.6) * Math.cos(z * 0.5);
        tmp.copy(cA).lerp(cB, n).lerp(cC, smooth(R - 6, R, Math.hypot(x, z)) * 0.5 + (Math.hypot(x, z) < 3 ? 0.22 : 0));
        tmp.lerp(cSand, smooth(0.25, 0.9, bankAt(x, z)) * 0.75).lerp(cBed, wetAt(x, z));
        colors.push(tmp.r, tmp.g, tmp.b);
    }
    gGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    gGeo.computeVertexNormals();
    const ground = new THREE.Mesh(gGeo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
    ground.receiveShadow = true;
    ground.userData.pick = 'ground';
    scene.add(ground);

    // rocky underside with golden crystals
    {
        const N = mobile ? 44 : 72;
        const levels = [[null, 1.003], [-1.7, 1.0], [-3.3, .95], [-5.4, .83], [-8.2, .63], [-11.2, .41], [-14.2, .2], [-16.8, .02]];
        const tint = ['#6b4a2e', '#7c5835', '#a5804f', '#b08b60', '#8d6e62', '#6e5d77', '#4f4a74', '#3d3b66'].map(c => new THREE.Color(c));
        const verts = [], cols = [];
        const ring = levels.map(([y, f], li) => {
            const out = [];
            for (let i = 0; i < N; i++) {
                const a = i / N * Math.PI * 2;
                const j = li < 2 ? 1 : 1 + (Math.sin(a * 7 + li * 1.7) * .06 + Math.sin(a * 13 + li) * .04 + rand(-.03, .03));
                const rr = R * f * j;
                const yy = y === null ? groundH(Math.cos(a) * R, Math.sin(a) * R) : y + (li > 1 ? rand(-.5, .5) : 0);
                out.push([Math.cos(a) * rr, yy, Math.sin(a) * rr]);
            }
            return out;
        });
        for (let li = 0; li < levels.length - 1; li++) {
            for (let i = 0; i < N; i++) {
                const a = ring[li][i], b = ring[li][(i + 1) % N], c = ring[li + 1][i], d = ring[li + 1][(i + 1) % N];
                verts.push(...a, ...c, ...b, ...b, ...c, ...d);
                const c1 = tint[li], c2 = tint[li + 1];
                [c1, c2, c1, c1, c2, c2].forEach(cc => cols.push(cc.r, cc.g, cc.b));
            }
        }
        const ug = new THREE.BufferGeometry();
        ug.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        ug.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        ug.computeVertexNormals();
        const under = new THREE.Mesh(ug, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, side: THREE.DoubleSide }));
        scene.add(under);
        const crystalMat = new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: '#ffc85a', emissiveIntensity: 1.6, flatShading: true, roughness: .3, metalness: .1 });
        for (let i = 0; i < (mobile ? 10 : 18); i++) {
            const a = rand(0, Math.PI * 2), li = Math.floor(rand(2, 6));
            const y = levels[li][0] + rand(-.6, .6), rr = R * levels[li][1] * .97;
            const c = new THREE.Mesh(new THREE.OctahedronGeometry(rand(.35, .8), 0), crystalMat);
            c.scale.y = rand(1.8, 2.8);
            c.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
            c.lookAt(Math.cos(a) * rr * 2, y - rr * .6, Math.sin(a) * rr * 2);
            c.rotateX(Math.PI / 2);
            scene.add(c);
        }
    }

    // ---------------- still waters, stream and waterfall ----------------
    const waterMat = new THREE.ShaderMaterial({
        transparent: true, fog: false,
        uniforms: { uT: { value: 0 }, uDeep: { value: new THREE.Color('#2c5d8a') }, uShal: { value: new THREE.Color('#7fc3d9') }, uSpark: { value: 1 } },
        vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform float uT; uniform vec3 uDeep; uniform vec3 uShal; uniform float uSpark; varying vec3 vW;
            void main(){
                float w = sin(vW.x*2.3+uT*1.3)*sin(vW.z*2.1-uT*1.1) + .5*sin((vW.x-vW.z)*4.7+uT*2.1) + .3*sin(length(vW.xz-vec2(${PC.x.toFixed(1)},${PC.z.toFixed(1)}))*6.0-uT*1.6);
                vec3 c = mix(uDeep, uShal, .5+.2*w);
                float sp = pow(max(0., w*.55), 7.0) * uSpark;
                c += vec3(1.0,.93,.78) * sp * 1.8;
                gl_FragColor = vec4(c, .9);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    });
    const pond = new THREE.Mesh(new THREE.CircleGeometry(PR + 0.6, 56), waterMat);
    pond.rotation.x = -Math.PI / 2; pond.position.set(PC.x, WL, PC.z);
    pond.userData.pick = 'water';
    scene.add(pond);
    const sLen = Math.hypot(E.x - PC.x, E.z - PC.z);
    const stream = new THREE.Mesh(new THREE.PlaneGeometry(2.1, sLen), waterMat);
    stream.rotation.x = -Math.PI / 2;
    stream.rotation.z = Math.atan2(E.x - PC.x, E.z - PC.z) + Math.PI; // align the plane's length with the stream
    stream.position.set((PC.x + E.x) / 2, WL - 0.005, (PC.z + E.z) / 2);
    stream.userData.pick = 'water';
    scene.add(stream);
    const waterMeshes = [pond, stream];
    // lily pads + reeds
    const padMat = new THREE.MeshStandardMaterial({ color: '#5c9a4a', flatShading: true, roughness: .8 });
    const lilyMat = new THREE.MeshStandardMaterial({ color: '#ffd1e3', emissive: '#ff9ec4', emissiveIntensity: .35, flatShading: true });
    for (let i = 0; i < 7; i++) {
        const a = rand(0, Math.PI * 2), r = rand(.6, PR - .6);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .03, 9, 1, false, 0, Math.PI * 1.8), padMat);
        p.position.set(PC.x + Math.cos(a) * r, WL + 0.02, PC.z + Math.sin(a) * r); p.rotation.y = rand(0, 6);
        scene.add(p);
        if (i % 2 === 0) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(.12, 0), lilyMat); f.position.copy(p.position).y += .08; scene.add(f); }
    }
    const reedN = mobile ? 28 : 48;
    const reeds = new THREE.InstancedMesh(new THREE.ConeGeometry(.05, 1.3, 4), new THREE.MeshStandardMaterial({ color: '#4d7d3a', flatShading: true }), reedN);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3();
    for (let i = 0; i < reedN; i++) {
        const a = rand(0, Math.PI * 2), r = PR + rand(.05, .7), x = PC.x + Math.cos(a) * r, z = PC.z + Math.sin(a) * r;
        if (streamDist(x, z) < 1.3) { i--; continue; }
        p3.set(x, Math.max(groundH(x, z), WL) + .55, z); e3.set(rand(-.2, .2), 0, rand(-.2, .2)); q.setFromEuler(e3); s3.set(1, rand(.7, 1.3), 1);
        reeds.setMatrixAt(i, m4.compose(p3, q, s3));
    }
    scene.add(reeds);
    // waterfall over the edge
    const fallMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
        uniforms: { uT: { value: 0 }, uCol: { value: new THREE.Color('#d8f0ff') } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform float uT; uniform vec3 uCol; varying vec2 vUv;
            float h(float n){ return fract(sin(n)*43758.5453); }
            void main(){
                float s = 0.0;
                for (int i = 0; i < 3; i++) { float fi = float(i); float col = floor(vUv.x*(10.0+fi*7.0));
                    s += smoothstep(.55, 1.0, fract(vUv.y*(2.5+fi) + uT*(.7+h(col+fi*7.0)*.9) + h(col*3.1+fi))) * .55; }
                float edge = smoothstep(0.0,.2,vUv.x)*smoothstep(1.0,.8,vUv.x);
                float a = (.32 + s*.6) * edge * smoothstep(0.0,.6,vUv.y);
                gl_FragColor = vec4(uCol*(.85+s*.7), a);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    });
    {
        const rows = 22, H = 15, dx = E.x / Math.hypot(E.x, E.z), dz = E.z / Math.hypot(E.x, E.z), tx = -dz, tz = dx;
        const top = { x: dx * (R - 0.3), z: dz * (R - 0.3) };
        const v = [], uv = [], idx = [];
        for (let r = 0; r <= rows; r++) {
            const f = r / rows, fall = f * H, out = 2.2 * Math.sqrt(f) + f * .6, w = 1.0 + f * .9;
            for (const s of [-1, 1]) {
                v.push(top.x + tx * s * w + dx * out, WL - fall, top.z + tz * s * w + dz * out);
                uv.push(s < 0 ? 0 : 1, 1 - f);
            }
            if (r < rows) { const a = r * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        }
        const fg = new THREE.BufferGeometry();
        fg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
        fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        fg.setIndex(idx);
        scene.add(new THREE.Mesh(fg, fallMat));
        for (let i = 0; i < 6; i++) {
            const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#eaf6ff', transparent: true, opacity: .5, depthWrite: false, fog: false }));
            const f = i < 2 ? 0.02 : rand(.75, 1);
            m.position.set(top.x + dx * (2.2 * Math.sqrt(f) + 1) + tx * rand(-1, 1), WL - f * H + (i < 2 ? .1 : 0), top.z + dz * (2.2 * Math.sqrt(f) + 1) + tz * rand(-1, 1));
            const k = i < 2 ? 2.2 : rand(4, 7); m.scale.set(k, k, 1); scene.add(m);
        }
    }

    // ---------------- grass, flowers, trees ----------------
    const tuftN = mobile ? 300 : 800;
    const grassMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
    const windU = { value: 0 };
    grassMat.onBeforeCompile = sh => { // grass sways in the wind
        sh.uniforms.uWind = windU;
        sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\n float sway = (position.y + .275) * .55; vec4 ip = instanceMatrix[3];\n transformed.x += sin(uWind*1.7 + ip.x*.35 + ip.z*.2) * sway * .35; transformed.z += cos(uWind*1.3 + ip.z*.3) * sway * .2;');
    };
    const tuft = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 0.55, 4), grassMat, tuftN);
    const flowerN = mobile ? 100 : 260;
    const flower = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), new THREE.MeshStandardMaterial({ flatShading: true, emissive: '#3a2a10', roughness: .6 }), flowerN);
    const petal = ['#ffffff', '#fff2a8', '#f9c6d8', '#d9c2ff', '#ffd59e'];
    for (let i = 0; i < tuftN; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (R - 1.5);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (r < 2.2 || bankAt(x, z) > .45) { i--; continue; }
        p3.set(x, groundH(x, z) + 0.2, z); e3.set(rand(-.25, .25), rand(0, 6), rand(-.25, .25)); q.setFromEuler(e3); const k = rand(.6, 1.4); s3.set(k, k * rand(.8, 1.5), k);
        tuft.setMatrixAt(i, m4.compose(p3, q, s3));
        tuft.setColorAt(i, tmp.set('#5d9b3e').lerp(new THREE.Color('#b6d86a'), Math.random()));
    }
    for (let i = 0; i < flowerN; i++) {
        const a = Math.random() * Math.PI * 2, r = rand(3, R - 2), x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (bankAt(x, z) > .5) { i--; continue; }
        p3.set(x, groundH(x, z) + 0.12, z); q.identity(); s3.setScalar(rand(.6, 1.2));
        flower.setMatrixAt(i, m4.compose(p3, q, s3));
        flower.setColorAt(i, tmp.set(petal[i % petal.length]));
    }
    tuft.receiveShadow = true; scene.add(tuft); scene.add(flower);

    const trunkMat = new THREE.MeshStandardMaterial({ color: '#7a5a3a', flatShading: true });
    const leafMats = ['#7f9b5a', '#8faa63', '#6f8f4f'].map(c => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: .9 }));
    const trees = [];
    [[-14, -9], [15, -7], [-4, 16], [17, 9], [3, -17], [-19, -1], [9, -14], [19, -1]].forEach(([x, z], i) => {
        if (bankAt(x, z) > .2) return;
        const t = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.22, .42, 2.6, 6), trunkMat);
        trunk.position.y = 1.3; trunk.rotation.z = rand(-.15, .15); trunk.castShadow = true; t.add(trunk);
        const crown = new THREE.Group(); crown.position.y = 2.9; t.add(crown);
        for (let k = 0; k < 5; k++) {
            const c = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(.9, 1.45), 0), leafMats[k % 3]);
            c.position.set(rand(-1, 1), rand(-.3, .6), rand(-1, 1)); c.castShadow = true; crown.add(c);
        }
        const k = rand(.85, 1.25); t.scale.setScalar(k);
        t.position.set(x, groundH(x, z) - 0.1, z); t.rotation.y = i;
        scene.add(t); trees.push({ crown, ph: rand(0, 6) });
    });

    // ---------------- clouds: rim ring, a sea of clouds below, floating isles ----------------
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffe6c8', emissiveIntensity: .35, flatShading: true, roughness: 1 });
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    const ringN = mobile ? 70 : 130;
    const cloudRing = new THREE.InstancedMesh(puffGeo, cloudMat, ringN);
    for (let i = 0; i < ringN; i++) {
        const a = (i / ringN) * Math.PI * 2 + rand(-.05, .05), r = R + rand(0.3, 4.5);
        if (Math.abs(Math.atan2(Math.sin(a - EA), Math.cos(a - EA))) < .09) { p3.set(0, -50, 0); s3.setScalar(.001); }
        else { p3.set(Math.cos(a) * r, rand(-4.6, -2), Math.sin(a) * r); s3.set(rand(1.6, 3.2), rand(1, 1.8), rand(1.6, 3.2)); }
        q.identity(); cloudRing.setMatrixAt(i, m4.compose(p3, q, s3));
    }
    scene.add(cloudRing);
    const seaN = mobile ? 90 : 190;
    const cloudSea = new THREE.InstancedMesh(puffGeo, cloudMat, seaN);
    for (let i = 0; i < seaN; i++) {
        const a = rand(0, Math.PI * 2), r = Math.sqrt(rand(0.04, 1)) * 85 + 8;
        p3.set(Math.cos(a) * r, rand(-15, -10.5), Math.sin(a) * r); q.identity(); const k = rand(4, 9); s3.set(k, k * rand(.35, .6), k * rand(.8, 1.2));
        cloudSea.setMatrixAt(i, m4.compose(p3, q, s3));
    }
    scene.add(cloudSea);
    const isles = [];
    const rockMat = new THREE.MeshStandardMaterial({ color: '#9c7b59', flatShading: true, roughness: 1 });
    const isleGrass = new THREE.MeshStandardMaterial({ color: '#7fb253', flatShading: true });
    for (let i = 0; i < (mobile ? 4 : 6); i++) {
        const g = new THREE.Group(), s = rand(1.2, 2.6);
        const rock = new THREE.Mesh(new THREE.ConeGeometry(s, s * 2.2, 7), rockMat); rock.rotation.x = Math.PI; rock.position.y = -s * 1.1; g.add(rock);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(s * 1.02, s, .35, 7), isleGrass); top.position.y = .1; g.add(top);
        if (i % 2 === 0) { const tr = new THREE.Mesh(new THREE.IcosahedronGeometry(s * .45, 0), leafMats[i % 3]); tr.position.y = s * .55; g.add(tr); }
        const a = i / 6 * Math.PI * 2 + rand(-.3, .3), r = rand(31, 42);
        g.userData = { a, r, y: rand(-7, -1), ph: rand(0, 6), sp: rand(.01, .025) };
        scene.add(g); isles.push(g);
    }

    // heavenly light shafts (they follow Jesus)
    const shaftTex = texFromCanvas(4, 128, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.3, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    const shafts = new THREE.Group();
    for (let i = 0; i < 5; i++) {
        const s = new THREE.Mesh(new THREE.CylinderGeometry(rand(.6, 1.3), rand(2.2, 3.6), 30, 16, 1, true),
            new THREE.MeshBasicMaterial({ color: '#fff0c8', alphaMap: shaftTex, transparent: true, opacity: .07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        s.position.set(rand(-1.5, 1.5), 15, rand(-1.5, 1.5)); s.rotation.set(rand(-.12, .12), 0, rand(-.12, .12));
        shafts.add(s);
    }
    scene.add(shafts);

    // golden motes + fireflies
    const moteN = mobile ? 140 : 320;
    const mGeo = new THREE.BufferGeometry(), mPos = new Float32Array(moteN * 3), mSpd = [];
    for (let i = 0; i < moteN; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (R - 2);
        mPos.set([Math.cos(a) * r, rand(0, 9), Math.sin(a) * r], i * 3); mSpd.push(rand(.15, .5));
    }
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    const moteMat = new THREE.PointsMaterial({ map: glowTex, color: '#ffe6a8', size: .38, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    scene.add(new THREE.Points(mGeo, moteMat));
    const flyN = mobile ? 50 : 110;
    const fGeo = new THREE.BufferGeometry(), fPos = new Float32Array(flyN * 3), flies = [];
    for (let i = 0; i < flyN; i++) {
        const a = rand(0, Math.PI * 2), r = rand(2, R - 3);
        flies.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, h: rand(.4, 2.6), ph: rand(0, 6), sp: rand(.3, .8), dir: rand(0, 6) });
    }
    fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    const flyMat = new THREE.PointsMaterial({ map: glowTex, color: '#d9ff8a', size: .55, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    scene.add(new THREE.Points(fGeo, flyMat));

    // ---------------- Jesus, the Good Shepherd ----------------
    const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: .8 }, o || {}));
    const robeMat = M('#f6f1e6', { roughness: .9 }), mantleMat = M('#a3262f', { roughness: .85 }), skinMat = M('#d9a77f'), hairMat = M('#4a2f1d'), woodMat = M('#7b5634');
    const jesus = new THREE.Group();
    const body = new THREE.Group(); jesus.add(body);
    const prof = [[0, 0], [.78, 0], [.74, .25], [.62, .9], [.5, 1.6], [.44, 2.2], [.5, 2.55], [.42, 2.75], [.18, 2.86], [0, 2.86]].map(p => new THREE.Vector2(p[0], p[1]));
    const robe = new THREE.Mesh(new THREE.LatheGeometry(prof, 14), robeMat); body.add(robe);
    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(.53, .76, 2.3, 14, 1, true, Math.PI * .55, Math.PI * 1.25), mantleMat);
    mantle.position.y = 1.55; mantle.material.side = THREE.DoubleSide; body.add(mantle);
    const sash = new THREE.Mesh(new THREE.BoxGeometry(.16, 1.7, .06), mantleMat);
    sash.position.set(.06, 2.05, .44); sash.rotation.z = .62; body.add(sash);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(.49, .05, 6, 18), M('#c9a24a', { metalness: .4, roughness: .4 }));
    belt.rotation.x = Math.PI / 2; belt.position.y = 1.72; body.add(belt);
    const sandals = M('#6b4a2e');
    [-.2, .2].forEach(x => { const f = new THREE.Mesh(new THREE.BoxGeometry(.18, .08, .36), sandals); f.position.set(x, .04, .18); body.add(f); });
    const head = new THREE.Group(); head.position.y = 3.15; body.add(head);
    const face = new THREE.Mesh(new THREE.SphereGeometry(.3, 14, 12), skinMat); face.scale.set(.92, 1.08, .95); head.add(face);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(.335, 14, 12, 0, Math.PI * 2, 0, Math.PI * .58), hairMat);
    hair.rotation.x = -.35; hair.position.set(0, .04, -.03); head.add(hair);
    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(.6, .62, .22), hairMat); hairBack.position.set(0, -.22, -.2); head.add(hairBack);
    const beard = new THREE.Mesh(new THREE.SphereGeometry(.24, 10, 8, 0, Math.PI * 2, Math.PI * .45, Math.PI * .55), hairMat);
    beard.position.set(0, -.08, .07); beard.scale.set(1, 1.15, 1); head.add(beard);
    const eyeMat = M('#2a1c14');
    [-.1, .1].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(.03, 6, 6), eyeMat); e.position.set(x, .05, .26); head.add(e); });
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.12, .14, .3, 8), skinMat); neck.position.y = 2.9; body.add(neck);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(.42, .035, 8, 40), new THREE.MeshBasicMaterial({ color: '#ffe9a6' }));
    halo.position.set(0, .2, -.22); halo.rotation.x = .18; head.add(halo);
    const haloGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffe7b0', transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false }));
    haloGlow.position.set(0, .15, -.3); haloGlow.scale.set(2.2, 2.2, 1); head.add(haloGlow);
    const holyLight = new THREE.PointLight('#ffd98a', 6, 10, 1.6); holyLight.position.set(0, 3.4, .6); jesus.add(holyLight);
    function arm(side) {
        const g = new THREE.Group(); g.position.set(side * .52, 2.62, 0);
        const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(.13, .78, 4, 8), robeMat); sleeve.position.y = -.48; g.add(sleeve);
        const hand = new THREE.Mesh(new THREE.SphereGeometry(.11, 8, 8), skinMat); hand.position.y = -1.0; g.add(hand);
        body.add(g); return g;
    }
    const armR = arm(1), armL = arm(-1);
    armR.rotation.set(-.55, 0, .12);
    armL.rotation.set(-.25, 0, -.18);
    const staff = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.045, .055, 3.9, 6), woodMat); pole.position.y = 1.95; staff.add(pole);
    const crook = new THREE.Mesh(new THREE.TorusGeometry(.26, .045, 6, 16, Math.PI * 1.15), woodMat); crook.position.set(-.26, 3.88, 0); crook.rotation.z = -.1; staff.add(crook);
    staff.position.set(.95, 0, .48); staff.rotation.z = -.05; body.add(staff);
    const jesusProxy = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 4.2, 10), new THREE.MeshBasicMaterial({ visible: false }));
    jesusProxy.position.y = 2; jesus.add(jesusProxy);
    jesus.traverse(c => { if (c.isMesh) { if (c !== jesusProxy) c.castShadow = true; c.userData.pick = 'jesus'; } });
    scene.add(jesus);
    const J = { x: 0, z: 0, tx: 0, tz: 0, walking: false, heading: 0, step: 0, onWater: false, ripT: 0, arrived: null };
    jesus.position.set(0, groundH(0, 0), 0);

    // ---------------- the shepherds' campfire ----------------
    const CF = { x: 3.4, z: -2.8 };
    const camp = new THREE.Group(); camp.position.set(CF.x, groundH(CF.x, CF.z), CF.z); scene.add(camp);
    const stoneMat = M('#8d8a86', { roughness: 1 });
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, s = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(.16, .24), 0), stoneMat); s.position.set(Math.cos(a) * .62, .1, Math.sin(a) * .62); s.castShadow = true; camp.add(s); }
    for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.07, .08, .9, 6), woodMat); l.rotation.set(Math.PI / 2 - .35, i * Math.PI / 4, 0); l.position.y = .18; camp.add(l); }
    const flameMats = ['#ff8a2a', '#ffc04a', '#fff1a8'].map(c => new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const flames = flameMats.map((m, i) => { const f = new THREE.Mesh(new THREE.ConeGeometry(.32 - i * .08, .95 - i * .2, 7), m); f.position.y = .45 - i * .05; camp.add(f); return f; });
    const fireGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffae5a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    fireGlow.position.y = .6; fireGlow.scale.set(3, 3, 1); camp.add(fireGlow);
    const fireLight = new THREE.PointLight('#ff9a4a', 0, 9, 1.6); fireLight.position.y = 1; camp.add(fireLight);
    const campProxy = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); campProxy.position.y = .5; camp.add(campProxy);
    camp.traverse(c => { if (c.isMesh) c.userData.pick = 'fire'; });
    let kindle = 0;

    // ---------------- doves ----------------
    const doveMat = M('#ffffff', { emissive: '#fff4dc', emissiveIntensity: .45, roughness: .6 });
    const doves = [];
    for (let i = 0; i < (mobile ? 2 : 3); i++) {
        const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.SphereGeometry(.22, 8, 6), doveMat); b.scale.set(.8, .75, 1.5); g.add(b);
        const hd = new THREE.Mesh(new THREE.SphereGeometry(.13, 8, 6), doveMat); hd.position.set(0, .14, .3); g.add(hd);
        const beak = new THREE.Mesh(new THREE.ConeGeometry(.04, .1, 5), M('#f2b45a')); beak.rotation.x = Math.PI / 2; beak.position.set(0, .13, .45); g.add(beak);
        const tail = new THREE.Mesh(new THREE.ConeGeometry(.16, .38, 4), doveMat); tail.rotation.x = -Math.PI / 2; tail.scale.z = .3; tail.position.set(0, 0, -.42); g.add(tail);
        const wings = [-1, 1].map(s => {
            const w = new THREE.Group(); w.position.set(s * .12, .06, 0);
            const m = new THREE.Mesh(new THREE.BoxGeometry(.75, .03, .34), doveMat); m.position.x = s * .38; w.add(m); g.add(w); return w;
        });
        const proxy = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); g.add(proxy);
        g.traverse(c => { if (c.isMesh) { c.userData.pick = 'dove'; c.userData.dove = i; } });
        scene.add(g);
        doves.push({ g, wings, a: i * 2.1, r: 3.6 + i * 1.3, h: 7 + i * .9, sp: .42 + i * .07, swoop: 0, flap: rand(0, 6) });
    }

    // ---------------- sheep ----------------
    const woolMat = M('#f8f4ea', { roughness: 1 }), woolGold = M('#fff1c4', { roughness: .9, emissive: '#6a5012', emissiveIntensity: .35 });
    const darkMat = M('#3a2f29'), earMat = M('#4b3c33'), eyeWhite = M('#ffffff', { emissive: '#ffffff', emissiveIntensity: .3 });
    const bellMat = M('#ffcf4d', { metalness: .7, roughness: .3, emissive: '#6b4b00', emissiveIntensity: .4 });
    const puff = new THREE.IcosahedronGeometry(.42, 0);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    function makeSheep(info, i) {
        const g = new THREE.Group();
        const bodyG = new THREE.Group(); g.add(bodyG);
        const wool = info.me ? woolGold : woolMat;
        const spots = [[0, .9, 0, 1.25], [.32, .95, .38, .95], [-.32, .95, .38, .95], [.3, .95, -.38, .95], [-.3, .95, -.38, .95], [0, 1.18, .1, .9], [0, 1.12, -.35, .9], [0, .92, .62, .8], [0, .92, -.66, .8], [.38, 1.05, 0, .8], [-.38, 1.05, 0, .8]];
        spots.forEach(([x, y, z, s]) => { const m = new THREE.Mesh(puff, wool); m.position.set(x, y, z); m.scale.setScalar(s * rand(.92, 1.08)); m.rotation.set(rand(0, 3), rand(0, 3), 0); bodyG.add(m); });
        const headG = new THREE.Group(); headG.position.set(0, 1.05, .9); bodyG.add(headG);
        const h = new THREE.Mesh(new THREE.SphereGeometry(.26, 8, 7), darkMat); h.scale.set(.85, 1, 1.25); headG.add(h);
        const tuftM = new THREE.Mesh(puff, wool); tuftM.scale.setScalar(.42); tuftM.position.set(0, .2, -.05); headG.add(tuftM);
        [-1, 1].forEach(sd => { const ear = new THREE.Mesh(new THREE.SphereGeometry(.12, 6, 5), earMat); ear.scale.set(1.5, .5, .8); ear.position.set(sd * .27, .08, -.05); ear.rotation.z = sd * -.4; headG.add(ear); });
        [-1, 1].forEach(sd => { const e = new THREE.Mesh(new THREE.SphereGeometry(.04, 6, 6), eyeWhite); e.position.set(sd * .12, .07, .24); headG.add(e); });
        if (info.me) {
            const bell = new THREE.Mesh(new THREE.ConeGeometry(.1, .16, 8), bellMat); bell.position.set(0, -.3, -.05); bell.rotation.x = Math.PI; headG.add(bell);
            const mini = new THREE.Mesh(new THREE.TorusGeometry(.2, .025, 6, 24), new THREE.MeshBasicMaterial({ color: '#ffe9a6' })); mini.rotation.x = Math.PI / 2; mini.position.y = .5; headG.add(mini);
        }
        const legs = [[.28, .45], [-.28, .45], [.28, -.42], [-.28, -.42]].map(([x, z]) => {
            const lg = new THREE.Group(); lg.position.set(x, .62, z);
            const l = new THREE.Mesh(new THREE.CylinderGeometry(.07, .06, .62, 6), darkMat); l.position.y = -.31; lg.add(l);
            g.add(lg); return lg;
        });
        g.traverse(c => { if (c.isMesh) c.castShadow = true; });
        const proxy = new THREE.Mesh(new THREE.SphereGeometry(1.05, 8, 6), proxyMat); proxy.position.y = .95; proxy.scale.set(1, .9, 1.25); g.add(proxy);
        g.traverse(c => { if (c.isMesh) { c.userData.pick = 'sheep'; c.userData.sheepIndex = i; } });
        const scale = info.lamb ? rand(.55, .7) : rand(.78, .95);
        g.scale.setScalar(scale);
        const a = rand(0, Math.PI * 2), r = rand(3.5, 11);
        const sh = { g, body: bodyG, head: headG, legs, x: Math.cos(a) * r, z: Math.sin(a) * r, heading: rand(0, 6.28), speed: rand(.9, 1.35) * (info.lamb ? 1.15 : 1),
            state: 'graze', timer: rand(0, 4), tx: 0, tz: 0, ox: 0, oz: 0, phase: rand(0, 6), hop: 0, name: info.name, me: !!info.me, lost: false, bob: rand(0, 6), lie: 0, scared: 0 };
        keepOutOfPond(sh, .6);
        g.position.set(sh.x, groundH(sh.x, sh.z), sh.z);
        scene.add(g);
        return sh;
    }
    const flock = flockNames.map(makeSheep);
    const mySheep = flock.find(s => s.me) || null;
    if (!mySheep && ui.meBtn) ui.meBtn.querySelector('span').textContent = 'Follow Jesus';

    // ---------------- the wolf ----------------
    const wolfMat = M('#5d5f6e', { roughness: .9 }), wolfDark = M('#3b3c48'), wolfEye = new THREE.MeshBasicMaterial({ color: '#ffd23a' });
    const wolf = { g: new THREE.Group(), active: false, state: 'off', x: 0, z: 0, heading: 0, phase: 0, timer: 0, target: null, life: 0, leave: 0 };
    {
        const g = wolf.g, bd = new THREE.Group(); g.add(bd); wolf.body = bd;
        const torso = new THREE.Mesh(new THREE.IcosahedronGeometry(.5, 0), wolfMat); torso.scale.set(.75, .7, 1.6); torso.position.y = .95; bd.add(torso);
        const chest = new THREE.Mesh(new THREE.IcosahedronGeometry(.42, 0), wolfMat); chest.position.set(0, 1.05, .55); bd.add(chest);
        const hd = new THREE.Group(); hd.position.set(0, 1.3, .95); bd.add(hd); wolf.head = hd;
        const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(.3, 0), wolfMat); skull.scale.set(.9, .85, 1); hd.add(skull);
        const snout = new THREE.Mesh(new THREE.ConeGeometry(.16, .45, 5), wolfDark); snout.rotation.x = Math.PI / 2; snout.position.set(0, -.06, .35); hd.add(snout);
        [-1, 1].forEach(s => {
            const ear = new THREE.Mesh(new THREE.ConeGeometry(.09, .26, 4), wolfDark); ear.position.set(s * .15, .27, -.02); hd.add(ear);
            const eye = new THREE.Mesh(new THREE.SphereGeometry(.045, 6, 5), wolfEye); eye.position.set(s * .12, .07, .22); hd.add(eye);
        });
        const tail = new THREE.Mesh(new THREE.ConeGeometry(.12, .8, 5), wolfMat); tail.position.set(0, 1.0, -.95); tail.rotation.x = -2.2; bd.add(tail); wolf.tail = tail;
        wolf.legs = [[.2, .5], [-.2, .5], [.2, -.5], [-.2, -.5]].map(([x, z]) => {
            const lg = new THREE.Group(); lg.position.set(x, .75, z);
            const l = new THREE.Mesh(new THREE.CylinderGeometry(.07, .05, .75, 5), wolfDark); l.position.y = -.37; lg.add(l); g.add(lg); return lg;
        });
        g.traverse(c => { if (c.isMesh) c.castShadow = true; });
        const proxy = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), proxyMat); proxy.position.y = 1; proxy.scale.set(1, .9, 1.4); g.add(proxy);
        g.traverse(c => { if (c.isMesh) c.userData.pick = 'wolf'; });
        g.visible = false; g.scale.setScalar(.95);
        scene.add(g);
    }

    // ---------------- scrolls of Scripture ----------------
    const scroll = { g: new THREE.Group(), active: false, x: 0, z: 0, t: 0, collecting: 0, verse: 0 };
    {
        const g = scroll.g;
        const inner = new THREE.Group(); inner.position.y = 1.1; g.add(inner); scroll.inner = inner;
        const paper = new THREE.Mesh(new THREE.CylinderGeometry(.17, .17, .85, 12), M('#f3e2b5', { emissive: '#7a5a1a', emissiveIntensity: .35 })); paper.rotation.z = Math.PI / 2; inner.add(paper);
        const gold = M('#ffd36b', { metalness: .6, roughness: .3, emissive: '#a8740f', emissiveIntensity: .8 });
        [-1, 1].forEach(s => { const k = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, .22, 8), gold); k.rotation.z = Math.PI / 2; k.position.x = s * .52; inner.add(k); const b = new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 6), gold); b.position.x = s * .66; inner.add(b); });
        const ribbon = new THREE.Mesh(new THREE.TorusGeometry(.18, .025, 6, 18), M('#b3262f')); ribbon.rotation.y = Math.PI / 2; inner.add(ribbon);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffe2a0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); glow.scale.set(2.6, 2.6, 1); inner.add(glow);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(.08, .4, 9, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#ffe7b0', alphaMap: shaftTex, transparent: true, opacity: .1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        beam.position.y = 4.6; g.add(beam); scroll.beam = beam;
        const proxy = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), proxyMat); proxy.position.y = 1.1; g.add(proxy);
        g.traverse(c => { if (c.isMesh) c.userData.pick = 'scroll'; });
        g.visible = false; scene.add(g);
    }

    // ---------------- rainbow (Genesis 9:13) ----------------
    const rainbowMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending,
        uniforms: { uA: { value: 0 } },
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform float uA; varying vec3 vP;
            vec3 hue(float h){ return clamp(abs(mod(h*6.0+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); }
            void main(){ float r = length(vP.xy); float t = (r-40.0)/6.0;
                vec3 c = hue(t*.8); float a = uA * .42 * sin(clamp(t,0.,1.)*3.14159) * smoothstep(0.0, 14.0, vP.y);
                gl_FragColor = vec4(c*a, a);
                #include <colorspace_fragment>
            }`
    });
    const rainbow = new THREE.Mesh(new THREE.RingGeometry(40, 46, 96, 1, 0, Math.PI), rainbowMat);
    rainbow.visible = false; scene.add(rainbow);
    let rainbowT = 0;

    // ---------------- time of day ----------------
    const PRESETS = {
        golden: { exposure: 1.0, hemiSky: '#ffe9c8', hemiGround: '#4a5d3a', hemi: 1.05, sun: '#ffd49a', sunI: 2.5, sunPos: [-20, 18, -12], fill: '#9fb6ff', fillI: .5, fog: '#c9a98a',
            stars: 0, moon: 0, fire: .35, flies: .2, sunGlow: .7, shafts: 1, cloud: '#ffffff', cloudE: '#ffe0b8', cloudEI: .38, deep: '#2c5d8a', shal: '#7fc3d9', bloom: .55, holy: 1, motes: 1 },
        day: { exposure: 1.05, hemiSky: '#eaf4ff', hemiGround: '#5a7a44', hemi: 1.2, sun: '#fff6e0', sunI: 2.9, sunPos: [-8, 30, 10], fill: '#bcd4ff', fillI: .55, fog: '#b8cde8',
            stars: 0, moon: 0, fire: 0, flies: 0, sunGlow: .4, shafts: .55, cloud: '#ffffff', cloudE: '#f4f8ff', cloudEI: .28, deep: '#2a6fa0', shal: '#8fe0f0', bloom: .38, holy: .8, motes: .7 },
        night: { exposure: 1.0, hemiSky: '#a3a8c8', hemiGround: '#1c2038', hemi: .85, sun: '#c4cfff', sunI: 1.25, sunPos: [-30, 22, -40], fill: '#9088c8', fillI: .3, fog: '#1d2357',
            stars: 1, moon: 1, fire: 1, flies: 1, sunGlow: 0, shafts: .9, cloud: '#c9cad6', cloudE: '#2c2f48', cloudEI: .3, deep: '#0f2150', shal: '#3d62b0', bloom: .9, holy: 1.6, motes: .6 }
    };
    const toColor = v => (v && v.isColor) ? v.clone() : new THREE.Color(v);
    function mixEnv(a, b, k) {
        const o = {};
        for (const key in b) {
            const va = a[key], vb = b[key];
            if (typeof vb === 'number') o[key] = lerp(va, vb, k);
            else if (Array.isArray(vb)) o[key] = vb.map((v, i) => lerp(va[i], v, k));
            else o[key] = toColor(va).lerp(toColor(vb), k);
        }
        return o;
    }
    let env = mixEnv(PRESETS.golden, PRESETS.golden, 1);
    let mode = 'golden', envFrom = env, envTo = PRESETS.golden, envT = 1, nightT = 0;
    function applyEnv(v) {
        renderer.toneMappingExposure = v.exposure;
        hemi.color.copy(v.hemiSky); hemi.groundColor.copy(v.hemiGround); hemi.intensity = v.hemi;
        sunLight.color.copy(v.sun); sunLight.intensity = v.sunI; sunLight.position.set(v.sunPos[0], v.sunPos[1], v.sunPos[2]);
        fill.color.copy(v.fill); fill.intensity = v.fillI;
        scene.fog.color.copy(v.fog);
        starMat.opacity = v.stars; stars.visible = v.stars > 0.01;
        moon.material.opacity = v.moon; moon.visible = v.moon > 0.01;
        sunSprite.material.opacity = v.sunGlow; sunSprite.visible = v.sunGlow > 0.01;
        cloudMat.color.copy(v.cloud); cloudMat.emissive.copy(v.cloudE); cloudMat.emissiveIntensity = v.cloudEI;
        waterMat.uniforms.uDeep.value.copy(v.deep); waterMat.uniforms.uShal.value.copy(v.shal);
        fallMat.uniforms.uCol.value.set('#d8f0ff').lerp(new THREE.Color('#8fa6e8'), v.stars);
        moteMat.opacity = v.motes;
        if (bloom) bloom.strength = v.bloom;
    }
    applyEnv(env);
    const TIME_LABEL = { golden: ['fa-moon', 'Night'], night: ['fa-sun', 'Morning'], day: ['fa-cloud-sun', 'Golden hour'] };
    function setMode(m, quiet) {
        if (m === mode) return;
        const prev = mode;
        mode = m; envFrom = env; envTo = PRESETS[m]; envT = 0; nightT = 0;
        stage.classList.toggle('night', m === 'night');
        const [ic, label] = TIME_LABEL[m];
        if (ui.timeBtn) { ui.timeBtn.querySelector('i').className = 'fas ' + ic; ui.timeBtn.querySelector('span').textContent = label; ui.timeBtn.setAttribute('aria-label', 'Switch to ' + label); }
        if (quiet) return;
        if (m === 'night') {
            caption('In peace I will lie down and sleep, for you alone, LORD, make me dwell in safety.', 'Psalm 4:8');
            flock.forEach((sh, i) => { if (!sh.lost) { const a = i / flock.length * Math.PI * 2, r = rand(2.2, 4.2); sh.ox = Math.cos(a) * r; sh.oz = Math.sin(a) * r; sh.state = 'gosleep'; setTarget(sh, J.x + sh.ox, J.z + sh.oz, 'gosleep'); } });
        } else {
            flock.forEach(sh => { if (sh.state === 'sleep' || sh.state === 'gosleep') { sh.state = 'graze'; sh.timer = rand(.5, 3); } });
            if (prev === 'night') {
                caption('His compassions never fail. They are new every morning; great is your faithfulness.', 'Lamentations 3:22-23');
                showRainbow();
            } else caption('The heavens declare the glory of God; the skies proclaim the work of his hands.', 'Psalm 19:1');
        }
        updateHud();
    }
    function showRainbow() { rainbowT = 16; rainbow.visible = true; }

    // ---------------- UI helpers ----------------
    let captionT = null;
    function caption(text, ref) {
        ui.caption.innerHTML = `<span>“${escapeHtml(text)}”</span><small>${escapeHtml(ref)}</small>`;
        ui.caption.classList.remove('show'); void ui.caption.offsetWidth; ui.caption.classList.add('show');
        clearTimeout(captionT); captionT = setTimeout(() => ui.caption.classList.remove('show'), 7000);
    }
    const bubbles = [];
    function bubble(obj, text, cls, yOff) {
        if (bubbles.length > 10) return;
        const el = document.createElement('div');
        el.className = 'sh-bubble' + (cls ? ' ' + cls : '');
        el.textContent = text;
        ui.labels.appendChild(el);
        bubbles.push({ el, obj, t: 0, y: yOff == null ? 1 : yOff });
    }
    const sheepBubble = (sh, text, cls) => bubble(sh.head, text, cls || (sh.me ? 'me' : ''));
    let youTag = null;
    if (mySheep) { youTag = document.createElement('div'); youTag.className = 'sh-bubble me'; youTag.style.fontSize = '.72rem'; youTag.textContent = '★ You'; ui.labels.appendChild(youTag); }

    const awardQueue = [];
    let awardBusy = false;
    function award(id) {
        if (save.ach[id]) return;
        save.ach[id] = Date.now(); persist();
        const a = ACHIEVEMENTS.find(x => x[0] === id);
        awardQueue.push(a); renderJournal();
        if (!awardBusy) nextAward();
    }
    function nextAward() {
        const a = awardQueue.shift();
        if (!a) { awardBusy = false; return; }
        awardBusy = true;
        ui.award.innerHTML = `<div class="medal"><i class="fas ${a[1]}"></i></div><div><small>Blessing earned</small><b>${a[2]}</b><span>${a[3]}</span></div>`;
        ui.award.classList.add('show');
        if (window.JCTFX) { const r = stage.getBoundingClientRect(); window.JCTFX.burst(r.left + r.width / 2, r.top + r.height * .34, 50); }
        setTimeout(() => { ui.award.classList.remove('show'); setTimeout(nextAward, 600); }, 3600);
    }
    function renderJournal() {
        const got = ACHIEVEMENTS.filter(a => save.ach[a[0]]).length;
        ui.done.textContent = got; ui.total.textContent = ACHIEVEMENTS.length;
        ui.ach.innerHTML = ACHIEVEMENTS.map(a => `<li class="${save.ach[a[0]] ? 'got' : ''}"><i class="fas ${a[1]}"></i><div><b>${a[2]}</b><span>${a[3]}</span></div></li>`).join('');
        ui.verses.innerHTML = VERSES.map((v, i) => save.scrolls.includes(i) ? `<li><em>“${escapeHtml(v[0])}”</em><small>${v[1]}</small></li>` : '<li class="locked">A sealed scroll is waiting in the meadow…</li>').join('');
    }
    renderJournal();
    function bump(el) { const p = el && el.closest('.sh-pill'); if (p) { p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); } }

    // ---------------- effects ----------------
    const effects = [];
    function sparkle(x, y, z, n, tex, color, spread) {
        const group = new THREE.Group(), parts = [], sp = spread || 1.5;
        for (let i = 0; i < n; i++) {
            const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex || glowTex, color: color || '#fff2c4', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
            s.position.set(x, y, z); const k = rand(.25, .55); s.scale.set(k, k, 1);
            group.add(s); parts.push({ s, v: new THREE.Vector3(rand(-sp, sp), rand(1.5, 3.5), rand(-sp, sp)) });
        }
        scene.add(group);
        let t = 0;
        effects.push(dt => {
            t += dt;
            parts.forEach(p => { p.s.position.addScaledVector(p.v, dt); p.v.y -= dt * 1.5; p.s.material.opacity = Math.max(0, 1 - t / 1.4); });
            if (t > 1.4) { scene.remove(group); parts.forEach(p => p.s.material.dispose()); return false; }
            return true;
        });
    }
    function rippleAt(x, z, color, size, y) {
        const m = new THREE.Mesh(new THREE.RingGeometry(.2, .32, 40), new THREE.MeshBasicMaterial({ color: color || '#fff1c4', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        m.rotation.x = -Math.PI / 2; m.position.set(x, (y == null ? groundH(x, z) : y) + .06, z); scene.add(m);
        let t = 0; const grow = size || 9;
        effects.push(dt => { t += dt; m.scale.setScalar(1 + t * grow); m.material.opacity = Math.max(0, 1 - t / 1.1); if (t > 1.1) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); return false; } return true; });
    }

    // ---------------- flock commands ----------------
    function setTarget(sh, x, z, state) {
        const r = Math.hypot(x, z), maxR = R - 2.2;
        if (r > maxR) { x *= maxR / r; z *= maxR / r; }
        const o = { x, z }; if (state !== 'godrink') keepOutOfPond(o, .7);
        sh.tx = o.x; sh.tz = o.z; sh.state = state || 'walk';
    }
    function followOffsets() {
        flock.forEach((sh, i) => {
            const a = J.heading + Math.PI + (i / flock.length - .5) * 2.6 + rand(-.15, .15), r = rand(2.2, 4.6);
            sh.ox = Math.sin(a) * r; sh.oz = Math.cos(a) * r;
        });
    }
    let armRaise = 0, staffRaise = 0, haloFlare = 0;
    function callFlock() {
        armRaise = 1; haloFlare = 1;
        if (wolf.active && wolf.state === 'prowl') driveWolf();
        flock.forEach((sh, i) => {
            if (sh.lost) return;
            const a = (i / flock.length) * Math.PI * 2 + rand(-.2, .2), r = rand(2.2, 3.8);
            sh.ox = Math.cos(a) * r; sh.oz = Math.sin(a) * r;
            setTarget(sh, J.x + sh.ox, J.z + sh.oz, mode === 'night' ? 'gosleep' : 'follow');
            if (Math.random() < .35) setTimeout(() => sheepBubble(sh, 'Baa!'), rand(100, 900));
        });
        sparkle(J.x, 4, J.z, 18);
        caption('My sheep listen to my voice; I know them, and they follow me.', 'John 10:27');
    }
    let walkCaption = 0;
    function walkTo(x, z, onWater) {
        const r = Math.hypot(x, z), maxR = R - 3;
        if (r > maxR) { x *= maxR / r; z *= maxR / r; }
        J.tx = x; J.tz = z; J.walking = true; J.arrived = null;
        J.heading = Math.atan2(x - J.x, z - J.z);
        rippleAt(x, z, null, null, onWater ? WL : null);
        followOffsets();
        flock.forEach(sh => { if (!sh.lost && sh.state !== 'flee') sh.state = 'follow'; });
        if (onWater) {
            caption('He leads me beside quiet waters, he refreshes my soul.', 'Psalm 23:2-3');
            J.arrived = () => {
                if (wetAt(J.x, J.z) > .5) caption('Take courage! It is I. Don’t be afraid.', 'Matthew 14:27');
                flock.forEach((sh, i) => {
                    if (sh.lost) return;
                    const a = Math.atan2(sh.z - PC.z, sh.x - PC.x) + rand(-.4, .4), rr = PR + .55;
                    setTarget(sh, PC.x + Math.cos(a) * rr, PC.z + Math.sin(a) * rr, 'godrink');
                });
                award('waters');
            };
        } else {
            save.walks = (save.walks || 0) + 1; persist();
            if (save.walks >= 3) award('walk');
            const lines = [['Come, follow me.', 'Matthew 4:19'], ['He guides me along the right paths for his name’s sake.', 'Psalm 23:3'], ['I am the way and the truth and the life.', 'John 14:6'], ['Whoever follows me will never walk in darkness, but will have the light of life.', 'John 8:12']];
            const l = lines[walkCaption++ % lines.length]; caption(l[0], l[1]);
        }
    }

    // lost sheep
    let lostSheep = null, nextEvent = 10;
    function makeLost() {
        const candidates = flock.filter(s => !s.me && !s.lost);
        if (!candidates.length) return;
        const sh = pickOne(candidates);
        sh.lost = true;
        const a = rand(0, Math.PI * 2), r = R - 2.4;
        sh.lostA = a;
        setTarget(sh, Math.cos(a) * r, Math.sin(a) * r, 'walk');
        lostSheep = sh;
        updateHud();
    }
    function findLost(sh) {
        sh.lost = false; lostSheep = null; save.found = (save.found || 0) + 1; persist();
        sh.hop = 1;
        const p = sh.g.position;
        sparkle(p.x, p.y + 1.2, p.z, 26, heartTex, '#ffe08a');
        sheepBubble(sh, 'Baa! Thank you!');
        sh.ox = rand(-2.5, 2.5); sh.oz = rand(1.8, 3.2);
        setTarget(sh, J.x + sh.ox, J.z + sh.oz, 'follow');
        haloFlare = 1;
        caption('Rejoice with me; I have found my lost sheep.', 'Luke 15:6');
        nextEvent = rand(25, 45);
        updateHud(); bump(ui.found);
        award('found');
    }

    // wolf
    function spawnWolf() {
        const a = rand(0, Math.PI * 2);
        if (Math.abs(Math.atan2(Math.sin(a - EA), Math.cos(a - EA))) < .3) return spawnWolf();
        wolf.x = Math.cos(a) * (R - 1.4); wolf.z = Math.sin(a) * (R - 1.4);
        wolf.heading = a + Math.PI; wolf.state = 'prowl'; wolf.active = true; wolf.life = 0; wolf.timer = 0; wolf.leave = 0; wolf.target = null;
        wolf.g.visible = true; wolf.g.scale.setScalar(.95);
        caption('Watch out for false prophets. They come to you in sheep’s clothing, but inwardly they are ferocious wolves.', 'Matthew 7:15');
        updateHud();
    }
    function driveWolf(auto) {
        if (!wolf.active || wolf.state !== 'prowl') return;
        wolf.state = 'flee';
        const a = Math.atan2(wolf.z - J.z, wolf.x - J.x);
        wolf.fx = Math.cos(a) * (R + 3); wolf.fz = Math.sin(a) * (R + 3);
        staffRaise = 1; haloFlare = 1.4;
        rippleAt(J.x, J.z, '#ffe9a6', 16);
        sparkle(J.x, 4.2, J.z, 24, glowTex, '#fff4d0', 2.5);
        caption('I am the good shepherd. The good shepherd lays down his life for the sheep.', 'John 10:11');
        if (!auto) { save.wolves = (save.wolves || 0) + 1; persist(); award('wolf'); }
        nextEvent = rand(28, 48);
        updateHud();
    }

    // scrolls
    let nextScroll = 7;
    function spawnScroll() {
        let x, z, tries = 0;
        do { const a = rand(0, Math.PI * 2), r = rand(4, R - 4); x = Math.cos(a) * r; z = Math.sin(a) * r; tries++; }
        while ((bankAt(x, z) > .3 || Math.hypot(x - CF.x, z - CF.z) < 2 || Math.hypot(x - J.x, z - J.z) < 3) && tries < 30);
        const remaining = VERSES.map((_, i) => i).filter(i => !save.scrolls.includes(i));
        scroll.verse = remaining.length ? remaining[0] : Math.floor(Math.random() * VERSES.length);
        scroll.x = x; scroll.z = z; scroll.active = true; scroll.collecting = 0; scroll.t = 0;
        scroll.g.position.set(x, groundH(x, z), z); scroll.g.scale.setScalar(.001); scroll.g.visible = true;
    }
    function collectScroll() {
        if (!scroll.active || scroll.collecting) return;
        scroll.collecting = 0.001;
        const v = VERSES[scroll.verse];
        sparkle(scroll.x, scroll.g.position.y + 1.2, scroll.z, 22, glowTex, '#ffe08a', 2);
        caption(v[0], v[1]);
        if (!save.scrolls.includes(scroll.verse)) {
            save.scrolls.push(scroll.verse); persist(); renderJournal(); bump(ui.scrolls);
            if (save.scrolls.length >= VERSES.length) { award('scrolls'); showRainbow(); setTimeout(() => caption('I have set my rainbow in the clouds, and it will be the sign of the covenant.', 'Genesis 9:13'), 7200); }
        }
        nextScroll = save.scrolls.length >= VERSES.length ? rand(40, 70) : rand(14, 24);
        updateHud();
    }

    function updateHud() {
        ui.count.textContent = flock.length;
        ui.found.textContent = save.found || 0;
        ui.scrolls.textContent = `${save.scrolls.length}/${VERSES.length}`;
        let msg = 'All sheep are safe in the fold', alert = false;
        if (wolf.active && wolf.state === 'prowl') { msg = 'A wolf is prowling! Tap it, or tap Jesus, to drive it away'; alert = true; }
        else if (lostSheep) { msg = `${lostSheep.name} is lost. Can you find it?`; alert = true; }
        else if (mode === 'night') msg = 'The flock rests safely by night';
        ui.status.textContent = msg;
        const pill = ui.status.parentElement;
        pill.classList.toggle('alert', alert);
        pill.querySelector('i').className = 'fas ' + (wolf.active && wolf.state === 'prowl' ? 'fa-triangle-exclamation' : lostSheep ? 'fa-magnifying-glass' : mode === 'night' ? 'fa-moon' : 'fa-shield-heart');
        if (ui.findBtn) ui.findBtn.classList.toggle('on', alert);
    }

    // ---------------- picking ----------------
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const basePick = [ground, ...waterMeshes];
    jesus.traverse(c => { if (c.isMesh) basePick.push(c); });
    camp.traverse(c => { if (c.isMesh) basePick.push(c); });
    flock.forEach(sh => sh.g.traverse(c => { if (c.isMesh) basePick.push(c); }));
    doves.forEach(d => d.g.traverse(c => { if (c.isMesh) basePick.push(c); }));
    const wolfPick = [], scrollPick = [];
    wolf.g.traverse(c => { if (c.isMesh) wolfPick.push(c); });
    scroll.g.traverse(c => { if (c.isMesh) scrollPick.push(c); });
    function pick(clientX, clientY) {
        const r = canvas.getBoundingClientRect();
        ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const list = basePick.concat(wolf.active && wolf.state === 'prowl' ? wolfPick : [], scroll.active && !scroll.collecting ? scrollPick : []);
        const hits = ray.intersectObjects(list, false);
        // interactive things win over the ground behind them
        const best = hits.find(h => h.object.userData.pick !== 'ground' && h.object.userData.pick !== 'water');
        if (best && (!hits[0] || best.distance - hits[0].distance < 4)) return best;
        return hits[0] || null;
    }
    const blessed = new Set();
    let down = null;
    canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    canvas.addEventListener('pointerup', e => {
        if (!down) return;
        const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
        const quick = performance.now() - down.t < 450;
        down = null;
        if (moved > 8 || !quick) return;
        const hit = pick(e.clientX, e.clientY);
        if (!hit) return;
        controls.autoRotate = false; idleT = 0;
        handleHit(hit);
    });
    function handleHit(hit) {
        const kind = hit.object.userData.pick;
        if (kind === 'sheep') {
            const sh = flock[hit.object.userData.sheepIndex];
            if (sh.lost) return findLost(sh);
            const p = sh.g.position;
            if (sh.state === 'sleep') { sheepBubble(sh, 'Zzz… baa…', 'zz'); sparkle(p.x, p.y + 1, p.z, 6, glowTex, '#bcd0ff'); }
            else {
                sh.hop = 1;
                sparkle(p.x, p.y + 1.3, p.z, 8, heartTex, sh.me ? '#ffe08a' : '#ffb3c8');
                sheepBubble(sh, sh.me ? `Baa! It’s you, ${sh.name}!` : pickOne(['Baa!', 'Baa-aa!', 'Bless you!', 'Mehh! ♥']));
            }
            blessed.add(sh.name);
            if (blessed.size >= flock.length) award('bless');
        } else if (kind === 'jesus') {
            callFlock();
        } else if (kind === 'wolf') {
            driveWolf();
        } else if (kind === 'scroll') {
            collectScroll();
        } else if (kind === 'dove') {
            const d = doves[hit.object.userData.dove];
            if (d.swoop <= 0) {
                d.swoop = 1; d.from = d.g.position.clone();
                sparkle(d.g.position.x, d.g.position.y, d.g.position.z, 16, glowTex, '#ffffff', 2);
                caption('He saw the Spirit of God descending like a dove and alighting on him.', 'Matthew 3:16');
                award('dove');
            }
        } else if (kind === 'fire') {
            kindle = 1;
            sparkle(CF.x, camp.position.y + 1, CF.z, 26, glowTex, '#ffb260', 1.2);
            caption('Shepherds were living out in the fields, keeping watch over their flocks at night… “I bring you good news that will cause great joy.”', 'Luke 2:8-10');
            award('fire');
        } else if (kind === 'water') {
            walkTo(hit.point.x, hit.point.z, true);
        } else {
            walkTo(hit.point.x, hit.point.z, false);
        }
    }
    // hover tooltip (mouse only)
    let hoverXY = null, hoverClock = 0;
    canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') hoverXY = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerleave', () => { hoverXY = null; ui.tip.classList.remove('show'); canvas.style.cursor = ''; });
    const TIPS = {
        jesus: ['Jesus, the Good Shepherd', 'Tap to call the flock'],
        wolf: ['A prowling wolf', 'Tap to drive it away!'],
        scroll: ['A scroll of Scripture', 'Tap to read and collect it'],
        dove: ['A white dove', 'Tap the dove'],
        fire: ['The shepherds’ campfire', 'Tap to kindle it'],
        water: ['Still waters', 'Tap to lead the flock to drink']
    };
    function updateHover() {
        if (!hoverXY || dragging) return;
        const hit = pick(hoverXY.x, hoverXY.y);
        const kind = hit && hit.object.userData.pick;
        if (kind && kind !== 'ground') {
            let t = TIPS[kind];
            if (kind === 'sheep') { const sh = flock[hit.object.userData.sheepIndex]; t = [`${sh.name}${sh.me ? ' (you)' : ''}`, sh.lost ? 'Lost! Tap to bring it home' : sh.state === 'sleep' ? 'Sleeping peacefully' : 'Tap to bless']; }
            ui.tip.innerHTML = `<b>${escapeHtml(t[0])}</b><span>${escapeHtml(t[1])}</span>`;
            const r = stage.getBoundingClientRect();
            ui.tip.style.transform = `translate(${hoverXY.x - r.left + 14}px, ${hoverXY.y - r.top + 14}px)`;
            ui.tip.classList.add('show');
            canvas.style.cursor = 'pointer';
        } else {
            ui.tip.classList.remove('show');
            canvas.style.cursor = kind === 'ground' ? 'crosshair' : 'grab';
        }
    }

    // ---------------- buttons ----------------
    let followMe = false;
    stage.querySelectorAll('[data-sh-act]').forEach(b => b.addEventListener('click', () => {
        const act = b.dataset.shAct;
        if (act !== 'journal') { controls.autoRotate = false; idleT = 0; }
        if (act === 'call') callFlock();
        else if (act === 'find') {
            if (wolf.active && wolf.state === 'prowl') { setFollow(false); flyTo(wolf.x, wolf.z, 15); }
            else if (lostSheep) { setFollow(false); flyTo(lostSheep.x, lostSheep.z, 15); const p = lostSheep.g.position; sparkle(p.x, p.y + 2.2, p.z, 14, glowTex, '#ffffff'); }
            else if (scroll.active) { setFollow(false); flyTo(scroll.x, scroll.z, 17); caption('A scroll of Scripture is glowing in the meadow. Tap it to read.', 'Psalm 119:105'); }
            else caption('There will be more rejoicing in heaven over one sinner who repents.', 'Luke 15:7');
        } else if (act === 'time') setMode(mode === 'golden' ? 'night' : mode === 'night' ? 'day' : 'golden');
        else if (act === 'me') setFollow(!followMe);
        else if (act === 'journal') { ui.journal.hidden = !ui.journal.hidden; b.classList.toggle('on', !ui.journal.hidden); stage.querySelectorAll('.sh-actions [data-sh-act="journal"]').forEach(x => x.classList.toggle('on', !ui.journal.hidden)); }
        else if (act === 'reset') { setFollow(false); flyTo(0, 0, homeDist, true); }
    }));
    function setFollow(on) {
        followMe = on;
        if (ui.meBtn) ui.meBtn.classList.toggle('on', on);
        if (on) {
            const t = mySheep || null;
            flyTo(t ? t.x : J.x, t ? t.z : J.z, 12);
            if (t) { t.hop = 1; sheepBubble(t, `Baa! I’m ${t.name}!`); }
        }
    }
    let fly = null;
    const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
    function flyTo(x, z, dist, home) {
        const toT = new THREE.Vector3(x, home ? 1.2 : Math.max(groundH(x, z), WL) + 1, z);
        let dir;
        if (home) dir = HOME_DIR.clone();
        else { dir = tmpV.copy(camera.position).sub(controls.target); dir.y = 0; dir.normalize(); dir.y = .62; dir.normalize(); dir = dir.clone(); }
        fly = { t: 0, fromP: camera.position.clone(), fromT: controls.target.clone(), toP: toT.clone().addScaledVector(dir, dist), toT };
    }

    // ---------------- resize / visibility ----------------
    function resize() {
        const w = stage.clientWidth, h = stage.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        if (composer) { composer.setPixelRatio(pixelRatio); composer.setSize(w, h); }
        camera.aspect = w / h;
        camera.fov = w / h < .9 ? 52 : 38;
        camera.updateProjectionMatrix();
        const hfov = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
        homeDist = clamp((R * 1.5) / Math.tan(hfov), 36, 60);
        controls.maxDistance = homeDist + 14;
    }
    new ResizeObserver(resize).observe(stage);
    resize();
    camera.position.copy(HOME_DIR).multiplyScalar(homeDist).add(controls.target);
    let visible = true;
    new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) loopStart(); }, { threshold: 0.01 }).observe(stage);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loopStart(); });

    // ---------------- animation loop ----------------
    const clock = new THREE.Clock();
    const camPos = new THREE.Vector3(), headWorld = new THREE.Vector3();
    let timeScale = 1;
    let running = false, elapsed = 0, perfT = 0, perfN = 0, perfChecked = 0, zzT = 3;
    function loopStart() { if (!running) { running = true; clock.getDelta(); requestAnimationFrame(frame); } }

    function frame() {
        if (!visible || document.hidden) { running = false; return; }
        const rawDt = clock.getDelta();
        const dt = Math.min(rawDt, 0.05) * timeScale;
        elapsed += dt;
        autoQuality(rawDt);

        // time of day transition
        if (envT < 1) { envT = Math.min(1, envT + dt / 2.6); env = mixEnv(envFrom, envTo, smooth(0, 1, envT)); applyEnv(env); }
        if (mode === 'night') { nightT += dt; if (nightT > 7 && flock.filter(s => s.state === 'sleep').length >= flock.length / 2) award('night'); }

        // camera
        idleT += dt;
        if (!controls.autoRotate && idleT > 10 && !reduceMotion && !fly && !followMe) controls.autoRotate = true;
        if (fly) {
            fly.t = Math.min(1, fly.t + dt / 1.6);
            const k = 1 - Math.pow(1 - fly.t, 3);
            camera.position.lerpVectors(fly.fromP, fly.toP, k);
            controls.target.lerpVectors(fly.fromT, fly.toT, k);
            if (fly.t >= 1) fly = null;
        } else {
            let want = null;
            if (followMe) { const t = mySheep; want = tmpV2.set(t ? t.x : J.x, (t ? t.g.position.y : jesus.position.y) + 1, t ? t.z : J.z); }
            else if (J.walking && !dragging) want = tmpV2.set(J.x * .6, 1.2, J.z * .6);
            if (want) {
                const k = 1 - Math.exp(-dt * (followMe ? 3 : .8));
                tmpV.copy(want).sub(controls.target).multiplyScalar(k);
                controls.target.add(tmpV); camera.position.add(tmpV);
            }
        }
        controls.update();

        // Jesus
        if (J.walking) {
            const dx = J.tx - J.x, dz = J.tz - J.z, d = Math.hypot(dx, dz);
            if (d < .15) { J.walking = false; if (J.arrived) { const f = J.arrived; J.arrived = null; f(); } }
            else {
                const want = Math.atan2(dx, dz);
                let df = want - J.heading; df = Math.atan2(Math.sin(df), Math.cos(df));
                J.heading += df * Math.min(1, dt * 6);
                const sp = Math.min(1.9, d * 2) * (reduceMotion ? .7 : 1);
                J.x += Math.sin(J.heading) * sp * dt; J.z += Math.cos(J.heading) * sp * dt;
                J.step += dt * sp * 4.2;
            }
        }
        J.onWater = wetAt(J.x, J.z) > .5;
        const jy = Math.max(groundH(J.x, J.z), WL + .02);
        jesus.position.set(J.x, jy + (J.walking ? Math.abs(Math.sin(J.step)) * .06 : 0), J.z);
        if (J.onWater) { J.ripT -= dt; if (J.ripT <= 0) { J.ripT = J.walking ? .45 : 1.2; rippleAt(J.x, J.z, '#e6f6ff', 3, WL); } }
        if (J.walking) {
            let dy = J.heading - jesus.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
            jesus.rotation.y += dy * Math.min(1, dt * 8);
            body.rotation.z = Math.sin(J.step) * .04;
            armL.rotation.x = -.25 + Math.sin(J.step) * .3;
        } else {
            const wantYaw = Math.atan2(camera.position.x - J.x, camera.position.z - J.z);
            let dy = wantYaw - jesus.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
            jesus.rotation.y += dy * Math.min(1, dt * .8);
            body.rotation.z = lerp(body.rotation.z, 0, dt * 4);
        }
        body.scale.y = 1 + Math.sin(elapsed * 1.6) * .008;
        head.rotation.y = Math.sin(elapsed * .5) * .18;
        head.rotation.x = Math.sin(elapsed * .37) * .05;
        armRaise = Math.max(0, armRaise - dt * .45);
        const ar = Math.sin(Math.min(1, armRaise * 1.4) * Math.PI / 2);
        if (!J.walking || ar > 0) { armL.rotation.x = lerp(-.25, -2.5, ar); armL.rotation.z = lerp(-.18, -.5, ar); }
        staffRaise = Math.max(0, staffRaise - dt * .5);
        const sr = Math.sin(Math.min(1, staffRaise * 1.5) * Math.PI / 2);
        armR.rotation.x = lerp(-.55, -1.6, sr); staff.position.y = sr * 1.1; staff.position.z = .48 + sr * .5;
        haloFlare = Math.max(0, haloFlare - dt * .6);
        const pulse = .5 + .5 * Math.sin(elapsed * 2.2);
        haloGlow.scale.setScalar(2.1 + pulse * .25 + haloFlare * 2.5);
        holyLight.intensity = (5 + pulse * 1.5) * env.holy + haloFlare * 14;
        shafts.position.set(J.x, 0, J.z);
        shafts.rotation.y += dt * .04;
        shafts.children.forEach((s, i) => { s.material.opacity = (.035 + .02 * Math.sin(elapsed * .7 + i)) * env.shafts * (composer ? .8 : 1) + haloFlare * .06; });

        // world animation
        windU.value = elapsed;
        waterMat.uniforms.uT.value = elapsed;
        fallMat.uniforms.uT.value = elapsed;
        trees.forEach(t => { t.crown.rotation.z = Math.sin(elapsed * .8 + t.ph) * .03; t.crown.rotation.x = Math.cos(elapsed * .6 + t.ph) * .02; });
        cloudSea.rotation.y += dt * .006;
        isles.forEach(g => { const u = g.userData; u.a += u.sp * dt; g.position.set(Math.cos(u.a) * u.r, u.y + Math.sin(elapsed * .5 + u.ph) * .6, Math.sin(u.a) * u.r); g.rotation.y += dt * .05; });
        stars.rotation.y += dt * .004;
        const mp = mGeo.attributes.position;
        for (let i = 0; i < moteN; i++) {
            let y = mp.getY(i) + mSpd[i] * dt;
            if (y > 10) y = 0;
            mp.setY(i, y);
            mp.setX(i, mp.getX(i) + Math.sin(elapsed * .6 + i) * .004);
        }
        mp.needsUpdate = true;
        flyMat.opacity = env.flies * (.75 + .25 * Math.sin(elapsed * 3));
        if (env.flies > .01) {
            const fp = fGeo.attributes.position;
            flies.forEach((f, i) => {
                f.dir += (Math.sin(elapsed * .7 + f.ph) * .8) * dt;
                f.x += Math.sin(f.dir) * f.sp * dt; f.z += Math.cos(f.dir) * f.sp * dt;
                if (Math.hypot(f.x, f.z) > R - 2) f.dir += Math.PI;
                fp.setXYZ(i, f.x, groundH(f.x, f.z) + f.h + Math.sin(elapsed * 1.3 + f.ph) * .3, f.z);
            });
            fp.needsUpdate = true;
        }
        // campfire
        kindle = Math.max(0, kindle - dt / 25);
        const fireLvl = Math.max(env.fire, kindle);
        flames.forEach((f, i) => { const fl = fireLvl * (1 + Math.sin(elapsed * (13 + i * 4) + i) * .14 + Math.sin(elapsed * 7.3 + i) * .08); f.scale.set(fl, fl * (1 + Math.sin(elapsed * 9 + i) * .15), fl); f.visible = fireLvl > .02; f.rotation.y += dt * (1 + i); });
        fireGlow.material.opacity = fireLvl * .9; fireGlow.visible = fireLvl > .02;
        fireLight.intensity = fireLvl * (7 + Math.sin(elapsed * 17) * 1.2 + Math.sin(elapsed * 5.3));
        // doves
        doves.forEach(d => {
            d.flap += dt * (d.swoop > 0 ? 14 : 9);
            d.wings[0].rotation.z = Math.sin(d.flap) * .7; d.wings[1].rotation.z = -Math.sin(d.flap) * .7;
            d.a += d.sp * dt * (reduceMotion ? .5 : 1);
            const cx = J.x, cz = J.z;
            const px = cx + Math.cos(d.a) * d.r, pz = cz + Math.sin(d.a) * d.r, py = d.h + Math.sin(elapsed * .9 + d.a) * .6;
            if (d.swoop > 0) {
                d.swoop = Math.max(0, d.swoop - dt / 3);
                const k = Math.sin((1 - d.swoop) * Math.PI);
                d.g.position.set(lerp(px, cx, k * .9), lerp(py, jesus.position.y + 3.9, k * .95), lerp(pz, cz, k * .9));
                if (Math.random() < dt * 6) sparkle(d.g.position.x, d.g.position.y, d.g.position.z, 2, glowTex, '#ffffff', .6);
            } else d.g.position.set(px, py, pz);
            d.g.rotation.y = -d.a; // tangent to the circle
        });
        // rainbow
        if (rainbowT > 0) {
            rainbowT -= dt;
            const a = Math.min(1, (16 - rainbowT) / 2.5) * Math.min(1, rainbowT / 2.5);
            rainbowMat.uniforms.uA.value = Math.max(0, a);
            const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
            rainbow.position.set(-Math.sin(az) * 30, -10, -Math.cos(az) * 30);
            rainbow.rotation.y = az;
            if (rainbowT <= 0) rainbow.visible = false;
        }

        // events: lost sheep or a wolf
        nextEvent -= dt;
        if (nextEvent <= 0 && !lostSheep && !wolf.active) {
            nextEvent = 9999;
            if (mode !== 'night' && (save.found || 0) >= 1 && Math.random() < .5) spawnWolf(); else makeLost();
        }
        if (!scroll.active) { nextScroll -= dt; if (nextScroll <= 0) spawnScroll(); }
        updateScroll(dt);
        updateWolf(dt);
        updateFlock(dt);

        // effects + floating labels
        for (let i = effects.length - 1; i >= 0; i--) if (!effects[i](dt)) effects.splice(i, 1);
        const rect = stage.getBoundingClientRect();
        for (let i = bubbles.length - 1; i >= 0; i--) {
            const b = bubbles[i]; b.t += dt;
            b.obj.getWorldPosition(headWorld); headWorld.y += b.y + b.t * .5;
            camPos.copy(headWorld).project(camera);
            const x = (camPos.x * .5 + .5) * rect.width, y = (-camPos.y * .5 + .5) * rect.height;
            b.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
            b.el.style.opacity = b.t < .2 ? b.t / .2 : Math.max(0, 1 - (b.t - 1.6) / .6);
            if (b.t > 2.2 || camPos.z > 1) { b.el.remove(); bubbles.splice(i, 1); }
        }
        if (youTag) {
            mySheep.head.getWorldPosition(headWorld); headWorld.y += 1.05;
            camPos.copy(headWorld).project(camera);
            const x = (camPos.x * .5 + .5) * rect.width, y = (-camPos.y * .5 + .5) * rect.height;
            youTag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
            youTag.style.opacity = camPos.z > 1 || bubbles.some(b => b.obj === mySheep.head) ? 0 : .92;
        }
        if (mode === 'night') { zzT -= dt; if (zzT <= 0) { zzT = rand(1.5, 3.5); const s = flock.filter(x => x.state === 'sleep'); if (s.length) sheepBubble(pickOne(s), 'z z Z', 'zz'); } }
        hoverClock += dt;
        if (hoverClock > .08) { hoverClock = 0; updateHover(); }

        if (composer) composer.render(); else renderer.render(scene, camera);
        requestAnimationFrame(frame);
    }

    function updateScroll(dt) {
        if (!scroll.active) return;
        scroll.t += dt;
        const g = scroll.g;
        if (scroll.collecting) {
            scroll.collecting += dt;
            const k = scroll.collecting / 1.1;
            g.position.y += dt * 3;
            g.scale.setScalar(Math.max(.001, 1 - k));
            if (k >= 1) { scroll.active = false; g.visible = false; }
        } else {
            g.scale.setScalar(Math.min(1, scroll.t * 1.5));
            g.position.y = groundH(scroll.x, scroll.z) + Math.sin(scroll.t * 2) * .15;
        }
        scroll.inner.rotation.y += dt * 1.4;
        scroll.beam.material.opacity = (.07 + .04 * Math.sin(scroll.t * 3)) * (composer ? .7 : 1);
    }

    function updateWolf(dt) {
        if (!wolf.active) return;
        wolf.life += dt;
        let moving = false, sp = 0;
        if (wolf.state === 'prowl') {
            if (wolf.life > 50) { driveWolf(true); return; }
            wolf.timer -= dt;
            if (!wolf.target || wolf.target.lost || wolf.timer < -6) { wolf.target = flock.filter(s => !s.lost).sort((a, b) => Math.hypot(a.x - wolf.x, a.z - wolf.z) - Math.hypot(b.x - wolf.x, b.z - wolf.z))[0]; wolf.timer = 0; }
            if (wolf.timer <= 0 && wolf.target) {
                const dx = wolf.target.x - wolf.x, dz = wolf.target.z - wolf.z, d = Math.hypot(dx, dz);
                if (d < 1.8) { wolf.timer = 2.2; wolf.target.hop = 1; sheepBubble(wolf.target, 'Baa!!', 'warn'); wolf.target = null; }
                else {
                    const want = Math.atan2(dx, dz); let df = want - wolf.heading; df = Math.atan2(Math.sin(df), Math.cos(df));
                    wolf.heading += clamp(df, -2.5 * dt, 2.5 * dt); sp = 1.25; moving = true;
                }
            }
            // keep a respectful distance from Jesus
            const jd = Math.hypot(wolf.x - J.x, wolf.z - J.z);
            if (jd < 3.2 && jd > 0) { wolf.x = J.x + (wolf.x - J.x) / jd * 3.2; wolf.z = J.z + (wolf.z - J.z) / jd * 3.2; }
        } else if (wolf.state === 'flee') {
            const dx = wolf.fx - wolf.x, dz = wolf.fz - wolf.z;
            const want = Math.atan2(dx, dz); let df = want - wolf.heading; df = Math.atan2(Math.sin(df), Math.cos(df));
            wolf.heading += clamp(df, -6 * dt, 6 * dt); sp = 7; moving = true;
            if (Math.hypot(wolf.x, wolf.z) > R - .6) wolf.leave += dt;
        }
        if (moving) { wolf.x += Math.sin(wolf.heading) * sp * dt; wolf.z += Math.cos(wolf.heading) * sp * dt; wolf.phase += dt * sp * 6; }
        keepOutOfPond(wolf, .5);
        if (wolf.state === 'prowl') { const r = Math.hypot(wolf.x, wolf.z), lim = R - 1.2; if (r > lim) { wolf.x *= lim / r; wolf.z *= lim / r; } }
        const gy = Math.hypot(wolf.x, wolf.z) < R ? groundH(wolf.x, wolf.z) : groundH(wolf.x * R / Math.hypot(wolf.x, wolf.z), wolf.z * R / Math.hypot(wolf.x, wolf.z));
        wolf.g.position.set(wolf.x, gy - wolf.leave * wolf.leave * 9, wolf.z);
        wolf.g.rotation.y = wolf.heading;
        wolf.body.position.y = wolf.state === 'prowl' ? -.18 : 0; // crouched while stalking
        wolf.head.rotation.x = wolf.state === 'prowl' ? .25 : -.2;
        wolf.tail.rotation.x = -2.2 + Math.sin(elapsed * (moving ? 10 : 3)) * .2 + (wolf.state === 'flee' ? .9 : 0);
        wolf.legs.forEach((l, k) => { l.rotation.x = moving ? Math.sin(wolf.phase + (k % 3 === 0 ? 0 : Math.PI)) * .7 : 0; });
        if (wolf.leave > 0) wolf.g.scale.setScalar(Math.max(.001, .95 - wolf.leave * .9));
        if (wolf.leave > 1.1) { wolf.active = false; wolf.state = 'off'; wolf.g.visible = false; updateHud(); }
    }

    function updateFlock(dt) {
        const wolfNear = wolf.active && wolf.state === 'prowl';
        for (const sh of flock) {
            let moving = false;
            sh.scared = Math.max(0, sh.scared - dt);
            // a wolf nearby: run to Jesus
            if (wolfNear && !sh.lost && sh.state !== 'flee' && Math.hypot(sh.x - wolf.x, sh.z - wolf.z) < 4.5) {
                const a = Math.atan2(sh.z - wolf.z, sh.x - wolf.x) + rand(-.6, .6) + Math.PI, r = rand(1.9, 3.2);
                sh.ox = Math.cos(a) * r; sh.oz = Math.sin(a) * r; sh.state = 'flee'; sh.lie = 0;
                if (sh.scared <= 0) { sh.scared = 4; if (Math.random() < .6) sheepBubble(sh, 'Baa!!', 'warn'); }
            }
            if (sh.state === 'graze') {
                sh.timer -= dt;
                if (sh.timer <= 0) {
                    if (sh.lost) { const a = sh.lostA + rand(-.25, .25), r = R - rand(2.4, 3.6); setTarget(sh, Math.cos(a) * r, Math.sin(a) * r, 'walk'); if (Math.random() < .5) sheepBubble(sh, 'Baa…?'); }
                    else if (mode === 'night') { const a = rand(0, 6.28), r = rand(2.2, 4.2); sh.ox = Math.cos(a) * r; sh.oz = Math.sin(a) * r; setTarget(sh, J.x + sh.ox, J.z + sh.oz, 'gosleep'); }
                    else { const a = rand(0, Math.PI * 2), r = rand(2.5, 10); setTarget(sh, J.x * .6 + Math.cos(a) * r, J.z * .6 + Math.sin(a) * r, 'walk'); }
                }
            } else if (sh.state === 'sleep') {
                // resting
            } else if (sh.state === 'drink') {
                sh.timer -= dt;
                if (sh.timer <= 0) { sh.state = 'graze'; sh.timer = rand(1, 4); }
            } else {
                if (sh.state === 'follow' || sh.state === 'flee') { const o = { x: J.x + sh.ox, z: J.z + sh.oz }; keepOutOfPond(o, .7); sh.tx = o.x; sh.tz = o.z; }
                const dx = sh.tx - sh.x, dz = sh.tz - sh.z, d = Math.hypot(dx, dz);
                const arriveD = sh.state === 'follow' || sh.state === 'flee' ? .6 : .35;
                if (d < arriveD) {
                    if (sh.state === 'follow' && J.walking) { /* wait for the Shepherd */ }
                    else if (sh.state === 'godrink') { sh.state = 'drink'; sh.timer = rand(5, 9); sh.heading = Math.atan2(PC.x - sh.x, PC.z - sh.z); }
                    else if (sh.state === 'gosleep' || (mode === 'night' && !sh.lost)) { sh.state = 'sleep'; }
                    else { sh.state = 'graze'; sh.timer = sh.lost ? rand(1.5, 3) : rand(3, 8); }
                } else {
                    moving = true;
                    const want = Math.atan2(dx, dz);
                    let diff = want - sh.heading; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
                    sh.heading += clamp(diff, -3.5 * dt, 3.5 * dt);
                    const boost = sh.state === 'flee' ? 2.6 : sh.state === 'follow' ? (d > 4 ? 2.1 : 1.4) : 1;
                    const sp = sh.speed * boost * (Math.abs(diff) > 1.2 ? .4 : 1) * (reduceMotion ? .6 : 1);
                    sh.x += Math.sin(sh.heading) * sp * dt;
                    sh.z += Math.cos(sh.heading) * sp * dt;
                }
            }
            // keep apart from each other, from Jesus and out of the pond
            for (const o of flock) {
                if (o === sh) continue;
                const ox = sh.x - o.x, oz = sh.z - o.z, od = Math.hypot(ox, oz);
                if (od > 0 && od < 1.25) { const push = (1.25 - od) * dt * 2.5; sh.x += ox / od * push; sh.z += oz / od * push; }
            }
            const jx = sh.x - J.x, jz = sh.z - J.z, jd = Math.hypot(jx, jz);
            if (jd < 1.7 && jd > 0) { sh.x = J.x + jx / jd * 1.7; sh.z = J.z + jz / jd * 1.7; }
            keepOutOfPond(sh, .35);
            const rr = Math.hypot(sh.x, sh.z), lim = R - 1.6;
            if (rr > lim) { sh.x *= lim / rr; sh.z *= lim / rr; }

            sh.hop = Math.max(0, sh.hop - dt * 1.6);
            const hopY = Math.sin(sh.hop * Math.PI) * 1.1;
            sh.bob += dt * (moving ? 9 : 1.2);
            sh.lie = lerp(sh.lie, sh.state === 'sleep' ? 1 : 0, Math.min(1, dt * 2.5));
            sh.g.position.set(sh.x, Math.max(groundH(sh.x, sh.z), WL - .3) + hopY + (moving ? Math.abs(Math.sin(sh.bob)) * .08 : 0), sh.z);
            sh.g.rotation.y = sh.heading;
            if (moving) sh.phase += dt * sh.speed * (sh.state === 'flee' ? 14 : 9);
            sh.body.position.y = -.42 * sh.lie;
            sh.legs.forEach((l, k) => {
                const fold = (k < 2 ? -1.35 : 1.35) * sh.lie;
                l.rotation.x = moving ? Math.sin(sh.phase + (k % 3 === 0 ? 0 : Math.PI)) * .6 : lerp(l.rotation.x, fold, .2);
                l.position.y = .62 - .3 * sh.lie;
            });
            const graze = (sh.state === 'graze' && !sh.lost) ? (Math.sin(elapsed * 1.3 + sh.bob) > -.2 ? .75 : 0) : sh.state === 'drink' ? .95 : sh.state === 'sleep' ? .35 : (sh.lost ? -.25 : 0);
            sh.head.rotation.x = lerp(sh.head.rotation.x, graze, dt * 3);
            sh.body.rotation.z = sh.hop > 0 ? Math.sin(sh.hop * 12) * .15 : sh.state === 'sleep' ? Math.sin(elapsed * 1.2 + sh.bob) * .02 : 0;
        }
    }

    // adapt quality to the device: drop the glow, then resolution, if frames are slow
    function autoQuality(rawDt) {
        if (forceHQ || perfChecked >= 2 || elapsed < 1.5) return;
        perfT += rawDt; perfN++;
        if (perfT < 3) return;
        const fps = perfN / perfT; perfT = 0; perfN = 0; perfChecked++;
        if (fps < 34 && composer) { composer = null; bloom = null; }
        else if (fps < 26 && pixelRatio > 1) { pixelRatio = 1; renderer.setPixelRatio(1); renderer.shadowMap.enabled = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); resize(); }
    }

    if (/[?&]debug3d\b/.test(location.search)) {
        window.__shepherd = { flock, makeLost, findLost, spawnWolf, driveWolf, spawnScroll, collectScroll, setMode, walkTo, callFlock, setFollow, award,
            get lost() { return lostSheep; }, get wolf() { return wolf; }, get scroll() { return scroll; }, get J() { return J; }, get bloom() { return !!composer; }, set timeScale(v) { timeScale = v; }, PC };
    }
    updateHud();
    stage.classList.add('ready');
    if (ui.loading) setTimeout(() => ui.loading.remove(), 900);
    loopStart();
}
