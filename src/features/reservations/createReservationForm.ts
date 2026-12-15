import { isValidE164, toE164 } from '../../utils/phone';
import { guestNameError } from './guestName';

// Same check as the booking site guest form (trim + lowercase, then local@domain.tld).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trimmed, lowercased email, or null when it is not a complete address. */
export function normalizeEmail(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  return EMAIL_RE.test(v) ? v : null;
}

export interface CreateReservationFields {
  branchId: string;
  reservedDate: string;
  slotTime: string;
  pax: string;
  guestName: string;
  guestEmail: string;
  dialCode: string;
  localPhone: string;
  allowOverbooking: boolean;
  reason: string;
}

export function isValidPax(pax: string): boolean {
  const n = Number(pax);
  return pax.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= 100;
}

/** Every field `POST /admin/reservations` requires is filled and valid (plus the overbooking reason when allowed). */
export function isCreateFormComplete(f: CreateReservationFields): boolean {
  return (
    !!f.branchId &&
    !!f.reservedDate &&
    !!f.slotTime &&
    isValidPax(f.pax) &&
    !guestNameError(f.guestName) &&
    normalizeEmail(f.guestEmail) !== null &&
    isValidE164(toE164(f.dialCode, f.localPhone)) &&
    (!f.allowOverbooking || f.reason.trim() !== '')
  );
}
