// =====================================================================
//  PROFILE → Security (change password, recovery code) and Owner Tools
// =====================================================================
(function () {
    'use strict';
    const J = window.JCT;
    const $ = id => document.getElementById(id);
    const esc = J.esc;
    let me = null;
    let ownerLoaded = false;

    const setMsg = (el, text, type) => { el.textContent = text || ''; el.className = 'form-msg ' + (type || ''); };
    async function copy(text, label) {
        try { await navigator.clipboard.writeText(text); J.toast(`${label} copied!`, 'success'); }
        catch (e) { J.toast('Could not copy automatically — please select and copy it.', 'error'); }
    }

    window.addEventListener('jct:profile', e => {
        me = e.detail;
        if (me.has_recovery) {
            const when = me.recovery_created_at ? J.parseDate(me.recovery_created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
            $('rec-status').innerHTML = `<span class="text-ok"><i class="fas fa-circle-check"></i> Active</span>${when ? ' · created ' + esc(when) : ''}. Keep it somewhere safe.`;
            $('btn-recovery').textContent = 'Replace';
            $('rec-icon').className = 'fas fa-life-ring ok';
        } else {
            $('rec-status').innerHTML = '<span class="text-warn"><i class="fas fa-triangle-exclamation"></i> Not set up.</span> Create one so you can never be locked out.';
            $('btn-recovery').textContent = 'Create';
            $('rec-icon').className = 'fas fa-life-ring warn';
        }
        if (me.is_admin) {
            $('owner-card').hidden = false;
            window.JCTReveal && window.JCTReveal($('owner-card').parentElement);
            if (!ownerLoaded) { ownerLoaded = true; loadRequests(); }
        }
    });

    // ---------------- change password ----------------
    $('btn-change-pass').addEventListener('click', () => {
        ['pass-current', 'pass-new', 'pass-new2'].forEach(id => { $(id).value = ''; });
        $('pass-username').value = me ? me.username : '';
        setMsg($('pass-msg'), '');
        J.openModal('pass-modal');
        setTimeout(() => $('pass-current').focus(), 120);
    });
    $('pass-form').addEventListener('submit', async e => {
        e.preventDefault();
        const cur = $('pass-current').value, p1 = $('pass-new').value, p2 = $('pass-new2').value;
        const m = $('pass-msg');
        if (!cur) return setMsg(m, 'Enter your current password.', 'error');
        const err = J.validatePassword(p1);
        if (err) return setMsg(m, err, 'error');
        if (p1 !== p2) return setMsg(m, 'The new passwords do not match.', 'error');
        if (p1 === cur) return setMsg(m, 'The new password must be different.', 'error');
        J.setLoading($('pass-save'), true);
        try {
            await J.call('jct_change_password', { p_current: cur, p_new: p1 });
            // let the browser update its saved password
            if (window.PasswordCredential && navigator.credentials && me) {
                try { await navigator.credentials.store(new PasswordCredential({ id: me.username, password: p1, name: me.username })); } catch (err2) { /* ignore */ }
            }
            J.closeModal('pass-modal');
            J.toast('Password changed. Other devices have been signed out.', 'success');
        } catch (err2) { setMsg(m, err2.message, 'error'); }
        J.setLoading($('pass-save'), false);
    });

    // ---------------- recovery code ----------------
    $('btn-recovery').addEventListener('click', () => {
        $('rec-step1').hidden = false; $('rec-step2').hidden = true;
        $('rec-pass').value = ''; setMsg($('rec-msg'), '');
        J.openModal('rec-modal');
        setTimeout(() => $('rec-pass').focus(), 120);
    });
    async function createRecovery() {
        const m = $('rec-msg');
        if (!$('rec-pass').value) return setMsg(m, 'Please enter your password.', 'error');
        J.setLoading($('rec-create'), true);
        try {
            const r = await J.call('jct_create_recovery_code', { p_password: $('rec-pass').value });
            $('rec-code').textContent = r.code;
            $('rec-code').dataset.user = r.username;
            $('rec-step1').hidden = true; $('rec-step2').hidden = false;
            window.JCTFX && window.JCTFX.burst(innerWidth / 2, innerHeight / 2, 50);
            window.dispatchEvent(new CustomEvent('jct:refresh-profile'));
            if (me) { me.has_recovery = true; me.recovery_created_at = new Date().toISOString(); window.dispatchEvent(new CustomEvent('jct:profile', { detail: me })); }
        } catch (err) { setMsg(m, err.message, 'error'); }
        J.setLoading($('rec-create'), false);
    }
    $('rec-create').addEventListener('click', createRecovery);
    $('rec-pass').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); createRecovery(); } });
    $('rec-copy').addEventListener('click', () => copy($('rec-code').textContent, 'Recovery code'));
    $('rec-download').addEventListener('click', () => {
        const code = $('rec-code').textContent, user = $('rec-code').dataset.user || '';
        const text = `Jesus Christ The Truth — Recovery Code\n\nUsername: ${user}\nRecovery code: ${code}\n\nIf you forget your password: open the website, choose "Forgot password?" → "I have a code",\nthen enter your username, this code and a new password. The code works once.\n\nCreated: ${new Date().toLocaleString()}\n`;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
        a.download = `JCT-recovery-code-${user}.txt`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });

    // ---------------- owner tools ----------------
    async function loadRequests() {
        const box = $('req-list');
        try {
            const reqs = await J.call('jct_admin_reset_requests');
            $('req-count').textContent = reqs.filter(r => r.status === 'pending').length;
            box.innerHTML = reqs.length ? reqs.map(r => `
                <div class="user-row req-row" data-user="${esc(r.username)}" data-id="${esc(r.id)}">
                    <i class="fas ${r.status === 'issued' ? 'fa-paper-plane' : 'fa-circle-question'}" style="color:${r.status === 'issued' ? 'var(--sky)' : 'var(--gold-2)'}"></i>
                    <div style="flex:1;min-width:0">
                        <div class="name">${esc(r.username)}</div>
                        <div class="meta">${r.status === 'issued' ? 'Code sent · waiting for them to reset' : 'Asked ' + J.timeAgo(r.created_at)}${r.note ? ' · “' + esc(r.note) + '”' : ''}</div>
                    </div>
                    <div class="actions">
                        <button class="btn btn-sm" data-issue>${r.status === 'issued' ? 'New code' : 'Create code'}</button>
                        <button class="icon-btn danger" data-dismiss title="Dismiss" aria-label="Dismiss request"><i class="fas fa-xmark"></i></button>
                    </div>
                </div>`).join('')
                : `<div class="empty-state" style="padding:18px"><i class="fas fa-dove"></i>No one is waiting for a reset.</div>`;
        } catch (e) { box.innerHTML = `<div class="empty-state">${esc(e.message)}</div>`; }
    }
    async function issue(username, btn) {
        if (!username) return J.toast('Enter their username first.', 'error');
        J.setLoading(btn, true);
        try {
            const r = await J.call('jct_admin_issue_reset_code', { p_username: username });
            const site = location.origin + location.pathname.replace(/[^/]*$/, '');
            $('issued-user').textContent = r.username;
            $('issued-code').textContent = r.code;
            $('issued-msg').value = `Hi ${r.username}! Here is your password reset code for Jesus Christ The Truth:\n\n${r.code}\n\nOpen ${site}index.html?forgot=1 → "I have a code", enter your username, this code and a new password. It works once and expires in 24 hours. God bless!`;
            J.openModal('issued-modal');
            $('owner-user').value = '';
            loadRequests();
        } catch (e) { J.toast(e.message, 'error'); }
        J.setLoading(btn, false);
    }
    $('owner-form').addEventListener('submit', e => { e.preventDefault(); issue($('owner-user').value.trim(), $('owner-issue')); });
    $('req-list').addEventListener('click', async e => {
        const row = e.target.closest('.req-row');
        if (!row) return;
        if (e.target.closest('[data-issue]')) return issue(row.dataset.user, e.target.closest('[data-issue]'));
        if (e.target.closest('[data-dismiss]')) {
            try { await J.call('jct_admin_dismiss_request', { p_id: Number(row.dataset.id) }); loadRequests(); }
            catch (err) { J.toast(err.message, 'error'); }
        }
    });
    $('issued-copy-code').addEventListener('click', () => copy($('issued-code').textContent, 'Code'));
    $('issued-copy-msg').addEventListener('click', () => copy($('issued-msg').value, 'Message'));
})();
