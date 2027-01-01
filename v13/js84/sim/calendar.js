// The year has 24 days as the calendar shows it, and one it keeps quiet about: after the sixth day of summer comes a seventh, the day of the airshow.
// The clock runs on through it; only the seasons stand still. S shifts the calendar for airports that were there before this day was (state.cal).
let S = 0; export const useCalendar = s => { S = s || 0; };
const YEAR = 25, AT = 12, inYear = t => (((t / 1440 + S) % YEAR) + YEAR) % YEAR;
export const calDay = t => { const p = t / 1440 + S, y = Math.floor(p / YEAR), k = p - y * YEAR; return y * 24 + (k < AT ? k : k < AT + 1 ? AT - 1e-6 : k - 1); }; // the day the calendar shows, with its fraction
export const isShowDay = t => { const k = inYear(t); return k >= AT && k < AT + 1; };
export const isShowEve = t => { const k = inYear(t); return k >= AT - 1 && k < AT; };
export const calShift = t => { const D = t / 1440, d = ((D % 24) + 24) % 24, y = Math.floor(D / 24); return Math.round(y * YEAR + (d < AT ? d : d + 1) - D); }; // for a save from before
// For the trees and the grass: full summer until the afternoon of the airshow, and then the leaves turn overnight. Other seasons fade as they always did.
export const calLook = t => { const k = inYear(t), d = calDay(t); if (k < 10.5 || k >= AT + 1) return d; return d - (k < AT ? k : AT - 1e-6) + 10.5 + Math.max(0, (k - 12.6) / .4) * 1.49; };
