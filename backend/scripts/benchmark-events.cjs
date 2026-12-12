const assert = require('node:assert/strict');
const { Event } = require('../src/models');
const { connectTestDB, closeTestDB } = require('../tests/setup');

const rowCount = 6000;
const pageSize = 20;
const categoryIndex = { deleted: 1, category: 1, date: 1 };
const orderedCategoryIndex = { ...categoryIndex, _id: 1 };
const sort = { date: 1, _id: 1 };
const categories = ['Concert', 'Conference', 'Sports', 'Theatre', 'Other'];

function stages(plan) {
  const output = new Set();
  JSON.stringify(plan, (key, value) => {
    if (key === 'stage') output.add(value);
    return value;
  });
  return [...output];
}

async function probe(label, filter, skip, hint) {
  const makeQuery = () => {
    const query = Event.find(filter).sort(sort).skip(skip).limit(pageSize).lean();
    return hint ? query.hint(hint) : query;
  };
  const plan = await makeQuery().explain('executionStats');
  const { nReturned, totalKeysExamined, totalDocsExamined } = plan.executionStats;
  const data = await makeQuery();
  const summary = {
    query: label, nReturned, totalKeysExamined, totalDocsExamined,
    stages: stages(plan.queryPlanner.winningPlan).join(', '),
  };
  return { summary, ids: data.map(({ _id }) => String(_id)) };
}

async function benchmark() {
  await connectTestDB();
  try {
    const now = Date.now();
    await Event.insertMany(Array.from({ length: rowCount }, (_, index) => ({
      code: `BENCH-${index}`,
      name: `Showcase ${String(index).padStart(4, '0')}`,
      venue: `Local test venue ${index % 40}`,
      category: categories[index % categories.length],
      date: new Date(now + (Math.floor(index / 25) - 20) * 3_600_000),
      price: 2500 + index % 400,
      totalSeats: 150,
      availableSeats: 150,
      deleted: index % 11 === 0,
    })));

    const oldIndex = await Event.collection.createIndex(categoryIndex);
    const newIndex = await Event.collection.createIndex(orderedCategoryIndex);
    const upcoming = { deleted: false, date: { $gt: new Date(now) } };
    const category = { ...upcoming, category: 'Concert' };
    const rows = [];

    for (const skip of [0, 180]) {
      const before = await probe(`Category offset ${skip}, original index`, category, skip, oldIndex);
      const after = await probe(`Category offset ${skip}, ordered index`, category, skip, newIndex);
      assert.deepEqual(after.ids, before.ids);
      rows.push(before.summary, after.summary);
    }

    const planner = await probe('Category, planner selection', category, 0);
    const upcomingPage = await probe('Upcoming, planner selection', upcoming, 0);
    const search = await probe('Literal case-insensitive name search', { ...upcoming, name: /Showcase 5/i }, 0);
    rows.push(planner.summary, upcomingPage.summary, search.summary);

    console.log(`Compared ${rowCount} generated events on the same temporary replica set.`);
    console.table(rows);
  } finally {
    await closeTestDB();
  }
}

benchmark().catch((error) => {
  console.error('Local event benchmark failed:', error.name);
  process.exitCode = 1;
});
