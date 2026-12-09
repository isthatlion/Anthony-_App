-- A third kind of account: organizers of Catholic groups that aren't run by a parish (a young
-- adults group that meets in a café, a book club). Added on its own because a new enum value
-- can't be used in the same transaction that adds it; the rules are in the next migration.
alter type public.account_role add value if not exists 'organizer';
