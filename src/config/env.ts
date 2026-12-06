export const APP_ENV = (import.meta.env.VITE_APP_ENV || 'local') as 'local' | 'dev' | 'prod';
export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1'
).replace(/\/$/, '');
export const BOOKING_URL = (
  import.meta.env.VITE_BOOKING_URL || 'http://localhost:5174'
).replace(/\/$/, '');
