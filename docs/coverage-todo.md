# Coverage to-do: Eastern Catholic parishes awaiting an official source

These communities are believed to be in the Archdiocese of Toronto's area, but so far they've only
turned up on aggregator or secondary sites (GCatholic, the 2010 byzcath.org directory, charity
registries). Following the "parish and diocesan sources only" rule, they are **not imported**.
To add one: find its address on the parish's or eparchy's own website, add it to
`supabase/data/eastern-catholic.json` with that `source_url`, and run
`node scripts/build-directory-seed.mjs` (or add it in the admin site).

| Community | Church | Lead found (secondary, unconfirmed) |
|---|---|---|
| Chaldean Catholic Eparchy of Mar Addai | Cathedral of the Good Shepherd, North York | 2 High Meadow Pl. (GCatholic) |
| Chaldean | Mar Mari, Mississauga? | name only |
| Maronite Eparchy of Saint-Maron de Montréal | Our Lady of Lebanon, Toronto | 1515 Queen St W (2010 directory) |
| Maronite | St. Charbel, Mississauga | name only |
| Melkite | Church in Markham (former Slovak Transfiguration cathedral) | 10350 Victoria Square (GCatholic) |
| Syro-Malankara | St. Mary's, North York (meets at St. Norbert) | 100 Regent Rd (GCatholic) |
| Syro-Malabar (Knanaya) | St. Mary's Knanaya Parish, Toronto | eparchy page has no address; knanayaca.org/smt |
| Syro-Malabar | Other GTA missions | eparchy directory is a 2020 PDF; check current site |
| Armenian Catholic, Romanian Greek Catholic, Coptic Catholic | GTA communities, if any | not yet researched |

Also note: the archdiocesan directory itself lists one Romanian Byzantine Mass at an archdiocesan
parish; that will show once times are entered for that parish.
