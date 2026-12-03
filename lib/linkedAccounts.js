// People who are both a coach and an athlete. One sign-in covers both:
// signed in on either page, the other page lets you straight in.
export const LINKED = [
  { athlete: "4657def8-9fb2-4c9f-9cc1-54f7e5f33c23", coach: "ant" }, // Anthony LaRusso = Coach Ant
];
export const coachForAthlete = (id) => LINKED.find((l) => String(l.athlete) === String(id))?.coach || null;
export const athleteForCoach = (id) => LINKED.find((l) => l.coach === id)?.athlete || null;
