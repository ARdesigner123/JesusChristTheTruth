-- Smoke test for supabase/schema.sql. Run against a THROWAWAY database only:
--   psql -d <test_db> -f supabase/schema.sql -f supabase/tests/smoke_test.sql
\set ON_ERROR_STOP 1
set role anon;

-- direct table access must be blocked
do $$ begin
    begin perform * from public.users; raise exception 'FAIL: anon can read users';
    exception when insufficient_privilege then raise notice 'ok: users table locked'; end;
end $$;

-- private helpers must be blocked
do $$ begin
    begin perform jct_private.owner_id(); raise exception 'FAIL: anon can call private fn';
    exception when insufficient_privilege then raise notice 'ok: private schema locked'; end;
end $$;

-- validation
do $$ begin
    begin perform public.jct_register('short', 'Abcdefg1!', 'SG'); raise exception 'FAIL: short name accepted';
    exception when raise_exception then raise notice 'ok: %', sqlerrm; end;
    begin perform public.jct_register('GoodName1', 'weakpass', 'SG'); raise exception 'FAIL: weak password accepted';
    exception when raise_exception then raise notice 'ok: %', sqlerrm; end;
end $$;

do $$
declare
    a jsonb; b jsonb; g jsonb; r jsonb; ta text; tb text; tg text; q jsonb; f jsonb;
begin
    a := public.jct_register('AliceTest1', 'Passw0rd!', 'Singapore');
    b := public.jct_register('BobbyTest2', 'Passw0rd!', 'Malaysia');
    ta := a->>'token'; tb := b->>'token';
    begin perform public.jct_register('aliceTEST1', 'Passw0rd!', 'SG'); raise exception 'FAIL: dup';
    exception when raise_exception then raise notice 'ok: dup blocked: %', sqlerrm; end;

    r := public.jct_login('AliceTest1', 'Passw0rd!');
    assert r->>'username' = 'AliceTest1', 'login failed';
    r := public.jct_login('AliceTest1', 'WrongPass1!');
    assert r ? 'error' and not (r ? 'token'), 'wrong password must not log in';
    raise notice 'ok: %', r->>'error';

    -- time sync: first sync capped at 30s
    r := public.jct_sync_time(ta, 500);
    assert (r->>'total_time')::int = 30, 'first sync should cap at 30, got ' || (r->>'total_time');
    assert (r->>'daily_streak')::int = 1, 'streak should be 1';
    raise notice 'ok: sync %', r->>'total_time';

    -- quests
    q := public.jct_get_quests(ta, 'daily');
    assert jsonb_array_length(q->'assigned_quests') = 4, 'daily quests should be 4';
    q := public.jct_get_quests(ta, 'monthly');
    assert jsonb_array_length(q->'assigned_quests') = 8, 'monthly quests should be 8';

    -- friends
    perform public.jct_send_friend_request(ta, 'BobbyTest2');
    f := public.jct_friend_requests(tb);
    assert f->0->>'sender_username' = 'AliceTest1', 'request not received';
    perform public.jct_respond_friend_request(tb, 'AliceTest1', 'accept');
    f := public.jct_friends(ta);
    assert f->0->>'username' = 'BobbyTest2', 'friend list wrong';
    perform public.jct_send_message(ta, 'BobbyTest2', 'Peace be with you', null);
    f := public.jct_chat_history(tb, 'AliceTest1');
    assert f->'messages'->0->>'message' = 'Peace be with you', 'chat failed';
    raise notice 'ok: friends + chat';

    -- quiz
    r := public.jct_submit_quiz(ta, 'pass', 'daily', 10, 95);
    assert (r->>'isNewRecord')::boolean, 'quiz record';
    begin perform public.jct_submit_quiz(ta, 'pass', 'daily', 10, 90); raise exception 'FAIL: daily twice';
    exception when raise_exception then raise notice 'ok: %', sqlerrm; end;
    perform public.jct_submit_quiz(ta, 'pass', 'easy', 15, 60);
    r := public.jct_quiz_leaderboard('daily', ta);
    assert r->'userRecord'->>'username' = 'AliceTest1', 'quiz lb';
    r := public.jct_sync_time(ta, 0);
    assert (r->>'holypower')::int >= 1200, 'quiz HP not awarded: ' || (r->>'holypower');
    raise notice 'ok: quiz, hp=% xp=% quests_done=%', r->>'holypower', r->>'xp', r->>'quests_done';

    -- forum
    g := public.jct_guest_login('Narnia');
    tg := g->>'token';
    perform public.jct_add_post(ta, 'topics', '<b>Is grace free?</b>', null);
    f := public.jct_forum(ta);
    perform public.jct_add_post(tg, 'responses', 'Yes — Ephesians 2:8', f->'topics'->0->>'id');
    f := public.jct_forum(ta);
    assert f->'topics'->0->'responses'->0->>'author_type' = 'guest', 'guest response';
    perform public.jct_add_post(tb, 'comments', 'Amen', f->'topics'->0->'responses'->0->>'id');
    r := public.jct_react(tb, 'topics', f->'topics'->0->>'id', 'favorite');
    assert (r->>'count')::int = 1 and (r->>'active')::boolean, 'react on';
    r := public.jct_react(tb, 'topics', f->'topics'->0->>'id', 'favorite');
    assert (r->>'count')::int = 0, 'react off';
    begin perform public.jct_edit_post(tb, 'topics', f->'topics'->0->>'id', 'hacked'); raise exception 'FAIL: edit others';
    exception when raise_exception then raise notice 'ok: %', sqlerrm; end;
    perform public.jct_edit_post(ta, 'topics', f->'topics'->0->>'id', 'Is grace truly free?');
    perform public.jct_add_post(tb, 'testimonies', 'He healed me', null);
    perform public.jct_delete_post(ta, 'topics', f->'topics'->0->>'id');
    f := public.jct_forum(null);
    assert jsonb_array_length(f->'topics') = 0 and jsonb_array_length(f->'testimonies') = 1, 'delete topic';
    raise notice 'ok: forum';

    -- guest restrictions
    begin perform public.jct_get_quests(tg, 'daily'); raise exception 'FAIL: guest quests';
    exception when raise_exception then raise notice 'ok: %', sqlerrm; end;
    r := public.jct_sync_time(tg, 10);
    assert (r->>'is_guest')::boolean, 'guest sync';

    -- presence
    perform public.jct_ping(ta);
    r := public.jct_live_users();
    assert jsonb_array_length(r->'users') = 1, 'presence';

    -- bot
    r := public.jct_bot_create_session(ta, 'How do I pray?');
    perform public.jct_bot_add_message(ta, r->>'id', 'user', 'How do I pray?');
    perform public.jct_bot_add_message(ta, r->>'id', 'bot', 'Matthew 6:9');
    assert jsonb_array_length(public.jct_bot_messages(ta, r->>'id')) = 2, 'bot messages';
    begin perform public.jct_bot_messages(tb, r->>'id'); raise exception 'FAIL: read others bot chat';
    exception when raise_exception then raise notice 'ok: %', sqlerrm; end;
    perform public.jct_bot_update_session(ta, r->>'id', 'Prayer', true);
    assert (public.jct_bot_sessions(ta)->0->>'is_favorite')::boolean, 'bot fav';
    perform public.jct_bot_delete_session(ta, r->>'id');

    -- avatar + rename
    perform public.jct_save_avatar(ta, 'static/image/avatar3.jpg', 'shape-star', 'color-ruby', 'effect-fire');
    perform public.jct_change_username(ta, 'AliceRenamed9');
    r := public.jct_whoami(ta);
    assert r->>'username' = 'AliceRenamed9', 'rename session';
    f := public.jct_friends(tb);
    assert f->0->>'username' = 'AliceRenamed9', 'rename friends';
    r := public.jct_user_profile('AliceRenamed9');
    assert r->>'avatar_frame' = 'shape-star', 'avatar saved';

    -- leaderboard
    r := public.jct_leaderboard('holypower', 'all_time');
    assert r->'users'->0->>'username' = 'AliceRenamed9', 'leaderboard order';
    assert r->'timers'->>'daily_reset' is not null, 'timers';
    r := public.jct_site_stats();
    raise notice 'ok: stats %', r;

    perform public.jct_logout(ta);
    assert public.jct_whoami(ta) is null, 'logout';
    raise notice 'ALL SMOKE TESTS PASSED';
end $$;

-- password recovery
do $$
declare r jsonb; t text; code text; i int;
begin
    r := public.jct_register('RecoverMe1', 'Passw0rd!', 'SG'); t := r->>'token';
    -- personal recovery code
    begin perform public.jct_create_recovery_code(t, 'wrong'); raise exception 'FAIL-recovery-needs-password';
    exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
    code := public.jct_create_recovery_code(t, 'Passw0rd!')->>'code';
    assert code ~ '^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$', 'code format ' || code;
    assert (public.jct_sync_time(t, 0)->>'has_recovery')::boolean, 'has_recovery';
    r := public.jct_reset_password('recoverme1', lower(replace(code, '-', ' ')), 'NewPassw0rd!');
    assert r ? 'token' and (r->>'used_recovery_code')::boolean, 'reset via recovery code: ' || r::text;
    assert public.jct_whoami(t) is null, 'old sessions signed out';
    assert public.jct_login('RecoverMe1', 'NewPassw0rd!') ? 'token', 'login with new password';
    r := public.jct_reset_password('RecoverMe1', code, 'Another1!x');
    assert r ? 'error', 'recovery code is single-use';

    -- owner flow: request -> owner issues code -> user resets
    perform public.jct_request_password_reset('RecoverMe1', 'Text me at church');
    perform public.jct_request_password_reset('NoSuchUser99', 'x');   -- same answer, nothing stored
    execute 'reset role';   -- test setup only: make BobbyTest2 the owner
    update public.jct_config set value = (select id::text from public.users where username = 'BobbyTest2') where key = 'owner_id';
    execute 'set role anon';
    t := public.jct_login('BobbyTest2', 'Passw0rd!')->>'token';
    r := public.jct_admin_reset_requests(t);
    assert jsonb_array_length(r) = 1 and r->0->>'username' = 'RecoverMe1', 'owner sees request ' || r::text;
    code := public.jct_admin_issue_reset_code(t, 'RecoverMe1')->>'code';
    -- brute force: 4 wrong codes then the right one still works
    for i in 1..4 loop r := public.jct_reset_password('RecoverMe1', 'AAAA-AAAA-AAAA', 'Whatever1!'); assert r ? 'error'; end loop;
    r := public.jct_reset_password('RecoverMe1', code, 'Grace2026!');
    assert r ? 'token', 'owner reset code works';
    assert jsonb_array_length(public.jct_admin_reset_requests(t)) = 0, 'request closed';
    -- 5 wrong codes lock the reset for 15 minutes
    code := public.jct_admin_issue_reset_code(t, 'RecoverMe1')->>'code';
    for i in 1..5 loop r := public.jct_reset_password('RecoverMe1', 'AAAA-AAAA-AAAA', 'Whatever1!'); end loop;
    begin perform public.jct_reset_password('RecoverMe1', code, 'Grace2027!'); raise exception 'FAIL-lock';
    exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: %', sqlerrm; end;
    -- non-owner cannot issue codes
    begin perform public.jct_admin_issue_reset_code(public.jct_login('RecoverMe1', 'Grace2026!')->>'token', 'BobbyTest2'); raise exception 'FAIL-admin';
    exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
    -- login lockout after 8 wrong passwords
    for i in 1..8 loop r := public.jct_login('RecoverMe1', 'nope'); end loop;
    begin perform public.jct_login('RecoverMe1', 'Grace2026!'); raise exception 'FAIL-login-lock';
    exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: %', sqlerrm; end;
    -- change password
    t := public.jct_login('AliceRenamed9', 'Passw0rd!')->>'token';
    perform public.jct_change_password(t, 'Passw0rd!', 'Changed9!a');
    assert public.jct_login('AliceRenamed9', 'Changed9!a') ? 'token', 'changed password works';
    raise notice 'RECOVERY TESTS PASSED';
end $$;

-- ---------------- Good Shepherd progress ----------------
do $$
declare t text; g text; r jsonb;
begin
    t := public.jct_register('ShepTest1', 'Passw0rd!')->>'token';
    r := public.jct_shepherd_get(t);
    assert r->'scrolls' = '[]'::jsonb and (r->>'found')::int = 0, 'empty progress';
    r := public.jct_shepherd_save(t, '{"ach":{"found":200,"wolf":50},"scrolls":[3,1,1],"found":4,"wolves":2,"walks":1}');
    assert r->'scrolls' = '[1,3]'::jsonb and (r->>'found')::int = 4, 'first save';
    -- another device with less progress must not lower anything
    r := public.jct_shepherd_save(t, '{"ach":{"found":300,"dove":70,"hack":1},"scrolls":[5,99,-1,"x"],"found":1,"wolves":9,"walks":"lots"}');
    assert r->'scrolls' = '[1,3,5]'::jsonb, 'scrolls merged, junk dropped';
    assert (r->>'found')::int = 4 and (r->>'wolves')::int = 9 and (r->>'walks')::int = 1, 'counters keep max';
    assert (r->'ach'->>'found')::bigint = 200 and r->'ach' ? 'dove' and not (r->'ach' ? 'hack'), 'achievements merged';
    assert public.jct_shepherd_get(t) = r, 'get returns saved';
    begin perform public.jct_shepherd_save(t, jsonb_build_object('pad', repeat('x', 5000))); raise exception 'FAIL-size';
    exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
    g := public.jct_guest_login('SG')->>'token';
    begin perform public.jct_shepherd_save(g, '{}'); raise exception 'FAIL-guest';
    exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
    raise notice 'SHEPHERD TESTS PASSED';
end $$;
