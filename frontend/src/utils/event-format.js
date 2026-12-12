export const categories = ['Concert', 'Conference', 'Sports', 'Theatre', 'Other'];
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const dateAndTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const money = (amount) => currency.format(amount / 100);
export const eventDate = (date) => dateAndTime.format(new Date(date));

const artwork = { Conference: 'conference', Sports: 'sports', Theatre: 'theatre' };
export const eventImage = (category) => `${import.meta.env.BASE_URL}images/${artwork[category] ?? 'live-hero'}.webp`;
