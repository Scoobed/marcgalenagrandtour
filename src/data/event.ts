// Public May schedule transcribed from IMG_1889.HEIC.
// The internal meeting-agenda heading and old-business notes are not event copy.
// Keep dates and summaries here separate from the independently authored tour guides.
export const eventName = '2027 National Driving and Membership Meet';

interface Activity {
  title: string;
  time?: string;
  location?: string;
  note?: string;
  guideId?: string;
  guideLabel?: string;
}
interface ProgramDay {
  day: string;
  date: string;
  title: string;
  activities: Activity[];
}

export const program: ProgramDay[] = [
  {
    day: 'Sunday',
    date: 'May 16',
    title: 'Registration & committee meetings',
    activities: [
      {
        title: 'Registration',
        time: '12 PM–6 PM',
        location: 'East Galena Building',
      },
      {
        title: 'Board of Directors meeting',
        time: '6 PM',
        location: 'General Parker Room',
      },
      {
        title: 'Judging Standards Committee meeting',
        time: '6 PM',
        location: 'General Smith Room',
      },
      {
        title: 'Era Fashions Committee meeting',
        time: '6 PM',
        location: 'General Duer Room',
      },
      {
        title: 'Touring Class Committee meeting',
        time: '6 PM',
        location: 'Ballroom Side Room',
      },
    ],
  },
  {
    day: 'Monday',
    date: 'May 17',
    title: 'Driving tours & welcome party',
    activities: [
      {
        title: 'Registration',
        time: '8 AM–3 PM',
        location: 'East Galena Building',
      },
      {
        title: 'Hospitality room',
        time: '8 AM–5 PM',
        location: 'General Parker Room',
      },
      { title: 'Driving tours' },
      {
        title: 'Field of Dreams driving tour',
        note: 'Group tour; departure time to be confirmed.',
        guideId: 'galena-to-field-of-dreams',
        guideLabel: 'View Field of Dreams routes ↗',
      },
      {
        title: 'Welcome party',
        time: '6 PM',
        location:
          'Ballroom, Side Room, Courtyard, General Smith Room and General Duer Room',
        note: 'End time to be confirmed.',
      },
    ],
  },
  {
    day: 'Tuesday',
    date: 'May 18',
    title: 'House on the Rock & evening seminars',
    activities: [
      {
        title: 'Hospitality room',
        time: '8 AM–5 PM',
        location: 'General Parker Room',
      },
      {
        title: 'House on the Rock driving tour',
        time: '7:30 AM',
        note: 'Group tour departure.',
      },
      { title: 'Driving tours' },
      {
        title: 'Judging Standards Committee seminar #1',
        time: '6 PM–8 PM',
        location: 'General Duer Room or Country Inn and Suites',
      },
      {
        title: 'Touring Class “How To” seminar',
        time: '6 PM–8 PM',
        location: 'General Smith Room or Ballroom',
      },
    ],
  },
  {
    day: 'Wednesday',
    date: 'May 19',
    title: 'Rock Island Arsenal, John Deere & historic Galena',
    activities: [
      {
        title: 'Hospitality room',
        time: '8 AM–5 PM',
        location: 'General Parker Room',
      },
      {
        title: 'Rock Island Arsenal / John Deere driving tour',
        time: '7 AM',
        note: 'Group tour departure.',
      },
      { title: 'Driving tours' },
      { title: 'Historic Galena Area Tour & Luncheon', time: '9 AM–4 PM' },
    ],
  },
  {
    day: 'Thursday',
    date: 'May 20',
    title: 'Membership meeting, era fashion & farewell dinner',
    activities: [
      {
        title: 'Hospitality room',
        time: '8 AM–12 PM',
        location: 'General Parker Room',
      },
      { title: 'Driving tours' },
      {
        title: 'General Membership Meeting',
        time: '9 AM–11 AM',
        location: 'Ballroom',
      },
      { title: 'Era Fashion Seminar', time: '1 PM–2 PM', location: 'Ballroom' },
      {
        title: 'Era Fashion Swap Meet',
        time: '2 PM–3 PM',
        location: 'Ballroom',
      },
      {
        title: 'Farewell Dinner',
        time: '6 PM–8:30 PM',
        location: 'Chestnut Mountain Resort',
        guideId: 'farewell-dinner',
      },
    ],
  },
];

export const excursions = [
  {
    kicker: 'RIVER COUNTRY · WISCONSIN',
    title: 'Potosi & the Great River Road',
    detail:
      'A scenic backroads round trip with brewing history and time for lunch. Open the Potosi guide for the updated farmland route, museum details, club-sign warnings, and a three-page landscape guide based on the supplied Word handout and My Maps export. Source conflicts are flagged for organizer review.',
  },
  {
    kicker: 'HISTORY & INGENUITY · MOLINE',
    title: 'John Deere & Rock Island',
    detail:
      'A chance to explore agricultural ingenuity and the history of the Rock Island Arsenal. Confirm tour reservations, identification requirements, and visitor access with the organizer.',
  },
  {
    kicker: 'SMALL-TOWN DISCOVERIES · GALENA',
    title: 'Main Street, Elizabeth & beyond',
    detail:
      'Historic storefronts, antiques, the Dowling House, and a leisurely lunch: make room for the quieter side of the tour. Confirm accessibility and opening hours directly with each venue.',
  },
];
