import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ApiError, formatApiError } from '../../api/client';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { apiJson } from './api';

// Mirrors the API route body limit (reservation-api.md 8.6).
export const MAX_CSV_BYTES = 10 * 1024 * 1024;

type ImportResult = {
  mode: 'preview' | 'apply';
  rows: number;
  inserted: number;
  existing: number;
  rejected: Array<{ row: number; id: string; reasons: string[] }>;
  paymentsInserted: number;
  byStatus: Record<string, number>;
  depositAmounts: { count: number; min: number | null; max: number | null; sum: number };
  krwSuspects: Array<{ row: number; id: string; amount: number; usd?: number }>;
  krwRateRequired: boolean;
  krwConverted: number;
  paxNeedsInput: Array<{ row: number; id: string; value: string }>;
  corrected: Array<{ row: number; id: string; from: string; to: string }>;
  phoneUnparsed: number;
  // shortcut: 전환기 전용, 레거시 환불 완료 후 삭제 (not in openapi: the route has no response schema)
  /** Already-imported reservations whose legacy deposit is corrected to CAPTURED (refund needed), by visit date. branch = slug, amount = USD. */
  depositCorrections?: Array<{ id: string; reservationCode: string; branch: string; visitDate: string; amount: number }>;
  /** Past-visit `confirm` rows left unchanged. */
  pastVisitDepositConfirm?: number;
  /** Already-imported reservations that get the `[이관] 레거시 예약` first line in private_notes (API v0.13.0+). */
  privateNoteMarkers?: Array<{ id: string; reservationCode: string }>;
  /** deposit_status pending, 9+ guests, before the deadline: 결제 대기 + payment-link mail (API v0.16.0+). */
  legacyDepositPending?: Array<{ id: string; reservationCode: string; branch: string; visitDate: string; amount: number; existing: boolean }>;
  /** Same rows past the deadline or the visit, or with no email: 결제 대기 without mail or auto-cancel, staff call. */
  legacyDepositManual?: Array<{ id: string; reservationCode: string; branch: string; visitDate: string; reason: 'PAST_VISIT' | 'DEADLINE_PASSED' | 'NO_EMAIL' }>;
};

const MANUAL_REASON_KO: Record<string, string> = { PAST_VISIT: '방문일 지남', DEADLINE_PASSED: '결제 기한 지남', NO_EMAIL: '이메일 없음' };

const STATUS_KO: Record<string, string> = { CONFIRMED: '확정', CANCELLED: '취소', NO_SHOW: '노쇼' };

export function migrationErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'LEGACY_CSV_MISSING_COLUMNS' && Array.isArray(e.details?.missingColumns)) {
      const cols = (e.details.missingColumns as string[]).map((c) => c.split('|').join(' 또는 '));
      return `필수 컬럼이 없습니다: ${cols.join(', ')}`;
    }
    if (e.code === 'LEGACY_KRW_RATE_REQUIRED') {
      const n = typeof e.details?.count === 'number' ? ` ${e.details.count}건` : '';
      return `원화 의심 금액${n}이 있어 적용 환율을 입력해야 합니다.`;
    }
    if (e.code === 'LEGACY_PAX_INPUT_REQUIRED') return '인원 입력이 필요한 행이 있습니다. 인원을 모두 입력한 뒤 미리보기를 다시 실행하세요.';
    if (e.code === 'LEGACY_CSV_EMPTY') return '데이터 행이 없는 빈 파일입니다.';
    if (e.code === 'FORBIDDEN_SUPER_ADMIN_ONLY') return '슈퍼 관리자만 사용할 수 있습니다.';
    if (e.code === 'LEGACY_IMPORT_FAILED') {
      const code = typeof e.details?.dbCode === 'string' ? ` (DB 오류 ${e.details.dbCode})` : '';
      return `가져오기에 실패해 전체 취소되었습니다. 저장된 데이터는 없습니다${code}.`;
    }
    if (e.status === 413) return '파일이 너무 큽니다. 10 MB 이하 파일만 올릴 수 있습니다.';
  }
  return formatApiError(e);
}

/** Super-admin legacy reservation CSV upload: preview (rolled back) then apply. The CSV stays in component state only. */
export function MigrationTab({ onResult }: { onResult: (msg: string | null, err: string | null) => void }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [applied, setApplied] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState<'read' | 'preview' | 'apply' | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [rate, setRate] = useState('');
  // Rows whose pax holds a phone number, kept across re-previews (a preview with overrides no longer lists them).
  const [paxRows, setPaxRows] = useState<ImportResult['paxNeedsInput']>([]);
  const [paxInputs, setPaxInputs] = useState<Record<string, string>>({});
  const [previewedKey, setPreviewedKey] = useState<string | null>(null);
  const rateNum = Number(rate);
  const rateValid = rate.trim() !== '' && Number.isFinite(rateNum) && rateNum > 0;
  const hasKrw = (preview?.krwSuspects.length ?? 0) > 0;
  const paxValue = (id: string) => {
    const n = Number(paxInputs[id]);
    return paxInputs[id]?.trim() && Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
  };
  const paxOverrides = Object.fromEntries(paxRows.flatMap((x) => (paxValue(x.id) === null ? [] : [[x.id, paxValue(x.id)!]])));
  const paxValid = Object.keys(paxOverrides).length === paxRows.length;
  const krwPerUsd = rateValid ? rateNum : undefined;
  const paramsKey = JSON.stringify([krwPerUsd, paxOverrides]);
  // Apply only what was previewed: the server reported nothing missing for exactly the current inputs.
  const applyReady =
    !!preview && !preview.krwRateRequired && preview.paxNeedsInput.length === 0 && previewedKey === paramsKey;
  const missing = [hasKrw && !rateValid && '적용 환율', !paxValid && '인원'].filter(Boolean).join('·');
  const hint = !preview || applyReady
    ? null
    : missing
      ? `${missing}을 입력한 뒤 미리보기를 다시 실행하세요.`
      : previewedKey !== paramsKey
        ? '입력값을 반영하려면 미리보기를 다시 실행하세요.'
        : null;

  async function onFile(file: File | undefined) {
    setCsv(null);
    setPreview(null);
    setApplied(null);
    setPaxRows([]);
    setPaxInputs({});
    onResult(null, null);
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      if (inputRef.current) inputRef.current.value = '';
      return onResult(null, '파일이 너무 큽니다. 10 MB 이하 파일만 올릴 수 있습니다.');
    }
    setBusy('read');
    try {
      setCsv(await file.text());
    } catch {
      onResult(null, '파일을 읽지 못했습니다. 다시 선택해 주세요.');
    } finally {
      setBusy(null);
    }
  }

  async function run(mode: 'preview' | 'apply') {
    if (!csv || busy) return;
    setBusy(mode);
    onResult(null, null);
    try {
      const r = await apiJson<ImportResult>('/admin/migration/reservations', {
        method: 'POST',
        body: JSON.stringify({ mode, csv, krwPerUsd, paxOverrides: paxRows.length ? paxOverrides : undefined }),
      });
      if (mode === 'preview') {
        setPreview(r);
        setPreviewedKey(paramsKey);
        const known = new Set(paxRows.map((x) => x.id));
        if (r.paxNeedsInput.some((x) => !known.has(x.id))) setPaxRows([...paxRows, ...r.paxNeedsInput.filter((x) => !known.has(x.id))]);
      } else {
        setCsv(null);
        setPreview(null);
        setPaxRows([]);
        setPaxInputs({});
        setApplied(r);
        setConfirmOpen(false);
        if (inputRef.current) inputRef.current.value = '';
        for (const key of ['reservations', 'reservation', 'calendar', 'analytics', 'slots']) {
          void qc.invalidateQueries({ queryKey: ['admin', key] });
        }
        onResult(`가져오기 완료: 신규 ${r.inserted}건 적재, 이미 있음 ${r.existing}건, 제외 ${r.rejected.length}건`, null);
      }
    } catch (e) {
      setConfirmOpen(false);
      onResult(null, migrationErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const btn = 'rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-40';
  const result = applied ?? preview;

  return (
    <div className="space-y-3" data-testid="migration-tab">
      <div className="space-y-3 rounded-2xl border border-(--separator) bg-white p-4 text-xs">
        <div>
          <h2 className="text-sm font-bold text-stone-900">예약 데이터 CSV 업로드</h2>
          <p className="mt-1 text-stone-600">
            이전 시스템의 예약 데이터를 가져옵니다. 먼저 미리보기로 결과를 확인한 뒤 가져오기를 실행하세요. 이미 있는 예약은
            건너뛰므로 같은 파일을 다시 올려도 중복되지 않습니다. 텔레그램은 발송되지 않고, 고객 메일은 예약금을 결제하지 않은 9인 이상 예약(결제 대기)의 결제 요청만 예약당 1회 발송됩니다.
          </p>
        </div>
        <details className="rounded-xl bg-stone-50 px-3 py-2" data-testid="migration-help">
          <summary className="cursor-pointer font-semibold text-stone-700">필수 컬럼</summary>
          <p className="mt-1.5 break-words text-stone-600">
            id, branch_id, reservation_date, customer_name, pax, status, booking_request_date 또는 created_at
            <br />첫 행은 컬럼명이어야 하며 순서는 상관없고, 그 밖의 컬럼은 무시합니다. 최대 10 MB.
          </p>
        </details>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          disabled={busy !== null}
          data-testid="migration-file"
          onChange={(e) => void onFile(e.target.files?.[0])}
          className="block w-full min-w-0 text-xs text-stone-700 file:mr-3 file:rounded-lg file:border-0 file:bg-stone-100 file:px-3 file:py-1.5 file:font-semibold file:text-stone-700"
        />
        {hasKrw && (
          <label className="block space-y-1" data-testid="migration-rate">
            <span className="block font-semibold text-stone-700">적용 환율 (실행일 기준, 원/USD)</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              disabled={busy !== null}
              placeholder="예: 1400"
              required
              aria-invalid={rate !== '' && !rateValid}
              data-testid="migration-rate-input"
              className="w-40 rounded-lg border border-stone-300 px-3 py-2 font-mono"
            />
            {rate !== '' && !rateValid ? (
              <span role="alert" className="block text-red-700">
                0보다 큰 숫자를 입력하세요.
              </span>
            ) : (
              <span className="block text-stone-500">원화 의심 금액 {preview!.krwSuspects.length}건 모두 이 환율로 USD 변환합니다.</span>
            )}
          </label>
        )}
        {paxRows.length > 0 && (
          <div data-testid="migration-pax">
            <h3 className="mb-1 font-semibold text-stone-800">인원 입력 필요 ({paxRows.length}건)</h3>
            <p className="mb-1.5 text-stone-600">
              원본 인원 칸에 전화번호 형식 값이 있습니다. 실제 인원(1~100)을 입력하세요. 원본 값은 전화번호(비어 있을 때)와 관리자 메모로 옮겨집니다.
            </p>
            <div className="max-h-64 overflow-auto rounded-xl border border-stone-200">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-stone-50 text-stone-500">
                  <tr>
                    {['행', 'ID', '원본 값', '인원'].map((h) => (
                      <th key={h} className="px-2.5 py-1.5 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paxRows.map((x) => {
                    const v = paxInputs[x.id] ?? '';
                    return (
                      <tr key={x.id} className="border-t border-stone-100 align-top">
                        <td className="px-2.5 py-1.5 text-stone-700">{x.row}</td>
                        <td className="break-all px-2.5 py-1.5 font-mono text-[11px] text-stone-700">{x.id}</td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-stone-700">{x.value}</td>
                        <td className="px-2.5 py-1">
                          <input
                            type="number"
                            inputMode="numeric"
                            min="1"
                            max="100"
                            step="1"
                            value={v}
                            onChange={(e) => setPaxInputs({ ...paxInputs, [x.id]: e.target.value })}
                            disabled={busy !== null}
                            required
                            aria-label={`${x.row}행 인원`}
                            aria-invalid={v !== '' && paxValue(x.id) === null}
                            data-testid={`migration-pax-input-${x.row}`}
                            className="w-16 rounded-lg border border-stone-300 px-2 py-1 font-mono aria-[invalid=true]:border-red-500"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {paxRows.some((x) => (paxInputs[x.id] ?? '') !== '' && paxValue(x.id) === null) && (
              <span role="alert" className="mt-1 block text-red-700">
                인원은 1~100 사이 정수로 입력하세요.
              </span>
            )}
          </div>
        )}
        {hint && (
          <p className="text-amber-700" data-testid="migration-hint">
            {hint}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!csv || busy !== null || (hasKrw && rate !== '' && !rateValid)}
            onClick={() => void run('preview')}
            data-testid="migration-preview"
            className={`${btn} border border-stone-300 bg-white text-stone-800 hover:bg-stone-50`}
          >
            {busy === 'preview' ? '확인 중...' : '미리보기'}
          </button>
          <button
            type="button"
            disabled={!csv || !applyReady || busy !== null}
            onClick={() => setConfirmOpen(true)}
            data-testid="migration-apply"
            className={`${btn} bg-[#8B2635] text-white hover:bg-[#7a2030]`}
          >
            가져오기
          </button>
        </div>
      </div>

      {result && <ResultView r={result} />}

      {confirmOpen && preview && (
        <ModalFrame title="예약 데이터 가져오기" onClose={() => setConfirmOpen(false)} busy={busy === 'apply'} testId="migration-confirm">
          <p className="text-stone-700">
            신규 <b>{preview.inserted.toLocaleString()}건</b>을 적재합니다. 이미 있는 {preview.existing.toLocaleString()}건과 제외 {preview.rejected.length}건은
            건너뜁니다. 텔레그램은 발송되지 않고, 고객 메일은 아래 예약금 결제 요청만 발송됩니다.
          </p>
          {(preview.legacyDepositPending?.length ?? 0) > 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900" data-testid="migration-confirm-legacy-pending">
              예약금을 결제하지 않은 9인 이상 예약 {preview.legacyDepositPending!.length}건을 <b>결제 대기</b>로 바꾸고 고객에게 예약금 결제
              링크 메일을 보냅니다. 방문 3일 전 23:59까지 결제하지 않으면 자동 취소됩니다.
            </p>
          )}
          {(preview.legacyDepositManual?.length ?? 0) > 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900" data-testid="migration-confirm-legacy-manual">
              결제 기한·방문일이 지났거나 이메일이 없는 {preview.legacyDepositManual!.length}건은 메일 없이 <b>결제 대기</b>로만 표시합니다(자동
              취소 없음). 고객에게 직접 연락해 주세요.
            </p>
          )}
          {(preview.depositCorrections?.length ?? 0) > 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900" data-testid="migration-confirm-captured">
              이미 가져온 예약 {preview.depositCorrections!.length}건의 예약금을 승인(환불 필요)으로 보정합니다.
            </p>
          )}
          {(preview.privateNoteMarkers?.length ?? 0) > 0 && (
            <p className="rounded-lg bg-stone-50 px-3 py-2 text-stone-700" data-testid="migration-confirm-markers">
              이미 가져온 예약 {preview.privateNoteMarkers!.length.toLocaleString()}건의 비공개 메모 첫 줄에 <b>[이관] 레거시 예약</b>을 추가합니다.
            </p>
          )}
          {preview.krwConverted > 0 && krwPerUsd !== undefined && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900" data-testid="migration-confirm-rate">
              원화 의심 금액 {preview.krwSuspects.length}건을 실행일 기준 환율 <b>₩{krwPerUsd.toLocaleString('en-US')}/USD</b>로 USD
              변환하고, 원화 금액은 관리자 메모에 남깁니다.
            </p>
          )}
          {Object.keys(paxOverrides).length > 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900" data-testid="migration-confirm-pax">
              인원 칸에 전화번호가 있던 {Object.keys(paxOverrides).length}건은 입력한 인원으로 적재하고, 원본 값은 관리자 메모에 남깁니다.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy === 'apply'}
              onClick={() => setConfirmOpen(false)}
              className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold"
            >
              취소
            </button>
            <button
              type="button"
              disabled={busy === 'apply'}
              onClick={() => void run('apply')}
              data-testid="migration-confirm-apply"
              className="rounded-lg bg-[#8B2635] px-3.5 py-1.5 font-semibold text-white disabled:opacity-40"
            >
              {busy === 'apply' ? '처리 중...' : '가져오기'}
            </button>
          </div>
        </ModalFrame>
      )}
    </div>
  );
}

function ResultView({ r }: { r: ImportResult }) {
  const isPreview = r.mode === 'preview';
  const stats: Array<[string, number, string]> = [
    ['전체 행', r.rows, 'rows'],
    [isPreview ? '신규 (적재 예정)' : '신규 적재', r.inserted, 'inserted'],
    ['이미 있음 (건너뜀)', r.existing, 'existing'],
    ['제외', r.rejected.length, 'rejected'],
    ['시각 보정', r.corrected.length, 'corrected'],
    ['예약금 이력 생성', r.paymentsInserted, 'payments'],
    ['전화번호 미인식', r.phoneUnparsed, 'phone'],
    ['원화 의심 금액', r.krwSuspects.length, 'krw'],
  ];
  const byStatus = Object.entries(r.byStatus);
  return (
    <div className="space-y-3 rounded-2xl border border-(--separator) bg-white p-4 text-xs" data-testid={`migration-result-${r.mode}`}>
      <h2 className="text-sm font-bold text-stone-900">{isPreview ? '미리보기 결과 (저장 안 됨)' : '가져오기 결과'}</h2>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map(([label, n, id]) => (
          <div key={id} className="rounded-xl bg-stone-50 px-3 py-2" data-testid={`migration-stat-${id}`}>
            <dt className="text-stone-500">{label}</dt>
            <dd className="text-base font-bold text-stone-900">{n.toLocaleString()}</dd>
          </div>
        ))}
      </dl>
      {byStatus.length > 0 && (
        <p className="text-stone-600">
          상태별: {byStatus.map(([s, n]) => `${STATUS_KO[s] ?? s} ${n}`).join(' · ')}
        </p>
      )}
      {r.rejected.length > 0 && (
        <Table
          title={`제외된 행 (${r.rejected.length})`}
          testId="migration-rejected"
          head={['행', 'ID', '사유']}
          rows={r.rejected.map((x) => [String(x.row), x.id, x.reasons.join(', ')])}
        />
      )}
      {r.krwSuspects.length > 0 && (
        <Table
          title={`원화 의심 금액 (${r.krwSuspects.length}건)`}
          testId="migration-krw"
          head={['행', 'ID', '원화 금액', '변환 USD']}
          rows={r.krwSuspects.map((x) => [
            String(x.row),
            x.id,
            `₩${x.amount.toLocaleString('en-US')}`,
            x.usd === undefined ? '환율 입력 필요' : `$${x.usd.toFixed(2)}`,
          ])}
        />
      )}
      {(r.depositCorrections?.length ?? 0) > 0 && (
        <Table
          title={`예약금 승인 보정 — 환불 필요 (${r.depositCorrections!.length}건)`}
          testId="migration-captured-corrections"
          head={['지점', '예약', '방문일', '금액']}
          rows={r.depositCorrections!.map((x) => [x.branch, x.reservationCode, x.visitDate, `$${x.amount.toFixed(2)}`])}
        />
      )}
      {(r.legacyDepositPending?.length ?? 0) > 0 && (
        <Table
          title={`결제 대기 — 결제 링크 메일 ${isPreview ? '발송 예정' : '발송'} (${r.legacyDepositPending!.length}건)`}
          testId="migration-legacy-pending"
          head={['지점', '예약', '방문일', '예약금', '구분']}
          rows={r.legacyDepositPending!.map((x) => [x.branch, x.reservationCode, x.visitDate, `$${x.amount.toFixed(2)}`, x.existing ? '기존 예약 보정' : '신규'])}
        />
      )}
      {(r.legacyDepositManual?.length ?? 0) > 0 && (
        <Table
          title={`결제 대기 — 메일 없음, 직원 연락 필요 (${r.legacyDepositManual!.length}건)`}
          testId="migration-legacy-manual"
          head={['지점', '예약', '방문일', '사유']}
          rows={r.legacyDepositManual!.map((x) => [x.branch, x.reservationCode, x.visitDate, MANUAL_REASON_KO[x.reason] ?? x.reason])}
        />
      )}
      {r.privateNoteMarkers !== undefined && (
        <p className="text-stone-600" data-testid="migration-private-note-markers">
          이관 표시(비공개 메모 첫 줄 <b>[이관] 레거시 예약</b>)를 {isPreview ? '추가할' : '추가한'} 기존 예약 {r.privateNoteMarkers.length.toLocaleString()}건
        </p>
      )}
      {r.pastVisitDepositConfirm !== undefined && (
        <p className="text-stone-600" data-testid="migration-past-confirm">
          방문일이 지난 확정(confirm) 행 {r.pastVisitDepositConfirm.toLocaleString()}건은 변경하지 않습니다.
        </p>
      )}
      {r.corrected.length > 0 && (
        <Table
          title={`시각 보정 (${r.corrected.length})`}
          testId="migration-corrected"
          head={['행', 'ID', '보정']}
          rows={r.corrected.map((x) => [String(x.row), x.id, `${x.from} → ${x.to}`])}
        />
      )}
    </div>
  );
}

function Table({ title, testId, head, rows }: { title: string; testId: string; head: string[]; rows: string[][] }) {
  return (
    <div data-testid={testId}>
      <h3 className="mb-1 font-semibold text-stone-800">{title}</h3>
      <div className="max-h-64 overflow-auto rounded-xl border border-stone-200">
        <table className="w-full text-left">
          <thead className="sticky top-0 bg-stone-50 text-stone-500">
            <tr>
              {head.map((h) => (
                <th key={h} className="px-2.5 py-1.5 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((cells, i) => (
              <tr key={i} className="border-t border-stone-100 align-top">
                {cells.map((c, j) => (
                  <td key={j} className={`px-2.5 py-1.5 text-stone-700 ${j === 1 ? 'break-all font-mono text-[11px]' : 'break-words'}`}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
