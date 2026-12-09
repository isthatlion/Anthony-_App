-- Events: what they cost, where to RSVP, and further details.

create type public.event_cost as enum ('free', 'donation', 'price');

alter table public.parish_event
  -- free = "Free of charge"; donation = "Donate what you are able"; price = cost_note says how much.
  add column cost      public.event_cost,
  add column cost_note text check (char_length(cost_note) <= 200),
  -- A web address (a form, a sign-up page) or an email address.
  add column rsvp_url  text check (rsvp_url ~* '^https?://\S+$' or rsvp_url ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column rsvp_by   date,
  add column details   text check (char_length(details) <= 4000),
  add constraint event_price_has_amount check (cost is distinct from 'price' or coalesce(trim(cost_note), '') <> ''),
  add constraint event_rsvp_by_needs_rsvp check (rsvp_by is null or rsvp_url is not null);

comment on column public.parish_event.cost_note is
  'How much ("$10, children free"), or a note for free/donation events ("Proceeds to the food bank").';
comment on column public.parish_event.details is
  'Further information: what to bring, parking, accessibility, schedule for the day.';
