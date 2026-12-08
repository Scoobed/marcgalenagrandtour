import { describe, expect, it } from 'vitest';
import { eventName, program } from '../src/data/event';

describe('2027 meet schedule from the supplied reference', () => {
  it('uses the requested official name and May event dates only', () => {
    expect(eventName).toBe('2027 National Driving and Membership Meet');
    expect(program.map((day) => `${day.day} ${day.date}`)).toEqual([
      'Sunday May 16',
      'Monday May 17',
      'Tuesday May 18',
      'Wednesday May 19',
      'Thursday May 20',
    ]);
    expect(program.flatMap((day) => day.activities)).toHaveLength(25);
    expect(JSON.stringify(program)).not.toMatch(/December|Agenda|Old Business/);
  });
  it('keeps the updated registration hours and group-tour departure times', () => {
    expect(program[0]?.activities[0]).toMatchObject({
      title: 'Registration',
      time: '12 PM–6 PM',
      location: 'East Galena Building',
    });
    expect(program[1]?.activities[0]).toMatchObject({
      title: 'Registration',
      time: '8 AM–3 PM',
    });
    expect(
      program[2]?.activities.find((item) =>
        item.title.includes('House on the Rock'),
      )?.time,
    ).toBe('7:30 AM');
    expect(
      program[3]?.activities.find((item) =>
        item.title.includes('Rock Island Arsenal'),
      )?.time,
    ).toBe('7 AM');
  });
  it('does not invent a welcome-party end time or finalize alternative rooms', () => {
    const party = program[1]?.activities.find(
      (item) => item.title === 'Welcome party',
    );
    expect(party).toMatchObject({
      time: '6 PM',
      note: 'End time to be confirmed.',
    });
    expect(
      program[2]?.activities.find((item) => item.title.includes('seminar #1'))
        ?.location,
    ).toBe('General Duer Room or Country Inn and Suites');
    expect(
      program[2]?.activities.find((item) => item.title.includes('“How To”'))
        ?.location,
    ).toBe('General Smith Room or Ballroom');
  });
  it('includes the Thursday meetings, fashion events, and farewell dinner', () => {
    expect(program[4]?.activities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: 'Hospitality room',
          time: '8 AM–12 PM',
        }),
        expect.objectContaining({
          title: 'General Membership Meeting',
          time: '9 AM–11 AM',
          location: 'Ballroom',
        }),
        expect.objectContaining({
          title: 'Era Fashion Seminar',
          time: '1 PM–2 PM',
        }),
        expect.objectContaining({
          title: 'Era Fashion Swap Meet',
          time: '2 PM–3 PM',
        }),
        expect.objectContaining({
          title: 'Farewell Dinner',
          time: '6 PM–8:30 PM',
          location: 'Chestnut Mountain Resort',
        }),
      ]),
    );
  });
});
