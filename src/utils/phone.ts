// Phone input helpers copied from wangbijib-rms-booking `src/utils/phone.ts` (same E.164 rules as the booking site).
// ISO -> calling code from libphonenumber-js metadata, inlined so the console needs no extra dependency.
// shortcut: static snapshot of libphonenumber-js codes, regenerate if a country code changes.
const DIAL_DATA =
  'AC:247 AD:376 AE:971 AF:93 AG:1 AI:1 AL:355 AM:374 AO:244 AR:54 AS:1 AT:43 AU:61 AW:297 AX:358 ' +
  'AZ:994 BA:387 BB:1 BD:880 BE:32 BF:226 BG:359 BH:973 BI:257 BJ:229 BL:590 BM:1 BN:673 BO:591 BQ:599 ' +
  'BR:55 BS:1 BT:975 BW:267 BY:375 BZ:501 CA:1 CC:61 CD:243 CF:236 CG:242 CH:41 CI:225 CK:682 CL:56 ' +
  'CM:237 CN:86 CO:57 CR:506 CU:53 CV:238 CW:599 CX:61 CY:357 CZ:420 DE:49 DJ:253 DK:45 DM:1 DO:1 ' +
  'DZ:213 EC:593 EE:372 EG:20 EH:212 ER:291 ES:34 ET:251 FI:358 FJ:679 FK:500 FM:691 FO:298 FR:33 ' +
  'GA:241 GB:44 GD:1 GE:995 GF:594 GG:44 GH:233 GI:350 GL:299 GM:220 GN:224 GP:590 GQ:240 GR:30 GT:502 ' +
  'GU:1 GW:245 GY:592 HK:852 HN:504 HR:385 HT:509 HU:36 ID:62 IE:353 IL:972 IM:44 IN:91 IO:246 IQ:964 ' +
  'IR:98 IS:354 IT:39 JE:44 JM:1 JO:962 JP:81 KE:254 KG:996 KH:855 KI:686 KM:269 KN:1 KP:850 KR:82 ' +
  'KW:965 KY:1 KZ:7 LA:856 LB:961 LC:1 LI:423 LK:94 LR:231 LS:266 LT:370 LU:352 LV:371 LY:218 MA:212 ' +
  'MC:377 MD:373 ME:382 MF:590 MG:261 MH:692 MK:389 ML:223 MM:95 MN:976 MO:853 MP:1 MQ:596 MR:222 MS:1 ' +
  'MT:356 MU:230 MV:960 MW:265 MX:52 MY:60 MZ:258 NA:264 NC:687 NE:227 NF:672 NG:234 NI:505 NL:31 NO:47 ' +
  'NP:977 NR:674 NU:683 NZ:64 OM:968 PA:507 PE:51 PF:689 PG:675 PH:63 PK:92 PL:48 PM:508 PR:1 PS:970 ' +
  'PT:351 PW:680 PY:595 QA:974 RE:262 RO:40 RS:381 RU:7 RW:250 SA:966 SB:677 SC:248 SD:249 SE:46 SG:65 ' +
  'SH:290 SI:386 SJ:47 SK:421 SL:232 SM:378 SN:221 SO:252 SR:597 SS:211 ST:239 SV:503 SX:1 SY:963 ' +
  'SZ:268 TA:290 TC:1 TD:235 TG:228 TH:66 TJ:992 TK:690 TL:670 TM:993 TN:216 TO:676 TR:90 TT:1 TV:688 ' +
  'TW:886 TZ:255 UA:380 UG:256 US:1 UY:598 UZ:998 VA:39 VC:1 VE:58 VG:1 VI:1 VN:84 VU:678 WF:681 WS:685 ' +
  'XK:383 YE:967 YT:262 ZA:27 ZM:260 ZW:263';

export interface CountryDialCode {
  iso: string;
  flag: string;
  name: string;
  dial: string;
}

const PRIORITY_ISOS = ['US', 'JP', 'TW', 'HK', 'SG', 'CN', 'KR', 'CA', 'GB', 'AU'];

/** Booking site default (+1, US). */
export const DEFAULT_COUNTRY_ISO = 'US';

function isoToFlag(iso: string): string {
  return iso.toUpperCase().replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));
}

function buildAllCountries(): CountryDialCode[] {
  const names = typeof Intl.DisplayNames !== 'undefined' ? new Intl.DisplayNames(['ko'], { type: 'region' }) : null;
  const list = DIAL_DATA.split(' ').map((pair) => {
    const [iso, code] = pair.split(':') as [string, string];
    return { iso, flag: isoToFlag(iso), name: names?.of(iso) ?? iso, dial: `+${code}` };
  });
  const rank = new Map(PRIORITY_ISOS.map((iso, i) => [iso, i]));
  return list.sort((a, b) => {
    const ra = rank.get(a.iso);
    const rb = rank.get(b.iso);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return a.name.localeCompare(b.name, 'ko');
  });
}

export const COUNTRY_DIAL_CODES: CountryDialCode[] = buildAllCountries();

/** Korean country name for a guest's ISO code (staff never see the code); '' when unknown or missing. */
export function countryName(iso: string | null | undefined): string {
  return (iso && COUNTRY_DIAL_CODES.find((c) => c.iso === iso)?.name) || '';
}

export function dialCodeOf(iso: string): string {
  return COUNTRY_DIAL_CODES.find((c) => c.iso === iso)?.dial ?? '';
}

const E164_RE = /^\+[1-9]\d{6,14}$/;

/** Dial code + local number -> E.164 (non-digits and leading zeros of the local number dropped). */
export function toE164(dialCode: string, localNumber: string): string {
  const dialDigits = dialCode.replace(/[^\d]/g, '');
  const localDigits = localNumber.replace(/[^\d]/g, '').replace(/^0+/, '');
  return `+${dialDigits}${localDigits}`;
}

export function isValidE164(phone: string): boolean {
  return E164_RE.test(phone.trim());
}

/**
 * E.164 -> country + local number for the split input. Longest matching dial code wins; when countries share it
 * (+1, +44, +7 …) `preferIso` (the reservation's country) is used if it matches, else the first in list order.
 * Not E.164: the default country with the raw value as the local part, so nothing typed is lost.
 */
export function splitE164(phone: string, preferIso?: string | null): { iso: string; local: string } {
  const digits = phone.trim();
  if (!digits.startsWith('+')) return { iso: preferIso && dialCodeOf(preferIso) ? preferIso : DEFAULT_COUNTRY_ISO, local: digits };
  for (let len = 3; len >= 1; len--) {
    const dial = digits.slice(0, len + 1);
    const matches = COUNTRY_DIAL_CODES.filter((c) => c.dial === dial);
    if (matches.length === 0) continue;
    const iso = matches.find((c) => c.iso === preferIso)?.iso ?? matches[0]!.iso;
    return { iso, local: digits.slice(len + 1) };
  }
  return { iso: DEFAULT_COUNTRY_ISO, local: digits.slice(1) };
}
