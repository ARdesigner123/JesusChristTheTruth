-- PART 3 OF 4 (made from schema.sql by split_schema.py; do not edit by hand)
-- Run the parts in order. The last line of this part is: -- END OF PART 3

-- ---------------- ACTIVE TIME / PROFILE ----------------
create or replace function public.jct_sync_time(p_token text, p_seconds int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    u public.users%rowtype;
    v_credit int;
    v_total bigint;
    v_step int;
    v_hp bigint;
    v_xp bigint;
    v_hp_before bigint;
    ms record;
    v_today date := jct_private.sg_today();
    v_streak int;
    v_new_day boolean := false;
begin
    select * into s from jct_private.require_session(p_token);
    perform jct_private.process_resets();

    if s.is_guest then
        select jct_private.credit_seconds(p_seconds, last_time_sync) into v_credit from public.guests where name = s.username;
        update public.guests
           set active_time = coalesce(active_time, 0) + coalesce(v_credit, 0),
               last_time_sync = case when p_seconds > 0 then now() else last_time_sync end
         where name = s.username
        returning active_time into v_total;
        return jsonb_build_object('username', s.username, 'is_guest', true, 'total_time', coalesce(v_total, 0));
    end if;

    select * into u from public.users where id = s.user_id for update;
    v_credit := jct_private.credit_seconds(p_seconds, u.last_time_sync);
    v_total := coalesce(u.active_time, 0) + v_credit;
    v_step := coalesce(u.milestone_step, 0);
    v_hp_before := coalesce(u.holypower, 0);
    v_hp := v_hp_before;
    v_xp := coalesce(u.xp, 0);

    select * into ms from jct_private.milestone(v_step);
    while v_total >= ms.m loop
        v_hp := v_hp + ms.r;
        v_xp := v_xp + ms.x;
        v_step := v_step + 1;
        select * into ms from jct_private.milestone(v_step);
    end loop;

    v_streak := coalesce(u.daily_streak, 0);
    if v_credit > 0 and coalesce(left(u.last_active_date::text, 10), '') <> v_today::text then
        v_new_day := true;
        if left(u.last_active_date::text, 10) = (v_today - 1)::text then
            v_streak := v_streak + 1;
        else
            v_streak := 1;
        end if;
    end if;

    update public.users set
        active_time = v_total,
        active_time_daily = coalesce(active_time_daily, 0) + v_credit,
        active_time_weekly = coalesce(active_time_weekly, 0) + v_credit,
        active_time_monthly = coalesce(active_time_monthly, 0) + v_credit,
        holypower = v_hp,
        xp = v_xp,
        milestone_step = v_step,
        daily_streak = v_streak,
        last_time_sync = case when p_seconds > 0 then now() else last_time_sync end
    where id = u.id;
    if v_new_day then
        -- separate statement: legacy databases may store this column as text
        update public.users set last_active_date = v_today where id = u.id;
    end if;

    if v_credit > 0 then
        perform jct_private.quest_progress(u.username, 'dq_pilgrim', v_credit / 60.0, 'daily');
        perform jct_private.quest_progress(u.username, 'wq_sabbath', v_credit / 60.0, 'weekly');
        perform jct_private.quest_progress(u.username, 'mq_pilgrimage', v_credit / 3600.0, 'monthly');
    end if;
    if v_new_day then
        perform jct_private.quest_progress(u.username, 'wq_steadfast', v_streak, 'weekly', 'max');
        perform jct_private.quest_progress(u.username, 'mq_true_believer', v_streak, 'monthly', 'max');
    end if;
    if v_hp > v_hp_before then
        perform jct_private.quest_progress(u.username, 'wq_consecration', v_hp - v_hp_before, 'weekly');
    end if;
    perform jct_private.check_rank_quests(u.username);

    return jct_private.user_payload(u.username);
end $$;

create or replace function public.jct_user_profile(p_username text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
    v := jct_private.user_payload(p_username);
    if v is null then perform jct_private.fail('User not found'); end if;
    return v - 'today' - 'country' - 'has_recovery' - 'recovery_created_at';
end $$;

create or replace function public.jct_save_avatar(p_token text, p_avatar_url text, p_frame text, p_color text, p_effect text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    if p_avatar_url is null or not (p_avatar_url like 'static/image/%' or p_avatar_url like 'data:image/%') then
        perform jct_private.fail('Invalid avatar image.');
    end if;
    if length(p_avatar_url) > 800000 then
        perform jct_private.fail('That image is too large. Please choose a smaller photo.');
    end if;
    if p_frame !~ '^shape-[a-z]+$' or p_color !~ '^color-[a-z]+$' or p_effect !~ '^effect-[a-z]+$' then
        perform jct_private.fail('Invalid appearance option.');
    end if;
    update public.users set avatar_url = p_avatar_url, avatar_frame = p_frame,
                            avatar_color = p_color, avatar_effect = p_effect
     where id = s.user_id;
    perform jct_private.quest_progress(s.username, 'dq_visage', 1, 'daily');
    perform jct_private.quest_progress(s.username, 'mq_generosity', 1, 'monthly');
    return jsonb_build_object('success', true);
end $$;

create or replace function public.jct_change_username(p_token text, p_new_username text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    v_err text;
    v_old text;
begin
    select * into s from jct_private.require_session(p_token, false);
    v_old := s.username;
    p_new_username := trim(p_new_username);
    if p_new_username = v_old then perform jct_private.fail('This is already your username!'); end if;
    v_err := jct_private.validate_username(p_new_username);
    if v_err is not null then perform jct_private.fail(v_err); end if;
    if exists (select 1 from public.users where lower(username) = lower(p_new_username) and id <> s.user_id) then
        perform jct_private.fail('Username is already taken. Please choose another.');
    end if;

    update public.users set username = p_new_username where id = s.user_id;
    update public.quiz_leaderboards set username = p_new_username where username = v_old;
    update public.user_daily_quests set username = p_new_username where username = v_old;
    update public.user_weekly_quests set username = p_new_username where username = v_old;
    update public.user_monthly_quests set username = p_new_username where username = v_old;
    update public.friends set user1 = p_new_username where user1 = v_old;
    update public.friends set user2 = p_new_username where user2 = v_old;
    update public.friend_requests set sender_username = p_new_username where sender_username = v_old;
    update public.friend_requests set receiver_username = p_new_username where receiver_username = v_old;
    update public.friend_messages set sender = p_new_username where sender = v_old;
    update public.friend_messages set receiver = p_new_username where receiver = v_old;
    update public.chat_sessions set username = p_new_username where username = v_old;
    update public.post_reactions set username = p_new_username where username = v_old;
    update public.password_reset_requests set username = p_new_username where username = v_old;
    if not s.is_admin then
        update public.topics set author_name = p_new_username where author_name = v_old and coalesce(author_type, 'user') <> 'guest';
        update public.responses set author_name = p_new_username where author_name = v_old and coalesce(author_type, 'user') <> 'guest';
        update public.comments set author_name = p_new_username where author_name = v_old and coalesce(author_type, 'user') <> 'guest';
        update public.testimonies set author_name = p_new_username where author_name = v_old and coalesce(author_type, 'user') <> 'guest';
    end if;
    delete from public.presence where name = v_old;

    perform jct_private.quest_progress(p_new_username, 'dq_identity', 1, 'daily');
    return jsonb_build_object('success', true, 'username', p_new_username);
end $$;

-- ---------------- LIVE PRESENCE ----------------
create or replace function public.jct_ping(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.session_info(p_token);
    if s.username is not null then
        insert into public.presence(name, is_guest, last_seen) values (s.username, s.is_guest, now())
        on conflict (name) do update set last_seen = now(), is_guest = excluded.is_guest;
    end if;
    delete from public.presence where last_seen < now() - interval '10 minutes';
    return jsonb_build_object('count',
        greatest(1, (select count(*) from public.presence where last_seen > now() - interval '25 seconds')));
end $$;

create or replace function public.jct_live_users()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_owner text;
begin
    select username into v_owner from public.users where id = jct_private.owner_id();
    return jsonb_build_object(
        'owner', coalesce(v_owner, 'Owner'),
        'users', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'is_guest', is_guest) order by is_guest, name)
                           from public.presence where last_seen > now() - interval '25 seconds'), '[]'::jsonb));
end $$;

create or replace function public.jct_site_stats()
returns jsonb language sql security definer set search_path = public as $$
    select jsonb_build_object(
        'users', (select count(*) from public.users),
        'topics', (select count(*) from public.topics),
        'testimonies', (select count(*) from public.testimonies),
        'live', greatest(1, (select count(*) from public.presence where last_seen > now() - interval '25 seconds')))
$$;

-- ---------------- LEADERBOARD ----------------
create or replace function public.jct_leaderboard(p_category text default 'time', p_period text default 'daily')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    v_col text;
    v_users jsonb;
begin
    perform jct_private.process_resets();
    v_col := case
        when p_category = 'holypower' then 'holypower'
        when p_category = 'quizzes' then 'quizzes_passed'
        when p_category = 'quests' then 'quests_done'
        when p_category = 'streak' then 'daily_streak'
        when p_category = 'xp' then 'xp'
        when p_period = 'daily' then 'active_time_daily'
        when p_period = 'weekly' then 'active_time_weekly'
        when p_period = 'monthly' then 'active_time_monthly'
        else 'active_time' end;

    execute format($q$
        select coalesce(jsonb_agg(jsonb_build_object(
                 'username', username, %L, coalesce(%I, 0), 'xp', coalesce(xp, 0),
                 'avatar_url', coalesce(avatar_url, 'static/image/defaultAvatar.jpg'),
                 'avatar_frame', coalesce(avatar_frame, 'shape-arch'),
                 'avatar_color', coalesce(avatar_color, 'color-gold'),
                 'avatar_effect', coalesce(avatar_effect, 'effect-none'))), '[]'::jsonb)
          from (select * from public.users order by coalesce(%I, 0) desc, username limit 50) t
    $q$, v_col, v_col, v_col) into v_users;

    return jsonb_build_object(
        'users', v_users,
        'sortCol', v_col,
        'totalUsers', (select count(*) from public.users),
        'timers', (select jsonb_build_object('daily_reset', daily_reset, 'weekly_reset', weekly_reset,
                                              'monthly_reset', monthly_reset)
                     from public.server_timers where id = 1));
end $$;

-- ---------------- QUIZ ----------------
create or replace function public.jct_submit_quiz(p_token text, p_status text, p_mode text, p_correct int, p_time int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    u public.users%rowtype;
    v_rec public.quiz_leaderboards%rowtype;
    v_new boolean := false;
    v_hp bigint := 0;
    v_xp bigint := 0;
    v_today date := jct_private.sg_today();
begin
    select * into s from jct_private.require_session(p_token, false);
    if p_mode not in ('daily','easy','medium','hard','difficult','extreme','insane','impossible') then
        perform jct_private.fail('Unknown quiz mode.');
    end if;
    if p_status not in ('pass','fail') then perform jct_private.fail('Invalid quiz status.'); end if;
    p_correct := greatest(0, least(coalesce(p_correct, 0), 20));
    p_time := greatest(0, coalesce(p_time, 0));

    select * into u from public.users where id = s.user_id for update;
    if p_mode = 'daily' and left(u.last_quiz_date::text, 10) = v_today::text then
        perform jct_private.fail('You have already taken today''s Daily Quiz.');
    end if;

    select * into v_rec from public.quiz_leaderboards where username = u.username and mode = p_mode
     order by correct_count desc, time_taken asc limit 1;
    if not found then
        v_new := true;
        insert into public.quiz_leaderboards(username, mode, correct_count, time_taken, status)
        values (u.username, p_mode, p_correct, p_time, p_status);
    elsif p_correct > coalesce(v_rec.correct_count, 0)
       or (p_correct = coalesce(v_rec.correct_count, 0) and p_time < coalesce(v_rec.time_taken, 2147483647)) then
        v_new := true;
        update public.quiz_leaderboards set correct_count = p_correct, time_taken = p_time, status = p_status
         where username = u.username and mode = p_mode;
    end if;

    if p_status = 'pass' then
        select x.hp, x.xp into v_hp, v_xp from (values
            ('daily', 1000, 500), ('easy', 200, 200), ('medium', 300, 500), ('hard', 500, 1000),
            ('difficult', 800, 2500), ('extreme', 1400, 5000), ('insane', 2000, 8000), ('impossible', 4000, 14000)
        ) as x(mode, hp, xp) where x.mode = p_mode;
    end if;

    update public.users set
        quizzes_attempted = coalesce(quizzes_attempted, 0) + 1,
        quizzes_passed = coalesce(quizzes_passed, 0) + case when p_status = 'pass' then 1 else 0 end,
        quizzes_failed = coalesce(quizzes_failed, 0) + case when p_status = 'fail' then 1 else 0 end,
        holypower = coalesce(holypower, 0) + v_hp,
        xp = coalesce(xp, 0) + v_xp
    where id = u.id;
    if p_mode = 'daily' then
        update public.users set last_quiz_date = v_today where id = u.id;
    end if;

    if p_mode = 'daily' then
        perform jct_private.quest_progress(u.username, 'dq_devotion', 1, 'daily');
    end if;
    if p_status = 'pass' then
        perform jct_private.quest_progress(u.username, 'wq_scholar', 1, 'weekly');
        perform jct_private.quest_progress(u.username, 'mq_devotion', 1, 'monthly');
        case p_mode
            when 'easy' then perform jct_private.quest_progress(u.username, 'dq_step', 1, 'daily');
            when 'medium' then perform jct_private.quest_progress(u.username, 'dq_scholar', 1, 'daily');
            when 'hard' then
                perform jct_private.quest_progress(u.username, 'wq_knowledge', 1, 'weekly');
                perform jct_private.quest_progress(u.username, 'mq_theologian', 1, 'monthly');
            when 'difficult' then perform jct_private.quest_progress(u.username, 'wq_trial_fire', 1, 'weekly');
            when 'extreme' then perform jct_private.quest_progress(u.username, 'wq_extreme_faith', 1, 'weekly');
            when 'daily' then perform jct_private.quest_progress(u.username, 'wq_daily_quiz_4', 1, 'weekly');
            else null;
        end case;
        if v_hp > 0 then
            perform jct_private.quest_progress(u.username, 'wq_consecration', v_hp, 'weekly');
        end if;
        perform jct_private.check_rank_quests(u.username);
    end if;

    return jsonb_build_object('success', true, 'isNewRecord', v_new, 'earned_hp', v_hp, 'earned_xp', v_xp);
end $$;

create or replace function public.jct_quiz_leaderboard(p_mode text, p_token text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.session_info(p_token);
    return jsonb_build_object(
        'topRecords', coalesce((
            select jsonb_agg(to_jsonb(t) order by t.correct_count desc, t.time_taken asc)
              from (select * from (
                        select distinct on (username) username, mode, correct_count, time_taken, status
                          from public.quiz_leaderboards where mode = p_mode
                         order by username, correct_count desc, time_taken asc) d
                     order by correct_count desc, time_taken asc limit 50) t), '[]'::jsonb),
        'userRecord', (select to_jsonb(r) from (
                          select username, mode, correct_count, time_taken, status from public.quiz_leaderboards
                           where mode = p_mode and username = s.username
                           order by correct_count desc, time_taken asc limit 1) r));
end $$;

-- ---------------- QUESTS ----------------
create or replace function public.jct_get_quests(p_token text, p_period text default 'daily')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    q record;
begin
    select * into s from jct_private.require_session(p_token, false);
    if p_period not in ('daily','weekly','monthly') then perform jct_private.fail('Unknown quest period.'); end if;
    -- keep friend-count quest in sync
    perform jct_private.quest_progress(s.username, 'mq_guide', jct_private.friend_count(s.username), 'monthly', 'max');
    select * into q from jct_private.ensure_quests(s.username, p_period);
    return jsonb_build_object('assigned_quests', q.assigned, 'progress', q.progress,
                              'last_assigned_date', q.assigned_date,
                              'reset_at', jct_private.next_reset(p_period));
end $$;

-- ---------------- FRIENDS ----------------
create or replace function public.jct_search_users(p_token text, p_query text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    return coalesce((
        select jsonb_agg(jsonb_build_object(
                 'username', u.username,
                 'avatar_url', coalesce(u.avatar_url, 'static/image/defaultAvatar.jpg'),
                 'avatar_frame', coalesce(u.avatar_frame, 'shape-arch'),
                 'avatar_color', coalesce(u.avatar_color, 'color-gold'),
                 'avatar_effect', coalesce(u.avatar_effect, 'effect-none'),
                 'xp', coalesce(u.xp, 0),
                 'is_friend', jct_private.are_friends(s.username, u.username)))
          from (select * from public.users
                 where username <> s.username
                   and (coalesce(p_query, '') = '' or username ilike replace(replace(p_query, '%', ''), '_', '\_') || '%')
                 order by username limit 20) u), '[]'::jsonb);
end $$;

create or replace function public.jct_send_friend_request(p_token text, p_receiver text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    if p_receiver = s.username then perform jct_private.fail('You cannot add yourself.'); end if;
    if not exists (select 1 from public.users where username = p_receiver) then
        perform jct_private.fail('User not found.');
    end if;
    if jct_private.are_friends(s.username, p_receiver) then
        perform jct_private.fail('You are already friends.');
    end if;
    if exists (select 1 from public.friend_requests
                where (sender_username = s.username and receiver_username = p_receiver)
                   or (sender_username = p_receiver and receiver_username = s.username)) then
        perform jct_private.fail('Request already exists.');
    end if;
    insert into public.friend_requests(sender_username, receiver_username, status)
    values (s.username, p_receiver, 'pending');
    perform jct_private.quest_progress(s.username, 'dq_fellowship', 1, 'daily');
    return jsonb_build_object('message', 'Request sent!');
end $$;

create or replace function public.jct_friend_requests(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    return coalesce((
        select jsonb_agg(jsonb_build_object(
                 'sender_username', r.sender_username,
                 'avatar_url', coalesce(u.avatar_url, 'static/image/defaultAvatar.jpg'),
                 'avatar_frame', coalesce(u.avatar_frame, 'shape-arch'),
                 'avatar_color', coalesce(u.avatar_color, 'color-gold'),
                 'avatar_effect', coalesce(u.avatar_effect, 'effect-none')))
          from public.friend_requests r
          left join public.users u on u.username = r.sender_username
         where r.receiver_username = s.username and r.status = 'pending'), '[]'::jsonb);
end $$;

create or replace function public.jct_respond_friend_request(p_token text, p_sender text, p_action text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    if not exists (select 1 from public.friend_requests
                    where sender_username = p_sender and receiver_username = s.username and status = 'pending') then
        perform jct_private.fail('Friend request not found.');
    end if;
    if p_action = 'accept' then
        update public.friend_requests set status = 'accepted'
         where sender_username = p_sender and receiver_username = s.username;
        if not jct_private.are_friends(p_sender, s.username) then
            insert into public.friends(user1, user2) values (p_sender, s.username);
        end if;
        perform jct_private.quest_progress(p_sender, 'wq_social', 1, 'weekly');
        perform jct_private.quest_progress(s.username, 'wq_social', 1, 'weekly');
        perform jct_private.quest_progress(p_sender, 'mq_guide', jct_private.friend_count(p_sender), 'monthly', 'max');
        perform jct_private.quest_progress(s.username, 'mq_guide', jct_private.friend_count(s.username), 'monthly', 'max');
    else
        delete from public.friend_requests where sender_username = p_sender and receiver_username = s.username;
    end if;
    return jsonb_build_object('success', true);
end $$;

create or replace function public.jct_friends(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    return coalesce((
        select jsonb_agg(jsonb_build_object(
                 'username', f.name,
                 'avatar_url', coalesce(u.avatar_url, 'static/image/defaultAvatar.jpg'),
                 'avatar_frame', coalesce(u.avatar_frame, 'shape-arch'),
                 'avatar_color', coalesce(u.avatar_color, 'color-gold'),
                 'avatar_effect', coalesce(u.avatar_effect, 'effect-none'),
                 'xp', coalesce(u.xp, 0),
                 'online', exists (select 1 from public.presence p where p.name = f.name and p.last_seen > now() - interval '25 seconds'),
                 'unread', (select count(*) from public.friend_messages m
                             where m.sender = f.name and m.receiver = s.username and m.read_status = 'sent'))
               order by f.name)
          from (select distinct case when user1 = s.username then user2 else user1 end as name
                  from public.friends where user1 = s.username or user2 = s.username) f
          left join public.users u on u.username = f.name), '[]'::jsonb);
end $$;

create or replace function public.jct_remove_friend(p_token text, p_friend text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    delete from public.friends where (user1 = s.username and user2 = p_friend) or (user1 = p_friend and user2 = s.username);
    delete from public.friend_requests
     where (sender_username = s.username and receiver_username = p_friend)
        or (sender_username = p_friend and receiver_username = s.username);
    return jsonb_build_object('success', true);
end $$;

-- ---------------- FRIEND CHAT ----------------
create or replace function public.jct_send_message(p_token text, p_receiver text, p_message text default null, p_file_url text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    if not jct_private.are_friends(s.username, p_receiver) then
        perform jct_private.fail('You can only message your friends.');
    end if;
    p_message := nullif(trim(coalesce(p_message, '')), '');
    if p_message is null and p_file_url is null then perform jct_private.fail('Message is empty.'); end if;
    if length(p_message) > 2000 then perform jct_private.fail('Message is too long (2000 characters max).'); end if;
    if p_file_url is not null and (p_file_url not like 'data:image/%' or length(p_file_url) > 1500000) then
        perform jct_private.fail('Invalid or too large image.');
    end if;
    insert into public.friend_messages(sender, receiver, message, file_url, read_status)
    values (s.username, p_receiver, p_message, p_file_url, 'sent');
    perform jct_private.quest_progress(s.username, 'dq_chat_friend', 1, 'daily');
    perform jct_private.quest_progress(s.username, 'wq_messenger', 1, 'weekly');
    return jsonb_build_object('success', true);
end $$;

create or replace function public.jct_chat_history(p_token text, p_friend text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    update public.friend_messages set read_status = 'read'
     where sender = p_friend and receiver = s.username and read_status = 'sent';
    return jsonb_build_object(
        'online', exists (select 1 from public.presence where name = p_friend and last_seen > now() - interval '25 seconds'),
        'messages', coalesce((
            select jsonb_agg(to_jsonb(m) order by m.created_at, m.id)
              from (select id, sender, receiver, message, file_url, read_status, created_at
                      from public.friend_messages
                     where (sender = s.username and receiver = p_friend) or (sender = p_friend and receiver = s.username)
                     order by created_at desc, id desc limit 200) m), '[]'::jsonb));
end $$;

create or replace function public.jct_user_online(p_username text)
returns boolean language sql security definer set search_path = public as $$
    select exists (select 1 from public.presence where name = p_username and last_seen > now() - interval '25 seconds')
$$;

-- Pick up the new functions straight away.
notify pgrst, 'reload schema';

-- END OF PART 3
