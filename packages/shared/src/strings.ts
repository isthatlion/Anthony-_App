/**
 * Every user-facing string in the Anthony app, in one place (English).
 *
 * Voice: warm and lightly personal, never jokey about sacred things. "Anthony" speaks in
 * the first person only for searching and saving ("Anthony is looking…"); everything
 * else is plain and kind.
 *
 * For French later: copy this object to `fr`, translate the values, and pick the table
 * by device locale. Functions are used wherever a sentence needs a number or a name, so
 * each language can order words its own way and handle plurals.
 */
import type { ServiceType } from './types';

/** `1 Mass`, `3 Masses`: pick the form by count. */
export interface Plural {
  one: string;
  other: string;
}

export function plural(n: number, p: Plural): string {
  return n === 1 ? p.one : p.other;
}

export const en = {
  app: {
    name: 'Anthony',
    subtitle: 'Mass & Confession Times',
    tagline: 'Your next confession, found.',
    namesake:
      'Anthony is named for St. Anthony of Padua, patron saint of finding lost things. It helps you find Mass, confession and adoration nearby.',
  },

  // ---------------------------------------------------------------------------------
  // Services, days, dates
  // ---------------------------------------------------------------------------------
  service: {
    /** Titles and labels: "Mass", "Confession"… */
    label: { MASS: 'Mass', CONFESSION: 'Confession', ADORATION: 'Adoration', ROSARY: 'Rosary', OTHER: 'Other' } as Record<ServiceType, string>,
    latinMass: 'Traditional Latin Mass',
    divineLiturgy: 'Divine Liturgy',
    holyQurbana: 'Holy Qurbana',
    /** Counted nouns inside sentences: "Found 3 confessions near you." */
    counted: {
      MASS: { one: 'Mass', other: 'Masses' },
      CONFESSION: { one: 'confession', other: 'confessions' },
      ADORATION: { one: 'adoration time', other: 'adoration times' },
      ROSARY: { one: 'Rosary', other: 'Rosaries' },
      OTHER: { one: 'service', other: 'services' },
    } as Record<ServiceType, Plural>,
    countedLatinMass: { one: 'Traditional Latin Mass', other: 'Traditional Latin Masses' } as Plural,
    countedDivineLiturgy: { one: 'Divine Liturgy', other: 'Divine Liturgies' } as Plural,
    countedHolyQurbana: { one: 'Holy Qurbana', other: 'celebrations of the Holy Qurbana' } as Plural,
    /** Plain noun in a sentence: "confession", "adoration", but always "Mass". */
    noun: { MASS: 'Mass', CONFESSION: 'confession', ADORATION: 'adoration', ROSARY: 'Rosary', OTHER: 'service' } as Record<ServiceType, string>,
    anyService: 'service',
    everything: 'Everything',
  },

  days: {
    long: { MO: 'Monday', TU: 'Tuesday', WE: 'Wednesday', TH: 'Thursday', FR: 'Friday', SA: 'Saturday', SU: 'Sunday' },
    short: { MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat', SU: 'Sun' },
    /** Indexed like JavaScript's getDay(): Sunday first. */
    byJsIndex: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    monthsLong: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    ordinals: { '1': 'First', '2': 'Second', '3': 'Third', '4': 'Fourth', '5': 'Fifth', '-1': 'Last' } as Record<string, string>,
    today: 'Today',
    tomorrow: 'Tomorrow',
    am: 'AM',
    pm: 'PM',
    and: '&',
  },

  when: {
    happeningNow: 'Happening now',
    happeningUntil: (end: string) => `Happening now · until ${end}`,
    startingNow: 'Starting now',
    startsIn: (mins: number) => `Starts in ${mins} min`,
  },

  schedule: {
    byAppointment: 'By appointment',
    notPublished: 'Times not published',
    vigil: 'Vigil',
    everyOtherWeek: 'Every other week',
    everyNWeeks: (n: number) => `Every ${n} weeks`,
    tba: 'Times to be announced',
  },

  /** Times linked to a Mass ("following the 12:10 PM Mass"): worked out from an assumed Mass length. */
  linked: {
    note: (relation: 'before' | 'after', massTime: string) =>
      `${relation === 'after' ? 'After' : 'Before'} the ${massTime} Mass · approximate time`,
  },

  /** Parish groups (Knights of Columbus, Bible study…) and events (a retreat, a fish fry). */
  community: {
    kind: {
      young_adults: 'Young adults',
      youth: 'Youth',
      bible_study: 'Bible study',
      mens: 'Men',
      womens: 'Women',
      families: 'Families & children',
      seniors: 'Seniors',
      prayer: 'Prayer',
      sacramental_prep: 'Sacrament preparation',
      music: 'Music & choir',
      outreach: 'Outreach & volunteering',
      social: 'Social',
      other: 'Other',
    } as Record<string, string>,
    /** "Every Tuesday", "Every Mon & Wed". */
    every: (days: string) => `Every ${days}`,
    /** "Second Tuesday of the month". */
    monthly: (ordinal: string, day: string) => `${ordinal} ${day} of the month`,
    regularly: 'Meets regularly',
    allDay: 'All day',
    /** Date range: "Fri, Dec 12 – Sun, Dec 14". */
    range: (from: string, to: string) => `${from} – ${to}`,

    groupsTitle: 'Groups',
    groupsIntro: 'Catholic groups that meet regularly, at parishes and beyond. All are welcome to ask about joining.',
    eventsTitle: 'Events',
    eventsIntro: 'Coming up at parishes and Catholic groups near you.',
    allKinds: 'All',
    when: { all: 'Anytime', week: 'Next 7 days', weekend: 'This weekend', month: 'Next 30 days' } as Record<string, string>,
    noGroups: 'No groups listed nearby yet. Parishes and groups are adding them, so check back soon.',
    noEvents: 'No events listed nearby for these dates. Parishes and groups are adding them, so check back soon.',
    noneOfKind: 'None of this kind nearby. Try “All”.',
    widened: (distance: string) => `Few listed nearby, so Anthony looked up to ${distance} away.`,
    atParish: (parish: string) => `At ${parish}`,
    hostedBy: (group: string) => `Hosted by ${group}`,
    where: 'Where',
    whenHeading: 'When',
    contact: 'Contact',
    about: 'About',
    email: 'Email',
    viewParish: 'View parish',
    upcomingEvents: 'Coming up',
    parishSection: 'Groups & events',
    parishGroups: 'Groups',
    parishEvents: 'Coming up',
    confirmed: (date: string) => `Confirmed by the parish ${date}`,
    notFound: 'This listing isn’t available any more. It may have ended or been removed by the parish.',
    loadError: 'Couldn’t load the list. Check your connection and pull down to try again.',
    opensDetails: 'Opens details',
    cost: { free: 'Free of charge', donation: 'Donate what you are able', price: 'There is a cost' } as Record<string, string>,
    costTitle: 'Cost',
    rsvpTitle: 'RSVP',
    rsvpButton: 'RSVP',
    rsvpEmailButton: 'RSVP by email',
    rsvpA11y: (name: string) => `RSVP for ${name}`,
    rsvpBy: (date: string) => `Please RSVP by ${date}.`,
    rsvpClosed: (date: string) => `RSVPs were due ${date}. Contact the organizers to ask if there’s still room.`,
    rsvpAsked: 'The organizers ask you to RSVP.',
    detailsTitle: 'Details',
    join: 'Join',
    joinA11y: (name: string) => `Join ${name}. Opens the group’s sign-up page.`,
    joinNote: 'Opens the group’s own sign-up page.',
    chatTitle: 'Group chat',
    chatButton: (app: string) => (app === 'the group chat' ? 'Join the group chat' : `Join on ${app}`),
    chatA11y: (name: string, app: string) => `Join ${name}'s chat on ${app}`,
    chatNote: (app: string) => `Opens ${app}. The group’s admins may need to approve your request there.`,
    addToCalendar: 'Calendar',
    addToCalendarA11y: (name: string) => `Add ${name} to your calendar`,
    save: 'Save',
    saved: 'Saved',
    saveA11y: (name: string) => `Save ${name}`,
    unsaveA11y: (name: string) => `Remove ${name} from saved`,
    share: 'Share',
    shareA11y: (name: string) => `Share ${name}`,
    shareText: (name: string, place: string | null) => (place ? `${name} at ${place}, on Anthony` : `${name}, on Anthony`),
    linkCopied: 'Link copied',
    linkCopiedBody: 'Paste it into a message or email to share it.',
    website: 'Website',
    phone: 'Phone',
    savedGroups: 'Groups',
    savedEvents: 'Events',
    savedEmpty: 'Tap Save on any group or event and Anthony will keep it here, on this phone.',
    offline: 'You’re offline, so this is the list Anthony saved last time.',
    emailA11y: (name: string) => `Email ${name}`,
    callA11y: (name: string) => `Call ${name}`,
  },

  /** Lines in the "Times changed at…" card. */
  changes: {
    changed: (key: string, before: string | null, after: string | null) => `${key}: was ${before}, now ${after}`,
    added: (key: string, detail: string | null) => (detail ? `New: ${key}: ${detail}` : `New: ${key}`),
    removed: (key: string, detail: string | null) => `No longer listed: ${key}${detail ? ` (${detail})` : ''}`,
  },

  /** How sure we are about a time. Shown on every listing. */
  trust: {
    directoryUnchecked: (date: string | null) =>
      `From the diocesan directory${date ? ` (${date})` : ''}, not yet checked against the bulletin. Call ahead to be sure.`,
    neverVerified: 'Not yet confirmed. Call ahead to be sure.',
    stale: (weeks: number) => `Last confirmed ${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago. Call ahead to be sure.`,
    bulletinThisWeek: 'Verified from this week’s bulletin',
    bulletinDated: (date: string) => `Verified from the ${date} bulletin`,
    bulletinUndated: (checked: string) => `Verified from the parish bulletin, ${checked}`,
    website: (checked: string) => `Verified on the parish website, ${checked}`,
    parish: (checked: string) => `Updated by the parish, ${checked}`,
    directory: (checked: string) => `From the diocesan directory, ${checked}`,
    confirmed: (checked: string) => `Confirmed ${checked}`,
    source: 'Source',
    openSource: 'Open the source',
  },

  languages: {
    en: 'English', fr: 'French', pl: 'Polish', pt: 'Portuguese', ko: 'Korean', ta: 'Tamil',
    it: 'Italian', es: 'Spanish', tl: 'Tagalog', fil: 'Filipino', zh: 'Mandarin', yue: 'Cantonese',
    vi: 'Vietnamese', uk: 'Ukrainian', hr: 'Croatian', hu: 'Hungarian', de: 'German', la: 'Latin',
    ml: 'Malayalam', ar: 'Arabic', sk: 'Slovak', sl: 'Slovenian', lt: 'Lithuanian', ga: 'Irish',
    ig: 'Igbo', tw: 'Twi', sq: 'Albanian', ti: 'Tigrinya', ur: 'Urdu', mt: 'Maltese', sw: 'Swahili',
    cs: 'Czech', ja: 'Japanese', ro: 'Romanian', cu: 'Church Slavonic', syr: 'Syriac',
  } as Record<string, string>,

  /** Feasts and seasons, keyed by the id used in liturgical.ts. */
  feasts: {
    'mary-mother-of-god': { name: 'Mary, Mother of God', note: null },
    epiphany: { name: 'The Epiphany of the Lord', note: 'Celebrated on Sunday in Canada' },
    'ash-wednesday': { name: 'Ash Wednesday', note: 'Beginning of Lent. Not a holy day of obligation.' },
    'holy-week': { name: 'Holy Week', note: 'Palm Sunday to Holy Saturday' },
    'palm-sunday': { name: 'Palm Sunday', note: null },
    'holy-thursday': { name: 'Holy Thursday', note: 'Mass of the Lord’s Supper' },
    'good-friday': { name: 'Good Friday', note: 'Celebration of the Lord’s Passion. No Mass is celebrated.' },
    'easter-vigil': { name: 'Holy Saturday (Easter Vigil)', note: null },
    easter: { name: 'Easter Sunday', note: null },
    ascension: { name: 'The Ascension of the Lord', note: 'Celebrated on Sunday in Canada' },
    pentecost: { name: 'Pentecost', note: null },
    'corpus-christi': { name: 'Corpus Christi', note: 'Celebrated on Sunday in Canada' },
    assumption: { name: 'The Assumption of Mary', note: 'Not a holy day of obligation in Canada' },
    'all-saints': { name: 'All Saints', note: 'Not a holy day of obligation in Canada' },
    'all-souls': { name: 'All Souls', note: null },
    'immaculate-conception': { name: 'The Immaculate Conception', note: 'Not a holy day of obligation in Canada' },
    'christmas-eve': { name: 'Christmas Eve', note: 'Vigil Masses of Christmas' },
    christmas: { name: 'Christmas', note: null },
  } as Record<string, { name: string; note: string | null }>,

  placesAttribution: 'Postal area data © GeoNames (geonames.org), CC BY 4.0',

  /** The welcome screen shown when someone comes back after a while. */
  welcome: {
    prayer: 'St. Anthony, pray for us.',
    skipHint: 'Tap to continue',
  },

  // ---------------------------------------------------------------------------------
  // App-wide
  // ---------------------------------------------------------------------------------
  common: {
    loading: 'Anthony is looking…',
    call: 'Call',
    callToConfirm: 'Call to confirm',
    directions: 'Directions',
    website: 'Website',
    save: 'Save',
    saved: 'Saved',
    cancel: 'Cancel',
    clear: 'Clear',
    search: 'Search',
    viewParish: 'View parish',
    addToCalendar: 'Add to calendar',
    gotIt: 'Got it',
    now: 'Now',
    anyLanguage: 'Any language',
    alsoNearby: 'Also nearby',
    holyDayOfObligation: 'Holy day of obligation',
    within: (distance: string) => `Within ${distance}.`,
    opensParish: 'Opens the parish page',
    selected: (label: string) => `${label}, selected`,
    near: (place: string) => `Near ${place} · Change`,
    nearA11y: (place: string) => `Showing results near ${place}. Change location`,
    saveParish: (name: string) => `Save ${name}`,
    unsaveParish: (name: string) => `Remove ${name} from saved`,
    callParish: (name: string) => `Call ${name}`,
    directionsTo: (name: string) => `Directions to ${name}`,
    openWebsite: (name: string) => `Open ${name} website`,
  },

  offline: {
    lastSaved: 'You’re offline, so these are the last times Anthony saved.',
    lastSavedAgo: (ago: string) => `You’re offline, so these are the times Anthony saved ${ago}.`,
    parishCopy: 'You’re offline, so this is the last copy Anthony saved.',
    mayBeOutOfDate: 'You’re offline, so these times may be out of date.',
    minutesAgo: (n: number) => `${n} min ago`,
    hoursAgo: (n: number) => `${n} h ago`,
    daysAgo: (n: number) => `${n} ${n === 1 ? 'day' : 'days'} ago`,
  },

  errors: {
    loadTimes: 'Anthony couldn’t load the times. Check your internet connection and pull down to try again.',
    loadParishes: 'Anthony couldn’t load parishes. Check your internet connection and pull down to try again.',
    loadParish: 'Anthony couldn’t load this parish. Check your internet connection.',
    parishNotFound: 'This parish couldn’t be found.',
    dayNotFound: 'This day couldn’t be found.',
    notConfigured: 'The app isn’t set up yet. From the project folder, run: npm run mobile',
    linkTitle: 'Couldn’t open that',
    linkBody: 'Your phone couldn’t open this link.',
    calendarTitle: 'Couldn’t add to your calendar',
    calendarBody: 'Your phone couldn’t open the calendar link.',
    sendReport: 'Your report didn’t go through. Please try again.',
  },

  links: {
    callTitle: (name: string) => `Call ${name}?`,
    directionsTitle: (name: string) => `Directions to ${name}`,
    appleMaps: 'Apple Maps',
    googleMaps: 'Google Maps',
  },

  calendar: {
    note: 'Times can change for holidays. Please check the parish bulletin.',
    from: 'From Anthony',
  },

  // ---------------------------------------------------------------------------------
  // Location
  // ---------------------------------------------------------------------------------
  location: {
    welcomeTitle: 'Your next confession, found.',
    welcomeBody: 'Anthony finds Mass, confession and adoration near you. Start from where you are, or enter any address. Your location stays on your phone.',
    changeTitle: 'Where should Anthony look?',
    changeBody: 'Start from where you are, or enter any address. Your location stays on your phone.',
    useMine: 'Use my current location',
    or: 'or enter an address',
    placeholder: 'Street address, postal code or area',
    inputLabel: 'Street address, postal code or neighbourhood',
    inputHint: 'Suggestions appear below as you type',
    example: 'For example: 65 Bond St, M5B 1X5, or Riverdale',
    suggestions: 'Suggestions',
    addressesAttribution: 'Addresses: © OpenStreetMap contributors',
    chooseOne: 'More than one place matches. Choose the one you mean.',
    searchNear: (place: string) => `Search near ${place}`,
    postalArea: (fsa: string) => `Postal area ${fsa}`,
    postalAreas: (n: number) => `${n} postal areas`,
    yourLocation: 'Your location',
    deniedError: 'Location is turned off for Anthony. You can type a postal code instead.',
    emptyQuery: 'Type an address, postal code or neighbourhood.',
    notFound: (q: string) => `Anthony couldn’t find “${q}”. Try a postal code (like M5B 1X5) or a neighbourhood name.`,
    failed: 'Anthony couldn’t get your location. Try a postal code instead.',
  },

  // ---------------------------------------------------------------------------------
  // Screens
  // ---------------------------------------------------------------------------------
  tabs: { find: 'Find', parishes: 'Parishes', events: 'Events', groups: 'Groups', saved: 'Saved', more: 'More' },

  home: {
    title: 'What can Anthony help you find?',
    questions: {
      MASS: 'Next Mass',
      CONFESSION: 'Next Confession',
      ADORATION: 'Adoration now or soon',
      ROSARY: 'Rosary',
    } as Partial<Record<ServiceType, string>>,
    nothingThisWeek: 'Nothing nearby in the next 7 days.',
    changedAtSaved: (n: number) =>
      n === 1 ? 'Times changed at one of your saved parishes. Tap to see.' : `Times changed at ${n} of your saved parishes. Tap to see.`,
    savedLink: 'Your saved parishes, groups & events',
    holyDays: 'Holy Days & Holy Week',
    nextFeast: (name: string, when: string) => `Next: ${name} · ${when}`,
    holyDaysA11y: (name: string, when: string) => `Holy Days and Holy Week. Next: ${name}, ${when}`,
    browse: 'Browse parishes near you',
  },

  results: {
    titles: {
      MASS: 'Next Mass',
      CONFESSION: 'Next Confession',
      ADORATION: 'Adoration',
      ROSARY: 'Rosary',
      OTHER: 'Other services',
    } as Record<ServiceType, string>,
    windows: { now: 'Now', '2h': 'Next 2 hours', today: 'Today', week: 'This week' },
    /** Completes "Nothing nearby …" and the results summary. */
    windowPhrase: {
      now: 'in the next 30 minutes',
      '2h': 'in the next 2 hours',
      today: 'for the rest of today',
      week: 'in the next 7 days',
    },
    soonest: 'Soonest',
    nearest: 'Nearest',
    when: 'When',
    filters: 'Filters',
    eastern: 'Eastern Catholic',
    found: (count: number, noun: string) => `Found ${count} ${noun} near you.`,
    detail: (window: string, distance: string) => `${window[0]!.toUpperCase()}${window.slice(1)}, within ${distance}.`,
    nothing: (window: string) => `Nothing nearby ${window}. Try widening the time or distance.`,
    showWeek: 'Show the next 7 days',
    unlisted: (noun: string) => `Anthony doesn’t have ${noun} times for these parishes yet. Call to check.`,
    unlistedAny: 'Anthony doesn’t have times for these parishes yet. Call to check.',
  },

  parishes: {
    title: 'Parishes',
    all: 'All',
    list: 'List',
    map: 'Map',
    upNext: 'Up next',
    widened: (distance: string) => `Few parishes nearby, so Anthony looked up to ${distance} away.`,
    upNextDetail: (what: string, distance: string) => `${what} in the next 7 days within ${distance}, soonest first.`,
    nothing: 'Nothing nearby. Try another filter or location.',
    /** Required credit for the OpenStreetMap map tiles used on the web. */
    mapAttribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    youAreHere: 'Where you’re searching from',
    mapA11y: (name: string) => `Map showing ${name}`,
  },

  card: {
    next: (noun: string) => `Next ${noun}`,
    notEntered: 'Anthony hasn’t added this parish’s times yet.',
    notPublished: (what: string) => `${what} times aren’t published online.`,
    noPhone: 'No phone number listed. Please check the parish website.',
    stale: 'This parish hasn’t confirmed its times recently. Call ahead to be sure.',
    callToConfirmA11y: (name: string, noun: string) => `Call ${name} to confirm ${noun} times`,
    addA11y: (label: string, parish: string, when: string) => `Add ${label} at ${parish}, ${when}, to your calendar`,
  },

  parish: {
    call: (name: string, phone: string) => `Call ${name}, ${phone}`,
    changes: 'Schedule changes',
    cancelled: 'Cancelled',
    timeChanged: (time: string) => `Time changed to ${time}`,
    extra: (what: string) => `Extra ${what}`,
    at: (time: string) => ` at ${time}`,
    comingUp: 'Coming up',
    weekly: 'Weekly schedule',
    notOnline: 'Times aren’t published online.',
    notEntered: 'Mass and confession times for this parish aren’t in Anthony yet. Please call the parish or check its website.',
    callToConfirmA11y: (name: string, noun: string) => `Call ${name} to confirm ${noun} times`,
    addA11y: (label: string, when: string) => `Add ${label} ${when} to your calendar`,
    special: 'Special schedules',
    replacesRegular: ' · Replaces the regular schedule',
    tba: 'Times to be announced.',
    report: 'Report a wrong time',
    reportA11y: (name: string) => `Report a wrong time at ${name}`,
    sources: 'Sources',
    sourcesNote: 'Times come from the parish’s own website and bulletins. Holy days and holidays can differ.',
    sourceWebsite: 'Parish website',
    sourceSchedule: 'Mass times page',
    sourceBulletin: (date: string) => `Bulletin for ${date}`,
    sourceBulletins: 'All bulletins',
    linksChecked: (date: string) => `Links checked ${date}.`,
    confirmedByParish: (date: string) => `Times confirmed by the parish, ${date}.`,
    noSources: 'Anthony hasn’t confirmed this parish’s links yet.',
  },

  saved: {
    title: 'Saved',
    anything: 'Anything',
    empty: 'Tap the star on any parish and Anthony will keep it here. Saved parishes stay on this phone.',
    nextLabel: (noun: string) => `Next ${noun}: `,
    none: (noun: string) => `No ${noun} times published for the coming weeks.`,
    changedAt: (name: string) => `Times changed at ${name}`,
  },

  holyDays: {
    title: 'Holy Days & Holy Week',
    intro: 'Special times nearby. In Canada, Christmas and January 1 are holy days of obligation, along with every Sunday.',
    obligationA11y: ', holy day of obligation',
    specialOnly: 'Special times only',
    announcedSoFar:
      'These are the special times parishes have announced so far. The full schedule for these days appears here closer to the date.',
    noneSpecial: 'No special times announced nearby yet.',
    nothing: 'Nothing nearby for these days yet.',
    hint: 'Parishes usually announce Holy Week and Christmas times in the bulletin a few weeks ahead. Check back closer to the date, or call your parish.',
    cancelled: (what: string) => `Cancelled: ${what}`,
    allServices: 'all services',
    specialTime: 'Special time',
    specialA11y: (reason: string) => `, special: ${reason}`,
    usual: (feast: string) => `Usual schedule. ${feast} times aren’t announced yet, so call ahead to be sure.`,
  },

  report: {
    title: 'Report a problem',
    kinds: {
      wrong_time: 'A time is wrong',
      missing_time: 'A time is missing',
      cancelled: 'Something was cancelled',
      closed: 'The parish has closed or moved',
      other: 'Something else',
    },
    whatsWrong: 'What’s wrong?',
    whichTime: 'Which time? (optional)',
    tellUs: 'Tell us more',
    placeholder: 'For example: Saturday confession is now 3:30 to 4:30 PM (from this week’s bulletin).',
    describeA11y: 'Describe the problem',
    email: 'Your email (optional)',
    emailPlaceholder: 'Only if you’d like a reply',
    emailA11y: 'Your email, optional',
    emailNote: 'Used only to reply about this report. No account needed, and your location isn’t sent.',
    tooShort: 'Please tell us what’s wrong, for example the correct time.',
    tooMany: 'This parish already has several reports waiting. Thank you, we’ll check it soon.',
    send: 'Send report',
    thanksTitle: 'Thank you',
    thanksBody: (parish: string) => `Thank you for helping. We’ll check ${parish}’s bulletin and correct the times.`,
    back: 'Back to the parish',
  },

  more: {
    title: 'More',
    saved: 'Saved',
    savedHint: (n: number) => (n === 0 ? 'None yet' : n === 1 ? '1 saved' : `${n} saved`),
    account: 'Account',
    accountHint: 'Coming soon',
    help: 'Help',
    faq: 'Questions & answers',
    settingsGroup: 'Settings',
    settings: 'App settings',
    aboutGroup: 'About',
    about: 'About Anthony',
    version: (v: string) => `Anthony ${v}`,
  },

  account: {
    title: 'Account',
    heading: 'Accounts are on the way',
    body: 'Right now Anthony works without an account. Your saved parishes and settings stay on this phone.',
    later: 'Later, you’ll be able to sign in to keep your saved parishes on all your devices.',
  },

  settings: {
    title: 'App settings',
    appearance: 'Appearance',
    appearanceSystem: 'Auto',
    appearanceHint: 'Auto follows your phone’s light or dark setting.',
    appearanceLight: 'Light',
    appearanceDark: 'Dark',
    search: 'Default search',
    window: 'Start searches with',
    windowAuto: 'Anthony’s choice',
    windowAutoHint: '“Today” for adoration, “This week” for everything else.',
    language: 'Preferred language',
    languageHint: 'Results start filtered to this language. You can still change it on each search.',
    units: 'Distances',
    km: 'Kilometres',
    mi: 'Miles',
    data: 'Location & data',
    dataHint: 'Everything here is stored only on this phone.',
    forgetLocation: 'Forget my location',
    forgetLocationConfirm: 'Anthony will ask where to look next time.',
    clearSaved: 'Clear everything saved',
    clearSavedConfirm: (n: number) => `Remove ${n} saved ${n === 1 ? 'item' : 'items'} (parishes, groups and events) from this phone?`,
    clearOffline: 'Clear offline copies',
    clearOfflineConfirm: 'Remove the times Anthony keeps for when you’re offline? They’ll be saved again as you use the app.',
    confirm: 'Remove',
    done: 'Done.',
  },

  faq: {
    title: 'Questions & answers',
    items: [
      {
        q: 'Where do the times come from?',
        a: 'From each parish’s own bulletin and website, entered and checked by people, not guessed by a computer. Some parishes start from the diocesan directory until their bulletin has been checked; Anthony always tells you which.',
      },
      {
        q: 'What does “Verified from this week’s bulletin” mean?',
        a: 'Someone checked the times against the parish’s bulletin for this week. Every listing says where its time came from and when it was last confirmed, and links to the source.',
      },
      {
        q: 'Why does Anthony sometimes say “Call ahead to be sure”?',
        a: 'When a parish hasn’t confirmed its times in the last four weeks, or the times came only from a directory, they might be out of date. A quick call is the surest way to know.',
      },
      {
        q: 'A time is wrong. How do I fix it?',
        a: 'Open the parish and tap “Report a wrong time”. Tell us what’s different, ideally from the bulletin, and we’ll correct it. You don’t need an account.',
      },
      {
        q: 'Why is my parish missing, or showing no times?',
        a: 'Anthony is adding parishes one diocese at a time, starting with the Archdiocese of Toronto and the Eastern Catholic parishes nearby. If a parish shows no times, they haven’t been entered yet. Tap “Call” to ask the parish directly.',
      },
      {
        q: 'Does Anthony show Eastern Catholic liturgies and the Traditional Latin Mass?',
        a: 'Yes. On “Next Mass”, use the Eastern Catholic or Traditional Latin Mass filters. Divine Liturgy and Holy Qurbana are named as each parish celebrates them.',
      },
      {
        q: 'What about holy days, Holy Week and Christmas?',
        a: 'Open “Holy Days & Holy Week” on the Find tab. Parishes usually announce special times in the bulletin a few weeks ahead, and Anthony shows them as they’re announced.',
      },
      {
        q: 'Does Anthony track my location?',
        a: 'No. Your location is used only on your phone, rounded to about 100 metres, and never stored on our servers. You can make Anthony forget it in App settings.',
      },
    ],
  },

  about: {
    version: (v: string) => `Version ${v}`,
    title: 'About',
    sourcesTitle: 'Where the times come from',
    sourcesBody:
      'Every time comes from the parish’s own website or weekly bulletin, or from the Archdiocese of Toronto. Each parish page links to its sources and shows when the times were last confirmed.',
    confirmTitle: 'Please confirm before you go',
    confirmBody:
      'Parishes change their schedules for holy days, holidays and the summer. When a parish hasn’t confirmed its times recently, Anthony says so. If a parish doesn’t publish a time online, tap “Call to confirm”.',
    privacyTitle: 'Your privacy',
    privacyBody:
      'Your location is used only on your phone to find nearby parishes. It is rounded to about 100 metres and never stored on our servers. Postal codes and neighbourhoods are looked up on your phone. Saved parishes stay on this phone. There’s no account.',
    coverageTitle: 'Coverage',
    coverage: (list: string) => `Anthony currently covers ${list}. More dioceses are on the way.`,
    coverageItem: (name: string, n: number) => `${name} (${n} ${n === 1 ? 'parish' : 'parishes'})`,
    coverageEmpty: 'Anthony is adding dioceses one at a time.',
  },
};

export type Strings = typeof en;

/** The active strings. Today English only; choose by locale when French arrives. */
export const t: Strings = en;
