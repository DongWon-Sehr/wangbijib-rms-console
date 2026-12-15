import { useState } from 'react';
import { formatApiError } from '../../api/client';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { Select } from '../../components/ui/Select';
import { apiJson } from './api';
import { i18nFromForm, LANG_LABEL, LANGS, SLUG_PATTERN, type AdminBranch, type I18nText } from './branches';

const input = 'w-full rounded-lg border border-stone-200 px-2 py-1.5';

/** One labelled input per language, named `${name}.${lang}`; ko/en can be required (branch name). */
export function I18nFields({
  name,
  label,
  values,
  required = false,
  maxLength,
  multiline = false,
}: {
  name: string;
  label: string;
  values?: I18nText | null;
  required?: boolean;
  maxLength?: number;
  multiline?: boolean;
}) {
  return (
    <fieldset className="space-y-1 sm:col-span-4">
      <legend className="text-stone-500">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-4">
        {LANGS.map((lang) => (
          <label key={lang} className="space-y-0.5">
            <span className="text-[11px] text-stone-400">
              {LANG_LABEL[lang]}
              {required && (lang === 'ko' || lang === 'en') ? ' (필수)' : ''}
            </span>
            {multiline ? (
              <textarea
                name={`${name}.${lang}`}
                defaultValue={values?.[lang] ?? ''}
                rows={2}
                className={input}
              />
            ) : (
              <input
                type="text"
                name={`${name}.${lang}`}
                defaultValue={values?.[lang] ?? ''}
                maxLength={maxLength}
                required={required && (lang === 'ko' || lang === 'en')}
                className={input}
              />
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export const BOOKING_MODE_OPTIONS = [
  { value: 'ONLINE', label: 'SHOW_ACTIVE' },
  { value: 'WALK_IN_ONLY', label: 'SHOW_WALK-IN-ONLY' },
  { value: 'HIDDEN', label: 'HIDDEN' },
];

/** `[지점 추가]` (ADMIN): `POST /admin/branches` with the fields the API takes on create. */
export function CreateBranchDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (b: AdminBranch) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <ModalFrame title="지점 추가" onClose={onClose} busy={busy} testId="create-branch-dialog">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const optInt = (k: string) => (String(fd.get(k) ?? '').trim() === '' ? undefined : Number(fd.get(k)));
          setBusy(true);
          setError(null);
          apiJson<AdminBranch>('/admin/branches', {
            method: 'POST',
            body: JSON.stringify({
              slug: String(fd.get('slug')).trim(),
              nameI18n: i18nFromForm(fd, 'nameI18n'),
              address: String(fd.get('address') ?? '').trim(),
              googleMapLink: String(fd.get('googleMapLink') ?? '').trim() || null,
              displayOrder: optInt('displayOrder'),
              maxPax: optInt('maxPax'),
              bookingMode: String(fd.get('bookingMode')),
              holidayUsesSundayHours: fd.get('holidayUsesSundayHours') === 'on',
            }),
          })
            .then(onCreated)
            .catch((err: unknown) => setError(formatApiError(err)))
            .finally(() => setBusy(false));
        }}
      >
        <label className="block space-y-1">
          <span className="font-semibold text-stone-700">슬러그 (URL, 등록 후 변경 불가)</span>
          <input
            type="text"
            name="slug"
            required
            maxLength={50}
            pattern={SLUG_PATTERN}
            title="영문 소문자·숫자와 하이픈(-)만, 예: myeongdong-central"
            placeholder="myeongdong-central"
            data-testid="create-branch-slug"
            className={`${input} font-mono`}
          />
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          {LANGS.map((lang) => (
            <label key={lang} className="block space-y-1">
              <span className="font-semibold text-stone-700">
                지점명 ({LANG_LABEL[lang]}){lang === 'ko' || lang === 'en' ? ' *' : ''}
              </span>
              <input type="text" name={`nameI18n.${lang}`} required={lang === 'ko' || lang === 'en'} maxLength={100} className={input} />
            </label>
          ))}
        </div>
        <label className="block space-y-1">
          <span className="font-semibold text-stone-700">주소</span>
          <input type="text" name="address" maxLength={300} className={input} />
        </label>
        <label className="block space-y-1">
          <span className="font-semibold text-stone-700">Google Maps 링크 (길찾기)</span>
          <input type="url" name="googleMapLink" pattern="https://.*" placeholder="https://maps.app.goo.gl/..." className={`${input} font-mono`} />
        </label>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="block space-y-1">
            <span className="font-semibold text-stone-700">노출 상태</span>
            <Select name="bookingMode" defaultValue="HIDDEN" options={BOOKING_MODE_OPTIONS} className="w-full rounded-lg border-stone-200 bg-white px-2 py-1.5" />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold text-stone-700">노출 순서</span>
            <input type="number" name="displayOrder" min={0} max={999} className={input} />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold text-stone-700">최대 인원</span>
            <input type="number" name="maxPax" min={0} max={79} className={input} />
          </label>
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="holidayUsesSundayHours" className="h-4 w-4 accent-[#8B2635]" />
          <span>공휴일 일요일 영업시간 적용</span>
        </label>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
          등록하면 매일 11:30~21:00 영업시간과 10분 단위 슬롯(정원 1)이 만들어집니다. 영업시간·슬롯·지점 소개를 확인한 뒤 노출 상태를 바꾸세요.
        </p>
        {error && (
          <div role="alert" data-testid="create-branch-error" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold">
            취소
          </button>
          <button
            type="submit"
            disabled={busy}
            data-testid="create-branch-confirm"
            className="rounded-lg bg-[#8B2635] px-3.5 py-1.5 font-semibold text-white disabled:opacity-50"
          >
            {busy ? '등록 중...' : '등록'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
