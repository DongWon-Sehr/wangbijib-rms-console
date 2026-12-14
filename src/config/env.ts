// Every value comes from .env (build-time VITE_* variables); vite.config.ts refuses to start without them.
const env = import.meta.env;
export const APP_ENV = env.VITE_APP_ENV as 'local' | 'dev' | 'prod';
export const API_BASE_URL = (env.VITE_API_BASE_URL as string).replace(/\/$/, '');
export const BOOKING_URL = (env.VITE_BOOKING_URL as string).replace(/\/$/, '');
