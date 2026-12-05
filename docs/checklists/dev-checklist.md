# Wangbijib RMS Console — 개발 진행 체크리스트

**프로젝트명:** wangbijib-rms-console  
**문서 유형:** 개발 진행 체크리스트  
**버전:** Draft 0.26  
**최근작성일:** 2026.12.06 08:14:19
**상위 문서:** [전체 개발 체크리스트 (wangbijib-rms-api)](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/docs/checklists/dev-checklist.md)

> 단계 번호는 전체 체크리스트와 같다. 각 단계는 api의 해당 API가 준비된 뒤(`openapi.json` 갱신 후) 시작한다. 이 레포가 쓰지 않는 단계(1)는 생략한다.
>
> **현재 상태 (2026.12.05 17:02):** 0·2·3·4·5단계 구현 완료(예약 목록 필터 URL 동기화·페이지 크기·텔레그램 열·이메일 오류 칩 건수, 캘린더 일간 뷰·상태 토글·URL 동기화, 드로어 `VERSION_CONFLICT` 배너·잔여 슬롯 드롭다운·수동 템플릿 메일·텔레그램 대상/쿨다운·토큰 회전 확인·복사 버튼, 수동 예약 슬롯·언어·영문 이름 검증, 보증금 노쇼·취소 `depositAction` 선택 `Dialog`, Void·Refund 확인 `Dialog`, `Idempotency-Key`, `RETRYING`·타임아웃 복구, `409 REAUTHORIZATION_REQUIRED` 사전 차단, `VIEWER` 보증금·발송 이력 읽기 전용 포함, 모달 ESC·포커스 규칙, `/reservations/:id` 딥링크·로그인 후 복귀, `/logs` → `/activity-logs` 경로 정리, 영업시간·슬롯·날짜 지정 오버라이드 편집, `VIEWER` 설정 읽기 전용, 활동 로그 기간·대상·결과·검색 URL 필터·상세, 예약 발송 이력 전체 보기·상세, 사용자 승인(기본 `VIEWER`)·역할·지점 권한 편집 포함); 4단계 실서버(PayPal 샌드박스) 승인·환불 검증은 QA 대기. 구현분은 `dev` 자동 배포 완료(`wangbijib-rms-console-dev.pages.dev`, PR #17까지 머지). 단, DNS가 `dev-console.`로 연결되어 있어 `dev-admin.` CNAME 전환 후 실서버 OAuth 로그인 검증 필요. 헤더 SSE 상태·새로고침·텔레그램 미설정 배너·탭 간 로그아웃 전파·미저장 이탈 경고(`useBlocker`)·`<Can>` 매트릭스·`429` 안내, 통계 `/admin/analytics/overview` 이전·사용자 사전 등록 포함. api #48·#50 반영(`[재시도]` `DEAD` 작업 한정·`재시도 중` 다음 시도 시각, `텔레그램 실패 (N)` 칩, 긴 제공사 오류 요약, 공휴일 `관리자 지정` 배지·동기화 결과). 남은 작업: 6단계 운영(`prod`) 배포·직원 브리핑, 아래 블로커/보류 항목. **2026.12.06:** `feat/hide-unpaid-holds`(직원 화면 결제 대기·만료 예약 숨김, 텔레그램 배지 `TG` 접두어 제거) 구현 완료·커밋 전, 사용자 UI 검토 대기. 전체 진행·인수인계는 [api dev-checklist](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/dev/docs/checklists/dev-checklist.md) "현재 상태 및 인수인계" 절.
> 브랜치 규칙: `main`·`dev` 직접 push 금지. `dev`에서 작업 브랜치 → PR(base `dev`) → 머지(`dev` = Cloudflare Pages dev 배포, `main` = 운영).

---

## QA 실스택 (로컬, `pnpm test:e2e:live`)

로컬 API(`dev` 최신)·Postgres·콘솔/booking dev 서버에 모킹 없이 실행한 결과(2026.12.05 17:44 KST, desktop + mobile 스모크 38 통과·1 skip). 실행 방법은 [README 테스트](../../README.md#테스트) 절.

| 시나리오 | 결과 | 비고 |
|---|---|---|
| 비로그인 → `/login`, 딥링크 return-to 저장 | 통과 | 실제 OAuth 왕복 후 복귀는 수동 확인(dev) |
| `ADMIN`/`MANAGER`(지점 1개)/`VIEWER` 메뉴·액션·지점 범위, 로그아웃 | 통과 | |
| 목록 검색·상태/지점/기간 필터·페이지 크기 URL 유지·새로고침, 행 → `/reservations/:id` → ESC 복귀 | 통과 | |
| 드로어 수정(날짜·슬롯·인원·메모) 저장, 두 직원 동시 수정 `VERSION_CONFLICT` 배너·재조회 | 통과 | 버그 ① 수정 후 (#28) |
| 수동 예약 생성(언어·확정 메일 기록), ESC | 통과 | |
| 취소(보증금 없음)·취소 메일, 수동 메일(자동 템플릿)·타임라인 KST 시각, 이메일 오타 교정·토큰 회전 | 통과 | 버그 ② 수정 후 (#28) |
| 텔레그램 재발송 | 통과(제한) | 로컬은 chat ID 없음 → 발송 skip, 상태 `PENDING` 유지. 실제 발송은 dev 수동 확인 |
| 9인+ D-3 취소 `VOID`·고객 `/r/:token` 취소 표시 | 통과 | `FakePaymentAdapter` |
| 9인+ D-2 취소 `CAPTURE_50` → 100% 환불 `REFUNDED`, `DEPOSIT_CAPTURED` 메일 | 통과 | |
| 9인+ D-1 `MANAGER` 예외 `VOID`(사유) | 통과 | |
| 방문 해제(Void, `CONFIRMED` 유지), 지점 이동 시 가승인 이전(`TRANSFERRED`·`BOOKING_TRANSFERRED`) | 통과 | |
| 노쇼(DB로 방문 시각 과거 이동) `CAPTURE_100` → 50% 환불, 보증금 없는 노쇼 → `ADMIN` 확정 복구 | 통과 | |
| 캘린더 월 → 일, 주, 칩 → 드로어 → ESC 복귀, 취소 표시 토글 | 통과 | |
| 설정: 영업시간·기본 슬롯·날짜 오버라이드(+ESC)·수동 공휴일 추가/삭제·메일 템플릿 등록/삭제·텔레그램 HQ | 통과 | 버그 ③ 수정 후 (#28). 공휴일 API 동기화는 `DATA_GO_KR_SERVICE_KEY` 없음 → `400` 안내만 확인(실동기화 dev 수동) |
| 사용자: 사전 등록(지점 멀티셀렉트) → 역할·지점 수정 시 세션 즉시 무효화 → 비활성화(로그인 거부) → 재활성화, `PENDING` 거절·재심사·승인(+ESC) | 통과 | |
| 마지막 `ADMIN` 보호 | skip | 공유 로컬 DB에 활성 `ADMIN` 다수 — API 통합·모킹 E2E로 검증 |
| 활동 로그 검색·대상 필터 URL·새로고침, 상세 Diff(긴 텍스트)·예약 링크 | 통과 | 버그 ④ 수정 후 (#28) |
| 통계 개요 KPI(프리셋·직접 기간·집계 단위) | 통과 | |
| SSE: 새 공개 예약이 열린 목록·활동 피드에 실시간 표시, 다른 직원 수정이 열린 드로어에 반영 | 통과 | |
| 교차 앱: booking UI 예약 → 콘솔 실시간 표시, 관리자 취소·날짜/인원 변경 → 고객 `/r/:token` 반영 | 통과 | |

## 0. 뼈대

- [x] Vite + React + TypeScript 프로젝트 생성, 폴더 구조 ([console-spec.md](../console-spec.md) 5.1·5.2절)
- [ ] `.env.example` 기준 로컬 `.env` 설정 (5.5절)
- [x] `openapi.json` 기반 API 타입 생성, CI 드리프트 검증 (5.4절)
- [x] CI(`.github/workflows/ci.yml`): `check` 잡(typecheck·단위 테스트·빌드) + `e2e` 잡(Playwright, 데스크톱·모바일 chromium, API는 `page.route` 목, 실패 시 `playwright-report/`·`test-results/` 아티팩트)
- [x] 전역 레이아웃 `AppShell`, 라우팅 (3절)
- [x] TanStack Query 캐시 규칙·권한 가드 `useCan` 골격 (5.3절)
- [x] Cloudflare Pages 프로젝트 생성·GitHub Actions 배포 (`dev-admin.` CNAME 전환 대기)

## 2. 관리자 로그인 · 예약 관리

- [x] Google · Kakao 가입·승인 대기·로그인 흐름 (2.1절)
- [x] 역할별 메뉴·액션 매트릭스 (2.2절)
- [x] 예약 목록 뷰 — 검색·필터·개인 읽음 상태 (4.1절)
- [x] 예약 상세·수정 드로어 — 관리자 생성·수정(영문 이름 규칙, 정원 초과 허용 + 사유), 상태 변경, 지점 이동 (4.2절)
- [x] 캘린더 뷰 월·주·일 (4.3절)
- [x] 예약 목록 필터·검색·정렬·페이지·페이지 크기(50/100/200) URL 동기화(드로어 열고 닫아도 유지), 데스크톱 텔레그램 열·모바일 이슈 배지, 이메일 오류 칩 건수(`/admin/emails/bounced`)·날짜 무시·`지난 건 포함`, 보증금 필터 전체 상태 (4.1절)
- [x] 캘린더 일간 뷰(`view=day`), 취소·만료 표시 토글(기본 `CONFIRMED,PENDING_PAYMENT,NO_SHOW` — 2026.12.06 `취소 표시`·기본 `CONFIRMED,NO_SHOW`로 변경, 아래 직원 노출 범위 항목), `view`·`date`·`branchIds`·`showCancelled` URL 동기화, 월간 날짜 클릭 → 일간 (4.3절)
- [x] 목록 `텔레그램 실패 (N)` 칩 — `telegramStatus=FAILED,PARTIAL_FAILED` URL 파라미터(api #50), 건수는 헤더 Bell `failedTelegram`, 이메일 오류 칩과 같이 날짜 무시·`지난 건 포함` (4.1절)
- [x] 캘린더 일간 뷰 지점별 가로축 표(`/admin/slots/effective` 점유/정원·영업 외·오버라이드 점), 정원 클릭 오버라이드 빠른 수정 `Dialog`(`MANAGER+`), 월간 셀 점유/정원·보증금 건수·`날짜 지정` 배지 (4.3절)
- [ ] 직원 화면 노출 범위 (api `feat/hide-unpaid-holds` 연동) — 확정된 적 있는 예약만 표시: 목록 상태 필터 3종(`CONFIRMED`/`NO_SHOW`/`CANCELLED`, `결제 대기`·`만료` 옵션 제거), 상태 라벨·배지와 보증금 `PENDING` 라벨 제거, 캘린더 기본 `CONFIRMED,NO_SHOW`·`취소 표시` 토글(만료 없음), 월간 `점유`·주간 슬롯 헤더는 확정 예약만, 일간 셀·슬롯 탭 피벗·임시 마감 확인은 `GET /admin/slots/effective` 기준 범례 `점유(확정 + 결제 진행 중 임시 점유)/적용 정원`, `텔레그램 실패 (N)` 칩 건수 `CONFIRMED`만, 텔레그램 배지 `TG` 접두어 제거(툴팁·스크린 리더 `텔레그램 알림:`), e2e(`list-calendar`·`settings-logs`) 갱신 — 구현 완료, 커밋 전(UI 검토 대기) (4.1·4.3·4.4절)
- [x] 모달 ESC·포커스 규칙 — 공용 훅 `useDialogLayer`로 최상위 레이어만 ESC 닫힘, 요청 진행 중 ESC 무시, 포커스 트랩·초기 포커스·복귀, Dirty 수정 폼 닫기 확인, 배경 클릭으로 드로어 닫지 않음 (4.2절)
- [x] 예약 상세 딥링크 `/reservations/:id` — 목록·캘린더·Bell·활동 피드에서 push, 닫기 시 복귀, `4xx` 토스트 후 목록, 비로그인 진입 시 로그인 후 원래 경로 복귀 (3.2절)
- [x] 활동 로그 경로 `/activity-logs` (구 `/logs` 리다이렉트) (3.2절)
- [x] 미저장 이탈 경고 — Data Router(`createBrowserRouter`) 전환, 예약 드로어 Dirty 시 경로 이동(`useBlocker`, 뒤로 가기·링크)·새로고침/탭 닫기(`beforeunload`) 확인, 확인 시 편집 폐기 (5.3절 6항)
- [x] 설정 탭 미저장 경고 — 슬롯 기본값 초안·오버라이드 `Dialog`·지점 폼·메일 템플릿 입력, 경로 이동·새로고침·설정 탭 전환·`Dialog` 닫기 확인. 드로어와 함께 단일 `UnsavedChangesBlocker` + `useUnsavedChangesGuard` 레지스트리로 통합(React Router blocker 1개 제한) (5.3절 6항)
- [x] 드로어 보강 — `409 VERSION_CONFLICT` 충돌 배너 + `[최신 데이터 불러오기]`, 예약번호·이메일·연락처 복사, 잔여 슬롯 드롭다운(`/admin/slots/effective`, 마감은 초과 허용 시만), 고객명 영문 규칙(변경 시만 전송), 수동 템플릿 메일 `Dialog`(활성 템플릿·대체 지점 필수), 텔레그램 대상 체크박스·지점 채널 미설정 처리·60초 쿨다운·`429` 동기화, 이메일 교정 토큰 회전 확인, SSE 시 열린 상세·잔여 슬롯 재조회 (4.2절)
- [x] 수동 예약 모달 — 잔여 슬롯 드롭다운, 고객 언어 선택, 영문 이름 인라인 검증, 보증금 미적용 안내 (4.1절)
- [x] 에러 코드 → 안내 문구 매핑
- [x] 실서버 QA(로컬 실스택 Playwright) 발견 버그 수정 — ① 수정 폼 열린 동안 SSE·포커스 재조회가 입력값을 덮어쓰고 `PATCH`가 재조회된 최신 `version`을 보내 다른 직원 변경을 조용히 덮어쓰던 문제(편집 시작 시점 `version` 고정, 편집 중 재조회는 폼 유지, `[최신 데이터 불러오기]`는 폼을 최신 값으로 다시 채우고 새 `version` 고정), ② 발송 이력 타임라인 시각이 UTC 원문으로 표시되던 문제(KST 변환), ③ 설정 `apiJson`이 본문 없는 `DELETE`에도 `content-type: application/json`을 보내 Fastify `400`으로 공휴일·메일 템플릿 삭제가 실패하던 문제, ④ 활동 로그 필터 연속 변경 시 직전 필터(`search`)가 URL에서 사라지던 경합(함수형 `setSearchParams`). 회귀: `tests/e2e/drawer-gaps.spec.ts`·`tests/unit/live-qa-regressions.test.tsx` (4.2·4.4·4.5절)

## 3. 알림 · 실시간

- [x] SSE 구독 `GET /admin/events` — 캐시 무효화 (5.3절)
- [x] 헤더 SSE 상태 점(연결됨/재연결 중/연결 제한 — `401`·`429` 스트림 수 초과 시 세션 재확인·60초 후 재연결)·전역 새로고침 버튼, `ADMIN` 본사 텔레그램 채널 미설정 배너, `BroadcastChannel` 로그아웃·`401` 탭 전파, 조회 `429` 1회 지연 재시도·대기 시간 안내 (3.1절, 5.3절 3·5항)
- [x] 권한 가드 `canDo`/`useCan().can`/`<Can>` 액션 매트릭스 + 단위 테스트 (5.3절 4항)
- [x] 변경 하이라이트(목록 행·모바일 카드·캘린더 칩 3초 플래시, `changeType` 색상, `prefers-reduced-motion` 시 테두리), 탭 간 SSE 스트림 공유(Web Locks 리더 탭 1개만 스트림 + `BroadcastChannel` 이벤트·상태 전달, 리더 종료 시 다음 탭 승계) (5.3절 5항)
- [x] 헤더 "예약 알림" 활동 피드 및 이슈 Bell 팝오버
- [ ] 모바일 오버레이 잘림 수정 — Bell·예약 알림 팝오버가 360~412px에서 화면 왼쪽 밖으로, 740×360 가로 화면에서 아래로 잘리던 문제(버튼 기준 `fixed` 배치·`100dvh` 최대 높이·내부 스크롤·좁은 화면 배경 스크롤 잠금), `ModalFrame`·수동 예약 모달이 짧은 가로 화면에서 상단이 잘리던 문제(`max-h-full` + 본문 스크롤), 모달·드로어 열림 중 배경 스크롤 잠금(`useDialogLayer` `lockScroll`). 회귀: `tests/e2e/mobile-layout.spec.ts`(모바일 프로젝트 전용, 헬퍼 `tests/e2e/layout.ts`: 뷰포트 안·내부 스크롤·스크롤 잠금·가로 넘침) — 구현 완료, 커밋 전 (3.1·4.2절)
- [ ] 예약 알림 피드 항목 표시 — 변경 유형 배지(`신규`/`변경`/`취소`), 수행 주체(`고객`/`관리자`/`시스템`), 발생 시각 KST(오늘 `HH:mm`, 그 외 `MM/DD HH:mm`, 기존 UTC `slice` 버그 수정), 글자 크기 13~14px/12px. 회귀: `tests/e2e/shell-guards.spec.ts`·`tests/unit/rbac-and-kst.test.ts` — 구현 완료, 커밋 전 (3.1절)
- [x] 텔레그램 발송 상태 표시·수동 재발송·이메일 오타 교정 및 재발송

## 4. 9인 이상 보증금

- [x] 보증금 상세 — 결제 이력(`INITIAL` / `INCREMENTAL`), 상태 배지(`VOID_PENDING` 포함) (4.2절)
- [x] Void · 50%/100% 환불 · 실패 작업 재시도 처리 UI (4.2절) — Void 확인 `Dialog`(가승인액·수수료 $0), Refund 2단계 확인 `Dialog`(100%/50% 라디오·예상 환불액·사유 5자+), void·refund·retry `Idempotency-Key`(동작별 유지, 성공·`IDEMPOTENCY_MISMATCH` 시 교체), `409 CONFLICT` `details.reason` 문구 매핑. api #36 승인 구현 반영, 실서버 PayPal 샌드박스 승인·환불은 QA에서 검증 필요(검증 필요)
- [x] 노쇼·관리자 취소 시 위약금 선택(`depositAction`: VOID / CAPTURE_50 / CAPTURE_100) `DepositStatusDialog` — D-Day 정책 기본값·옵션별 예상 승인액·예외 경고, 노쇼 10분 유예 체크·`CAPTURE_100` 고정, 사유 5자+, 2단계 확인, `depositProcessing` `COMPLETED`/`RETRYING` 안내·`재시도 중` 배지, 응답 없음 시 `[상태 재조회]`, 노쇼 버튼 방문 +10분 ~ D+2 밖 비활성
- [x] `409 REAUTHORIZATION_REQUIRED` 전용 안내 + 예약 수정·지점 이동 폼 사전 경고·저장 차단(`(새 방문일 + 3일) 04:00 KST > depositExpiresAt`)
- [x] 보증금 결제 상세 — 실승인액·환불액·수수료·정산액, 만료일 `D-n`, D+3 자동 해제 안내, 최신 결제 건 + 접힌 이전 이력, 식별자 복사, `VIEWER`·미할당 지점 `MANAGER` 읽기 전용
- [x] `[재시도]` 는 상세 `depositJobs[]`(api #50)에 `DEAD` 작업이 있을 때만 노출 + `결제 처리 실패` 배지·오류(3줄, 전문은 툴팁), `PENDING`/`RUNNING` 작업은 `재시도 중` 배지 + 시도 횟수·다음 시도 시각·오류 (4.2절)

## 5. 운영 기능

- [x] 시스템 설정 — 지점·공휴일·메일 템플릿·텔레그램 채널·사용자 관리 (4.4절)
- [x] 설정 — 요일별 영업시간·브레이크타임 편집(프리셋·검증), 슬롯 탭(기본 슬롯 편집, 단일·다중 날짜 지정 오버라이드), `?tab=` URL 동기화 (4.4절)
- [x] 설정 — `VIEWER` 읽기 전용 접근(슬롯·지점·메일·공휴일 탭), 편집은 `MANAGER+` + 지점 권한 확인 (2.2·4.4절)
- [x] 활동 로그 뷰 (`ADMIN`) — `actorType`·`action`·`page` URL 동기화, 행 상세 `Dialog`(전체 `details`·`changesJson` Diff·원본 JSON), 예약 대상 `/reservations/:id` 링크 (4.5절)
- [x] 예약 드로어 이메일·텔레그램 발송 이력 — 최근 5건 + 전체 보기, 항목 상세 `Dialog`(잘림 없음) (4.2절)
- [x] 활동 로그 기간(기본 최근 7일)·대상 유형·결과·검색 필터 — api #35 반영 후 URL 동기화로 추가, 상세 `Dialog`에 `ip`·`changesJson` 표시 (4.5절)
- [x] 사용자 탭 — 상태 탭(대기 건수 배지), 승인 `Dialog`(역할 기본 `VIEWER`, `전체 지점` 또는 검색형 지점 멀티셀렉트·칩, `ADMIN`은 전 지점 안내), 역할·지점 수정 `Dialog`(같은 UI 재사용, 세션 무효화 안내), 거절(사유 5자+)·재심사·직접 승인(사유)·비활성화·재활성화(사유) 확인 `Dialog`, 마지막 활성 `ADMIN` 보호 표시, API 타입 재생성 (4.4절 탭 4)
- [x] 사용자 탭 `[사전 계정 등록]`(`POST /admin/users` — 이메일 소문자·이름·역할·지점, `409 EMAIL_ALREADY_REGISTERED`), `400 details.unknownBranchIds`·`409 INVALID_ACCOUNT_STATE` 안내 + `409` 시 목록 재조회 (4.4절 탭 4)
- [x] 통계 화면 `GET /admin/analytics/overview` 이전 — 레거시 필드(`count`·`depositAuthorizedUsd`) 사용 제거, api 별칭 `/admin/analytics` 제거 가능 (4.6절)
- [x] 예약 상세 `emailLogs[].providerMessageId`·전체 오류(최대 8KB, api #48) 반영 — 발송 이력 타임라인은 오류 3줄 요약(툴팁 전문), 항목 상세 `Dialog`에서 전문. 공휴일 탭 `adminOverride` `관리자 지정` 배지, `[동기화]` 결과(추가·갱신·비활성화 건수), `502 HOLIDAY_SYNC_FAILED` 안내 (4.2·4.4절)
- [x] 슬롯 탭 `전체 지점` 시간대 × 지점 피벗 표(`/admin/slots/effective`, 셀 클릭 오버라이드), 기본 슬롯 `선택 지점에 일괄 적용`(지점별 순차 `PUT`·결과), 임시 마감 시 기존 예약 건수 확인 창 (4.4절 탭 1)
- [x] 예약 통계 뷰 (4.6절) — 기간 프리셋·직접 지정(366일·순서 검증)·`groupBy`·지점 필터 URL 동기화, KPI 5종(비율 `null` → `—`), 추이·지점별·시간대별·국가별 표 + 막대
- [x] 통계 차트 Recharts 도입 — `AnalyticsPage` `React.lazy` 분리, 추이(누적 막대 + 예약율 선)·지점별·시간대별·국가별(상위 10 가로 막대) 차트 + 상세 표 (4.6절)
- [x] 통계 국가별 도넛(상위 5개국 + `기타`)·표 이모지 국기(`countryFlag`, 의존성 추가 없음) (4.6절)
- [x] 캘린더 월간 빈 날짜 배지 — api 월간 응답이 모든 날짜 × 지점·유효 정원(`slotCapacity`)을 담으므로 예약 없는 날 `점유 0/N`, 유효 정원 0인 날 `휴무` (4.3절)
- [x] 파비콘·apple-touch-icon — booking과 같은 로고(`public/favicon.png` 48px, `public/apple-touch-icon.png` 180px), CSP `img-src 'self'` 범위라 헤더 변경 없음

## 6. 전환

- [ ] prod Pages 배포, `admin.` CNAME
- [ ] 직원 가입 승인·역할별 권한 브리핑 (setup-checklist 3절)
- [ ] 레거시 화면 매핑표 확인 (6절)
