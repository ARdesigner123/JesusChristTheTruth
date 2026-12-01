// =====================================================================
//  THE GOOD SHEPHERD — interactive 3D scene (Three.js, loaded lazily)
//  "I am the good shepherd; I know my sheep and my sheep know me." John 10:14
// =====================================================================
const stage = document.getElementById('shepherd-stage');
if (stage) {
    const io = new IntersectionObserver(entries => {
        if (entries.some(e => e.isIntersecting)) { io.disconnect(); boot(); }
    }, { rootMargin: '400px 0px' });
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
        if (status) status.innerHTML = '<i class="fas fa-dove"></i><p>Your device cannot show 3D scenes, but the Good Shepherd still knows His sheep. — John 10:14</p>';
        return;
    }
    let THREE, OrbitControls;
    try {
        THREE = await import('../vendor/three/three.module.min.js');
        ({ OrbitControls } = await import('../vendor/three/OrbitControls.js'));
    } catch (e) {
        if (status) status.innerHTML = '<i class="fas fa-cloud"></i><p>The 3D scene could not load. Please refresh the page.</p>';
        return;
    }
    const names = await loadNames();
    start(THREE, OrbitControls, names);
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

function start(THREE, OrbitControls, flockNames) {
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mobile = innerWidth < 700 || matchMedia('(pointer: coarse)').matches;
    const canvas = stage.querySelector('canvas');
    const ui = {
        loading: stage.querySelector('.sh-loading'),
        caption: stage.querySelector('.sh-caption'),
        labels: stage.querySelector('.sh-labels'),
        tip: stage.querySelector('.sh-tip'),
        count: stage.querySelector('[data-sh="count"]'),
        lost: stage.querySelector('[data-sh="lost"]'),
        found: stage.querySelector('[data-sh="found"]')
    };

    // ---------------- renderer / scene / camera ----------------
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !mobile;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const HORIZON = new THREE.Color('#f6d7a8');
    scene.fog = new THREE.Fog(HORIZON, 38, 120);

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);
    camera.position.set(15, 9.5, 21);

    const controls = new OrbitControls(camera, canvas);
    controls.target.set(0, 1.4, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 9;
    controls.maxDistance = 38;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = 1.36;
    controls.rotateSpeed = 0.6;
    controls.zoomSpeed = 0.7;
    controls.autoRotate = !reduceMotion;
    controls.autoRotateSpeed = 0.35;
    canvas.style.touchAction = 'pan-y'; // vertical swipes still scroll the page on phones
    // only zoom with the wheel once the user has interacted with the scene (no scroll hijacking)
    controls.enableZoom = false;
    let idleT = 0;
    controls.addEventListener('start', () => { controls.autoRotate = false; idleT = 0; controls.enableZoom = true; });

    // ---------------- helpers ----------------
    const rand = (a, b) => a + Math.random() * (b - a);
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    const R = 24; // island radius
    function groundH(x, z) {
        const r = Math.hypot(x, z);
        let h = 0.55 * Math.sin(x * 0.17) * Math.cos(z * 0.14) + 0.32 * Math.sin(x * 0.41 + z * 0.33) + 0.18 * Math.cos(z * 0.55 - x * 0.2);
        h *= smooth(2.2, 6, r);                 // flat ground where Jesus stands
        h += 0.9 * smooth(4, 13, r) * Math.sin(r * 0.32 + 1.2) * 0.5;
        h -= smooth(R - 3, R, r) * 1.2;           // soft edge
        return h;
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

    // ---------------- sky ----------------
    const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color('#1c2263') }, mid: { value: new THREE.Color('#8a6fb0') }, hor: { value: HORIZON }, bot: { value: new THREE.Color('#fff4dc') } },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 bot; varying vec3 vP;
            void main(){ float y = vP.y; vec3 c = y > 0.0 ? mix(hor, mix(mid, top, smoothstep(.25,.85,y)), smoothstep(0.0,.3,y)) : mix(hor, bot, smoothstep(0.0,-.25,y));
            gl_FragColor = vec4(c,1.0); }`
    }));
    scene.add(sky);
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#fff1cf', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sun.position.set(-70, 40, -110); sun.scale.set(110, 110, 1);
    scene.add(sun);

    // ---------------- light ----------------
    scene.add(new THREE.HemisphereLight('#fff0d6', '#4b6b3a', 1.15));
    const sunLight = new THREE.DirectionalLight('#ffe2b0', 2.4);
    sunLight.position.set(-18, 26, -10);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    Object.assign(sunLight.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 70 });
    sunLight.shadow.bias = -0.0008;
    scene.add(sunLight);
    const fill = new THREE.DirectionalLight('#a9c4ff', 0.45); fill.position.set(20, 10, 18); scene.add(fill);

    // ---------------- floating meadow island ----------------
    const seg = mobile ? 80 : 120;
    const gGeo = new THREE.PlaneGeometry(R * 2, R * 2, seg, seg);
    gGeo.rotateX(-Math.PI / 2);
    const pos = gGeo.attributes.position, colors = [];
    const cA = new THREE.Color('#6fae4f'), cB = new THREE.Color('#9cc95e'), cC = new THREE.Color('#d8cf7a'), tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i), z = pos.getZ(i);
        const r = Math.hypot(x, z);
        if (r > R) { x *= R / r; z *= R / r; }
        pos.setXYZ(i, x, groundH(x, z), z);
        const n = 0.5 + 0.5 * Math.sin(x * 0.6) * Math.cos(z * 0.5);
        tmp.copy(cA).lerp(cB, n).lerp(cC, smooth(R - 6, R, Math.hypot(x, z)) * 0.6 + (Math.hypot(x, z) < 3 ? 0.25 : 0));
        colors.push(tmp.r, tmp.g, tmp.b);
    }
    gGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    gGeo.computeVertexNormals();
    const ground = new THREE.Mesh(gGeo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
    ground.receiveShadow = true;
    ground.name = 'ground';
    scene.add(ground);
    // rocky underside
    // open-ended so its top never shows through dips in the meadow
    const under = new THREE.Mesh(new THREE.ConeGeometry(R + 0.2, 14, 40, 4, true), new THREE.MeshStandardMaterial({ color: '#8b7a66', flatShading: true, roughness: 1 }));
    under.rotation.x = Math.PI; under.position.y = -9.2;
    { const p = under.geometry.attributes.position; for (let i = 0; i < p.count; i++) { if (p.getY(i) < 6.9) { p.setX(i, p.getX(i) * rand(.86, 1.08)); p.setZ(i, p.getZ(i) * rand(.86, 1.08)); } } under.geometry.computeVertexNormals(); }
    scene.add(under);

    // grass tufts + flowers (instanced)
    const tuftN = mobile ? 260 : 650;
    const tuft = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 0.55, 4), new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 }), tuftN);
    const flowerN = mobile ? 90 : 220;
    const flower = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), new THREE.MeshStandardMaterial({ flatShading: true, emissive: '#3a2a10', roughness: .6 }), flowerN);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3();
    const petal = ['#ffffff', '#fff2a8', '#f9c6d8', '#d9c2ff'];
    for (let i = 0; i < tuftN; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (R - 1.5);
        if (r < 2.2) { i--; continue; }
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        p3.set(x, groundH(x, z) + 0.2, z); e3.set(rand(-.25, .25), rand(0, 6), rand(-.25, .25)); q.setFromEuler(e3); const k = rand(.6, 1.4); s3.set(k, k * rand(.8, 1.5), k);
        tuft.setMatrixAt(i, m4.compose(p3, q, s3));
        tuft.setColorAt(i, tmp.set('#5d9b3e').lerp(new THREE.Color('#b6d86a'), Math.random()));
    }
    for (let i = 0; i < flowerN; i++) {
        const a = Math.random() * Math.PI * 2, r = rand(3, R - 2), x = Math.cos(a) * r, z = Math.sin(a) * r;
        p3.set(x, groundH(x, z) + 0.12, z); q.identity(); s3.setScalar(rand(.6, 1.2));
        flower.setMatrixAt(i, m4.compose(p3, q, s3));
        flower.setColorAt(i, tmp.set(petal[i % petal.length]));
    }
    tuft.receiveShadow = true; scene.add(tuft); scene.add(flower);

    // olive trees
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#7a5a3a', flatShading: true });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#7f9b5a', flatShading: true, roughness: .9 });
    [[-13, -9], [15, -7], [-9, 14], [17, 9], [3, -17], [-19, 3]].forEach(([x, z], i) => {
        const t = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.22, .4, 2.6, 6), trunkMat);
        trunk.position.y = 1.3; trunk.rotation.z = rand(-.15, .15); trunk.castShadow = true; t.add(trunk);
        for (let k = 0; k < 4; k++) {
            const c = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(1, 1.5), 0), leafMat);
            c.position.set(rand(-.9, .9), rand(2.6, 3.5), rand(-.9, .9)); c.castShadow = true; t.add(c);
        }
        const k = rand(.85, 1.2); t.scale.setScalar(k);
        t.position.set(x, groundH(x, z) - 0.1, z); t.rotation.y = i;
        scene.add(t);
    });

    // clouds: a ring around the island + distant drifting banks
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff1dc', emissiveIntensity: .35, flatShading: true, roughness: 1, transparent: true, opacity: .96 });
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    const ringN = mobile ? 70 : 120;
    const ring = new THREE.InstancedMesh(puffGeo, cloudMat, ringN);
    for (let i = 0; i < ringN; i++) {
        const a = (i / ringN) * Math.PI * 2 + rand(-.05, .05), r = R + rand(0.5, 4.5);
        p3.set(Math.cos(a) * r, rand(-2.8, -0.6), Math.sin(a) * r); q.identity(); s3.set(rand(1.6, 3.4), rand(1, 2), rand(1.6, 3.4));
        ring.setMatrixAt(i, m4.compose(p3, q, s3));
    }
    scene.add(ring);
    const banks = [];
    for (let b = 0; b < (mobile ? 5 : 9); b++) {
        const g = new THREE.Group();
        for (let k = 0; k < 6; k++) {
            const m = new THREE.Mesh(puffGeo, cloudMat);
            m.position.set(rand(-5, 5), rand(-1, 1.5), rand(-2, 2)); m.scale.set(rand(2, 4), rand(1.4, 2.6), rand(2, 3.5)); g.add(m);
        }
        const a = rand(0, Math.PI * 2), r = rand(42, 75);
        g.position.set(Math.cos(a) * r, rand(-14, 6), Math.sin(a) * r);
        g.userData = { a, r, speed: rand(.004, .012) * (Math.random() < .5 ? -1 : 1) };
        scene.add(g); banks.push(g);
    }

    // heavenly light shafts over Jesus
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

    // floating golden motes
    const moteN = mobile ? 140 : 320;
    const mGeo = new THREE.BufferGeometry(), mPos = new Float32Array(moteN * 3), mSpd = [];
    for (let i = 0; i < moteN; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (R - 2);
        mPos.set([Math.cos(a) * r, rand(0, 9), Math.sin(a) * r], i * 3); mSpd.push(rand(.15, .5));
    }
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    const motes = new THREE.Points(mGeo, new THREE.PointsMaterial({ map: glowTex, color: '#ffe6a8', size: .38, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(motes);

    // ---------------- Jesus, the Good Shepherd ----------------
    const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: .8 }, o || {}));
    const robeMat = M('#f6f1e6', { roughness: .9 }), mantleMat = M('#a3262f', { roughness: .85 }), skinMat = M('#d9a77f'), hairMat = M('#4a2f1d'), woodMat = M('#7b5634');
    const jesus = new THREE.Group();
    jesus.name = 'jesus';
    const shadowAll = o => o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.userData.pick = 'jesus'; } });
    // robe (lathe profile)
    const prof = [[0, 0], [.78, 0], [.74, .25], [.62, .9], [.5, 1.6], [.44, 2.2], [.5, 2.55], [.42, 2.75], [.18, 2.86], [0, 2.86]].map(p => new THREE.Vector2(p[0], p[1]));
    const robe = new THREE.Mesh(new THREE.LatheGeometry(prof, 14), robeMat); jesus.add(robe);
    // crimson mantle over the shoulder and down the back
    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(.53, .76, 2.3, 14, 1, true, Math.PI * .55, Math.PI * 1.25), mantleMat);
    mantle.position.y = 1.55; mantle.material.side = THREE.DoubleSide; jesus.add(mantle);
    const sash = new THREE.Mesh(new THREE.BoxGeometry(.16, 1.7, .06), mantleMat);
    sash.position.set(.06, 2.05, .44); sash.rotation.z = .62; jesus.add(sash);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(.49, .05, 6, 18), M('#c9a24a', { metalness: .4, roughness: .4 }));
    belt.rotation.x = Math.PI / 2; belt.position.y = 1.72; jesus.add(belt);
    // head
    const head = new THREE.Group(); head.position.y = 3.15; jesus.add(head);
    const face = new THREE.Mesh(new THREE.SphereGeometry(.3, 14, 12), skinMat); face.scale.set(.92, 1.08, .95); head.add(face);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(.335, 14, 12, 0, Math.PI * 2, 0, Math.PI * .58), hairMat);
    hair.rotation.x = -.35; hair.position.set(0, .04, -.03); head.add(hair);
    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(.6, .62, .22), hairMat); hairBack.position.set(0, -.22, -.2); head.add(hairBack);
    const beard = new THREE.Mesh(new THREE.SphereGeometry(.24, 10, 8, 0, Math.PI * 2, Math.PI * .45, Math.PI * .55), hairMat);
    beard.position.set(0, -.08, .07); beard.scale.set(1, 1.15, 1); head.add(beard);
    const eyeMat = M('#2a1c14');
    [-.1, .1].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(.03, 6, 6), eyeMat); e.position.set(x, .05, .26); head.add(e); });
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.12, .14, .3, 8), skinMat); neck.position.y = 2.9; jesus.add(neck);
    // halo
    const halo = new THREE.Mesh(new THREE.TorusGeometry(.42, .035, 8, 40), new THREE.MeshBasicMaterial({ color: '#ffe39a' }));
    halo.position.set(0, .2, -.22); halo.rotation.x = .18; head.add(halo);
    const haloGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffe7b0', transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false }));
    haloGlow.position.set(0, .15, -.3); haloGlow.scale.set(2.2, 2.2, 1); head.add(haloGlow);
    const holyLight = new THREE.PointLight('#ffd98a', 6, 9, 1.6); holyLight.position.set(0, 3.4, .6); jesus.add(holyLight);
    // arms
    function arm(side) {
        const g = new THREE.Group(); g.position.set(side * .52, 2.62, 0);
        const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(.13, .78, 4, 8), robeMat); sleeve.position.y = -.48; g.add(sleeve);
        const hand = new THREE.Mesh(new THREE.SphereGeometry(.11, 8, 8), skinMat); hand.position.y = -1.0; g.add(hand);
        jesus.add(g); return g;
    }
    const armR = arm(1), armL = arm(-1);
    armR.rotation.set(-.55, 0, .12);
    armL.rotation.set(-.25, 0, -.18);
    // shepherd's staff in the right hand
    const staff = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.045, .055, 3.9, 6), woodMat); pole.position.y = 1.95; staff.add(pole);
    const crook = new THREE.Mesh(new THREE.TorusGeometry(.26, .045, 6, 16, Math.PI * 1.15), woodMat); crook.position.set(-.26, 3.88, 0); crook.rotation.z = -.1; staff.add(crook);
    staff.position.set(.95, 0, .48); staff.rotation.z = -.05; jesus.add(staff);
    shadowAll(jesus);
    jesus.position.set(0, groundH(0, 0), 0);
    scene.add(jesus);

    // ---------------- sheep ----------------
    const woolMat = M('#f8f4ea', { roughness: 1 }), woolGold = M('#fff1c4', { roughness: .9, emissive: '#5a4310', emissiveIntensity: .25 });
    const darkMat = M('#3a2f29'), earMat = M('#4b3c33');
    const bellMat = M('#ffcf4d', { metalness: .7, roughness: .3, emissive: '#6b4b00', emissiveIntensity: .4 });
    const puff = new THREE.IcosahedronGeometry(.42, 0);
    function makeSheep(info, i) {
        const g = new THREE.Group();
        const body = new THREE.Group(); g.add(body);
        const wool = info.me ? woolGold : woolMat;
        const spots = [[0, .9, 0, 1.25], [.32, .95, .38, .95], [-.32, .95, .38, .95], [.3, .95, -.38, .95], [-.3, .95, -.38, .95], [0, 1.18, .1, .9], [0, 1.12, -.35, .9], [0, .92, .62, .8], [0, .92, -.66, .8]];
        spots.forEach(([x, y, z, s]) => { const m = new THREE.Mesh(puff, wool); m.position.set(x, y, z); m.scale.setScalar(s * rand(.92, 1.08)); m.rotation.set(rand(0, 3), rand(0, 3), 0); body.add(m); });
        const headG = new THREE.Group(); headG.position.set(0, 1.05, .9); body.add(headG);
        const h = new THREE.Mesh(new THREE.SphereGeometry(.26, 8, 7), darkMat); h.scale.set(.85, 1, 1.25); headG.add(h);
        const tuftM = new THREE.Mesh(puff, wool); tuftM.scale.setScalar(.42); tuftM.position.set(0, .2, -.05); headG.add(tuftM);
        [-1, 1].forEach(sd => { const ear = new THREE.Mesh(new THREE.SphereGeometry(.12, 6, 5), earMat); ear.scale.set(1.5, .5, .8); ear.position.set(sd * .27, .08, -.05); ear.rotation.z = sd * -.4; headG.add(ear); });
        [-1, 1].forEach(sd => { const e = new THREE.Mesh(new THREE.SphereGeometry(.04, 6, 6), M('#ffffff', { emissive: '#ffffff', emissiveIntensity: .3 })); e.position.set(sd * .12, .07, .24); headG.add(e); });
        if (info.me) {
            const bell = new THREE.Mesh(new THREE.ConeGeometry(.1, .16, 8), bellMat); bell.position.set(0, -.3, -.05); bell.rotation.x = Math.PI; headG.add(bell);
            const mini = new THREE.Mesh(new THREE.TorusGeometry(.2, .025, 6, 24), new THREE.MeshBasicMaterial({ color: '#ffe39a' })); mini.rotation.x = Math.PI / 2; mini.position.y = .5; headG.add(mini);
        }
        const legs = [[.28, .45], [-.28, .45], [.28, -.42], [-.28, -.42]].map(([x, z]) => {
            const lg = new THREE.Group(); lg.position.set(x, .62, z);
            const l = new THREE.Mesh(new THREE.CylinderGeometry(.07, .06, .62, 6), darkMat); l.position.y = -.31; lg.add(l);
            g.add(lg); return lg;
        });
        g.traverse(c => { if (c.isMesh) { c.castShadow = true; c.userData.pick = 'sheep'; c.userData.sheepIndex = i; } });
        const scale = info.lamb ? rand(.55, .7) : rand(.78, .95);
        g.scale.setScalar(scale);
        const a = rand(0, Math.PI * 2), r = rand(3.5, 11);
        const sh = { g, body, head: headG, legs, x: Math.cos(a) * r, z: Math.sin(a) * r, heading: rand(0, 6.28), speed: rand(.9, 1.35) * (info.lamb ? 1.15 : 1),
            state: 'graze', timer: rand(0, 4), tx: 0, tz: 0, phase: rand(0, 6), hop: 0, name: info.name, me: !!info.me, lost: false, bob: rand(0, 6) };
        g.position.set(sh.x, groundH(sh.x, sh.z), sh.z);
        scene.add(g);
        return sh;
    }
    const flock = flockNames.map(makeSheep);

    // ---------------- interaction state ----------------
    let lostSheep = null, foundCount = 0, nextLost = 6, captionT = null, armRaise = 0, haloFlare = 0;
    const effects = []; // {update(dt)->bool}
    const bubbles = []; // {el, obj, t}

    function caption(text, ref) {
        ui.caption.innerHTML = `<span>“${text}”</span><small>${ref}</small>`;
        ui.caption.classList.remove('show'); void ui.caption.offsetWidth; ui.caption.classList.add('show');
        clearTimeout(captionT); captionT = setTimeout(() => ui.caption.classList.remove('show'), 6500);
    }
    function bubble(sheep, text) {
        const el = document.createElement('div');
        el.className = 'sh-bubble' + (sheep.me ? ' me' : '');
        el.textContent = text;
        ui.labels.appendChild(el);
        bubbles.push({ el, sheep, t: 0 });
    }
    function sparkle(x, y, z, n, tex, color) {
        const group = new THREE.Group();
        const parts = [];
        for (let i = 0; i < n; i++) {
            const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex || glowTex, color: color || '#fff2c4', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
            s.position.set(x, y, z); const k = rand(.25, .55); s.scale.set(k, k, 1);
            group.add(s); parts.push({ s, v: new THREE.Vector3(rand(-1.5, 1.5), rand(1.5, 3.5), rand(-1.5, 1.5)) });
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
    function rippleAt(x, z) {
        const m = new THREE.Mesh(new THREE.RingGeometry(.2, .32, 40), new THREE.MeshBasicMaterial({ color: '#fff1c4', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        m.rotation.x = -Math.PI / 2; m.position.set(x, groundH(x, z) + .06, z); scene.add(m);
        let t = 0;
        effects.push(dt => { t += dt; m.scale.setScalar(1 + t * 9); m.material.opacity = Math.max(0, 1 - t / 1.1); if (t > 1.1) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); return false; } return true; });
    }

    function setTarget(sh, x, z, state) {
        const r = Math.hypot(x, z), maxR = R - 2.2;
        if (r > maxR) { x *= maxR / r; z *= maxR / r; }
        sh.tx = x; sh.tz = z; sh.state = state || 'walk';
    }
    function callFlock() {
        armRaise = 1; haloFlare = 1;
        flock.forEach((sh, i) => {
            if (sh.lost) return;
            const a = (i / flock.length) * Math.PI * 2 + rand(-.2, .2), r = rand(2.2, 3.8);
            setTarget(sh, Math.cos(a) * r, Math.sin(a) * r, 'follow');
            if (Math.random() < .35) setTimeout(() => bubble(sh, 'Baa!'), rand(100, 900));
        });
        sparkle(0, 4, 0, 18);
        caption('My sheep listen to my voice; I know them, and they follow me.', 'John 10:27');
    }
    function leadTo(x, z) {
        rippleAt(x, z);
        let moved = 0;
        flock.forEach(sh => {
            if (sh.lost) return;
            if (Math.hypot(sh.x - x, sh.z - z) < 11 || Math.random() < .3) { setTarget(sh, x + rand(-2.4, 2.4), z + rand(-2.4, 2.4), 'walk'); moved++; }
        });
        if (moved) caption('He makes me lie down in green pastures, he leads me beside quiet waters.', 'Psalm 23:2');
    }
    function makeLost() {
        const candidates = flock.filter(s => !s.me && !s.lost);
        if (!candidates.length) return;
        const sh = candidates[Math.floor(Math.random() * candidates.length)];
        sh.lost = true;
        const a = rand(0, Math.PI * 2), r = R - 2.4;
        sh.lostA = a;
        setTarget(sh, Math.cos(a) * r, Math.sin(a) * r, 'walk');
        lostSheep = sh;
        updateHud();
    }
    function findLost(sh) {
        sh.lost = false; lostSheep = null; foundCount++;
        sh.hop = 1;
        const p = sh.g.position;
        sparkle(p.x, p.y + 1.2, p.z, 26, heartTex, '#ffe08a');
        bubble(sh, 'Baa! Thank you!');
        setTarget(sh, rand(-2.5, 2.5), rand(1.8, 3.2), 'follow');
        haloFlare = 1;
        caption('Rejoice with me; I have found my lost sheep.', 'Luke 15:6');
        nextLost = rand(35, 60);
        updateHud();
        if (window.JCTFX) { const r = canvas.getBoundingClientRect(); window.JCTFX.burst(r.left + r.width / 2, r.top + r.height / 3, 40); }
    }
    function updateHud() {
        ui.count.textContent = flock.length;
        ui.lost.textContent = lostSheep ? `1 sheep is lost — ${lostSheep.name}. Can you find it?` : 'All sheep are safe in the fold';
        ui.lost.parentElement.classList.toggle('alert', !!lostSheep);
        ui.found.textContent = foundCount;
    }

    // ---------------- picking ----------------
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const pickables = [ground];
    jesus.traverse(c => { if (c.isMesh) pickables.push(c); });
    flock.forEach(sh => sh.g.traverse(c => { if (c.isMesh) pickables.push(c); }));
    function pick(clientX, clientY) {
        const r = canvas.getBoundingClientRect();
        ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const hit = ray.intersectObjects(pickables, false)[0];
        return hit || null;
    }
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
        const kind = hit.object.userData.pick;
        if (kind === 'sheep') {
            const sh = flock[hit.object.userData.sheepIndex];
            if (sh.lost) return findLost(sh);
            sh.hop = 1;
            const p = sh.g.position;
            sparkle(p.x, p.y + 1.3, p.z, 8, heartTex, sh.me ? '#ffe08a' : '#ffb3c8');
            bubble(sh, sh.me ? `Baa! It’s you, ${sh.name}!` : ['Baa!', 'Baa-aa!', 'Bless you!'][Math.floor(Math.random() * 3)]);
        } else if (kind === 'jesus') {
            callFlock();
        } else {
            leadTo(hit.point.x, hit.point.z);
        }
    });
    // hover tooltip (mouse only)
    let hoverXY = null;
    canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') hoverXY = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerleave', () => { hoverXY = null; ui.tip.classList.remove('show'); canvas.style.cursor = ''; });
    function updateHover() {
        if (!hoverXY) return;
        const hit = pick(hoverXY.x, hoverXY.y);
        const kind = hit && hit.object.userData.pick;
        if (kind === 'sheep' || kind === 'jesus') {
            const sh = kind === 'sheep' ? flock[hit.object.userData.sheepIndex] : null;
            ui.tip.innerHTML = kind === 'jesus' ? '<b>Jesus, the Good Shepherd</b><span>Tap to call the flock</span>'
                : `<b>${escapeHtml(sh.name)}${sh.me ? ' (you)' : ''}</b><span>${sh.lost ? 'Lost! Tap to bring it home' : 'Tap to bless'}</span>`;
            const r = stage.getBoundingClientRect();
            ui.tip.style.transform = `translate(${hoverXY.x - r.left + 14}px, ${hoverXY.y - r.top + 14}px)`;
            ui.tip.classList.add('show');
            canvas.style.cursor = 'pointer';
        } else {
            ui.tip.classList.remove('show');
            canvas.style.cursor = kind === 'ground' ? 'crosshair' : 'grab';
        }
    }
    function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

    // buttons
    stage.querySelectorAll('[data-sh-act]').forEach(b => b.addEventListener('click', () => {
        const act = b.dataset.shAct;
        controls.autoRotate = false; idleT = 0;
        if (act === 'call') callFlock();
        else if (act === 'find') {
            if (!lostSheep) { caption('There is more rejoicing in heaven over one sinner who repents…', 'Luke 15:7'); return; }
            flyTo(lostSheep.x, lostSheep.z);
            const p = lostSheep.g.position; sparkle(p.x, p.y + 2.2, p.z, 14, glowTex, '#ffffff');
        } else if (act === 'pasture') {
            const a = rand(0, Math.PI * 2), r = rand(7, 15);
            leadTo(Math.cos(a) * r, Math.sin(a) * r);
        } else if (act === 'reset') flyTo(null);
    }));
    let fly = null;
    function flyTo(x, z) {
        const toTarget = x == null ? new THREE.Vector3(0, 1.4, 0) : new THREE.Vector3(x * .55, 1.2, z * .55);
        const dir = x == null ? new THREE.Vector3(15, 9.5, 21) : new THREE.Vector3(x, 0, z).normalize().multiplyScalar(R * .55 + 15).add(new THREE.Vector3(0, 11.5, 0));
        fly = { t: 0, fromP: camera.position.clone(), fromT: controls.target.clone(), toP: dir, toT: toTarget };
    }

    // ---------------- resize / visibility ----------------
    function resize() {
        const w = stage.clientWidth, h = stage.clientHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.fov = w < 560 ? 48 : 38;
        camera.updateProjectionMatrix();
    }
    new ResizeObserver(resize).observe(stage);
    resize();
    let visible = true;
    new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) loopStart(); }, { threshold: 0.01 }).observe(stage);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loopStart(); });

    // ---------------- animation loop ----------------
    const clock = new THREE.Clock();
    const camPos = new THREE.Vector3(), headWorld = new THREE.Vector3();
    let running = false, elapsed = 0;
    function loopStart() { if (!running) { running = true; clock.getDelta(); requestAnimationFrame(frame); } }
    function frame() {
        if (!visible || document.hidden) { running = false; return; }
        const dt = Math.min(clock.getDelta(), 0.05);
        elapsed += dt;

        // idle auto-rotate comes back after a while
        idleT += dt;
        if (!controls.autoRotate && idleT > 9 && !reduceMotion && !fly) controls.autoRotate = true;
        if (fly) {
            fly.t = Math.min(1, fly.t + dt / 1.6);
            const k = 1 - Math.pow(1 - fly.t, 3);
            camera.position.lerpVectors(fly.fromP, fly.toP, k);
            controls.target.lerpVectors(fly.fromT, fly.toT, k);
            if (fly.t >= 1) fly = null;
        }
        controls.update();

        // Jesus: breathing, gentle sway, faces the viewer, raises arm when calling
        jesus.scale.y = 1 + Math.sin(elapsed * 1.6) * .008;
        const wantYaw = Math.atan2(camera.position.x, camera.position.z);
        let dy = wantYaw - jesus.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        jesus.rotation.y += dy * Math.min(1, dt * .8);
        head.rotation.y = Math.sin(elapsed * .5) * .18;
        head.rotation.x = Math.sin(elapsed * .37) * .05;
        armRaise = Math.max(0, armRaise - dt * .45);
        const ar = Math.sin(Math.min(1, armRaise * 1.4) * Math.PI / 2);
        armL.rotation.x = lerp(-.25, -2.5, ar); armL.rotation.z = lerp(-.18, -.5, ar);
        haloFlare = Math.max(0, haloFlare - dt * .6);
        const pulse = .5 + .5 * Math.sin(elapsed * 2.2);
        haloGlow.scale.setScalar(2.1 + pulse * .25 + haloFlare * 2.5);
        holyLight.intensity = 5 + pulse * 1.5 + haloFlare * 14;
        shafts.rotation.y += dt * .04;
        shafts.children.forEach((s, i) => { s.material.opacity = .05 + .03 * Math.sin(elapsed * .7 + i) + haloFlare * .08; });

        // clouds + motes
        banks.forEach(b => { b.userData.a += b.userData.speed * dt * 6; b.position.x = Math.cos(b.userData.a) * b.userData.r; b.position.z = Math.sin(b.userData.a) * b.userData.r; });
        const mp = mGeo.attributes.position;
        for (let i = 0; i < moteN; i++) {
            let y = mp.getY(i) + mSpd[i] * dt;
            if (y > 10) y = 0;
            mp.setY(i, y);
            mp.setX(i, mp.getX(i) + Math.sin(elapsed * .6 + i) * .004);
        }
        mp.needsUpdate = true;

        // flock behaviour
        nextLost -= dt;
        if (!lostSheep && nextLost <= 0) makeLost();
        for (const sh of flock) {
            let moving = false;
            if (sh.state === 'graze') {
                sh.timer -= dt;
                if (sh.timer <= 0) {
                    if (sh.lost) { const a = sh.lostA + rand(-.25, .25), r = R - rand(2.4, 3.6); setTarget(sh, Math.cos(a) * r, Math.sin(a) * r, 'walk'); if (Math.random() < .5) bubble(sh, 'Baa…?'); }
                    else { const a = rand(0, Math.PI * 2), r = rand(3, 12); setTarget(sh, Math.cos(a) * r, Math.sin(a) * r, 'walk'); }
                }
            } else {
                const dx = sh.tx - sh.x, dz = sh.tz - sh.z, d = Math.hypot(dx, dz);
                if (d < .35) {
                    sh.state = 'graze';
                    sh.timer = sh.lost ? rand(1.5, 3) : rand(3, 8);
                } else {
                    moving = true;
                    const want = Math.atan2(dx, dz);
                    let diff = want - sh.heading; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
                    sh.heading += Math.max(-3 * dt, Math.min(3 * dt, diff));
                    const sp = sh.speed * (sh.state === 'follow' ? 1.7 : 1) * (Math.abs(diff) > 1.2 ? .4 : 1) * (reduceMotion ? .6 : 1);
                    sh.x += Math.sin(sh.heading) * sp * dt;
                    sh.z += Math.cos(sh.heading) * sp * dt;
                }
            }
            // keep apart from each other and from Jesus
            for (const o of flock) {
                if (o === sh) continue;
                const ox = sh.x - o.x, oz = sh.z - o.z, od = Math.hypot(ox, oz);
                if (od > 0 && od < 1.25) { const push = (1.25 - od) * dt * 2.5; sh.x += ox / od * push; sh.z += oz / od * push; }
            }
            const jd = Math.hypot(sh.x, sh.z);
            if (jd < 1.7 && jd > 0) { sh.x *= 1.7 / jd; sh.z *= 1.7 / jd; }
            const rr = Math.hypot(sh.x, sh.z), lim = R - 1.6;
            if (rr > lim) { sh.x *= lim / rr; sh.z *= lim / rr; }

            sh.hop = Math.max(0, sh.hop - dt * 1.6);
            const hopY = Math.sin(sh.hop * Math.PI) * 1.1;
            sh.bob += dt * (moving ? 9 : 1.2);
            sh.g.position.set(sh.x, groundH(sh.x, sh.z) + hopY + (moving ? Math.abs(Math.sin(sh.bob)) * .08 : 0), sh.z);
            sh.g.rotation.y = sh.heading;
            if (moving) sh.phase += dt * sh.speed * 9;
            sh.legs.forEach((l, k) => { l.rotation.x = moving ? Math.sin(sh.phase + (k % 3 === 0 ? 0 : Math.PI)) * .6 : lerp(l.rotation.x, 0, .2); });
            // grazing: head dips to the grass
            const graze = sh.state === 'graze' && !sh.lost ? (Math.sin(elapsed * 1.3 + sh.bob) > -.2 ? 1 : 0) : 0;
            sh.head.rotation.x = lerp(sh.head.rotation.x, graze ? .75 : (sh.lost ? -.25 : 0), dt * 3);
            sh.body.rotation.z = sh.hop > 0 ? Math.sin(sh.hop * 12) * .15 : 0;
        }

        // effects + floating bubbles
        for (let i = effects.length - 1; i >= 0; i--) if (!effects[i](dt)) effects.splice(i, 1);
        const sr = stage.getBoundingClientRect();
        for (let i = bubbles.length - 1; i >= 0; i--) {
            const b = bubbles[i]; b.t += dt;
            b.sheep.head.getWorldPosition(headWorld); headWorld.y += 1 + b.t * .5;
            camPos.copy(headWorld).project(camera);
            const x = (camPos.x * .5 + .5) * sr.width, y = (-camPos.y * .5 + .5) * sr.height;
            b.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
            b.el.style.opacity = b.t < .2 ? b.t / .2 : Math.max(0, 1 - (b.t - 1.4) / .6);
            if (b.t > 2 || camPos.z > 1) { b.el.remove(); bubbles.splice(i, 1); }
        }
        updateHover();
        renderer.render(scene, camera);
        requestAnimationFrame(frame);
    }

    if (/[?&]debug3d\b/.test(location.search)) window.__shepherd = { flock, makeLost, findLost, get lost() { return lostSheep; } };
    updateHud();
    stage.classList.add('ready');
    if (ui.loading) setTimeout(() => ui.loading.remove(), 900);
    loopStart();
}
