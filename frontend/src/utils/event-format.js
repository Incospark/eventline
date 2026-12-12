export const categories = ['Concert', 'Conference', 'Sports', 'Theatre', 'Other'];
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const dateAndTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const money = (amount) => currency.format(amount / 100);
export const eventDate = (date) => dateAndTime.format(new Date(date));

const artwork = { Conference: 'conference', Sports: 'sports', Theatre: 'theatre', Other: 'workshop' };
export const eventImage = (category, name = '') => {
  const image = category === 'Other' && /photo/i.test(name) ? 'photowalk' : artwork[category] ?? 'live-hero';
  return `${import.meta.env.BASE_URL}images/${image}.webp`;
};
