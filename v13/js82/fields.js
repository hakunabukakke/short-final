// Real airports that come with the game, ready to play or to watch. Made with tools/airports; each has a save of its own, next to the player's.
export const FIELDS = {
  cyyc: { name: 'Calgary', icao: 'CYYC', text: 'A busy hub. Three runways, two terminals, heavies and cargo through the night.' },
  cyeg: { name: 'Edmonton', icao: 'CYEG', text: 'Two long runways at right angles and one big terminal. Medium traffic.' },
  cyqf: { name: 'Red Deer', icao: 'CYQF', text: 'Quiet. A flight school, private airplanes and a few airliners a day.' },
};
export const fieldFile = id => `assets/field_${id}1.json`, fieldLink = id => location.origin + location.pathname.replace(/index\.html$/, '') + '?airport=' + id, linkable = () => /^https?:$/.test(location.protocol) && !window.claude;
// The story is a place of its own too: one field through the years, see eras.js.
// So is the sandbox: free building, next to the airport that has to earn its keep ('').
export const STORY = 'story', SANDBOX = 'sandbox', known = id => id === '' || id === STORY || id === SANDBOX || id in FIELDS;
