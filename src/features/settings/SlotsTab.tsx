import { formatApiError } from '../../api/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdminMe } from '../../api/queries';
import { BranchMultiSelect } from '../../components/ui/BranchMultiSelect';
import { useDialogLayer } from '../../components/ui/useDialogLayer';
import { confirmDialog } from '../../components/ui/ConfirmDialog';
import { confirmDiscard } from '../../components/ui/useUnsavedChangesGuard';
import { addDaysYmd, getTodayKst } from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { apiJson } from './api';
import { fetchEffectiveSlots, useEffectiveSlotsByBranch, type EffectiveBranchDay } from '../../api/queries';
import {
  bookedInSelection,
  datesBetween,
  isTenMinuteSlot,
  MAX_OVERRIDE_DATES,
  pivotSlots,
  presetSlotTimes,
  type SlotDefault,
  type SlotOverride,
  type SlotPreset,
} from './slots';
import { Spinner } from '../../components/ui/Spinner';
import { exitMotion, rejectSave } from '../../components/ui/motion';

interface Props {
  me: AdminMe;
  branches: Array<{ id: string; slug: string; nameI18n: { ko: string; en: string } }>;
  onResult: (msg: string | null, err: string | null) => void;
  /** Unsaved default-slot draft or override dialog edits (SettingsPage guards navigation). */
  onDirtyChange?: (dirty: boolean) => void;
}

export function SlotsTab({ me, branches, onResult, onDirtyChange }: Props) {
  const can = useCan(me);
  const qc = useQueryClient();
  // Same branch filter as the list and calendar: one branch = its slot table (editable), two or more = the
  // time × branch pivot of the checked branches (read-only). Opens on the branches this account can access
  // (ADMIN: 전체 지점 pivot; a one-branch MANAGER: their own table).
  const accessibleBranches = branches.filter((b) => can.canAccessBranch(b.id));
  const [picked, setPicked] = useState<string[] | null>(null);
  const selectedIds = picked ?? accessibleBranches.map((b) => b.id);
  const pivot = selectedIds.length > 1;
  const branchId = selectedIds.length === 1 ? selectedIds[0]! : '';
  const pivotBranches = accessibleBranches.filter((b) => selectedIds.includes(b.id));
  const canEditBranch = (id: string) => can.isManagerOrAbove && can.canAccessBranch(id);
  const [applyTo, setApplyTo] = useState<string[]>([]);

  const [date, setDate] = useState(getTodayKst);
  const canEdit = can.isManagerOrAbove && !!branchId && can.canAccessBranch(branchId);
  const pivotQ = useEffectiveSlotsByBranch(
    pivotBranches.map((x) => x.id),
    date,
    pivot,
  );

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
  const [overrideOpen, setOverrideOpen] = useState(false);

  const rows = draft ?? defaults;
  const [overrideDirty, setOverrideDirty] = useState(false);
  const dirty = draft !== null || (overrideOpen && overrideDirty);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  async function saveDefaults() {
    if (!draft) return;
    const removed = defaults.filter((d) => !draft.some((x) => x.slotTime === d.slotTime));
    if (
      removed.length > 0 &&
      !(await confirmDialog({
        message: `${removed.map((r) => r.slotTime).join(', ')} 시간대를 삭제하면 그 시간대의 임시 지정도 함께 삭제됩니다. 계속할까요?`,
        confirmLabel: '삭제하고 저장',
        tone: 'danger',
      }))
    ) {
      return;
    }
    const others = applyTo.filter((id) => id !== branchId && canEditBranch(id));
    if (
      others.length > 0 &&
      !(await confirmDialog({
        message:
          `선택한 다른 지점 ${others.length}곳(${others.map(nameOf).join(', ')})의 기본 슬롯 목록도 이 목록으로 교체됩니다. ` +
          '그 지점 목록에 있던 시간대가 빠지면 해당 시간대의 임시 지정도 삭제됩니다. 계속할까요?',
        confirmLabel: '교체하고 저장',
        tone: 'danger',
      }))
    ) {
      return;
    }
    setSavingDefaults(true);
    onResult(null, null);
    const slots = [...draft].sort((a, b) => a.slotTime.localeCompare(b.slotTime));
    const failures: string[] = [];
    let saved = 0;
    // Sequential PUTs (console-spec 4.4): one failure doesn't stop the rest; results are reported per branch.
    for (const id of [branchId, ...others]) {
      try {
        await apiJson(`/admin/slots/defaults?branchId=${id}`, { method: 'PUT', body: JSON.stringify({ slots }) });
        saved += 1;
        await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'slot-defaults', id] });
        await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'slot-overrides', id] });
      } catch (e) {
        failures.push(`${nameOf(id)}: ${formatApiError(e)}`);
      }
    }
    void qc.invalidateQueries({ queryKey: ['admin', 'slots'] });
    if (!failures.length) {
      setDraft(null);
      setApplyTo([]);
    }
    onResult(
      saved ? `기본 슬롯을 저장했습니다${others.length ? ` (${saved}개 지점)` : ''}.` : null,
      failures.length ? `저장 실패 — ${failures.join(' / ')}` : null,
    );
    setSavingDefaults(false);
  }

  const nameOf = (id: string) => branches.find((b) => b.id === id)?.nameI18n.ko ?? id;

  function addTime() {
    if (!draft || !isTenMinuteSlot(newTime) || draft.some((d) => d.slotTime === newTime)) return;
    setDraft([...draft, { slotTime: newTime, capacity: 1 }].sort((a, b) => a.slotTime.localeCompare(b.slotTime)));
    setNewTime('');
  }

  const overrideFor = (t: string) => (overridesQ.data ?? []).find((o) => o.slotTime === t);

  return (
    <div className="space-y-3 rounded-2xl border border-(--separator) bg-white p-4 text-xs" data-testid="slots-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-48" data-testid="slots-branch-select">
            <BranchMultiSelect
              branches={branches}
              selectedIds={selectedIds}
              onChange={async (next) => {
                if (!(await confirmDiscard(draft !== null))) return;
                setPicked(next);
                setDraft(null);
                setApplyTo([]);
              }}
            />
          </div>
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
            <span className={`w-12 text-center text-sm font-bold ${weekdayClass(date)}`} data-testid="slots-weekday">
              {weekdayOf(date)}요일
            </span>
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
              onClick={() => setOverrideOpen(true)}
              data-testid="open-batch-override-btn"
              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-900"
            >
              커스텀 슬롯 설정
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

      {!canEdit && !!branchId && (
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
      {draft && accessibleBranches.some((b) => b.id !== branchId && canEditBranch(b.id)) && (
        <fieldset className="flex flex-wrap items-center gap-2 rounded-lg border border-stone-200 px-3 py-2" data-testid="apply-to-branches">
          <legend className="px-1 font-semibold text-stone-700">선택 지점에 일괄 적용 (같은 슬롯 목록으로 교체)</legend>
          {accessibleBranches
            .filter((b) => b.id !== branchId && canEditBranch(b.id))
            .map((b) => (
              <label key={b.id} className="inline-flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={applyTo.includes(b.id)}
                  onChange={(e) => setApplyTo(e.target.checked ? [...applyTo, b.id] : applyTo.filter((x) => x !== b.id))}
                  className="accent-(--select-fg)"
                />
                {b.nameI18n.ko}
              </label>
            ))}
        </fieldset>
      )}

      {!selectedIds.length ? (
        <p className="py-8 text-center text-stone-400" data-testid="slots-no-branch">
          지점을 선택하세요. 두 곳 이상 고르면 지점별로 나란히 봅니다.
        </p>
      ) : pivot ? (
        <SlotsPivotTable
          branches={pivotBranches}
          date={date}
          rows={pivotQ.data ?? []}
          loading={pivotQ.isLoading}
        />
      ) : (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-center">
          <thead className="border-b border-stone-200 text-stone-500">
            <tr>
              <th className="py-2 pr-3 font-semibold">시간대</th>
              <th className="py-2 pr-3 font-semibold">기본 정원</th>
              <th className="py-2 pr-3 font-semibold">
                {date} <span className={weekdayClass(date)}>({weekdayOf(date)})</span> 적용 정원
              </th>
              {draft && <th className="py-2 font-semibold">삭제</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {defaultsQ.isLoading ? (
              <tr>
                <td colSpan={4}>
                  <Spinner className="py-8" />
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
                    {ov && effective > 0 && (
                      <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        임시 지정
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
                      <span data-testid={`slot-cell-${s.slotTime}`}>{label}</span>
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

      )}

      {overrideOpen && (
        <OverrideDialog
          branchId={branchId}
          date={date}
          allTimes={defaults.map((d) => d.slotTime)}
          defaultCaps={Object.fromEntries(defaults.map((d) => [d.slotTime, String(d.capacity)]))}
          initialCaps={Object.fromEntries(
            defaults.map((d) => [d.slotTime, String(overrideFor(d.slotTime)?.capacity ?? d.capacity)]),
          )}
          onClose={() => {
            setOverrideOpen(false);
            setOverrideDirty(false);
          }}
          onResult={onResult}
          onDirtyChange={setOverrideDirty}
        />
      )}
    </div>
  );
}

/** console-spec 4.4: time slot × branch pivot of effective capacity on one date. */
function SlotsPivotTable({
  branches,
  date,
  rows,
  loading,
}: {
  branches: Array<{ id: string; nameI18n: { ko: string } }>;
  date: string;
  rows: EffectiveBranchDay[];
  loading: boolean;
}) {
  const { times, cellFor } = pivotSlots(rows);
  if (loading) return <Spinner className="py-8" />;
  if (!times.length) return <p className="py-8 text-center text-stone-400">등록된 슬롯이 없습니다.</p>;
  return (
    <div className="overflow-x-auto" data-testid="slots-pivot">
      <table className="w-full text-center">
        <thead className="border-b border-stone-200 text-stone-500">
          <tr>
            <th className="sticky left-0 bg-white px-3 py-2 text-center font-semibold">
              {date} <span className={weekdayClass(date)}>({weekdayOf(date)})</span>
            </th>
            {branches.map((b) => (
              <th key={b.id} className="whitespace-nowrap px-2 py-2 text-center font-semibold">
                {b.nameI18n.ko.replace(/^왕비집\s*/, '')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {times.map((t) => (
            <tr key={t} className={t.endsWith(':00') ? 'border-t-2 border-stone-200' : ''}>
              <td className="sticky left-0 bg-white px-3 py-1.5 text-center font-mono font-bold text-stone-900">{t}</td>
              {branches.map((b) => {
                const c = cellFor(b.id, t);
                if (!c) return <td key={b.id} className="px-2" />;
                const closedByHours = c.source === 'OPERATING_HOURS';
                const label = closedByHours ? (
                  '영업시간 외'
                ) : (
                  <>
                    <span className="font-mono font-bold">{c.effectiveCapacity}</span>
                    {c.source === 'OVERRIDE' && c.effectiveCapacity > 0 && (
                      <span className="ml-1 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-bold text-amber-800">임시 지정</span>
                    )}
                    {c.effectiveCapacity === 0 && (
                      <span className="ml-1 rounded bg-stone-100 px-1 py-0.5 text-[10px] font-semibold text-stone-500">
                        {c.source === 'OVERRIDE' ? '임시 마감' : '마감'}
                      </span>
                    )}
                  </>
                );
                const testId = `pivot-cell-${b.id}-${t}`;
                return (
                  <td key={b.id} className="px-2 py-1 text-center">
                    <span data-testid={testId} className={closedByHours ? 'text-stone-400' : ''}>
                      {label}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-stone-500">셀 = 그 날짜에 적용되는 정원. 정원 변경은 지점을 하나만 선택한 뒤 커스텀 슬롯 설정에서 합니다.</p>
    </div>
  );
}

/** `2026-12-08` -> `화` (the date string is a KST calendar day, so UTC parsing keeps the weekday). */
const weekdayOf = (ymd: string) => '일월화수목금토'[new Date(`${ymd}T00:00:00Z`).getUTCDay()] ?? '';
const weekdayClass = (ymd: string) =>
  ({ 일: 'text-rose-600', 토: 'text-blue-600' })[weekdayOf(ymd)] ?? 'text-stone-900';

export interface OverrideDialogProps {
  branchId: string;
  date: string;
  allTimes: string[];
  /** Capacity now in effect per slot time on `date`, shown in each slot's input. */
  initialCaps?: Record<string, string>;
  /** The branch's default capacity per slot time; saving this value removes the override instead. */
  defaultCaps?: Record<string, string>;
  onClose: () => void;
  onResult: (msg: string | null, err: string | null) => void;
  onDirtyChange: (dirty: boolean) => void;
}

export function OverrideDialog({ branchId, date, allTimes, initialCaps = {}, defaultCaps = {}, onClose, onResult, onDirtyChange }: OverrideDialogProps) {
  const qc = useQueryClient();
  const [dateFrom, setDateFrom] = useState(date);
  const [dateTo, setDateTo] = useState(date);
  const [selected, setSelected] = useState<string[]>([]);
  const [capacity, setCapacity] = useState('0');
  // Per-slot capacity, starting from what is in effect on the viewed date.
  const [caps, setCaps] = useState<Record<string, string>>(initialCaps);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty =
    dateFrom !== date ||
    dateTo !== date ||
    selected.length > 0 ||
    capacity !== '0' ||
    allTimes.some((t) => (caps[t] ?? '') !== (initialCaps[t] ?? '')) ||
    reason !== '';
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const requestClose = async () => {
    if (!saving && (await confirmDiscard(dirty))) onClose();
  };
  const panelRef = useDialogLayer(true, () => void requestClose());

  const dates = datesBetween(dateFrom, dateTo);

  /** Saves every checked slot with its own capacity. */
  async function submit() {
    // Blocked: message in the dialog, red border on the fields at fault, and the dialog shakes.
    const reject = (message: string, selectors: string[] = []) => {
      rejectSave(panelRef.current, selectors.map((q) => panelRef.current?.querySelector(q)));
      setError(message);
    };
    if (!dates) return reject(`날짜 범위를 확인해 주세요 (최대 ${MAX_OVERRIDE_DATES}일).`, ['[aria-label="시작 날짜"]', '[aria-label="종료 날짜"]']);
    if (selected.length === 0) return reject('시간대를 1개 이상 선택해 주세요.');
    // One PATCH per distinct capacity: the API takes a single capacity per call.
    const groups = new Map<number | null, string[]>();
    for (const t of selected) {
      // An empty input on a checked slot is rejected below (NaN).
      // Default value = no override: send null so the row is removed (back to the default slot).
      const c = !caps[t] ? NaN : caps[t] === defaultCaps[t] ? null : Number(caps[t]);
      groups.set(c, [...(groups.get(c) ?? []), t]);
    }
    const badCap = (c: number | null) => c !== null && !(Number.isInteger(c) && c >= 0 && c <= 50);
    if ([...groups.keys()].some(badCap)) {
      return reject(
        '정원은 0~50 사이 정수여야 합니다. 체크한 시간대의 빈 칸을 확인해 주세요.',
        [...groups].filter(([c]) => badCap(c)).flatMap(([, ts]) => ts.map((t) => `[data-testid="slot-cap-${t}"]`)),
      );
    }
    const closing = groups.get(0) ?? [];
    setSaving(true);
    setError(null);
    try {
      // console-spec 4.4: closing slots that already hold bookings asks first (bookings are not cancelled).
      if (closing.length > 0) {
        const booked = bookedInSelection(
          await fetchEffectiveSlots([branchId], dates[0]!, dates[dates.length - 1]!),
          branchId,
          dates,
          closing,
        );
        const total = booked.reduce((n, b) => n + b.bookedTeams, 0);
        if (
          total > 0 &&
          !(await confirmDialog({
            title: '임시 마감',
            tone: 'danger',
            confirmLabel: '임시 마감',
            message:
            `기존 점유(확정 + 결제 진행 중) ${total}건이 있는 시간대를 임시 마감합니다.\n` +
              booked
                .slice(0, 10)
                .map((b) => `· ${b.date} ${b.slotTime} — ${b.bookedTeams}팀`)
                .join('\n') +
              (booked.length > 10 ? `\n· 외 ${booked.length - 10}개 시간대` : '') +
              '\n\n기존 예약은 자동 취소되지 않으며 신규 예약만 차단됩니다. 계속할까요?',
          }))
        ) {
          setSaving(false);
          return;
        }
      }
      for (const [cap, slotTimes] of groups) {
        await apiJson('/admin/slots/overrides', {
          method: 'PATCH',
          body: JSON.stringify({
            branchId,
            dates,
            slotTimes,
            capacity: cap,
            ...(reason.trim() ? { reason: reason.trim() } : {}),
          }),
        });
      }
      const cap = groups.size === 1 ? [...groups.keys()][0]! : undefined;
      await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'slot-overrides', branchId] });
      // Pivot, calendar and remaining-seat pickers read effective slots.
      void qc.invalidateQueries({ queryKey: ['admin', 'slots'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'calendar'] });
      onResult(
        cap === null
          ? '임시 지정을 해제했습니다 (기본값 복귀).'
          : cap === undefined
            ? `임시 지정을 저장했습니다 (${selected.length}개 시간대).`
            : `임시 지정을 저장했습니다 (정원 ${cap}).`,
        null,
      );
      onClose();
    } catch (e) {
      setError(formatApiError(e));
      setSaving(false);
    }
  }

  const applyPreset = (p: SlotPreset) => setSelected(presetSlotTimes(allTimes, p));
  // One row per hour ("11" -> 11:30, 11:40, ...), in the order the times arrive.
  const hourRows = [...new Set(allTimes.map((t) => t.slice(0, 2)))].map(
    (hour) => [hour, allTimes.filter((t) => t.startsWith(hour))] as const,
  );

  return (
    <div ref={exitMotion} className="motion-backdrop sheet-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="override-dialog-title"
        data-testid="override-dialog"
        className="motion-pop sheet max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white text-xs shadow-xl outline-none"
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 id="override-dialog-title" className="text-sm font-bold text-stone-900">
            커스텀 슬롯 설정
          </h2>
          <button type="button" onClick={requestClose} aria-label="닫기" className="rounded-full p-2.5 text-stone-500 hover:bg-black/5 sm:p-1.5">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3 p-5">
          {error && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
              {error}
            </div>
          )}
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
              {/* One flow above the grid: pick times (preset or hour row) -> set capacity -> apply. */}
              <div className="space-y-2 rounded-lg border border-stone-200 bg-stone-50 p-2.5" data-testid="slot-select-toolbar">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-16 shrink-0 font-semibold text-stone-700">① 시간대</span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="시간대 빠른 선택">
                    {/* One-shot presets (not a persistent choice), so plain bordered capsules like 초기화, not a segmented control. */}
                    <button type="button" onClick={() => applyPreset('lunch')} className="rounded-lg border border-stone-300 bg-white px-2 py-1 font-semibold">
                      점심 (17:00 이전)
                    </button>
                    <button type="button" onClick={() => applyPreset('afternoon')} className="rounded-lg border border-stone-300 bg-white px-2 py-1 font-semibold">
                      오후 (17:00 이후)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset('all')}
                      data-testid="preset-all"
                      className="rounded-lg border border-stone-300 bg-white px-2 py-1 font-semibold"
                    >
                      종일
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCaps(defaultCaps);
                      setSelected([]);
                    }}
                    data-testid="reset-caps-btn"
                    className="rounded-lg border border-stone-300 bg-white px-2 py-1 font-semibold"
                  >
                    초기화
                  </button>
                  <span className="text-stone-500">{selected.length}개 선택</span>
                </div>
                <label className="flex flex-wrap items-center gap-1.5">
                  <span className="w-16 shrink-0 font-semibold text-stone-700">② 정원</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    aria-label="정원 (일괄)"
                    data-testid="override-capacity"
                    className="w-16 rounded-lg border border-stone-200 bg-white px-2 py-1"
                  />
                  <button
                    type="button"
                    disabled={capacity === '' || selected.length === 0}
                    onClick={() => setCaps({ ...caps, ...Object.fromEntries(selected.map((t) => [t, capacity])) })}
                    data-testid="apply-cap-btn"
                    className="rounded-lg border border-stone-300 bg-white px-2 py-1 font-semibold disabled:opacity-40"
                  >
                    체크한 시간대에 적용
                  </button>
                  <span className="text-stone-500">0 = 마감</span>
                </label>
              </div>
              <div className="space-y-1">
                <p className="text-[11px] text-stone-500" data-testid="hour-toggle-hint">
                  왼쪽 <b className="font-semibold text-stone-700">○○시</b> 버튼을 누르면 그 시간의 칸이 한 번에 선택·해제됩니다. 칸을 하나씩 눌러 고를 수도 있습니다.
                </p>
                <div className="space-y-1 rounded-lg border border-stone-100 p-2" data-testid="batch-hour-rows">
                  {hourRows.map(([hour, times]) => {
                    const picked = times.filter((t) => selected.includes(t)).length;
                    const all = picked === times.length;
                    return (
                      <div key={hour} className="flex items-start gap-2">
                        {/* 3-state row toggle: none -> all, partial -> all, all -> none */}
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={all ? true : picked > 0 ? 'mixed' : false}
                          aria-label={`${hour}시 전체 선택`}
                          data-testid={`hour-toggle-${hour}`}
                          onClick={() =>
                            setSelected(all ? selected.filter((x) => !times.includes(x)) : [...new Set([...selected, ...times])])
                          }
                          className={`inline-flex min-w-14 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 font-semibold max-sm:min-h-8 ${
                            all
                              ? 'border-(--select-fg)/30 bg-(--select-bg) text-(--select-fg)'
                              : picked > 0
                                ? 'border-stone-400 bg-stone-100 text-stone-800'
                                : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                          }`}
                        >
                          <span className="flex h-3.5 w-3.5 items-center justify-center rounded-sm border border-current/40">
                            {picked > 0 && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                          </span>
                          {hour}시
                        </button>
                        <div className="flex flex-wrap gap-1">
                          {times.map((t) => (
                            <label key={t} className="inline-flex items-center gap-1 rounded bg-stone-50 px-1.5 py-0.5 font-mono">
                              <input
                                type="checkbox"
                                checked={selected.includes(t)}
                                onChange={(e) => setSelected(e.target.checked ? [...selected, t] : selected.filter((x) => x !== t))}
                                className="accent-(--select-fg)"
                              />
                              {t}
                              <input
                                type="number"
                                min={0}
                                max={50}
                                value={caps[t] ?? ''}
                                onChange={(e) => {
                                  setCaps({ ...caps, [t]: e.target.value });
                                  if (!selected.includes(t)) setSelected([...selected, t]);
                                }}
                                aria-label={`${t} 정원`}
                                data-testid={`slot-cap-${t}`}
                                className="w-9 rounded border border-stone-200 bg-white px-1 text-center max-sm:h-8"
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
          </>
          <input
            type="text"
            maxLength={200}
            placeholder="사유 (선택, 감사 로그 기록)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5"
          />
          <p className="rounded-lg bg-stone-50 px-3 py-2 text-[11px] text-stone-500">
            체크한 시간대만 저장됩니다. 초기화는 모든 칸을 기본 슬롯 정원으로 되돌리고 체크를 풉니다(화면만 바뀜).
            기본 정원과 같은 값으로 저장하면 그 날짜의 커스텀 설정이 해제됩니다. 정원 0은 신규 예약만 막으며 기존 확정
            예약은 자동 취소되지 않습니다.
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => void submit()}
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
