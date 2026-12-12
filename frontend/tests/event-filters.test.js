import assert from 'node:assert/strict';
import { test } from 'node:test';
import axios from 'axios';
import { eventFilters } from '../src/event-filters.js';

test('serializes only supported filters with UTC dates and prices in integer paise', () => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    name: 'Rock & Blues',
    venue: '',
    category: 'Concert',
    from: '2099-04-01',
    to: '2099-04-30',
    minPrice: '0',
    maxPrice: '49.99',
  })) form.set(key, value);

  const url = new URL(axios.getUri({
    url: 'http://localhost:5000/api/events',
    params: { ...eventFilters(form), page: 2 },
  }));

  assert.deepEqual(Object.fromEntries(url.searchParams), {
    name: 'Rock & Blues', category: 'Concert', from: '2099-04-01', to: '2099-04-30',
    minPrice: '0', maxPrice: '4999', page: '2',
  });
});
