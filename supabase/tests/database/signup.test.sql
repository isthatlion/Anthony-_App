-- pgTAP: self-sign-up, the review queue, requests for more parishes, change requests.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(46);

insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000d0003', 'su-test', 'Signup Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location, website, is_active) values
  ('00000000-0000-0000-0000-0000000f2001', '00000000-0000-0000-0000-0000000d0003', 'su-st-anne', 'St. Anne',   '1 A St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)', 'https://stanne.ca', true),
  ('00000000-0000-0000-0000-0000000f2002', '00000000-0000-0000-0000-0000000d0003', 'su-st-luke', 'St. Luke',   '2 B St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)', null, true),
  ('00000000-0000-0000-0000-0000000f2003', '00000000-0000-0000-0000-0000000d0003', 'su-closed',  'St. Closed', '3 C St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)', null, false);

insert into auth.users (id, email, aud, role) values ('00000000-0000-0000-0000-00000000cc01', 'admin@su.test', 'authenticated', 'authenticated');
insert into account (id, user_id, email, role, status) values
  ('00000000-0000-0000-0000-0000000cc001', '00000000-0000-0000-0000-00000000cc01', 'admin@su.test', 'admin', 'active');
-- Someone already invited (no sign-in yet).
insert into account (email, role, status) values ('invited@stanne.ca', 'parish_manager', 'invited');

-- Whatever is already waiting in this database (the counts below are relative to it).
create temp table base as
  select ((select count(*) from access_request where status = 'pending') + (select count(*) from parish_change_request where status = 'pending'))::int as n;
grant select on base to authenticated;

create function pg_temp.as_user(p_user text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;
create function pg_temp.signup(p_id text, p_email text, p_form jsonb) returns void language sql as $$
  insert into auth.users (id, email, aud, role, raw_user_meta_data)
  values (p_id::uuid, p_email, 'authenticated', 'authenticated', jsonb_build_object('anthony_signup', p_form));
$$;
create function pg_temp.acct(p_email text) returns account language sql as $$ select * from account where email = p_email $$;
create function pg_temp.req(p_email text) returns access_request language sql as $$
  select r.* from access_request r join account a on a.id = r.account_id where a.email = p_email order by r.status in ('pending', 'needs_info', 'pending_email_verification') desc, r.created_at desc limit 1 $$;

-- 1. Sign-up waits for email confirmation ------------------------------------------------------
select pg_temp.signup('00000000-0000-0000-0000-00000000cc02', 'office@stanne.ca', jsonb_build_object(
  'full_name', '  Maria Office  ', 'phone', '416-555-0100', 'parish_role', 'parish_secretary', 'role', 'admin',
  'parish_ids', jsonb_build_array('00000000-0000-0000-0000-0000000f2001', '00000000-0000-0000-0000-0000000f2003'),
  'message', 'I run the parish office.'));
select is((pg_temp.acct('office@stanne.ca')).status::text, 'pending_email_verification', 'sign-up starts unconfirmed');
select is((pg_temp.acct('office@stanne.ca')).role::text, 'parish_manager', 'a sign-up can never make itself an admin');
select is((pg_temp.acct('office@stanne.ca')).full_name, 'Maria Office', 'name is trimmed');
select is((pg_temp.req('office@stanne.ca')).status, 'pending_email_verification', 'request not in the queue before confirmation');
select is((pg_temp.req('office@stanne.ca')).parish_ids, array['00000000-0000-0000-0000-0000000f2001']::uuid[], 'hidden or unknown parishes are dropped');

select pg_temp.as_user('00000000-0000-0000-0000-00000000cc01', 'aal2');
set local role authenticated;
select is(admin_waiting_count() - (select n from base), 0, 'queue is empty until the email is confirmed');
reset role;

update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-00000000cc02';
select is((pg_temp.acct('office@stanne.ca')).status::text, 'pending_review', 'confirmed: waiting for review');
select is((pg_temp.req('office@stanne.ca')).status, 'pending', 'confirmed: request reaches the queue');

-- 2. Sign-ups that don't create accounts ----------------------------------------------------------
insert into auth.users (id, email, aud, role) values ('00000000-0000-0000-0000-00000000cc03', 'plain@example.org', 'authenticated', 'authenticated');
select is((select count(*)::int from account where email = 'plain@example.org'), 0, 'ordinary sign-up (no form) creates no account');
select pg_temp.signup('00000000-0000-0000-0000-00000000cc04', 'invited@stanne.ca', jsonb_build_object('parish_ids', jsonb_build_array('00000000-0000-0000-0000-0000000f2001')));
select is((select count(*)::int from account where email = 'invited@stanne.ca'), 1, 'duplicate email: no second account');
select is((select status::text from account where email = 'invited@stanne.ca'), 'invited', 'duplicate email: existing account untouched');
select pg_temp.signup('00000000-0000-0000-0000-00000000cc05', 'nothing@example.org', jsonb_build_object('parish_ids', '[]'::jsonb));
select is((select count(*)::int from account where email = 'nothing@example.org'), 0, 'a request for nothing is ignored');

-- A "not listed" parish, confirmed at once (when confirmation is off).
insert into auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000cc06', 'new@mission.ca', 'authenticated', 'authenticated', now(),
   jsonb_build_object('anthony_signup', jsonb_build_object('full_name', 'Fr. New', 'parish_ids', '[]'::jsonb,
     'new_parish', jsonb_build_object('name', 'St. Mission', 'city', 'Far Town', 'evil', 'x')), 'message', 'New mission'));
select is((pg_temp.req('new@mission.ca')).new_parish, '{"name": "St. Mission", "city": "Far Town"}'::jsonb, 'unlisted parish kept, unknown fields dropped');
select is((pg_temp.req('new@mission.ca')).status, 'pending', 'already confirmed: straight to the queue');

-- 3. Waiting applicants can't edit, and see only their own request ----------------------------------
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000cc02');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f2001'), false, 'pending applicant cannot edit');
select is((select count(*)::int from access_request), 1, 'applicant sees only their own request');
select throws_ok($$select admin_decide_request((select id from access_request limit 1), 'approve', array['00000000-0000-0000-0000-0000000f2001'::uuid])$$,
  '42501', null, 'applicant cannot approve themselves');
select is(admin_waiting_count(), 0, 'non-admins get no queue count');

-- 4. Admin asks for more information; the applicant answers -----------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000cc01', 'aal2');
select is(admin_waiting_count() - (select n from base), 2, 'admin sees two requests waiting');
select throws_ok(format($$select admin_decide_request(%L, 'needs_info')$$, (pg_temp.req('office@stanne.ca')).id), '22023', null, 'a question is required');
select lives_ok(format($$select admin_decide_request(%L, 'needs_info', null, 'Can you send a parish email address?')$$, (pg_temp.req('office@stanne.ca')).id), 'admin asks for more info');
select pg_temp.as_user('00000000-0000-0000-0000-00000000cc02');
select lives_ok(format($$select answer_request(%L, 'Yes: office@stanne.ca is on the website.')$$, (pg_temp.req('office@stanne.ca')).id), 'applicant answers');
select is((pg_temp.req('office@stanne.ca')).status, 'pending', 'answered: back in the queue');

-- 5. Approve fewer parishes than asked -----------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000cc01', 'aal2');
select lives_ok(format($$select admin_decide_request(%L, 'approve', array['00000000-0000-0000-0000-0000000f2001'::uuid])$$, (pg_temp.req('office@stanne.ca')).id), 'admin approves');
select is((pg_temp.acct('office@stanne.ca')).status::text, 'active', 'approved: account active');
select throws_ok(format($$select admin_decide_request(%L, 'reject', null, 'x')$$, (pg_temp.req('office@stanne.ca')).id), '22023', null, 'a decided request cannot be decided again');
select pg_temp.as_user('00000000-0000-0000-0000-00000000cc02');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f2001'), true, 'approved parish is editable');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f2002'), false, 'other parishes are not');

-- 6. An active manager asks for another parish ----------------------------------------------------------
select lives_ok($$select request_parishes(array['00000000-0000-0000-0000-0000000f2002'::uuid], null, 'We also run St. Luke')$$, 'manager asks for another parish');
select is((pg_temp.req('office@stanne.ca')).kind, 'more_parishes', 'recorded as a request for more parishes');
select throws_ok($$select request_parishes(array['00000000-0000-0000-0000-0000000f2002'::uuid])$$, '22023', null, 'only one open request at a time');
select pg_temp.as_user('00000000-0000-0000-0000-00000000cc01', 'aal2');
select lives_ok(format($$select admin_decide_request(%L, 'reject', null, 'St. Luke has its own office.')$$, (pg_temp.req('office@stanne.ca')).id), 'admin rejects the extra parish');
select is((pg_temp.acct('office@stanne.ca')).status::text, 'active', 'rejecting an extra parish keeps the manager active');

-- 7. Reject a first application; re-apply only after an admin allows it ------------------------------
select throws_ok(format($$select admin_decide_request(%L, 'reject')$$, (pg_temp.req('new@mission.ca')).id), '22023', null, 'rejecting needs a reason');
select lives_ok(format($$select admin_decide_request(%L, 'reject', null, 'We couldn''t confirm this mission.')$$, (pg_temp.req('new@mission.ca')).id), 'admin rejects');
select is((pg_temp.acct('new@mission.ca')).status::text, 'rejected', 'first application rejected: account rejected');
select pg_temp.as_user('00000000-0000-0000-0000-00000000cc06');
select throws_ok($$select request_parishes(array['00000000-0000-0000-0000-0000000f2001'::uuid])$$, '42501', null, 'rejected person cannot simply apply again');
select pg_temp.as_user('00000000-0000-0000-0000-00000000cc01', 'aal2');
select lives_ok($$select admin_allow_reapply((select id from account where email = 'new@mission.ca'))$$, 'admin allows a new application');
select pg_temp.as_user('00000000-0000-0000-0000-00000000cc06');
select lives_ok($$select request_parishes(array['00000000-0000-0000-0000-0000000f2001'::uuid], null, 'Now at St. Anne')$$, 're-application accepted');
select is((pg_temp.acct('new@mission.ca')).status::text, 'pending_review', 're-application goes back to review');

-- 8. Change requests ------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000cc02');
select throws_ok($$select request_parish_change('00000000-0000-0000-0000-0000000f2002', '{"name":"Hijack"}')$$, '42501', null, 'cannot ask to change another parish');
select throws_ok($$select request_parish_change('00000000-0000-0000-0000-0000000f2001', '{"lat":43.7}')$$, '22023', null, 'a map location needs both coordinates');
select lives_ok($$select request_parish_change('00000000-0000-0000-0000-0000000f2001', '{"name":"St. Anne''s Parish","is_active":false}', 'Our full name')$$, 'manager asks for a name change');
select is((select changes from parish_change_request where parish_id = '00000000-0000-0000-0000-0000000f2001'), '{"name": "St. Anne''s Parish"}'::jsonb,
  'only allowed fields are kept');
select pg_temp.as_user('00000000-0000-0000-0000-00000000cc01', 'aal2');
select lives_ok($$select admin_decide_change((select id from parish_change_request where parish_id = '00000000-0000-0000-0000-0000000f2001'), true)$$, 'admin approves the change');
select is((select name from parish where id = '00000000-0000-0000-0000-0000000f2001'), 'St. Anne''s Parish', 'approved change is applied');

select * from finish();
rollback;
