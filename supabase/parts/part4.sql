-- PART 4 OF 4 (made from schema.sql by split_schema.py; do not edit by hand)
-- Run the parts in order. The last line of this part is: -- END OF PART 4

-- ---------------- FORUM (topics / responses / comments / testimonies) ----------------
create or replace function public.jct_forum(p_token text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.session_info(p_token);
    return jsonb_build_object(
        'me', case when s.username is null then null else
                   jsonb_build_object('name', s.display_name, 'username', s.username,
                                      'is_admin', s.is_admin, 'is_guest', s.is_guest) end,
        'topics', coalesce((
            select jsonb_agg(to_jsonb(tp) || jsonb_build_object('responses', coalesce((
                       select jsonb_agg(to_jsonb(r) || jsonb_build_object('comments', coalesce((
                                  select jsonb_agg(to_jsonb(c) order by c.created_at)
                                    from public.comments c where c.response_id::text = r.id::text), '[]'::jsonb))
                              order by r.created_at)
                         from public.responses r where r.topic_id::text = tp.id::text), '[]'::jsonb))
                   order by tp.created_at desc)
              from public.topics tp), '[]'::jsonb),
        'testimonies', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from public.testimonies t), '[]'::jsonb),
        'my_reactions', coalesce((select jsonb_agg(jsonb_build_object('post_table', post_table, 'post_id', post_id, 'kind', kind))
                                    from public.post_reactions where username = s.username), '[]'::jsonb));
end $$;

create or replace function public.jct_add_post(p_token text, p_table text, p_content text, p_parent_id text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    v_type text;
begin
    select * into s from jct_private.require_session(p_token);
    p_content := trim(coalesce(p_content, ''));
    if p_content = '' or p_content = '<br>' then perform jct_private.fail('Content cannot be empty.'); end if;
    if length(p_content) > 20000 then perform jct_private.fail('That post is too long.'); end if;
    v_type := case when s.is_admin then 'admin' when s.is_guest then 'guest' else 'user' end;

    if p_table = 'topics' then
        insert into public.topics(title, author_name, author_type) values (p_content, s.display_name, v_type);
        if not s.is_guest then perform jct_private.quest_progress(s.username, 'dq_add_topic', 1, 'daily'); end if;
    elsif p_table = 'testimonies' then
        insert into public.testimonies(content, author_name, author_type) values (p_content, s.display_name, v_type);
        if not s.is_guest then perform jct_private.quest_progress(s.username, 'dq_add_testimony', 1, 'daily'); end if;
    elsif p_table = 'responses' then
        if not exists (select 1 from public.topics where id::text = p_parent_id) then perform jct_private.fail('Topic not found.'); end if;
        execute 'insert into public.responses(topic_id, content, author_name, author_type)
                 select id, $1, $2, $3 from public.topics where id::text = $4'
            using p_content, s.display_name, v_type, p_parent_id;
    elsif p_table = 'comments' then
        if not exists (select 1 from public.responses where id::text = p_parent_id) then perform jct_private.fail('Response not found.'); end if;
        execute 'insert into public.comments(response_id, content, author_name, author_type)
                 select id, $1, $2, $3 from public.responses where id::text = $4'
            using p_content, s.display_name, v_type, p_parent_id;
    else
        perform jct_private.fail('Unknown post type.');
    end if;
    return jsonb_build_object('success', true);
end $$;

create or replace function public.jct_edit_post(p_token text, p_table text, p_id text, p_content text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    v_author text;
begin
    select * into s from jct_private.require_session(p_token);
    if p_table not in ('topics','responses','comments','testimonies') then perform jct_private.fail('Unknown post type.'); end if;
    p_content := trim(coalesce(p_content, ''));
    if p_content = '' or p_content = '<br>' then perform jct_private.fail('Content cannot be empty.'); end if;
    if length(p_content) > 20000 then perform jct_private.fail('That post is too long.'); end if;
    execute format('select author_name from public.%I where id::text = $1', p_table) into v_author using p_id;
    if v_author is null or v_author <> s.display_name then
        perform jct_private.fail('You can only edit your own posts.');
    end if;
    execute format('update public.%I set %I = $1 where id::text = $2', p_table,
                   case when p_table = 'topics' then 'title' else 'content' end)
        using p_content, p_id;
    return jsonb_build_object('success', true);
end $$;

create or replace function public.jct_delete_post(p_token text, p_table text, p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    v_author text;
begin
    select * into s from jct_private.require_session(p_token);
    if p_table not in ('topics','responses','comments','testimonies') then perform jct_private.fail('Unknown post type.'); end if;
    execute format('select author_name from public.%I where id::text = $1', p_table) into v_author using p_id;
    if v_author is null then perform jct_private.fail('Post not found.'); end if;
    if v_author <> s.display_name and not s.is_admin then
        perform jct_private.fail('You can only delete your own posts.');
    end if;
    if p_table = 'topics' then
        delete from public.comments where response_id::text in (select id::text from public.responses where topic_id::text = p_id);
        delete from public.responses where topic_id::text = p_id;
    elsif p_table = 'responses' then
        delete from public.comments where response_id::text = p_id;
    end if;
    execute format('delete from public.%I where id::text = $1', p_table) using p_id;
    delete from public.post_reactions where post_table = p_table and post_id = p_id;
    return jsonb_build_object('success', true);
end $$;

create or replace function public.jct_react(p_token text, p_table text, p_id text, p_kind text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    v_col text;
    v_delta int;
    v_count int;
begin
    select * into s from jct_private.require_session(p_token);
    if p_table not in ('topics','responses','comments','testimonies') then perform jct_private.fail('Unknown post type.'); end if;
    v_col := case p_kind when 'like' then 'likes_count' when 'favorite' then 'favorites_count' end;
    if v_col is null then perform jct_private.fail('Unknown reaction.'); end if;

    delete from public.post_reactions where username = s.username and post_table = p_table and post_id = p_id and kind = p_kind;
    if found then
        v_delta := -1;
    else
        insert into public.post_reactions(username, post_table, post_id, kind) values (s.username, p_table, p_id, p_kind);
        v_delta := 1;
    end if;
    execute format('update public.%I set %I = greatest(coalesce(%I, 0) + $1, 0) where id::text = $2 returning %I',
                   p_table, v_col, v_col, v_col)
        into v_count using v_delta, p_id;
    if v_count is null then perform jct_private.fail('Post not found.'); end if;
    if v_delta > 0 and not s.is_guest then
        perform jct_private.quest_progress(s.username, 'dq_like_post', 1, 'daily');
    end if;
    return jsonb_build_object('active', v_delta > 0, 'count', v_count);
end $$;

-- ---------------- GUIDEBOT CHAT SESSIONS ----------------
create or replace function public.jct_bot_sessions(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token);
    return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'is_favorite', coalesce(is_favorite, false),
                                                         'created_at', created_at)
                                      order by coalesce(is_favorite, false) desc, created_at desc)
                       from public.chat_sessions where username = s.username), '[]'::jsonb);
end $$;

create or replace function public.jct_bot_create_session(p_token text, p_title text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    v_row public.chat_sessions%rowtype;
begin
    select * into s from jct_private.require_session(p_token);
    insert into public.chat_sessions(username, title) values (s.username, left(coalesce(nullif(trim(p_title), ''), 'New Conversation'), 80))
    returning * into v_row;
    if not s.is_guest then perform jct_private.quest_progress(s.username, 'dq_guidebot', 1, 'daily'); end if;
    return jsonb_build_object('id', v_row.id, 'title', v_row.title, 'is_favorite', false);
end $$;

create or replace function public.jct_bot_update_session(p_token text, p_id text, p_title text default null, p_is_favorite boolean default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token);
    update public.chat_sessions
       set title = coalesce(left(nullif(trim(p_title), ''), 80), title),
           is_favorite = coalesce(p_is_favorite, is_favorite)
     where id::text = p_id and username = s.username;
    return jsonb_build_object('success', true);
end $$;

create or replace function public.jct_bot_delete_session(p_token text, p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token);
    if exists (select 1 from public.chat_sessions where id::text = p_id and username = s.username) then
        delete from public.chat_messages where session_id::text = p_id;
        delete from public.chat_sessions where id::text = p_id;
    end if;
    return jsonb_build_object('success', true);
end $$;

create or replace function public.jct_bot_messages(p_token text, p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token);
    if not exists (select 1 from public.chat_sessions where id::text = p_id and username = s.username) then
        perform jct_private.fail('Conversation not found.');
    end if;
    return coalesce((select jsonb_agg(jsonb_build_object('sender', sender, 'content', content, 'created_at', created_at)
                                      order by created_at, id)
                       from public.chat_messages where session_id::text = p_id), '[]'::jsonb);
end $$;

create or replace function public.jct_bot_add_message(p_token text, p_id text, p_sender text, p_content text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token);
    if p_sender not in ('user','bot') then perform jct_private.fail('Invalid sender.'); end if;
    if not exists (select 1 from public.chat_sessions where id::text = p_id and username = s.username) then
        perform jct_private.fail('Conversation not found.');
    end if;
    execute 'insert into public.chat_messages(session_id, sender, content) select id, $1, $2 from public.chat_sessions where id::text = $3'
        using p_sender, left(coalesce(p_content, ''), 20000), p_id;
    return jsonb_build_object('success', true);
end $$;

-- ---------------- GOOD SHEPHERD GAME (home page) ----------------
-- Progress is merged so it can only grow: blessings keep their first date,
-- scrolls are combined, counters keep the highest value. This means
-- playing on a phone and a computer never loses anything.
alter table public.users add column if not exists shepherd jsonb default '{}'::jsonb;

create or replace function jct_private.shepherd_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
    v_ach jsonb := '{}'::jsonb;
    v_scrolls jsonb;
    k text;
    v jsonb;
begin
    if p is null or jsonb_typeof(p) <> 'object' then p := '{}'::jsonb; end if;
    if jsonb_typeof(p->'ach') = 'object' then
        for k, v in select * from jsonb_each(p->'ach') loop
            if k in ('found','wolf','walk','waters','dove','fire','night','bless','scrolls')
               and jsonb_typeof(v) = 'number' and (v)::text ~ '^[0-9]{1,15}$' then
                v_ach := v_ach || jsonb_build_object(k, (v)::text::bigint);
            end if;
        end loop;
    end if;
    select coalesce(jsonb_agg(distinct (e)::text::int order by (e)::text::int), '[]'::jsonb) into v_scrolls
    from jsonb_array_elements(case when jsonb_typeof(p->'scrolls') = 'array' then p->'scrolls' else '[]'::jsonb end) e
    where jsonb_typeof(e) = 'number' and (e)::text ~ '^[0-9]{1,2}$' and (e)::text::int between 0 and 11;
    return jsonb_build_object(
        'ach', v_ach,
        'scrolls', v_scrolls,
        'found',  least(greatest(case when jsonb_typeof(p->'found')  = 'number' and (p->>'found')  ~ '^[0-9]{1,9}$' then (p->>'found')::int  else 0 end, 0), 1000000),
        'wolves', least(greatest(case when jsonb_typeof(p->'wolves') = 'number' and (p->>'wolves') ~ '^[0-9]{1,9}$' then (p->>'wolves')::int else 0 end, 0), 1000000),
        'walks',  least(greatest(case when jsonb_typeof(p->'walks')  = 'number' and (p->>'walks')  ~ '^[0-9]{1,9}$' then (p->>'walks')::int  else 0 end, 0), 1000000));
end $$;

create or replace function jct_private.shepherd_merge(a jsonb, b jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
    x jsonb := jct_private.shepherd_clean(a);
    y jsonb := jct_private.shepherd_clean(b);
    v_ach jsonb := x->'ach';
    k text;
    v jsonb;
begin
    for k, v in select * from jsonb_each(y->'ach') loop
        if not (v_ach ? k) or (v)::text::bigint < (v_ach->>k)::bigint then
            v_ach := v_ach || jsonb_build_object(k, v);
        end if;
    end loop;
    return jsonb_build_object(
        'ach', v_ach,
        'scrolls', (select coalesce(jsonb_agg(distinct n order by n), '[]'::jsonb)
                    from (select (e)::text::int n from jsonb_array_elements((x->'scrolls') || (y->'scrolls')) e) t),
        'found',  greatest((x->>'found')::int,  (y->>'found')::int),
        'wolves', greatest((x->>'wolves')::int, (y->>'wolves')::int),
        'walks',  greatest((x->>'walks')::int,  (y->>'walks')::int));
end $$;

create or replace function public.jct_shepherd_get(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
    select * into s from jct_private.require_session(p_token, false);
    return jct_private.shepherd_clean((select shepherd from public.users where username = s.username));
end $$;

-- Send the progress this device has; get back the combined progress.
create or replace function public.jct_shepherd_save(p_token text, p_progress jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
    s record;
    v jsonb;
begin
    select * into s from jct_private.require_session(p_token, false);
    if length(coalesce(p_progress::text, '')) > 4000 then perform jct_private.fail('Progress data is too large.'); end if;
    update public.users
       set shepherd = jct_private.shepherd_merge(shepherd, p_progress)
     where username = s.username
    returning shepherd into v;
    return v;
end $$;

-- ---------------------------------------------------------------------
-- PERMISSIONS: only the public jct_* functions are callable by the API.
-- ---------------------------------------------------------------------
do $$
declare f record;
begin
    -- private helpers: nobody but the owner
    for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'jct_private' loop
        execute format('revoke all on function %s from public', f.sig);
    end loop;
    -- public API
    for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname like 'jct\_%' loop
        execute format('revoke all on function %s from public', f.sig);
        if exists (select 1 from pg_roles where rolname = 'anon') then
            execute format('grant execute on function %s to anon', f.sig);
        end if;
        if exists (select 1 from pg_roles where rolname = 'authenticated') then
            execute format('grant execute on function %s to authenticated', f.sig);
        end if;
    end loop;
end $$;

-- Tell PostgREST (Supabase API) to pick up the new functions immediately.
notify pgrst, 'reload schema';

-- END OF PART 4
