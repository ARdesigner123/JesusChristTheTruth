-- PART 2 OF 4 (made from schema.sql by split_schema.py; do not edit by hand)
-- Run the parts in order. The last line of this part is: -- END OF PART 2

-- ---------------------------------------------------------------------
-- QUESTS
-- ---------------------------------------------------------------------
create or replace function jct_private.quest_pool(p_period text) returns jsonb
language sql immutable as $$
select case p_period
when 'daily' then '[
 {"id":"dq_devotion","title":"Daily Devotion","desc":"Attempt one Daily Quiz.","max":1,"rewardHP":40,"rewardXP":100},
 {"id":"dq_pilgrim","title":"Digital Pilgrim","desc":"Surf for 20 minutes.","max":20,"rewardHP":50,"rewardXP":150},
 {"id":"dq_identity","title":"A New Identity","desc":"Edit your username.","max":1,"rewardHP":15,"rewardXP":30},
 {"id":"dq_visage","title":"Divine Visage","desc":"Change your avatar.","max":1,"rewardHP":15,"rewardXP":30},
 {"id":"dq_step","title":"Stepping Stones","desc":"Complete an Easy Quiz.","max":1,"rewardHP":25,"rewardXP":50},
 {"id":"dq_scholar","title":"Rising Scholar","desc":"Complete a Medium Quiz.","max":1,"rewardHP":40,"rewardXP":100},
 {"id":"dq_fellowship","title":"Fellowship","desc":"Send 1 friend request.","max":1,"rewardHP":10,"rewardXP":20},
 {"id":"dq_guidebot","title":"Seeker of Wisdom","desc":"Start a conversation with GuideBot.","max":1,"rewardHP":20,"rewardXP":30},
 {"id":"dq_chat_friend","title":"Communion","desc":"Chat with a friend.","max":1,"rewardHP":20,"rewardXP":30},
 {"id":"dq_like_post","title":"Uplifting Spirit","desc":"Like a topic or a testimony.","max":1,"rewardHP":15,"rewardXP":20},
 {"id":"dq_add_topic","title":"Proclaim the Word","desc":"Add a topic.","max":1,"rewardHP":25,"rewardXP":30},
 {"id":"dq_add_testimony","title":"Bear Witness","desc":"Add a testimony.","max":1,"rewardHP":30,"rewardXP":50}
]'::jsonb
when 'weekly' then '[
 {"id":"wq_scholar","title":"Weekly Scholar","desc":"Pass 10 quizzes this week.","max":10,"rewardHP":1000,"rewardXP":2000},
 {"id":"wq_sabbath","title":"Sabbath Rest","desc":"Spend 3 hours active this week.","max":180,"rewardHP":500,"rewardXP":500},
 {"id":"wq_social","title":"Social Butterfly","desc":"Make 3 new friends.","max":3,"rewardHP":150,"rewardXP":150},
 {"id":"wq_knowledge","title":"Knowledge Seeker","desc":"Complete a Hard Quiz.","max":1,"rewardHP":500,"rewardXP":500},
 {"id":"wq_consecration","title":"Consecration","desc":"Earn 4000 Holy Power this week.","max":4000,"rewardHP":700,"rewardXP":700},
 {"id":"wq_messenger","title":"Messenger","desc":"Send 20 chat messages.","max":20,"rewardHP":400,"rewardXP":400},
 {"id":"wq_steadfast","title":"Steadfast","desc":"Maintain a 4-day streak.","max":4,"rewardHP":800,"rewardXP":800},
 {"id":"wq_daily_quiz_4","title":"Faithful Steward","desc":"Complete the daily quiz 4 times.","max":4,"rewardHP":1500,"rewardXP":1500},
 {"id":"wq_trial_fire","title":"Trial by Fire","desc":"Complete a Difficult Quiz.","max":1,"rewardHP":800,"rewardXP":800},
 {"id":"wq_extreme_faith","title":"Extreme Faith","desc":"Complete an Extreme Quiz.","max":1,"rewardHP":1400,"rewardXP":2000},
 {"id":"wq_daily_quests_12","title":"Quest Master","desc":"Complete 12 Daily Quests this week.","max":12,"rewardHP":2500,"rewardXP":4000}
]'::jsonb
else '[
 {"id":"mq_devotion","title":"Monthly Devotion","desc":"Pass 30 quizzes this month.","max":30,"rewardHP":150,"rewardXP":300},
 {"id":"mq_true_believer","title":"True Believer","desc":"Maintain a 20-day streak.","max":20,"rewardHP":200,"rewardXP":400},
 {"id":"mq_theologian","title":"Theologian","desc":"Complete 5 Hard Quizzes.","max":5,"rewardHP":100,"rewardXP":250},
 {"id":"mq_guide","title":"Guide Others","desc":"Have 10 friends on your friend list.","max":10,"rewardHP":50,"rewardXP":100},
 {"id":"mq_pilgrimage","title":"Pilgrimage","desc":"Spend 10 hours active this month.","max":10,"rewardHP":200,"rewardXP":350},
 {"id":"mq_generosity","title":"Renewal","desc":"Update your appearance 3 times.","max":3,"rewardHP":20,"rewardXP":50},
 {"id":"mq_exalted","title":"Exalted","desc":"Reach the Believer rank (500 XP).","max":1,"rewardHP":100,"rewardXP":200},
 {"id":"mq_saintly","title":"Saintly Presence","desc":"Rank top 3 on the Monthly Leaderboard.","max":1,"rewardHP":500,"rewardXP":1000}
]'::jsonb
end
$$;

create or replace function jct_private.quest_table(p_period text) returns text
language sql immutable as $$
    select case p_period when 'weekly' then 'user_weekly_quests'
                         when 'monthly' then 'user_monthly_quests'
                         else 'user_daily_quests' end
$$;

-- Make sure the user has a quest set for the current period; returns it.
create or replace function jct_private.ensure_quests(p_username text, p_period text,
    out assigned jsonb, out progress jsonb, out assigned_date text)
language plpgsql security definer set search_path = public as $$
declare
    tbl text := jct_private.quest_table(p_period);
    v_ident date := (to_timestamp(jct_private.next_reset(p_period) / 1000.0) at time zone 'UTC')::date;
    v_found boolean;
begin
    execute format('select assigned_quests, progress, last_assigned_date::text from public.%I where username = $1', tbl)
        into assigned, progress, assigned_date using p_username;
    v_found := assigned_date is not null or assigned is not null;

    if assigned_date is distinct from v_ident::text or assigned is null or jsonb_typeof(assigned) <> 'array' then
        if p_period = 'monthly' then
            assigned := jct_private.quest_pool('monthly');
        else
            assigned := (select coalesce(jsonb_agg(pick.quest), '[]'::jsonb)
                         from (select e.value as quest
                               from jsonb_array_elements(jct_private.quest_pool(p_period)) as e(value)
                               order by random() limit 4) as pick);
        end if;
        progress := '{}'::jsonb;
        assigned_date := v_ident::text;
        if v_found then
            execute format('update public.%I set last_assigned_date = $2, assigned_quests = $3, progress = $4 where username = $1', tbl)
                using p_username, v_ident, assigned, progress;
        else
            execute format('insert into public.%I(username, last_assigned_date, assigned_quests, progress) values ($1,$2,$3,$4)', tbl)
                using p_username, v_ident, assigned, progress;
        end if;
    end if;
    progress := coalesce(progress, '{}'::jsonb);
end $$;

-- Add progress to a quest (p_mode 'add') or raise it to a value (p_mode 'max').
create or replace function jct_private.quest_progress(p_username text, p_quest_id text, p_amount numeric,
    p_period text default 'daily', p_mode text default 'add') returns boolean
language plpgsql security definer set search_path = public as $$
declare
    q record;
    v_def jsonb;
    v_cur numeric;
    v_max numeric;
    v_new numeric;
    v_hp bigint;
    v_xp bigint;
    v_done boolean := false;
begin
    if p_username is null or p_amount is null or p_amount <= 0 then return false; end if;
    if not exists (select 1 from public.users where username = p_username) then return false; end if;

    select * into q from jct_private.ensure_quests(p_username, p_period);
    select e into v_def from jsonb_array_elements(q.assigned) e where e->>'id' = p_quest_id limit 1;
    if v_def is null then return false; end if;

    v_cur := coalesce((q.progress->>p_quest_id)::numeric, 0);
    v_max := (v_def->>'max')::numeric;
    if v_cur >= v_max then return false; end if;

    v_new := case when p_mode = 'max' then greatest(v_cur, p_amount) else v_cur + p_amount end;
    if v_new >= v_max then
        v_new := v_max;
        v_done := true;
    end if;
    v_new := round(v_new, 3);

    execute format('update public.%I set progress = jsonb_set(coalesce(progress, ''{}''::jsonb), array[$2], to_jsonb($3::numeric)) where username = $1',
                   jct_private.quest_table(p_period))
        using p_username, p_quest_id, v_new;

    if v_done then
        v_hp := coalesce((v_def->>'rewardHP')::bigint, 0);
        v_xp := coalesce((v_def->>'rewardXP')::bigint, 0);
        update public.users
           set holypower = coalesce(holypower, 0) + v_hp,
               xp = coalesce(xp, 0) + v_xp,
               quests_done = coalesce(quests_done, 0) + 1
         where username = p_username;
        if v_hp > 0 and p_quest_id <> 'wq_consecration' then
            perform jct_private.quest_progress(p_username, 'wq_consecration', v_hp, 'weekly');
        end if;
        if p_period = 'daily' then
            perform jct_private.quest_progress(p_username, 'wq_daily_quests_12', 1, 'weekly');
        end if;
        perform jct_private.check_rank_quests(p_username);
    end if;
    return v_done;
end $$;

create or replace function jct_private.check_rank_quests(p_username text) returns void
language plpgsql security definer set search_path = public as $$
declare v_xp bigint;
begin
    select coalesce(xp, 0) into v_xp from public.users where username = p_username;
    if v_xp >= 500 then
        perform jct_private.quest_progress(p_username, 'mq_exalted', 1, 'monthly', 'max');
    end if;
end $$;

-- ---------------------------------------------------------------------
-- LEADERBOARD RESETS + REWARDS (was a setInterval on the old server)
-- ---------------------------------------------------------------------
create or replace function jct_private.reward_top3(p_col text, p_rewards bigint[], p_period text) returns void
language plpgsql security definer set search_path = public as $$
declare
    r record;
    i int := 0;
begin
    for r in execute format('select username from public.users where coalesce(%I,0) > 0 order by %I desc limit 3', p_col, p_col) loop
        i := i + 1;
        update public.users
           set holypower = coalesce(holypower, 0) + p_rewards[i],
               xp = coalesce(xp, 0) + p_rewards[i]
         where username = r.username;
        if p_period = 'monthly' then
            perform jct_private.quest_progress(r.username, 'mq_saintly', 1, 'monthly', 'max');
        end if;
    end loop;
end $$;

create or replace function jct_private.process_resets() returns void
language plpgsql security definer set search_path = public as $$
declare
    t record;
    v_now bigint := jct_private.now_ms();
begin
    select id, daily_reset::numeric as d, weekly_reset::numeric as w, monthly_reset::numeric as m
      into t from public.server_timers where id = 1 for update;
    if not found then
        insert into public.server_timers(id, daily_reset, weekly_reset, monthly_reset)
        values (1, jct_private.next_reset('daily'), jct_private.next_reset('weekly'), jct_private.next_reset('monthly'))
        on conflict (id) do nothing;
        return;
    end if;

    if t.d is null or v_now >= t.d then
        perform jct_private.reward_top3('active_time_daily', array[200,100,50]::bigint[], 'daily');
        update public.users set active_time_daily = 0 where coalesce(active_time_daily, 0) <> 0;
        update public.server_timers set daily_reset = jct_private.next_reset('daily') where id = 1;
    end if;
    if t.w is null or v_now >= t.w then
        perform jct_private.reward_top3('active_time_weekly', array[2000,1500,1000]::bigint[], 'weekly');
        update public.users set active_time_weekly = 0 where coalesce(active_time_weekly, 0) <> 0;
        update public.server_timers set weekly_reset = jct_private.next_reset('weekly') where id = 1;
    end if;
    if t.m is null or v_now >= t.m then
        perform jct_private.reward_top3('active_time_monthly', array[15000,10000,7500]::bigint[], 'monthly');
        update public.users set active_time_monthly = 0 where coalesce(active_time_monthly, 0) <> 0;
        update public.server_timers set monthly_reset = jct_private.next_reset('monthly') where id = 1;
    end if;
end $$;

-- How many seconds of a client's claim we accept (prevents inflated time).
create or replace function jct_private.credit_seconds(p_claim int, p_last timestamptz) returns int
language plpgsql stable as $$
declare v_allowed int;
begin
    if p_claim is null or p_claim <= 0 then return 0; end if;
    if p_last is null then v_allowed := 30;
    else v_allowed := greatest(0, extract(epoch from (now() - p_last))::int) + 5;
    end if;
    return least(p_claim, v_allowed, 900);
end $$;

create or replace function jct_private.user_payload(p_username text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
    u public.users%rowtype;
    nm record;
    v_prev bigint := 0;
begin
    select * into u from public.users where username = p_username;
    if not found then return null; end if;
    select * into nm from jct_private.milestone(coalesce(u.milestone_step, 0));
    if coalesce(u.milestone_step, 0) > 0 then
        select m into v_prev from jct_private.milestone(u.milestone_step - 1);
    end if;
    return jsonb_build_object(
        'username', u.username,
        'is_guest', false,
        'is_admin', u.id = jct_private.owner_id(),
        'country', u.country,
        'total_time', coalesce(u.active_time, 0),
        'active_time_daily', coalesce(u.active_time_daily, 0),
        'active_time_weekly', coalesce(u.active_time_weekly, 0),
        'active_time_monthly', coalesce(u.active_time_monthly, 0),
        'holypower', coalesce(u.holypower, 0),
        'xp', coalesce(u.xp, 0),
        'daily_streak', coalesce(u.daily_streak, 0),
        'next_milestone', nm.m,
        'next_reward', nm.r,
        'next_xp', nm.x,
        'prev_milestone', coalesce(v_prev, 0),
        'quizzes_passed', coalesce(u.quizzes_passed, 0),
        'quizzes_attempted', coalesce(u.quizzes_attempted, 0),
        'quizzes_failed', coalesce(u.quizzes_failed, 0),
        'quests_done', coalesce(u.quests_done, 0),
        'last_quiz_date', left(u.last_quiz_date::text, 10),
        'today', jct_private.sg_today()::text,
        'avatar_url', coalesce(u.avatar_url, 'static/image/defaultAvatar.jpg'),
        'avatar_frame', coalesce(u.avatar_frame, 'shape-arch'),
        'avatar_color', coalesce(u.avatar_color, 'color-gold'),
        'avatar_effect', coalesce(u.avatar_effect, 'effect-none'),
        'friends_count', (select count(*) from public.friends f where f.user1 = u.username or f.user2 = u.username),
        'created_at', u.created_at,
        'has_recovery', u.recovery_hash is not null,
        'recovery_created_at', u.recovery_created_at
    );
end $$;

create or replace function jct_private.are_friends(a text, b text) returns boolean
language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.friends
                   where (user1 = a and user2 = b) or (user1 = b and user2 = a))
$$;

create or replace function jct_private.friend_count(p text) returns int
language sql stable security definer set search_path = public as $$
    select count(*)::int from public.friends where user1 = p or user2 = p
$$;

-- =====================================================================
-- PUBLIC API (called from the browser through /rest/v1/rpc/<name>)
-- =====================================================================

-- ---------------- AUTH ----------------
drop function if exists public.jct_register(text, text, text);
create or replace function public.jct_register(p_username text, p_password text, p_country text default null, p_remember boolean default true)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
    v_err text;
    v_id uuid;
begin
    p_username := trim(p_username);
    v_err := jct_private.validate_username(p_username);
    if v_err is not null then perform jct_private.fail(v_err); end if;
    v_err := jct_private.validate_password(p_password);
    if v_err is not null then perform jct_private.fail(v_err); end if;
    if exists (select 1 from public.users where lower(username) = lower(p_username)) then
        perform jct_private.fail('Username is already taken.');
    end if;

    insert into public.users(username, password_hash, country, active_time)
    values (p_username, extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
            left(coalesce(p_country, 'Unknown'), 80), 0)
    returning id into v_id;

    return jsonb_build_object('token', jct_private.new_session(v_id, null, p_remember), 'username', p_username, 'is_guest', false);
end $$;

drop function if exists public.jct_login(text, text);
create or replace function public.jct_login(p_username text, p_password text, p_remember boolean default true)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
    u public.users%rowtype;
    v_fail int;
begin
    select * into u from public.users where username = trim(p_username);
    if not found then
        perform jct_private.fail('User not found. Please register first.');
    end if;
    if u.login_locked_until is not null and u.login_locked_until > now() then
        perform jct_private.fail(format('Too many wrong passwords. Try again in %s minute(s), or use "Forgot password?".',
            greatest(1, ceil(extract(epoch from (u.login_locked_until - now())) / 60)::int)));
    end if;
    if not jct_private.password_ok(u.password_hash, p_password) then
        -- written in a separate transaction-safe way: the failure counter must persist, so no exception after it
        v_fail := coalesce(u.login_failures, 0) + 1;
        if v_fail >= 8 then
            update public.users set login_failures = 0, login_locked_until = now() + interval '10 minutes' where id = u.id;
            return jsonb_build_object('error', 'Too many wrong passwords. Your account is locked for 10 minutes. You can use "Forgot password?" to reset it.');
        end if;
        update public.users set login_failures = v_fail where id = u.id;
        return jsonb_build_object('error', 'Incorrect username or password.' ||
            case when v_fail >= 5 then format(' %s attempt(s) left before a short lock.', 8 - v_fail) else '' end);
    end if;
    update public.users set login_failures = 0, login_locked_until = null where id = u.id;
    return jsonb_build_object('token', jct_private.new_session(u.id, null, p_remember), 'username', u.username,
                              'is_guest', false, 'is_admin', u.id = jct_private.owner_id());
end $$;

-- ---------------- PASSWORDS & RECOVERY ----------------
create or replace function public.jct_change_password(p_token text, p_current text, p_new text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    v_hash text;
    v_err text;
begin
    select * into s from jct_private.require_session(p_token, false);
    select password_hash into v_hash from public.users where id = s.user_id;
    if not jct_private.password_ok(v_hash, p_current) then perform jct_private.fail('Your current password is not correct.'); end if;
    v_err := jct_private.validate_password(p_new);
    if v_err is not null then perform jct_private.fail(v_err); end if;
    update public.users set password_hash = jct_private.hash_secret(p_new), password_changed_at = now(),
                            login_failures = 0, login_locked_until = null where id = s.user_id;
    -- sign out every other device
    delete from public.jct_sessions where user_id = s.user_id and token <> p_token;
    return jsonb_build_object('success', true);
end $$;

-- Create (or replace) a personal recovery code. Shown once; only a hash is stored.
create or replace function public.jct_create_recovery_code(p_token text, p_password text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    v_hash text;
    v_code text := jct_private.new_code();
begin
    select * into s from jct_private.require_session(p_token, false);
    select password_hash into v_hash from public.users where id = s.user_id;
    if not jct_private.password_ok(v_hash, p_password) then perform jct_private.fail('Your password is not correct.'); end if;
    update public.users set recovery_hash = jct_private.hash_secret(jct_private.norm_code(v_code)), recovery_created_at = now()
     where id = s.user_id;
    return jsonb_build_object('code', v_code, 'username', s.username);
end $$;

-- "I forgot my password": leave a request for the site owner. Always answers the same way.
create or replace function public.jct_request_password_reset(p_username text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
    select username into v_name from public.users where lower(username) = lower(trim(coalesce(p_username, '')));
    if v_name is not null then
        if exists (select 1 from public.password_reset_requests where username = v_name and status = 'pending') then
            update public.password_reset_requests set note = left(coalesce(p_note, note), 300), created_at = now()
             where username = v_name and status = 'pending';
        elsif (select count(*) from public.password_reset_requests where username = v_name and created_at > now() - interval '1 day') < 5 then
            insert into public.password_reset_requests(username, note) values (v_name, left(p_note, 300));
        end if;
    end if;
    return jsonb_build_object('success', true);
end $$;

-- Reset with either an owner-issued reset code or the user's own recovery code. Logs the user in.
create or replace function public.jct_reset_password(p_username text, p_code text, p_new_password text, p_remember boolean default true)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
    u public.users%rowtype;
    v_code text := jct_private.norm_code(p_code);
    v_err text;
    v_via text;
    v_fail int;
begin
    v_err := jct_private.validate_password(p_new_password);
    if v_err is not null then perform jct_private.fail(v_err); end if;
    select * into u from public.users where lower(username) = lower(trim(coalesce(p_username, '')));
    if not found or length(v_code) <> 12 then
        perform jct_private.fail('That username and code do not match. Check the code and try again.');
    end if;
    if u.reset_locked_until is not null and u.reset_locked_until > now() then
        perform jct_private.fail(format('Too many wrong codes. Please wait %s minute(s) and try again.',
            greatest(1, ceil(extract(epoch from (u.reset_locked_until - now())) / 60)::int)));
    end if;

    if u.reset_hash is not null and u.reset_expires > now() and extensions.crypt(v_code, u.reset_hash) = u.reset_hash then
        v_via := 'reset';
    elsif u.recovery_hash is not null and extensions.crypt(v_code, u.recovery_hash) = u.recovery_hash then
        v_via := 'recovery';
    end if;

    if v_via is null then
        v_fail := coalesce(u.reset_failures, 0) + 1;
        if v_fail >= 5 then
            update public.users set reset_failures = 0, reset_locked_until = now() + interval '15 minutes' where id = u.id;
            return jsonb_build_object('error', 'Too many wrong codes. Please wait 15 minutes and try again.');
        end if;
        update public.users set reset_failures = v_fail where id = u.id;
        return jsonb_build_object('error', 'That username and code do not match. Check the code and try again.');
    end if;

    update public.users set
        password_hash = jct_private.hash_secret(p_new_password),
        password_changed_at = now(),
        reset_failures = 0, reset_locked_until = null,
        login_failures = 0, login_locked_until = null,
        reset_hash = case when v_via = 'reset' then null else reset_hash end,
        reset_expires = case when v_via = 'reset' then null else reset_expires end,
        recovery_hash = case when v_via = 'recovery' then null else recovery_hash end
    where id = u.id;
    update public.password_reset_requests set status = 'done' where username = u.username and status in ('pending', 'issued');
    delete from public.jct_sessions where user_id = u.id;   -- sign out everywhere
    return jsonb_build_object('token', jct_private.new_session(u.id, null, p_remember), 'username', u.username,
                              'is_guest', false, 'is_admin', u.id = jct_private.owner_id(),
                              'used_recovery_code', v_via = 'recovery');
end $$;

-- ---------------- OWNER TOOLS ----------------
create or replace function public.jct_admin_reset_requests(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    if not s.is_admin then perform jct_private.fail('Only the site owner can do this.'); end if;
    return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'username', r.username, 'note', r.note, 'status', r.status,
                                                         'created_at', r.created_at) order by r.created_at desc)
                       from public.password_reset_requests r
                      where r.status in ('pending', 'issued') and r.created_at > now() - interval '30 days'), '[]'::jsonb);
end $$;

-- Generate a one-time reset code (valid 24 hours) for any user. Give it to them privately.
create or replace function public.jct_admin_issue_reset_code(p_token text, p_username text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    v_name text;
    v_code text := jct_private.new_code();
begin
    select * into s from jct_private.require_session(p_token, false);
    if not s.is_admin then perform jct_private.fail('Only the site owner can do this.'); end if;
    select username into v_name from public.users where lower(username) = lower(trim(coalesce(p_username, '')));
    if v_name is null then perform jct_private.fail('No account with that username.'); end if;
    update public.users set reset_hash = jct_private.hash_secret(jct_private.norm_code(v_code)), reset_expires = now() + interval '24 hours',
                            reset_failures = 0, reset_locked_until = null
     where username = v_name;
    update public.password_reset_requests set status = 'issued' where username = v_name and status = 'pending';
    return jsonb_build_object('username', v_name, 'code', v_code, 'expires_at', now() + interval '24 hours');
end $$;

create or replace function public.jct_admin_dismiss_request(p_token text, p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    if not s.is_admin then perform jct_private.fail('Only the site owner can do this.'); end if;
    update public.password_reset_requests set status = 'dismissed' where id = p_id;
    return jsonb_build_object('success', true);
end $$;

create or replace function public.jct_guest_login(p_country text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_name text;
begin
    loop
        v_name := 'Guest_' || floor(random() * 10000000)::bigint;
        exit when not exists (select 1 from public.guests where name = v_name);
    end loop;
    insert into public.guests(name, country, active_time) values (v_name, left(coalesce(p_country, 'Unknown'), 80), 0);
    return jsonb_build_object('token', jct_private.new_session(null, v_name), 'username', v_name, 'is_guest', true);
end $$;

create or replace function public.jct_logout(p_token text)
returns void language sql security definer set search_path = public as $$
    delete from public.jct_sessions where token = p_token
$$;

create or replace function public.jct_whoami(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.session_info(p_token);
    if s.username is null then return null; end if;
    return jsonb_build_object('username', s.username, 'is_guest', s.is_guest, 'is_admin', s.is_admin,
                              'display_name', s.display_name);
end $$;

-- Pick up the new functions straight away.
notify pgrst, 'reload schema';

-- END OF PART 2
