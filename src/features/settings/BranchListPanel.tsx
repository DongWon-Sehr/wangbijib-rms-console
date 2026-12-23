import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatApiError } from '../../api/client';
import { apiJson } from './api';
import { bookingModeLabel } from './BranchForms';
import type { AdminBranch } from './branches';
import { BRANCH_MAP_EDIT_URL } from './SiteSettingsSwitch';

const MODE_STYLE: Record<string, string> = {
  ONLINE: 'bg-emerald-50 text-emerald-700',
  WALK_IN_ONLY: 'bg-amber-50 text-amber-700',
  HIDDEN: 'bg-stone-100 text-stone-500',
};

/**
 * Branches tab list (console-spec 4.6): every branch in booking-site order; a row opens its detail.
 * ADMIN can switch to order editing (drag or ↑↓) and save the whole order with `PUT /admin/branches/order`.
 */
export function BranchListPanel({
  branches,
  canReorder,
  onOpen,
  onDirtyChange,
  onSaved,
  onResult,
}: {
  branches: AdminBranch[];
  canReorder: boolean;
  onOpen: (branchId: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: () => Promise<unknown>;
  onResult: (msg: string | null, err: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [order, setOrder] = useState<AdminBranch[]>(branches);
  const [dragId, setDragId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mapNotice, setMapNotice] = useState(false);
  // Outside order editing the list follows the server (a branch added or renamed elsewhere).
  useEffect(() => {
    if (!editing) setOrder(branches);
  }, [branches, editing]);
  const changed = order.some((b, i) => b.id !== branches[i]?.id);
  useEffect(() => onDirtyChange(editing && changed), [editing, changed, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    setOrder((list) => {
      const next = [...list];
      next.splice(to, 0, next.splice(from, 1)[0]!);
      return next;
    });
  };
  const stopEditing = () => {
    setEditing(false);
    setOrder(branches);
  };
  const save = async () => {
    setBusy(true);
    onResult(null, null);
    try {
      await apiJson('/admin/branches/order', {
        method: 'PUT',
        body: JSON.stringify({ branchIds: order.map((b) => b.id) }),
      });
      await onSaved();
      setEditing(false);
      setMapNotice(true);
      onResult('지점 노출 순서를 저장했습니다.', null);
    } catch (e) {
      onResult(null, formatApiError(e));
      void onSaved(); // a stale list (BRANCH_LIST_MISMATCH) is refetched so [취소] shows the current one
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-(--separator) bg-white text-xs" data-testid="branch-list">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-4 py-3">
        <p className="text-stone-500">
          {editing ? (
            <span className="font-semibold text-stone-700">
              끌어서 놓거나 ↑↓ 로 순서를 바꾼 뒤 저장하세요.
            </span>
          ) : (
            <>지점 {branches.length}개</>
          )}
        </p>
        {canReorder &&
          (editing ? (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={stopEditing}
                disabled={busy}
                data-testid="branch-order-cancel"
                className="rounded-lg border border-stone-200 px-3 py-1.5 font-semibold text-stone-600 hover:bg-stone-50"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy || !changed}
                data-testid="branch-order-save"
                className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#731F2B] disabled:opacity-50"
              >
                순서 저장
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setMapNotice(false);
              }}
              disabled={branches.length < 2}
              data-testid="branch-order-edit"
              className="rounded-lg border border-stone-200 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              순서 편집
            </button>
          ))}
      </div>
      <ol data-testid="branch-rows">
        {order.map((b, i) => {
          const promo = b.promoTextI18n && Object.values(b.promoTextI18n).some(Boolean);
          const cells = (
            <>
              {canReorder && <span className="w-6 shrink-0 text-right font-mono text-stone-400">{i + 1}</span>}
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-stone-900">{b.nameI18n.ko}</span>
                <span className="ml-2 font-mono text-stone-400">/{b.slug}</span>
                {b.isNew && <span className="ml-2 rounded border border-blue-200 bg-blue-50 text-blue-800 px-1.5 py-0.5 text-[10px] font-semibold">신규오픈</span>}
                {promo && <span className="ml-1 rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#B03A0A]">프로모션</span>}
              </span>
              <span className="hidden w-20 shrink-0 text-right text-stone-500 sm:inline">최대 {b.maxPax}명</span>
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${MODE_STYLE[b.bookingMode] ?? MODE_STYLE.HIDDEN}`}>
                {bookingModeLabel(b.bookingMode)}
              </span>
            </>
          );
          return (
            <li
              key={b.id}
              data-testid={`branch-row-${b.id}`}
              className={`border-b border-stone-100 last:border-0 ${dragId === b.id ? 'opacity-40' : ''}`}
              draggable={editing}
              onDragStart={(e) => {
                if (!editing) return; // a text drag in the read-only list must not reorder it
                setDragId(b.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', b.id); // Firefox starts a drag only with data set
              }}
              onDrop={(e) => {
                if (dragId) e.preventDefault(); // keep Firefox from navigating to the dropped text
              }}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                const from = order.findIndex((x) => x.id === dragId);
                if (from !== i) move(from, i);
              }}
              onDragEnd={() => setDragId(null)}
            >
              {editing ? (
                <div className="flex items-center gap-3 px-4 py-2.5">
                  <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-stone-400" aria-hidden />
                  {cells}
                  <span className="flex shrink-0 gap-0.5">
                    <button
                      type="button"
                      onClick={() => move(i, i - 1)}
                      disabled={i === 0}
                      aria-label={`${b.nameI18n.ko} 위로`}
                      className="rounded p-1 text-stone-500 hover:bg-stone-100 disabled:opacity-30"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(i, i + 1)}
                      disabled={i === order.length - 1}
                      aria-label={`${b.nameI18n.ko} 아래로`}
                      className="rounded p-1 text-stone-500 hover:bg-stone-100 disabled:opacity-30"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpen(b.id)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-stone-50"
                >
                  {cells}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {mapNotice && (
        <p className="rounded-b-2xl border-t border-stone-100 bg-amber-50 px-4 py-3 font-semibold text-amber-800" data-testid="branch-map-notice">
          구글맵 커스텀 지도의 지점 핀 순서(번호)도 이 순서에 맞게 직접 바꿔 주세요. 예약 사이트 지도 핀 번호는 자동으로 바뀌지 않습니다.{' '}
          <a href={BRANCH_MAP_EDIT_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            구글맵 커스텀 지도 편집 ↗
          </a>
        </p>
      )}
    </div>
  );
}
