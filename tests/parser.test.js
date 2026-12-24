'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
require('../public/js/parser.js');
const { parseEntry, normalizeDigits } = globalThis.ShopTrackParser;

describe('ShopTrackParser', () => {
  it('parses basic English entries', () => {
    assert.deepEqual(parseEntry('arjun credit 500'), { type: 'c', amount: 500, name: 'arjun' });
    assert.deepEqual(parseEntry('raju paid 100'), { type: 'p', amount: 100, name: 'raju' });
    assert.deepEqual(parseEntry('income 1000'), { type: 'i', amount: 1000, name: '' });
    assert.deepEqual(parseEntry('expense 500'), { type: 'e', amount: 500, name: '' });
  });

  it('parses English number words', () => {
    const res = parseEntry('arjun credit five hundred fifty');
    assert.equal(res.type, 'c');
    assert.equal(res.amount, 550);
    assert.equal(res.name, 'arjun');

    const res2 = parseEntry('raju paid two thousand');
    assert.equal(res2.type, 'p');
    assert.equal(res2.amount, 2000);
    assert.equal(res2.name, 'raju');
  });

  it('normalizes Telugu and Devanagari digits', () => {
    assert.equal(normalizeDigits('౫౦౦'), '500');
    assert.equal(normalizeDigits('१२५०'), '1250');
    const te = parseEntry('రాజు ౫౦౦ అప్పు');
    assert.equal(te.type, 'c');
    assert.equal(te.amount, 500);
    const hi = parseEntry('राजू १२५० जमा');
    assert.equal(hi.type, 'p');
    assert.equal(hi.amount, 1250);
  });

  it('parses Telugu number words and types', () => {
    const a = parseEntry('అర్జున్ ఐదు వందలు అప్పు');
    assert.equal(a.type, 'c');
    assert.equal(a.amount, 500);
    assert.equal(a.name, 'అర్జున్');

    const b = parseEntry('రాజు రెండు వందల యాభై కట్టారు');
    assert.equal(b.type, 'p');
    assert.equal(b.amount, 250);
    assert.equal(b.name, 'రాజు');

    const c = parseEntry('ఖర్చు మూడు వేలు');
    assert.equal(c.type, 'e');
    assert.equal(c.amount, 3000);

    const d = parseEntry('ఆదాయం వెయ్యి రూపాయలు');
    assert.equal(d.type, 'i');
    assert.equal(d.amount, 1000);
  });

  it('parses Hindi number words and types', () => {
    const a = parseEntry('अर्जुन पांच सौ उधार');
    assert.equal(a.type, 'c');
    assert.equal(a.amount, 500);
    assert.equal(a.name, 'अर्जुन');

    const b = parseEntry('राजू दो हज़ार पांच सौ जमा');
    assert.equal(b.type, 'p');
    assert.equal(b.amount, 2500);
    assert.equal(b.name, 'राजू');

    const c = parseEntry('खर्च डेढ़ सौ रुपये');
    assert.equal(c.type, 'e');
    assert.equal(c.amount, 150);

    const d = parseEntry('आमदनी एक सौ');
    assert.equal(d.type, 'i');
    assert.equal(d.amount, 100);
  });

  it('matches existing multi-word customer names', () => {
    const res = parseEntry('paid 300 to Lakshmi Devi', [{ name: 'Lakshmi Devi' }, { name: 'Raju' }]);
    assert.equal(res.type, 'p');
    assert.equal(res.amount, 300);
    assert.equal(res.name, 'Lakshmi Devi');
  });

  it('handles decimal amounts and commas', () => {
    const res = parseEntry('sita paid 1,250.50');
    assert.equal(res.type, 'p');
    assert.equal(res.amount, 1250.5);
    assert.equal(res.name, 'sita');
  });
});
