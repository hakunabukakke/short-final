// Ready-made airports that come with the game, in different sizes, to run or to watch. Invented, and built with tools/airports; each has a save of its own, next to the player's.
export const FIELDS = {
  cedar: { name: 'Cedar Flats', size: 'Small', text: 'One short runway, a flight school and a street of private hangars. Quiet enough to learn on.' },
  heron: { name: 'Heron Lake', size: 'Medium', text: 'A regional airport in a long valley, with vineyards, turboprops and a few jets.' },
  silver: { name: 'Silver Pass', size: 'Medium', text: 'Snow, mountains and only one way in. Private jets and ski traffic share one runway.' },
  halden: { name: 'Port Halden', size: 'Large', text: 'Two runways by the sea, and a terminal that opens like a pair of arms.' },
  mesa: { name: 'Mesa Grande', size: 'Hub', text: 'A desert hub. Half a ring of glass, three long piers and heavies through the night.' },
};
export const fieldFile = id => `assets/field_${id}1.json`, fieldLink = id => location.origin + location.pathname.replace(/index\.html$/, '') + '?airport=' + id, linkable = () => /^https?:$/.test(location.protocol) && !window.claude;
// The story is a place of its own too: one field through the years, see eras.js. So is the sandbox: free building, next to the airport that has to earn its keep ('').
export const STORY = 'story', SANDBOX = 'sandbox', known = id => id === '' || id === STORY || id === SANDBOX || id in FIELDS;
