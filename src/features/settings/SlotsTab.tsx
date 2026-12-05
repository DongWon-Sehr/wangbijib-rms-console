import { formatApiError } from '../../api/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdminMe } from '../../api/queries';
import { useDialogLayer } from '../../components/ui/useDialogLayer';
import { confirmDiscard } from '../../components/ui/useUnsavedChangesGuard';
import { addDaysYmd, getTodayKst } from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { apiJson } from './api';
import {
  datesBetween,
  isTenMinuteSlot,
  MAX_OVERRIDE_DATES,
  presetSlotTimes,
  type SlotDefault,
  type SlotOverride,
  type SlotPreset,
} from './slots';

interface Props {
  me: AdminMe;
  branches: Array<{ id: string; nameI18n: { ko: string } }>;
  onResult: (msg: string | null, err: string | null) => void;
  /** Unsaved default-slot draft or override dialog edits (SettingsPage guards navigation). */
  onDirtyChange?: (dirty: boolean) => void;
}

export function SlotsTab({ me, branches, onResult, onDirtyChange }: Props) {
  const can = useCan(me);
  const qc = useQueryClient();
  const [pickedBranchId, setBranchId] = useState('');
  const branchId = pickedBranchId || branches[0]?.id || '';
  const [date, setDate] = useState(getTodayKst);
  const canEdit = can.isManagerOrAbove && !!branchId && can.canAccessBranch(branchId);

  const defaultsQ = useQuery({
    queryKey: ['admin', 'ops', 'slot-defaults', branchId],
    enabled: !!branchId,
    queryFn: () => apiJson<SlotDefault[]>(`/admin/slots/defaults?branchId=${branchId}`),
  });
  const overridesQ = useQuery({
    queryKey: ['admin', 'ops', 'slot-overrides', branchId, date],
    enabled: !!branchId,
    queryFn: () =>
      apiJson<SlotOverride[]>(`/admin/slots/overrides?branchId=${branchId}&dateFrom=${date}&dateTo=${date}`),
  });

  const defaults = defaultsQ.data ?? [];
  const [draft, setDraft] = useState<SlotDefault[] | null>(null);
  const [newTime, setNewTime] = useState('');
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [overrideTarget, setOverrideTarget] = useState<{ batch: boolean; slotTime?: string } | null>(null);

  const rows = draft ?? defaults;
  const [overrideDirty, setOverrideDirty] = useState(false);
  const dirty = draft !== null || (overrideTarget !== null && overrideDirty);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  async function saveDefaults() {
    if (!draft) return;
    const removed = defaults.filter((d) => !draft.some((x) => x.slotTime === d.slotTime));
    if (
      removed.length > 0 &&
      !window.confirm(
        `${removed.map((r) => r.slotTime).join(', ')} 시간대를 삭제하면 그 시간대의 날짜 지정 오버라이드도 함께 삭제됩니다. 계속할까요?`,
      )
    ) {
      return;
    }
    setSavingDefaults(true);
    onResult(null, null);
    try {
      await apiJson(`/admin/slots/defaults?branchId=${branchId}`, {
        method: 'PUT',
        body: JSON.stringify({ slots: [...draft].sort((a, b) => a.slotTime.localeCompare(b.slotTime)) }),
      });
      setDraft(null);
      await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'slot-defaults', branchId] });
      await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'slot-overrides', branchId] });
      onResult('기본 슬롯을 저장했습니다.', null);
    } catch (e) {
      onResult(null, formatApiError(e));
    } finally {
      setSavingDefaults(false);
    }
  }

  function addTime() {
    if (!draft || !isTenMinuteSlot(newTime) || draft.some((d) => d.slotTime === newTime)) return;
    setDraft([...draft, { slotTime: newTime, capacity: 1 }].sort((a, b) => a.slotTime.localeCompare(b.slotTime)));
    setNewTime('');
  }

  const overrideFor = (t: string) => (overridesQ.data ?? []).find((o) => o.slotTime === t);

  return (
    <div className="space-y-3 rounded-2xl border border-[#E7E2DA] bg-white p-4 text-xs" data-testid="slots-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={branchId}
            onChange={(e) => {
              if (!confirmDiscard(draft !== null)) return;
              setBranchId(e.target.value);
              setDraft(null);
            }}
            aria-label="지점 선택"
            data-testid="slots-branch-select"
            className="rounded-lg border border-stone-200 px-2 py-1.5"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nameI18n.ko}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setDate((d) => addDaysYmd(d, -1))}
              aria-label="이전 날짜"
              className="rounded-lg border border-stone-200 p-1.5"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              aria-label="조회 날짜"
              data-testid="slots-date"
              className="rounded-lg border border-stone-200 px-2 py-1"
            />
            <button
              type="button"
              onClick={() => setDate((d) => addDaysYmd(d, 1))}
              aria-label="다음 날짜"
              className="rounded-lg border border-stone-200 p-1.5"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setOverrideTarget({ batch: true })}
              data-testid="open-batch-override-btn"
              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-900"
            >
              날짜 지정 오버라이드 일괄 설정
            </button>
            {draft ? (
              <>
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="rounded-lg border border-stone-300 px-2.5 py-1.5 font-semibold"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={savingDefaults}
                  onClick={() => void saveDefaults()}
                  data-testid="save-defaults-btn"
                  className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                >
                  {savingDefaults ? '저장 중...' : '기본 슬롯 저장'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setDraft(defaults)}
                data-testid="edit-defaults-btn"
                className="rounded-lg border border-stone-300 px-2.5 py-1.5 font-semibold"
              >
                기본 슬롯 편집
              </button>
            )}
          </div>
        )}
      </div>

      {!canEdit && (
        <p className="rounded-lg bg-stone-50 px-3 py-2 text-stone-500" data-testid="slots-readonly-note">
          읽기 전용 — 슬롯 수정은 지점관리자 이상(할당 지점)만 가능합니다.
        </p>
      )}

      {draft && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-stone-50 px-3 py-2">
          <span className="text-stone-600">시간대 추가 (10분 단위)</span>
          <input
            type="time"
            step={600}
            value={newTime}
            onChange={(e) => setNewTime(e.target.value)}
            aria-label="추가할 시간대"
            data-testid="new-slot-time"
            className="rounded-lg border border-stone-200 px-2 py-1 font-mono"
          />
          <button
            type="button"
            disabled={!isTenMinuteSlot(newTime) || draft.some((d) => d.slotTime === newTime)}
            onClick={addTime}
            data-testid="add-slot-btn"
            className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-semibold disabled:opacity-40"
          >
            + 시간대 추가
          </button>
          <span className="text-[11px] text-stone-500">정원 0 = 상시 마감, 기본 1팀</span>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-left">
          <thead className="border-b border-stone-200 text-stone-500">
            <tr>
              <th className="py-2 pr-3 font-semibold">시간대</th>
              <th className="py-2 pr-3 font-semibold">기본 정원</th>
              <th className="py-2 pr-3 font-semibold">{date} 적용 정원</th>
              {draft && <th className="py-2 font-semibold">삭제</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {defaultsQ.isLoading ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-stone-400">
                  불러오는 중...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-stone-400">
                  등록된 슬롯이 없습니다.
                </td>
              </tr>
            ) : (
              rows.map((s) => {
                const ov = overrideFor(s.slotTime);
                const effective = ov ? ov.capacity : s.capacity;
                const label = (
                  <>
                    <span className="font-mono font-bold">{effective}</span>
                    {ov && (
                      <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        날짜 지정
                      </span>
                    )}
                    {effective === 0 && (
                      <span className="ml-1.5 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-500">
                        {ov ? '임시 마감' : '마감'}
                      </span>
                    )}
                  </>
                );
                return (
                  <tr key={s.slotTime} data-testid={`slot-row-${s.slotTime}`}>
                    <td className="py-2 pr-3 font-mono font-bold text-stone-900">{s.slotTime}</td>
                    <td className="py-2 pr-3">
                      {draft ? (
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={s.capacity}
                          onChange={(e) =>
                            setDraft(
                              draft.map((d) =>
                                d.slotTime === s.slotTime
                                  ? { ...d, capacity: Math.max(0, Math.min(50, Number(e.target.value) || 0)) }
                                  : d,
                              ),
                            )
                          }
                          aria-label={`${s.slotTime} 기본 정원`}
                          className="w-20 rounded-lg border border-stone-200 px-2 py-1"
                        />
                      ) : (
                        <span className="font-mono">{s.capacity}</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {canEdit && !draft ? (
                        <button
                          type="button"
                          onClick={() => setOverrideTarget({ batch: false, slotTime: s.slotTime })}
                          data-testid={`slot-cell-${s.slotTime}`}
                          className={`rounded-lg border px-2 py-1 text-left hover:bg-stone-50 ${
                            ov ? 'border-amber-300' : 'border-stone-200'
                          }`}
                        >
                          {label}
                        </button>
                      ) : (
                        <span data-testid={`slot-cell-${s.slotTime}`}>{label}</span>
                      )}
                    </td>
                    {draft && (
                      <td className="py-2">
                        <button
                          type="button"
                          onClick={() => setDraft(draft.filter((d) => d.slotTime !== s.slotTime))}
                          aria-label={`${s.slotTime} 삭제`}
                          className="rounded p-1 text-rose-600 hover:bg-rose-50"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {overrideTarget && (
        <OverrideDialog
          branchId={branchId}
          date={date}
          allTimes={defaults.map((d) => d.slotTime)}
          slotTime={overrideTarget.slotTime}
          current={overrideTarget.slotTime ? overrideFor(overrideTarget.slotTime) : undefined}
          onClose={() => {
            setOverrideTarget(null);
            setOverrideDirty(false);
          }}
          onResult={onResult}
          onDirtyChange={setOverrideDirty}
        />
      )}
    </div>
  );
}

interface OverrideDialogProps {
  branchId: string;
  date: string;
  allTimes: string[];
  /** Set for the single-cell dialog; undefined = multi-date batch dialog. */
  slotTime?: string;
  current?: SlotOverride;
  onClose: () => void;
  onResult: (msg: string | null, err: string | null) => void;
  onDirtyChange: (dirty: boolean) => void;
}

function OverrideDialog({ branchId, date, allTimes, slotTime, current, onClose, onResult, onDirtyChange }: OverrideDialogProps) {
  const qc = useQueryClient();
  const batch = !slotTime;
  const [dateFrom, setDateFrom] = useState(date);
  const [dateTo, setDateTo] = useState(date);
  const [selected, setSelected] = useState<string[]>(slotTime ? [slotTime] : []);
  const [capacity, setCapacity] = useState(String(current?.capacity ?? 0));
  const [reason, setReason] = useState(current?.reason ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty =
    dateFrom !== date ||
    dateTo !== date ||
    selected.join() !== (slotTime ?? '') ||
    capacity !== String(current?.capacity ?? 0) ||
    reason !== (current?.reason ?? '');
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const requestClose = () => {
    if (!saving && confirmDiscard(dirty)) onClose();
  };
  const panelRef = useDialogLayer(true, requestClose);

  const dates = batch ? datesBetween(dateFrom, dateTo) : [date];

  async function submit(cap: number | null) {
    if (!dates) return setError(`날짜 범위를 확인해 주세요 (최대 ${MAX_OVERRIDE_DATES}일).`);
    if (selected.length === 0) return setError('시간대를 1개 이상 선택해 주세요.');
    if (cap !== null && !(Number.isInteger(cap) && cap >= 0 && cap <= 50)) {
      return setError('정원은 0~50 사이 정수여야 합니다.');
    }
    setSaving(true);
    setError(null);
    try {
      await apiJson('/admin/slots/overrides', {
        method: 'PATCH',
        body: JSON.stringify({
          branchId,
          dates,
          slotTimes: selected,
          capacity: cap,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        }),
      });
      await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'slot-overrides', branchId] });
      onResult(
        cap === null
          ? '날짜 지정 오버라이드를 해제했습니다 (기본값 복귀).'
          : `날짜 지정 오버라이드를 저장했습니다 (정원 ${cap}).`,
        null,
      );
      onClose();
    } catch (e) {
      setError(formatApiError(e));
      setSaving(false);
    }
  }

  const applyPreset = (p: SlotPreset) => setSelected(presetSlotTimes(allTimes, p));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="override-dialog-title"
        data-testid="override-dialog"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white text-xs shadow-xl outline-none"
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 id="override-dialog-title" className="text-sm font-bold text-stone-900">
            {batch ? '날짜 지정 오버라이드 일괄 설정' : `${date} ${slotTime} 오버라이드`}
          </h2>
          <button type="button" onClick={requestClose} aria-label="닫기" className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3 p-5">
          {error && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
              {error}
            </div>
          )}
          {batch && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-stone-700">날짜 범위</span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  aria-label="시작 날짜"
                  className="rounded-lg border border-stone-200 px-2 py-1"
                />
                ~
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  aria-label="종료 날짜"
                  data-testid="batch-date-to"
                  className="rounded-lg border border-stone-200 px-2 py-1"
                />
                <span className="text-stone-500">{dates ? `${dates.length}일` : `최대 ${MAX_OVERRIDE_DATES}일`}</span>
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => applyPreset('lunch')} className="rounded-lg border border-stone-300 px-2 py-1 font-semibold">
                    점심 (17:00 이전)
                  </button>
                  <button type="button" onClick={() => applyPreset('afternoon')} className="rounded-lg border border-stone-300 px-2 py-1 font-semibold">
                    오후 (17:00 이후)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('all')}
                    data-testid="preset-all"
                    className="rounded-lg border border-stone-300 px-2 py-1 font-semibold"
                  >
                    종일
                  </button>
                  <button type="button" onClick={() => setSelected([])} className="rounded-lg px-2 py-1 text-stone-500 underline">
                    선택 해제
                  </button>
                </div>
                <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto rounded-lg border border-stone-100 p-2">
                  {allTimes.map((t) => (
                    <label key={t} className="inline-flex items-center gap-1 rounded bg-stone-50 px-1.5 py-0.5 font-mono">
                      <input
                        type="checkbox"
                        checked={selected.includes(t)}
                        onChange={(e) => setSelected(e.target.checked ? [...selected, t] : selected.filter((x) => x !== t))}
                        className="accent-[#8B2635]"
                      />
                      {t}
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}
          <label className="flex items-center gap-2">
            <span className="font-semibold text-stone-700">정원</span>
            <input
              type="number"
              min={0}
              max={50}
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              data-testid="override-capacity"
              className="w-20 rounded-lg border border-stone-200 px-2 py-1"
            />
            <span className="text-stone-500">0 = 임시 마감</span>
          </label>
          <input
            type="text"
            maxLength={200}
            placeholder="사유 (선택, 감사 로그 기록)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5"
          />
          <p className="rounded-lg bg-stone-50 px-3 py-2 text-[11px] text-stone-500">
            기본값 복귀(해제)를 선택하면 오버라이드 행이 삭제되어 평소 기본 슬롯 정원으로 돌아갑니다. 특정 날짜만
            마감하려면 정원을 0으로 저장하세요. 임시 마감은 신규 예약만 막으며 기존 확정 예약은 자동 취소되지
            않습니다.
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => void submit(null)}
              data-testid="override-clear-btn"
              className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold disabled:opacity-50"
            >
              기본값 복귀(해제)
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void submit(0)}
              data-testid="override-close-btn"
              className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 font-semibold text-rose-800 disabled:opacity-50"
            >
              임시 마감(0)
            </button>
            <button
              type="button"
              disabled={saving || capacity === ''}
              onClick={() => void submit(Number(capacity))}
              data-testid="override-save-btn"
              className="rounded-lg bg-[#8B2635] px-3.5 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              {saving ? '저장 중...' : '저장'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
