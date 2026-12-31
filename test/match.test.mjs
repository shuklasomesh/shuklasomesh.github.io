// The home page and the marketplace decide with match.js who takes a job.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { match, placeFor } from '../site/static/brand/match.js';
test('the right coworker takes the job, in English and in Hindi', () => {
  for (const [job, id] of [['Find me a backend job', 'orbit'], ['My website is slow', 'patch'], ['Find cafes that need a menu, get me clients', 'radar'], ['मुझे ग्राहक चाहिए', 'radar'], ['Who still owes me money', 'penny'], ['Post this on Instagram', 'browser'], ['Write a blog article', 'writer'], ['एक ऐप बनाओ', 'builder']]) assert.equal(match(job)?.id, id, job);
  assert.equal(match('hi'), null); assert.equal(match('translate a poem into greek').id, 'custom');
});
test('a job nobody does goes to the page that makes one, with the words kept', () => { const j = 'translate a poem & more'; assert.equal(placeFor(match(j), j), '/hire/#job=' + encodeURIComponent(j)); });
