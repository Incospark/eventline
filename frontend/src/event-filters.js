export function eventFilters(values) {
  const filters = Object.fromEntries([...values].filter(([, value]) => value !== ''));

  for (const key of ['minPrice', 'maxPrice']) {
    if (filters[key] !== undefined) {
      filters[key] = Math.round(Number(filters[key]) * 100);
    }
  }

  return filters;
}
