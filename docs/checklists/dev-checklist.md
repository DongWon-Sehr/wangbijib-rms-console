# Wangbijib RMS Console — 개발 진행 체크리스트

**프로젝트명:** wangbijib-rms-console  
**문서 유형:** 개발 진행 체크리스트  
**버전:** Draft 0.78
**최근작성일:** 2026.12.18 13:46:14
**상위 문서:** [전체 개발 체크리스트 (wangbijib-rms-api)](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/docs/checklists/dev-checklist.md)

> 단계 번호는 전체 체크리스트와 같다. 각 단계는 api의 해당 API가 준비된 뒤(`openapi.json` 갱신 후) 시작한다. 이 레포가 쓰지 않는 단계(1)는 생략한다.
>
> **현재 상태 (2026.12.18):** `dev`·`main`(운영) 모두 배포 중 — 첫 운영 릴리스 #48(2026.12.07), 공식 오픈 2026.12.16. dev 는 1.1.0(예약금 `결제 대기`(`DEPOSIT_PENDING`)·직원 생성 9인 이상 결제 요청 안내·방문 2시간 전 9인 이상 제한, dev 반영 2026.12.18, 운영 배포 전). 운영 최신은 1.0.2(운영 반영 2026.12.18 — 1.0.2 텔레그램 채널 이름 `통합 예약알림`·`시스템알림`, 1.0.1 잔여 권한 액션 정리·CI PR 전용). 그 전 운영 반영 2026.12.17(#140/#141 — 1.0.0 정식 버전 표기(기능 변경 없음), 0.27.0 `전 지점 지도` 카드 구글맵 커스텀 지도 편집 링크·`[순서 저장]` 후 핀 순서 안내, 슬롯 정원 배지 `임시 마감`/`임시 지정` 정리(`날짜 지정` 배지·캘린더 임시 지정 표시 제거), 0.26.0 지점 목록 → 상세 구조·`ADMIN` `[순서 편집]` 으로 예약 사이트 지점 노출 순서 저장(API 0.25.0), 0.25.0 예약 상세 `프로모션 (예약 시 적용)`·메일 변수 `[[promo]]`(API 0.23.0); 운영 반영 2026.12.16 — 0.24.0 지점별 `공휴일 일요일 영업시간 적용` 체크박스 삭제(공휴일은 항상 일요일 영업시간, API 0.21.0), 0.23.0 전환기 박스 `[Squarespace 결제 확인]`(레거시 대기 예약금을 이전 Squarespace 결제로 기록), 0.22.2 예약 목록에서 헤더 알림으로 상세를 열면 뒤 목록이 비던 문제 수정, 0.22.1 텔레그램 링크로 새로 열어 읽어도 `예약 알림` 배지가 남던 문제 수정, 0.22.0 예약 목록 업무 프리셋 `신규 예약`·`오늘 방문`, 0.21.0 헤더 `이슈 알림` → `시스템 알림`·예약금 미결제 항목, 0.20.0 헤더 `예약 알림` 읽음 = 예약 읽음·배지 `20+`, 0.19.2 `[카톡 전송]` 마지막 줄 `- 예약번호: WBJ-…`(내부 UUID 대신), 0.19.1 예약금 패널 자동 해제 안내 `방문일+1 밤 12시`, 0.19.0 Danger Zone `예약 삭제`(`ADMIN`), 0.18.0 `레거시 대기` 배지·예약금 필터 6묶음, 0.17.0 미열람 `NEW` 배지·`전체 읽음`, 0.16.1 `[카톡 전송]` 을 전환기 박스 안으로(박스는 `ADMIN` 모든 예약), 0.16.0 `[카톡 전송]` 모든 예약·PC 카톡 팝업 CSP `form-action *.kakao.com`, 0.15.0 헤더 알림 항목별 숨김·전체 비우기·탭 제목 알림 수·Kakao CSP·`DEV 환경` 배지 등, 0.14.0 `방문완료` 상태 배지·필터. 2026.12.15 반영: #85 0.10.0 예약금 패널 마스킹 카드 표시·#87 0.11.0·0.11.1 `change_summary` 변수 칩·0.12.0 Danger Zone·메일 로그 전 역할 공개·수동 예약 폼 개편·0.12.1 Danger Zone 버튼 이름 단순화·0.13.0 레거시 전환기 작업 박스·예약금 실패 재처리·`예약금 환불` 이름 포함). Stripe 관련 화면(`결제 연동 관리` 탭·결제사 한 번에 한 곳, `카드 등록`·`가승인 실패` 상태, 자동 취소 기한 안내, 결제사 표시 `ADMIN` 전용)은 완료됐다. OpenAPI 타입 CI 드리프트 검증(0절)과 지점 신규 등록·지점 정보 편집·공휴일 이름 수정 화면(5절)은 2026.12.15 v0.11.0 으로 구현했다(운영 반영 2026.12.15). 남은 작업: 해외 카드 결제 통계 직접 구현(5절, 지금은 Apps Script `iframe` — 데이터가 이 시스템 DB·API 에 없어 데이터 원천 결정이 먼저), 직원 가입 승인·권한 브리핑(6절). 레거시 화면 매핑표는 2026.12.18 문서 점검에서 현행화했다.
>
> **이전 기록 (2026.12.05 17:02 기준):** 0·2·3·4·5단계 구현 완료(예약 목록 필터 URL 동기화·페이지 크기·텔레그램 열·이메일 오류 칩 건수, 캘린더 일간 뷰·상태 토글·URL 동기화, 드로어 `VERSION_CONFLICT` 배너·잔여 슬롯 드롭다운·수동 템플릿 메일·텔레그램 대상/쿨다운·토큰 회전 확인·복사 버튼, 수동 예약 슬롯·영문 이름 검증, 예약금 노쇼·취소 `depositAction` 선택 `Dialog`, Void·Refund 확인 `Dialog`, `Idempotency-Key`, `RETRYING`·타임아웃 복구, `409 REAUTHORIZATION_REQUIRED` 사전 차단, `VIEWER` 예약금·발송 이력 읽기 전용 포함, 모달 ESC·포커스 규칙, `/reservations/:id` 딥링크·로그인 후 복귀, `/logs` → `/activity-logs` 경로 정리, 영업시간·슬롯·날짜 지정 오버라이드 편집, `VIEWER` 설정 읽기 전용, 활동 로그 기간·대상·결과·검색 URL 필터·상세, 예약 발송 이력 전체 보기·상세, 사용자 승인(기본 `VIEWER`)·역할·지점 권한 편집 포함); 4단계 실서버(PayPal 샌드박스) 승인·환불 검증은 QA 대기. 구현분은 `dev` 자동 배포 완료(`wangbijib-rms-console-dev.pages.dev`, PR #17까지 머지). 단, ~~DNS가 `dev-console.`로 연결되어 있어 `dev-admin.` CNAME 전환 후~~ 실서버 OAuth 로그인 검증 필요(`dev-admin.` CNAME 연결·응답은 2026.12.15 확인). 헤더 SSE 상태·새로고침·텔레그램 미설정 배너·탭 간 로그아웃 전파·미저장 이탈 경고(`useBlocker`)·`<Can>` 매트릭스·`429` 안내, 통계 `/admin/analytics/overview` 이전·사용자 사전 등록 포함. api #48·#50 반영(`[재시도]` `DEAD` 작업 한정·`재시도 중` 다음 시도 시각, `텔레그램 실패 (N)` 칩, 긴 제공사 오류 요약, 공휴일 `관리자 지정` 배지·동기화 결과). 남은 작업: 6단계 운영(`prod`) 배포·직원 브리핑, 아래 블로커/보류 항목. **2026.12.06:** `feat/hide-unpaid-holds`(직원 화면 결제 대기·만료 예약 숨김, 텔레그램 배지 `TG` 접두어 제거) 구현 완료·커밋 전, 사용자 UI 검토 대기. 같은 날 `feat/shared-select`(공용 `Select`로 네이티브 `<select>` 교체, 상태 배지 색 통일, 목록 머리글 가운데 정렬)도 구현 완료·커밋 전, UI 검토 대기. 전체 진행·인수인계는 [api dev-checklist](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/dev/docs/checklists/dev-checklist.md) "현재 상태 및 인수인계" 절.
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
| 수동 예약 생성(확정 메일 기록), ESC | 통과 | |
| 취소(예약금 없음)·취소 메일, 수동 메일(자동 템플릿)·타임라인 KST 시각, 이메일 오타 교정·토큰 회전 | 통과 | 버그 ② 수정 후 (#28) |
| 텔레그램 재발송 | 통과(제한) | 로컬은 chat ID 없음 → 발송 skip, 상태 `PENDING` 유지. 실제 발송은 dev 수동 확인 |
| 9인+ D-3 취소 `VOID`·고객 `/r/:token` 취소 표시 | 통과 | `FakePaymentAdapter` |
| 9인+ D-2 취소 `CAPTURE_50` → 100% 환불 `REFUNDED`, `DEPOSIT_CAPTURED` 메일 | 통과 | |
| 9인+ D-1 `MANAGER` 예외 `VOID`(사유) | 통과 | |
| 방문 해제(Void, `CONFIRMED` 유지), 지점 이동 시 가승인 이전(`TRANSFERRED`·`BOOKING_TRANSFERRED`) | 통과 | |
| 노쇼(DB로 방문 시각 과거 이동) `CAPTURE_100` → 50% 환불, 예약금 없는 노쇼 → `ADMIN` 확정 복구 | 통과 | |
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
- [x] `.env.example` 기준 로컬 `.env` 설정 (5.5절)
- [x] `openapi.json` 기반 API 타입 생성(`pnpm api:gen` → `src/api/schema.d.ts`) (5.4절)
- [x] OpenAPI 타입 CI 드리프트 검증(2026.12.15, v0.11.0) — `pnpm api:check`(`api:gen` 후 `git diff --exit-code src/api/schema.d.ts`), `api:gen` 원본은 `OPENAPI_SPEC_URL`(기본 형제 저장소 `openapi.json`), CI `check` 잡은 공개 api 저장소 `dev` 브랜치 `openapi.json` raw 주소를 넘김. 함께 `schema.d.ts` 를 api `dev` 기준으로 재생성(`DEPOSIT_HOLD_PLACED` 시스템 메일 코드 추가 — 화면 변경 없음) (5.4절)
- [x] CI(`.github/workflows/ci.yml`): `check` 잡(typecheck·단위 테스트·빌드) + `e2e` 잡(Playwright, 데스크톱·모바일 chromium, API는 `page.route` 목, 실패 시 `playwright-report/`·`test-results/` 아티팩트)
- [x] CI 실행 시점 정리(2026.12.14): `dev` 대상 PR 과 `dev` 배포 직전에만 실행, 릴리스 PR(`dev` → `main`)과 `main` 배포에서는 같은 코드를 다시 검사하지 않음
- [x] 전역 레이아웃 `AppShell`, 라우팅 (3절)
- [x] 설정 탭 이름 `… 관리` 통일(`사용자 승인` → `사용자 관리`), Google Maps Embed URL 칸에 퍼가기 HTML 붙여 넣으면 `src` 만 추출 (`settings-logs.spec.ts`)
- [x] 설정 `결제 연동 관리` 탭(`ADMIN`): PayPal·Stripe 켜기(연동 확인 통과 시)·끄기, 마지막 1곳 끄기 차단, 키 없는 결제사 안내 (`settings-logs.spec.ts`)
- [x] 설정 `지점 · 영업시간 관리` 탭 맨 위 `전 지점 지도` 스위치(`ADMIN`, 2026.12.14): 예약 사이트 Step 1의 전 지점 지도 켜기·끄기 (`settings-logs.spec.ts`)
- [x] 설정 `결제 연동 관리` 탭 변경(2026.12.14): 결제사는 한 번에 한 곳(`이 결제사로 바꾸기`, 사용 중인 곳은 끄기 없음), PayPal·Stripe 공식 로고(`public/brand/`, 변형 없이 사용) (`settings-logs.spec.ts`)
- [x] 캘린더 주간·일간 뷰 점유/정원 숫자 제거, 날짜에 요일 표기; 공통 `Spinner`; 로그아웃 아이콘 `Power` (2026.12.14, `list-calendar.spec.ts`)
- [x] 메일 템플릿 미리보기 로고 깨짐 수정: CSP `img-src` 에 api·예약 사이트 도메인 추가(로고는 api 가 제공하고 `API_PUBLIC_URL` 설정 전에는 예약 사이트 사본, 미리보기 iframe 이 콘솔 CSP 를 물려받음) (2026.12.14)
- [x] CSP `img-src` 에서 예약 사이트 도메인 제거: 메일 로고는 발송·미리보기 모두 api 만 제공(api 0.5.2 에서 예약 사이트 사본 대체 로직 삭제) (2026.12.14)
- [x] 환경변수 기본값 제거(2026.12.14): `.env` 만 읽고 필수 값이 없으면 실행·빌드·테스트 중단(`checkEnv`), `.env.example` 간소화, CI 는 `.env.example` 복사
- [x] GNB 브랜드: 앱 로고 이미지, 로고·앱 이름 클릭 시 홈 이동 (`account-gnb.spec.ts`)
- [x] 앱 버전 표기: 로고 옆 `v<package.json version>`(`app-version`), 자체 툴팁에 `UI`·`API` 버전 두 줄(`GET /health` `version`), ⓘ 아이콘 클릭 시 다른 곳을 클릭할 때까지 고정 — `AGENTS.md` "앱 버전" 규칙
- [x] TanStack Query 캐시 규칙·권한 가드 `useCan` 골격 (5.3절)
- [x] Cloudflare Pages 프로젝트 생성·GitHub Actions 배포 (`dev-admin.` CNAME 연결 완료, 응답 확인 2026.12.15)

## 2. 관리자 로그인 · 예약 관리

- [x] Google · Kakao 가입·승인 대기·로그인 흐름 (2.1절)
- [x] 역할별 메뉴·액션 매트릭스 (2.2절)
- [x] 예약 목록 뷰 — 검색·필터·개인 읽음 상태 (4.1절)
- [x] 미열람 `NEW` 배지(레거시 `N` 모양, 예약번호 오른쪽, 데스크톱·모바일)와 `전체 읽음` 버튼·확인 창(`POST /admin/reservations/read-all`) — e2e `new-badge-read-all.spec.ts`
- [x] 예약 상세·수정 드로어 — 관리자 생성·수정(영문 이름 규칙, 정원 초과 허용 + 사유), 상태 변경, 지점 이동 (4.2절)
- [x] 캘린더 뷰 월·주·일 (4.3절)
- [x] 예약 목록 필터·검색·정렬·페이지·페이지 크기(50/100/200) URL 동기화(드로어 열고 닫아도 유지), 데스크톱 텔레그램 열(2026.12.06 제거 — 아래 UI 피드백 항목)·모바일 이슈 배지(예약금·메일 반송), 이메일 오류 칩 건수(`/admin/emails/bounced`)·날짜 무시·`지난 건 포함`, 예약금 필터 전체 상태 (4.1절)
- [x] 캘린더 일간 뷰(`view=day`), 취소·만료 표시 토글(기본 `CONFIRMED,PENDING_PAYMENT,NO_SHOW` — 2026.12.06 `취소 표시`·기본 `CONFIRMED,NO_SHOW`로 변경, 아래 직원 노출 범위 항목), `view`·`date`·`branchIds`·`showCancelled` URL 동기화, 월간 날짜 클릭 → 일간 (4.3절)
- [x] 목록 `텔레그램 실패 (N)` 칩 — `telegramStatus=FAILED,PARTIAL_FAILED` URL 파라미터(api #50), 건수는 헤더 Bell `failedTelegram`, 이메일 오류 칩과 같이 날짜 무시·`지난 건 포함` (4.1절) — *2026.12.06 칩 제거(아래 UI 피드백 항목), 현재 코드에 없음*
- [x] 캘린더 일간 뷰 지점별 가로축 표(`/admin/slots/effective` 점유/정원·영업 외·오버라이드 점), 월간 셀 예약금 건수·`날짜 지정` 배지 (4.3절) *(v0.27.0 에서 제거 — `임시 마감`/`임시 지정`)*
- [x] 직원 화면 노출 범위 (api #64 연동, console #39) — 확정된 적 있는 예약만 표시: 목록 상태 필터 3종(`CONFIRMED`/`NO_SHOW`/`CANCELLED`, `결제 대기`·`만료` 옵션 제거), 상태 라벨·배지와 예약금 `PENDING` 라벨 제거, 캘린더 기본 `CONFIRMED,NO_SHOW`·`취소 표시` 토글(만료 없음), 월간 `점유`·주간 슬롯 헤더는 확정 예약만, 일간 셀·슬롯 탭 피벗·임시 마감 확인은 `GET /admin/slots/effective` 기준 범례 `점유(확정 + 결제 진행 중 임시 점유)/적용 정원`, `텔레그램 실패 (N)` 칩 건수 `CONFIRMED`만, 텔레그램 배지 `TG` 접두어 제거(툴팁·스크린 리더 `텔레그램 알림:`), e2e(`list-calendar`·`settings-logs`) 갱신 — dev·prod 배포 (4.1·4.3·4.4절)
- [x] 헤더 알림 지우기·전체 비우기 + 탭 제목 알림 수(v0.15.0, api 0.13.0 연동, dev·운영 반영 2026.12.16): 두 팝오버 항목별 `✕`·`전체 비우기`(확인 `Dialog`), `['admin','notifications']` 무효화, 탭 제목 `(N) ` — `tests/e2e/notification-dismiss.spec.ts`
- [x] 마이그레이션 미리보기 이관 표시 건수(v0.15.0, api 0.13.0 `privateNoteMarkers`, dev·운영 반영 2026.12.16) — 결과 화면·확인 `Dialog`, `tests/e2e/migration.spec.ts`. 운영 CSV 재업로드(2026.12.16)에 사용
- [x] 레거시 대기·예약금 필터 6묶음(v0.18.0, api 0.16.0 연동, dev·운영 반영 2026.12.16): `LEGACY_PENDING` 배지 `레거시 대기`·안내 문구, 필터 `N/A`·`대기`·`가승인`·`승인 거절`·`환불`·`매입`, 마이그레이션 `legacyDepositPending`·`legacyDepositManual` 표·확인 문구 — `deposit.spec.ts`·`list-calendar.spec.ts`·`migration.spec.ts`·`tests/unit/deposit.test.ts`
- [x] 오픈 전 점검 수정(v0.15.0): SSE 재연결 시 `['admin']` 전체 재조회(첫 연결 제외, `realtime-guards.spec.ts`), 세션 확인 `429`·5xx·네트워크 오류는 로그아웃 아님(`401`·`403` 만, 백오프 재시도·불러온 세션 유지, `shell-guards.spec.ts`), Danger Zone 상태 변경 실패 시 확인 `Dialog` 안에 오류·열어 둠, 성공 시 닫고 상단 안내 + 드로어 맨 위로 스크롤(`console-flow.spec.ts`), `local`·`dev` 환경 배지 + 탭 제목 `[DEV] `(`shell-guards.spec.ts`, `notification-dismiss.spec.ts`) — 배포 번들 확인(2026.12.18): dev 콘솔 번들에 `[DEV] ` 탭 제목 코드 있음, 운영 번들에는 없음
- [x] `[카톡 전송]` 모든 예약(v0.16.0·v0.16.1, 운영 반영 2026.12.16): 현재 위치는 `LegacyTransitionBox`(전환기 박스, `ADMIN` 전용, 모든 예약) 안의 `KakaoShareButton`(v0.16.1 — v0.16.0 에서 박스 밖으로 뺐다가 다시 박스 안으로). 제목 `🟢 [신규]`(`CONFIRMED` + `version === 1` + `transferredFrom` 없음 + 비공개 메모 첫 줄 `[이관] 레거시 예약` 아님)·`🟡 [변경]`·`🔴 [취소]`, 마지막 줄 `- 예약번호:`(고객용 `WBJ-…`, v0.19.2)(`kakaoShare.ts`, unit `kakao-share.test.ts`, e2e `deposit.spec.ts` — `ADMIN` 박스 노출·`MANAGER`·`VIEWER` 숨김). 운영 PC 팝업 `about:blank` 수정: `form-action` 을 `https://*.kakao.com` 으로(로컬 Playwright 로 재현·수정 확인) — PC·모바일 실확인 완료(사용자 확인 2026.12.18)
- [x] `[카톡 전송]` 전환기 박스 안으로(v0.16.1, 운영 반영 2026.12.16): `LegacyTransitionBox` 를 `ADMIN` 모든 예약에 표시, 비레거시는 `[카톡 전송]` 만·레거시는 `[Squarespace 환불처리]`·`[환불 완료 처리]` 함께. e2e `deposit.spec.ts` — `ADMIN` 비레거시 박스에 카톡만·레거시 3개·`MANAGER`·`VIEWER` 박스 없음
- [x] 운영 CSP 에 Kakao SDK 허용(v0.15.0): `script-src https://t1.kakaocdn.net`·`form-action https://sharer.kakao.com`·`connect-src https://kapi.kakao.com`(`public/_headers`) — 운영 PC 에서 팝업 `about:blank` 로 멈춤 확인, v0.16.0 에서 `*.kakao.com` 으로 확대
- [x] `방문완료` 표시(v0.14.0, api 0.12.0 연동): 방문 시각 + 10분이 지난 `CONFIRMED` 를 API `displayStatus = 'VISITED'` 그대로 회색 `방문완료` 배지로 표시(목록 표·모바일 카드·드로어·중복 그룹·캘린더 칩, `displayStatus` 없으면 `status`), 목록 상태 필터 4종(`VISITED` 추가, `확정` = 방문 전), 캘린더 요청 `CONFIRMED,VISITED,NO_SHOW`(+`CANCELLED`). Danger Zone·예약금 버튼은 `status` 기준 그대로 — `list-calendar.spec.ts`
- [x] 모달 ESC·포커스 규칙 — 공용 훅 `useDialogLayer`로 최상위 레이어만 ESC 닫힘, 요청 진행 중 ESC 무시, 포커스 트랩·초기 포커스·복귀, Dirty 수정 폼 닫기 확인, 배경 클릭으로 드로어 닫지 않음 (4.2절)
- [x] 예약 상세 딥링크 `/reservations/:id` — 목록·캘린더·Bell·활동 피드에서 push, 닫기 시 복귀, `4xx` 토스트 후 목록, 비로그인 진입 시 로그인 후 원래 경로 복귀 (3.2절)
- [x] 활동 로그 경로 `/activity-logs` (구 `/logs` 리다이렉트) (3.2절)
- [x] 미저장 이탈 경고 — Data Router(`createBrowserRouter`) 전환, 예약 드로어 Dirty 시 경로 이동(`useBlocker`, 뒤로 가기·링크)·새로고침/탭 닫기(`beforeunload`) 확인, 확인 시 편집 폐기 (5.3절 6항)
- [x] 설정 탭 미저장 경고 — 슬롯 기본값 초안·오버라이드 `Dialog`·지점 폼·메일 템플릿 입력, 경로 이동·새로고침·설정 탭 전환·`Dialog` 닫기 확인. 드로어와 함께 단일 `UnsavedChangesBlocker` + `useUnsavedChangesGuard` 레지스트리로 통합(React Router blocker 1개 제한) (5.3절 6항)
- [x] 드로어 보강 — `409 VERSION_CONFLICT` 충돌 배너 + `[최신 데이터 불러오기]`, 예약번호·이메일·연락처 복사, 잔여 슬롯 드롭다운(`/admin/slots/effective`, 마감은 초과 허용 시만), 고객명 영문 규칙(변경 시만 전송), 수동 템플릿 메일 `Dialog`(활성 템플릿·대체 지점 필수), 텔레그램 대상 체크박스·지점 채널 미설정 처리·60초 쿨다운·`429` 동기화, 이메일 교정 토큰 회전 확인, SSE 시 열린 상세·잔여 슬롯 재조회 (4.2절)
- [x] 수동 예약 모달 — 잔여 슬롯 드롭다운, 영문 이름 인라인 검증, 예약금 안내(8인 이하 미적용 · 9인 이상 결제 요청 메일, v1.1.0) (4.1절)
- [x] 메일 언어 개념 제거(2026.12.06) — 생성 모달 언어 선택·드로어 고객 언어·발송 다이얼로그 `[locale]` 접두/언어 불일치 안내·메일 템플릿 설정의 `locale` 전송/표시 제거, `schema.d.ts` 재생성(API `reservations.locale`·`mail_templates.locale` 삭제)
- [x] 공용 단일 선택 `Select` — 네이티브 `<select>` 17곳 교체(목록·수동 예약·드로어·메일 발송·슬롯·영업시간·지점 설정·통계·활동 로그), listbox 접근성·키보드(↑↓·Home/End·Enter/Space·ESC 포커스 복귀·type-ahead), `required`/`name` 폼 유지, 모달·드로어·모바일에서 잘리지 않는 `fixed` 팝업(위로 뒤집기·화면 클램프·내부 스크롤); 예약 상태 배지 공용 `StatusBadge`(확정 초록·노쇼 호박·취소 장미)를 목록·카드·드로어·상태 필터(옵션·트리거)에 적용; 목록 표 머리글 가운데 정렬(고객명·이메일·메모 셀은 왼쪽 유지). e2e 키보드 선택·모바일 팝업 화면 안 검사 추가. console #43, dev·prod 배포 (4.1절, 5.2절 UI 컴포넌트 규칙)
- [x] 에러 코드 → 안내 문구 매핑
- [x] 예약금 해제·환불 버튼을 Danger Zone으로 이동(`DepositActions`, 예약금 패널 보기 전용), 환불 건 반환 수수료·최종 부담 수수료·환불 후 정산액 표시(api `refundedFeeUsd`), 취소 복구 확인에 [환불] 안내 — `feat/deposit-actions-danger-zone` `dev` 배포 (e2e `deposit.spec.ts`)
- [x] 메일 템플릿 변수 버튼을 영문 변수 이름(`customer_name` 등, 레거시 배지와 동일)으로 표시, 한글 설명은 마우스 오버 — `dev` 배포
- [x] 드로어 `Danger Zone · 상태 변경` — 예약금 없는 상태 변경(취소·노쇼·노쇼 복구·취소 복구) 확인 `ConfirmStatusDialog`(예약 요약·알림 영향·사유, 복구는 사유 필수), `[취소 복구 (ADMIN)]`(지점 이동 취소 건·비 `ADMIN` 숨김), 원본 알림 로그 타임라인 슈퍼 관리자 전용 + 그 외 `최근 메일 발송`·`최근 텔레그램 발송`(KST, `—`), 지점 채널 미설정 판정 `branchTelegramChannelUnset` (4.2절) — console #43, dev·prod 배포
- [x] 좌측 사이드바 GNB(`md+` 240px·접기 64px, `console-gnb-collapsed`, 팝업은 사이드바 오른쪽) / `md` 미만 상단 바 + 가로 스크롤 메뉴, 로그 아이콘 `ScrollText`, 계정 설정 `/account`(이름 수정 `PATCH /admin/auth/me`·내 접속 정보), e2e `account-gnb` (3.1·3.2절) — console #43, dev·prod 배포
- [x] 실서버 QA(로컬 실스택 Playwright) 발견 버그 수정 — ① 수정 폼 열린 동안 SSE·포커스 재조회가 입력값을 덮어쓰고 `PATCH`가 재조회된 최신 `version`을 보내 다른 직원 변경을 조용히 덮어쓰던 문제(편집 시작 시점 `version` 고정, 편집 중 재조회는 폼 유지, `[최신 데이터 불러오기]`는 폼을 최신 값으로 다시 채우고 새 `version` 고정), ② 발송 이력 타임라인 시각이 UTC 원문으로 표시되던 문제(KST 변환), ③ 설정 `apiJson`이 본문 없는 `DELETE`에도 `content-type: application/json`을 보내 Fastify `400`으로 공휴일·메일 템플릿 삭제가 실패하던 문제, ④ 활동 로그 필터 연속 변경 시 직전 필터(`search`)가 URL에서 사라지던 경합(함수형 `setSearchParams`). 회귀: `tests/e2e/drawer-gaps.spec.ts`·`tests/unit/live-qa-regressions.test.tsx` (4.2·4.4·4.5절)

## 3. 알림 · 실시간

- [x] SSE 구독 `GET /admin/events` — 캐시 무효화 (5.3절)
- [x] 헤더 SSE 상태 점(연결됨/재연결 중/연결 제한 — `401`·`429` 스트림 수 초과 시 세션 재확인·60초 후 재연결)·전역 새로고침 버튼(2026.12.06 제거 — 현재 코드에 없음), `ADMIN` `통합 예약알림` 텔레그램 채널 미설정 배너, `BroadcastChannel` 로그아웃·`401` 탭 전파, 로그아웃 확인창(`취소`/`로그아웃`), 조회 `429` 1회 지연 재시도·대기 시간 안내 (3.1절, 5.3절 3·5항)
- [x] 텔레그램 채널 이름 변경(v1.0.2, 2026.12.18) — `본사 예약 (HQ)` → `통합 예약알림`, `본사 알림 (ALERT)` → `시스템알림`(화면에 `(HQ)`·`(ALERT)` 코드 미표시, 저장 토스트도 이름으로), 미설정 배너·`ConfirmStatusDialog`·`DepositStatusDialog`·`DepositPanel` 알림 안내를 `지점·통합 예약알림 텔레그램` 으로(환불 완료도 지점 + 통합 예약알림), e2e `shell-guards`·live e2e `settings` 문구 갱신. 채널 라우팅(기술 알림 → DEV 채널 `TELEGRAM_CHAT_ID_TEST`(비면 `ALERT`), `시스템알림` = 관리자 운영 알림(비면 `HQ` 폴백))·제목 형식 `[환경] [분류] 대상 - 상태` 는 API 변경. 콘솔 배포 알림 제목도 `[PROD] ✅ [배포] 콘솔 - 성공` / `[DEV] ❌ [배포] 콘솔 - 실패` 로 변경(`.github/workflows/deploy.yml`) (3절, 4.4절 탭 6)
- [x] 권한 가드 `canDo`/`useCan().can`/`<Can>` 액션 매트릭스 + 단위 테스트 (5.3절 4항)
- [x] 변경 하이라이트(목록 행·모바일 카드·캘린더 칩 3초 플래시, `changeType` 색상, `prefers-reduced-motion` 시 테두리), 탭 간 SSE 스트림 공유(Web Locks 리더 탭 1개만 스트림 + `BroadcastChannel` 이벤트·상태 전달, 리더 종료 시 다음 탭 승계) (5.3절 5항)
- [x] 헤더 "예약 알림" 활동 피드 및 이슈 Bell 팝오버
- [x] 모바일 오버레이 잘림 수정 — Bell·예약 알림 팝오버가 360~412px에서 화면 왼쪽 밖으로, 740×360 가로 화면에서 아래로 잘리던 문제(버튼 기준 `fixed` 배치·`100dvh` 최대 높이·내부 스크롤·좁은 화면 배경 스크롤 잠금), `ModalFrame`·수동 예약 모달이 짧은 가로 화면에서 상단이 잘리던 문제(`max-h-full` + 본문 스크롤), 모달·드로어 열림 중 배경 스크롤 잠금(`useDialogLayer` `lockScroll`). 회귀: `tests/e2e/mobile-layout.spec.ts`(모바일 프로젝트 전용, 헬퍼 `tests/e2e/layout.ts`: 뷰포트 안·내부 스크롤·스크롤 잠금·가로 넘침) — console #40, dev·prod 배포 (3.1·4.2절)
- [x] 지점 목록 → 상세, 노출 순서 편집(v0.26.0, API 0.25.0, 2026.12.17) — `지점 · 영업시간 관리` 탭을 지점 드롭다운 대신 전 지점 목록(`BranchListPanel`, 노출 순서대로 순번·지점명·슬러그·`신규오픈`·`프로모션`·최대 인원·노출 상태)으로 바꾸고 행을 누르면 상세(`?branch=<id>`, `[지점 목록]` 복귀), `ADMIN` `[순서 편집]`(끌어서 놓기 + `↑`/`↓`, `[취소]`·`[순서 저장]` → `PUT /admin/branches/order` `{ branchIds }`, 미저장 순서 이탈 확인), 상세 폼·`[지점 추가]` 창의 숫자 `노출 순서` 칸 삭제(새 지점은 맨 뒤), API 타입 재생성, e2e `settings-logs.spec.ts`(순서 편집·취소·저장 본문, `MANAGER`·`VIEWER` 버튼 없음), live e2e `settings.spec.ts` 상세 URL·단일 `[저장]` (4.4절 탭 2). 후속: 영업시간 기준 요일·`[전요일 동일 적용]`·`[평일·주말 분리]` 와 `copyDay`/`WEEKDAYS`/`WEEKEND` 삭제(요일별 직접 입력), `[영업시간 저장]` 을 없애고 상단 `[저장]` 하나로 통합(변경분만 `PATCH` 후 `PUT` 7행, 검증 오류 시 비활성, 영업시간 실패 시 `영업시간은 저장하지 못했습니다: …` 와 입력 유지, 영업시간 편집도 미저장 변경 `hours-<id>` 로 이탈 확인), 설정 화면 `저장하지 않은 변경 사항이 있습니다.` 배너(`unsaved-banner`), 노출 상태 한국어 이름(`노출 (예약 가능)` / `노출 (예약 불가 · 워크인 안내)` / `숨김`, 목록 배지·등록 토스트 포함), `고객 변경 마감 (분 전)`·`고객 취소 마감 (분 전)` 칸 이름. e2e 영업시간 3건(직접 입력·검증·PATCH+PUT, 영업시간만 수정 시 배너·이탈 확인, PUT 500 부분 실패). 검증 지적 반영: 미저장 상태의 브라우저 뒤로·앞으로(`?tab=`·`?branch=` 만 바뀌는 `POP`)도 이탈 확인(`UnsavedChangesBlocker`), 탭·지점이 바뀌거나 목록이 사라지면 미저장 표시 정리(멈춰 있던 `branch-order`·`branch-<id>` 키), 순서 편집 중이 아닐 때 끌기로 순서가 바뀌던 문제 수정, `MANAGER`·`VIEWER` 목록은 순번·`예약 사이트 노출 순서` 문구 숨김, 순서 편집 안내·명세·운영 정책에 워크인 안내 지점은 예약 가능 지점 뒤·숨김 지점 미노출 명시, 명세 권한 표에 `지점 노출 순서 편집` 행 추가. e2e 순서 편집 중 뒤로 가기 확인(거절 시 유지, 수락 시 미저장 표시·배너 정리). 2차 검증 반영: 지점 저장 중 `[저장]` → `저장 중...`·폼·영업시간 편집기 잠금(저장 중 입력 유실·중복 전송 방지), 같은 경로 쿼리만 바뀌는 뒤로·앞으로 확인 시 레지스트리를 비우지 않음, 배너 `role="status"` 영역 상시 렌더링, 열린 지점이 목록에서 사라지면 `branch-<id>`·`hours-<id>` 정리. e2e 저장 중 잠금·더블 클릭 1회 전송, 같은 탭 뒤로 가기 후에도 이탈 확인. 사용자 요청 반영: 지점 목록 배지 `NEW` → `신규오픈`, 미저장 배너 sticky(모바일 상단 바 아래·데스크톱 맨 위, e2e 맨 아래 스크롤 시 화면 안·상단 바와 겹침 없음), 공용 확인 창 `ConfirmDialog`(`confirmDialog`, `App` 의 `ConfirmDialogHost`, `role="alertdialog"`·포커스 가두기·ESC 취소·Enter 확인(위험 동작은 취소 버튼에 첫 포커스)·포커스 복귀, 화면 이동 시 열린 확인 취소, 같은 문구 중복 요청은 한 창으로)로 `window.confirm` 전부 교체(미저장 이탈·설정 탭 전환·`[지점 목록]`·드로어 닫기·이메일 교정·슬롯 삭제/일괄 교체·임시 마감·메일 템플릿 전환, `beforeunload` 만 브라우저 창), e2e 는 `answerConfirm`(`confirm-dialog-ok`/`-cancel`)으로 응답, `[지점 추가]`·지점 상세의 지점명은 한국어·영어만(일본어·중국어 칸 숨김, 스키마 유지, 상세 저장 시 기존 `nameI18n.ja`·`.zh` 를 함께 보내 보존 — e2e `PATCH` 본문 확인). 2차 사용자 요청 반영: 지점 상세 `[저장]` 은 변경이 있을 때만 활성(지점 정보는 입력별 서버 값 비교 `fieldsChangedFromDefaults` + 노출 상태 비교, 영업시간은 서버 7행 비교 — 되돌리면 비활성·배너 사라짐, 저장 중·검증 오류·저장 성공 후 비활성, `변경된 내용이 없습니다.` 문구 삭제), `지점 소개`(`descriptionI18n`) 입력 칸을 상세 폼에서 삭제(`PATCH` 에 키를 보내지 않아 저장된 값 보존, 스키마 유지, `I18nFields` 의 `multiline` 삭제), `formatApiError` 에 `PAYPAL_MAX_ADVANCE_DAYS_EXCEEDED`(안전장치·상한 30은 API 0.26.0)(결제사 켜기 `409` → 21일 넘는 지점명 안내, 지점 저장 `400` → 21일 초과 불가 안내), `사전예약 최대일` `min=1`·`max=30`. e2e 로드 시 비활성·수정 후 활성·되돌리면 비활성·저장 후 비활성, `PATCH` 본문에 `descriptionI18n` 없음, PayPal 안전장치 409·400 모의 응답. 3차 검증 반영: `[저장]` 변경 비교를 저장 정규화와 맞춤(텍스트는 앞뒤 공백 제거, 숫자는 수치 비교 — `Busan `·`040` 은 변경 아님, 빈 칸은 0 과 다름, 단위·e2e), live e2e 월요일 시작 시간은 현재 값과 다른 값(12:00/12:30)으로 입력. 4차 사용자 결정 반영(API 0.26.0): 예약 마감·고객 변경 마감·고객 취소 마감·사전예약 최대일을 전 지점 공통 예약 정책으로 이동 — 지점 목록 화면 전 지점 지도 스위치 아래 `BookingPolicyForm`(`ADMIN` 전용, `GET /public/booking-policy`·`PATCH /admin/booking-policy`, 변경 시에만 `[저장]`, 미저장 키 `booking-policy`), 결제사 목록에서 PayPal 사용 중이면 사전예약 최대일 `max=21`·21 초과 입력 즉시 21로 고정·안내 문구(꺼져 있으면 30), 지점 상세 폼·`PATCH` 본문·`AdminBranch` 타입에서 네 값 삭제(`최대 인원` 만 유지), `formatApiError` PayPal `409` 문구를 공통 예약 정책 안내로(지점 목록 삭제), API 타입 재생성(`schema.d.ts`) 후 `BookingPolicyForm` 은 타입 클라이언트(`apiClient.GET/PATCH`)로 호출, `PATCH` 는 달라진 칸만 전송(PayPal 사용 중 저장값이 21 초과여도 다른 칸 저장 가능 — 그때 `max` 는 저장값, 낮추기만 허용), `400 PAYPAL_MAX_ADVANCE_DAYS_EXCEEDED`·`409` 시 결제사 목록 다시 불러와 한도·안내 갱신. e2e 예약 정책 저장(변경 시 활성·되돌리면 비활성·달라진 칸만 전송), PayPal 사용 중 21 고정·Stripe 시 30·`400` 문구·`400` 후 결제사 목록 재조회, 저장값 25 + PayPal(예약 마감만 수정 시 본문 `bookingCutoffHours` 만·26 입력 시 25 고정·21 허용), `MANAGER` 카드 없음, PayPal 켜기 `409` 문구, 지점 상세에 네 칸 없음·`PATCH` 에 네 키 없음
- [x] 구글맵 커스텀 지도 안내(v0.27.0, 2026.12.17) — `전 지점 지도` 카드(`ADMIN`)에 `구글맵 커스텀 지도 편집 (예약 사이트 지점 핀 번호)` 링크(새 탭), `[순서 저장]` 성공 후 지도 핀 번호도 직접 바꾸라는 안내(지도 링크 포함), 목록 머리글 `지점 N개` 로 단순화·편집 중 안내의 노출 규칙 설명 삭제. e2e `settings-logs.spec.ts`(링크 `href`·`target`·`rel`, 저장 실패 시 안내 없음·성공 시 표시, `MANAGER` 링크 없음)
- [x] 공휴일 일요일 영업시간 옵션 삭제(v0.24.0, API 0.21.0, 2026.12.16) — 지점 편집 폼·`[지점 추가]` 창의 `공휴일 일요일 영업시간 적용` 체크박스와 `holidayUsesSundayHours` 페이로드 삭제, 영업시간 편집기 안내 "공휴일은 일요일 영업시간을 따릅니다. 다르게 운영하려면 슬롯 관리 탭의 날짜 지정 오버라이드로 설정하세요.", API 타입 재생성, e2e `settings-logs.spec.ts`
- [x] 전환기 박스 `[Squarespace 결제 확인]`(v0.23.0, API 0.20.0, #126 · 릴리스 #127, dev·운영 반영 2026.12.16) — `ADMIN`·`depositStatus = LEGACY_PENDING` 만 버튼(`ACTION_BTN`, 테마색 미사용), `ModalFrame` 대화상자(설명·받은 금액 입력, 기본값 `depositAmountUsd`, 0 초과 10000 이하만 실행) → `POST .../deposit/legacy-paid`(`Idempotency-Key`), 오류는 `DialogError`(`LEGACY_PAID_NOT_ALLOWED`·`LEGACY_PAID_CHECKOUT_ACTIVE` 한국어 문구), 성공 시 안내·상세/목록/시스템 알림 무효화. e2e `deposit.spec.ts` — 금액 전송·`409` 표시·비`LEGACY_PENDING` 버튼 없음·`MANAGER` 박스 없음
- [x] 시스템 알림 이름 변경·예약금 미결제 항목(v0.21.0, API 0.19.0, #118 · 릴리스 #119, dev·운영 반영 2026.12.16) — `이슈 알림` → `시스템 알림`(aria-label·머리글·빈 목록·비우기 확인), `unpaidDeposits` 배지 `미결제`(orange, 테마색 미사용), 요약 ` · …` 꼬리를 세부 줄에 유지(`issueLines`), 클릭 시 예약 상세 드로어. e2e `issue-panel.spec.ts`
- [x] 예약 알림 읽음 = 예약 읽음(v0.20.0, API 0.18.0, #116 · 릴리스 #117, dev·운영 반영 2026.12.16) — 항목 `isRead` 로 초록 점·흐림 표시, 배지 `unreadCount`(20 초과 `20+`)·탭 제목 `(N+)`, `activity/seen` 호출 삭제, 드로어는 열 때마다·`version` 변경마다 `read`, `read`·`read-all` 성공 시 피드 쿼리 무효화. `tests/e2e/bell-read-sync.spec.ts`(열기 → 배지 감소·항목 읽음, 전체 읽음 → 0, `20+`·탭 제목), `notification-dismiss.spec.ts` (3.1·3.2절)
- [x] 텔레그램 링크(새로 열기)로 읽어도 `예약 알림` 배지가 남던 문제(v0.22.1) — 첫 피드 조회가 읽음 전에 나가 응답 전이면 무효화가 그 조회에 합쳐짐(React Query 는 데이터 없는 진행 중 조회를 다시 시작하지 않음). 읽음 성공 시 진행 중 피드·목록 조회 취소 후 리페치. 회귀: `tests/e2e/bell-read-sync.spec.ts` `Telegram deep link (fresh load)`, dev·운영 반영 2026.12.16 (3.1절)
- [x] 예약 목록에서 헤더 알림 항목으로 상세를 열면 뒤 목록이 비고 닫아도 새로고침 전까지 비던 문제(v0.22.2, 0.22.1 이전부터) — 알림 항목이 쿼리 없는 `/reservations/:id` 로 이동하는데 기본 필터는 첫 진입 때만 넣어 빈 URL 에서 목록 조회가 멈춤(0.22.1 `cancelQueries` 와 무관 — 빼도 재현). 목록에서 연 알림은 목록 쿼리 유지, 쿼리가 비면 기본 필터 재적용. 회귀: `tests/e2e/issue-panel.spec.ts` `opening a reservation from either bell panel…`, dev·운영 반영 2026.12.16
- [x] 예약 알림 피드 항목 표시 — 변경 유형 배지(`신규`/`변경`/`취소`), 수행 주체(`고객`/`관리자`/`시스템`), 발생 시각 KST(오늘 `HH:mm`, 그 외 `MM/DD HH:mm`, 기존 UTC `slice` 버그 수정), 글자 크기 13~14px/12px. 회귀: `tests/e2e/shell-guards.spec.ts`·`tests/unit/rbac-and-kst.test.ts` — console #40, dev·prod 배포 (3.1절)
- [x] 텔레그램 발송 상태 표시·수동 재발송·이메일 오타 교정 및 재발송

## 4. 9인 이상 예약금

- [x] 예약금 상세 — 결제 이력(`INITIAL` / `INCREMENTAL`), 상태 배지(`VOID_PENDING` 포함) (4.2절)
- [x] Void · 50%/100% 환불 · 실패 작업 재시도 처리 UI (4.2절) — Void 확인 `Dialog`(가승인액·수수료 $0), Refund 2단계 확인 `Dialog`(100%/50% 라디오·예상 환불액·사유 5자+), void·refund·retry `Idempotency-Key`(동작별 유지, 성공·`IDEMPOTENCY_MISMATCH` 시 교체), `409 CONFLICT` `details.reason` 문구 매핑. api #36 승인 구현 반영, 실서버 PayPal 샌드박스 승인·환불은 QA에서 검증 필요(검증 필요)
- [x] 노쇼·관리자 취소 시 위약금 선택(`depositAction`: VOID / CAPTURE_50 / CAPTURE_100) `DepositStatusDialog` — D-Day 정책 기본값·옵션별 예상 승인액·예외 경고, 노쇼 10분 유예 체크·`CAPTURE_100` 고정, 사유 5자+, 2단계 확인, `depositProcessing` `COMPLETED`/`RETRYING` 안내·`재시도 중` 배지, 응답 없음 시 `[상태 재조회]`, 노쇼 버튼 방문 +10분 ~ D+1 밖 비활성
- [x] `409 REAUTHORIZATION_REQUIRED` 전용 안내 + 예약 수정·지점 이동 폼 사전 경고·저장 차단(`(새 방문일 + 2일) 04:00 KST > depositExpiresAt`)
- [x] 예약금 결제 상세 — 실승인액·환불액·수수료·정산액, 만료일 `D-n`, D+2 자동 해제 안내, 최신 결제 건 + 접힌 이전 이력, 식별자 복사, `VIEWER`·미할당 지점 `MANAGER` 읽기 전용
- [x] ~~`[재시도]`~~ → 실패 건은 원래 버튼으로(2026.12.15, v0.13.0, API 0.11.0) — `[재시도]`·`useRetryDeposit` 삭제. 상세 `depositJobs[]` 첫 항목(최근 갱신순)이 `DEAD` 면 `결제 처리 실패` 배지 + `{작업} 실패 · 시각` + 오류(3줄, 전문은 툴팁) + 다시 누를 버튼 안내(`deposit-dead-guide`, 버튼이 보일 때만). `[예약금 환불]` 은 `CONFIRMED`·`CANCELLED`·`NO_SHOW` + `AUTHORIZED`, 새 `[노쇼 위약금 승인]`(`NO_SHOW` + `AUTHORIZED`, 확인 `Dialog` → `POST .../deposit/capture`), 실패 건에서 막지 않고 `PENDING`/`RUNNING` 작업이 있을 때만 막음(`재시도 중` 배지 + 시도 횟수·다음 시도 시각·오류). `409 DEPOSIT_JOB_IN_PROGRESS`·`INVALID_STATUS` 안내. 공통 문구에서 `PayPal` 제거. `deposit.spec.ts` (4.2절)
- [x] `가승인 실패` 안내에 자동 취소 기한 문구(2026.12.14, v0.9.1)
- [x] 결제 식별자 슈퍼 관리자 전용(2026.12.15, v0.12.0) — 예약금 패널 결제 카드의 `orderId` · `authorizationId` · `captureId` · `refundId` 복사 버튼 줄을 `me.isSuperAdmin` 일 때만 표시(`DepositPanel` `showPaymentIds`), 나머지 결제 정보는 모든 역할 그대로. API 변경 없음(식별자는 계속 응답에 포함). `deposit.spec.ts`
- [x] 화면 문구 `KST` 표기 제거(2026.12.15, v0.12.0) — 드로어·예약금 상태 변경 확인 `방문 일시`, 노쇼 가능 구간 안내 `방문일+1일까지만`, 활동 로그 표 `시각`·상세 `발생 일시`. 시각 계산(`src/utils/kst.ts`)·코드 주석·식별자는 그대로
- [x] 드로어 Danger Zone 정리(2026.12.15, v0.12.0) — 제목 `Danger Zone` + `예약 상태`·`예약금` 두 묶음(각 회색 한 줄 안내), 사유 입력 `사유` 라벨, 버튼 같은 크기·빨간 테두리 2열(모바일 1열, `DANGER_BTN`), 노쇼 비활성 시 버튼 아래 가능 시간 한 줄. 알림 안내는 각 확인 대화상자로 이동(예약금 해제·환불·`DepositStatusDialog` 최종 확인에 추가). `console-flow.spec.ts`·`deposit.spec.ts`
- [x] 텔레그램 수동 재발송 제거(2026.12.15, v0.12.0) — 드로어 `이메일 알림` 영역에 메일 발송·`최근 메일 발송` 만 남김(`[텔레그램 재발송]`·대상 선택·쿨다운·텔레그램 상태 배지·`최근 텔레그램 발송` 삭제, `useResendTelegram` 삭제). 슈퍼 관리자 발송 로그 타임라인은 그대로. `drawer-gaps.spec.ts`·`settings-logs.spec.ts`
- [x] 수동 예약 등록 폼 개편(2026.12.15, v0.12.0) — 기본값 제거(지점 `선택 없음`·날짜·인원·시간), 필수 항목 완료 전 `[예약 등록]` 비활성(`isCreateFormComplete`), 예약 사이트와 같은 국가 번호 + 번호 입력(E.164 변환 `src/utils/phone.ts`)과 아이디 + 도메인 이메일 입력·오타 추천(`src/utils/emailTypo.ts`). unit `create-reservation-form.test.ts`, e2e `drawer-gaps.spec.ts`
- [x] 메일 발송 목록 모든 역할 표시(2026.12.15, v0.12.0) — 슈퍼 관리자 외에는 요약 행만(클릭·상세 `Dialog` 없음, 텔레그램 행 없음, `NotificationLogTimeline` `detail={false}`), 슈퍼 관리자는 기존대로 메일·텔레그램 + 상세. `settings-logs.spec.ts`·`deposit.spec.ts`
- [x] 드로어 예약 버전 표시(`v{version} · `) 제거(2026.12.15, v0.12.0) — 요청의 낙관적 잠금 `version` 은 유지
- [x] Danger Zone 상태 버튼 이름 단순화(2026.12.15, v0.12.1) — 예약금 여부와 관계없이 `노쇼 확정`·`예약 취소`(기존 `노쇼 확정 + 예약금 승인`·`예약 취소 + 예약금 처리`·`노쇼 처리`). 예약금 보유 건은 그대로 `DepositStatusDialog`(제목에 예약금 처리 표기), 없으면 `ConfirmStatusDialog`(노쇼 제목·실행 버튼도 `노쇼 확정`). `deposit.spec.ts`
- [x] 예약금 해제 버튼 이름 변경(2026.12.15, v0.13.0) — Danger Zone `[예약금 해제 (Void)]` → `[예약금 환불]`, 확인 대화상자 제목·실행 버튼(`해제 실행`)·완료 문구(`예약금 환불 처리가 완료…`)도 `예약금 환불`. 동작·API 변경 없음(`POST .../deposit/void`). `deposit.spec.ts`
- [x] 전환기 임시 작업 박스(2026.12.15, v0.13.0, 레거시 환불 완료 후 삭제) — 이관 예약(`legacy_squarespace`) + `ADMIN` 에게만 예약금 패널 아래 `[Squarespace 환불처리]` 링크(기기별 주소)·`[환불 완료 처리]`(레거시 `CAPTURED` 만, 확인 `Dialog` → `POST .../deposit/legacy-refunded`)·`[카톡 전송]`(v0.16.0 에 박스 밖 모든 예약으로 이동, 레거시 형식, 모바일 OS 공유 / 데스크톱 Kakao SDK 2.7.7 지연 로드, `VITE_KAKAO_JS_KEY` env(`.env.example` 빈 값, 없으면 오류 안내)·`deploy.yml` 추가). `POST .../deposit/legacy-refunded` 는 `Idempotency-Key` 필수(`createIdempotencyKeys`), 오류 `409 LEGACY_REFUND_NOT_ALLOWED`·`LEGACY_REFUND_MANUAL` 한국어 문구. `api:gen`(로컬 API openapi) 반영. 레거시 `CAPTURED` 는 `환불 필요` 배지, PayPal `[환불 (Refund)]`·`[재시도]` 숨김. 마이그레이션 미리보기에 승인 보정 표·지난 확정 행 건수. unit `legacy-transition.test.ts`, e2e `deposit.spec.ts`·`migration.spec.ts`
- [x] 예약 삭제(2026.12.16, v0.19.0, api 0.17.0, dev·운영 반영 2026.12.16) — Danger Zone 세 번째 묶음 `예약 삭제`(`ADMIN` 전용, `DeleteReservationDialog.tsx`), 예약번호 입력 확인(대소문자 무시) 후 `DELETE /admin/reservations/:id`, `409` 이유(`DEPOSIT_HELD`·`DEPOSIT_CAPTURED`·`LEGACY_REFUND_REQUIRED`·`CHECKOUT_IN_PROGRESS`·`DEPOSIT_JOB_IN_PROGRESS`)는 `Dialog` 안 표시, 성공 시 드로어 닫기·목록 토스트·목록/캘린더/슬롯/통계/알림 재조회. `delete-reservation.spec.ts`(ADMIN 삭제·409·MANAGER/VIEWER 숨김)
- [x] 예약금 패널 카드 표시(2026.12.15, v0.10.0) — 요약에 `카드` 줄(`VISA •••• 4206`, 카드 정보가 있는 결제 건만, 모든 역할). `deposit.spec.ts`
- [x] Stripe 카드 저장 후 가승인(2026.12.14, v0.9.0) — 예약금 상태 `CARD_SAVED`(`카드 등록`, 회색 배지·`가승인 예정액`·자동 가승인 안내)·`AUTH_FAILED`(`가승인 실패`, 빨간 배지·재결제 메일 안내), 결제 건 상태 `카드 등록`, 목록 예약금 필터 2종 추가, 두 상태에서 Void·Refund 미노출. 결제사 표시는 `ADMIN` 전용(`payments[].provider` 가 `null` 이면 `결제사` 줄 숨김 + `결제사 수수료` 등 중립 문구), 수동 예약 모달 안내에서 PayPal 문구 제거. 자동 발송 메일 `DEPOSIT_AUTH_FAILED` 는 API 목록 그대로 표시(콘솔 변경 없음). `api:gen` 재생성 (unit `deposit.test.ts`, e2e `deposit.spec.ts`)
- [x] 직원 생성 9인+ 예약금 결제 요청 + 상태 `DEPOSIT_PENDING` 이름 변경 — 구현 완료(v1.1.0, 결정 2026.12.18, dev 반영, 운영 배포 전, API 1.3.0 함께): 상태 이름 `레거시 대기` → `결제 대기`(배지·예약금 필터 `대기` 묶음 `DEPOSIT_PENDING,AUTH_FAILED`·상세 안내·마이그레이션 탭 문구), 수동 예약 등록 안내와 예약 수정 폼(8인 이하 → 9인 이상일 때만 `edit-deposit-request-note`)에 9인 이상이면 예약금 결제 요청 메일 바로 발송·1시간 안에 미결제면 자동 취소(리마인더 없음)·이메일 없으면 지점·통합 예약알림 텔레그램 `직원 연락 필요` 안내(버튼·끄기 옵션 없음), 예약금 패널 `결제 기한: MM/DD HH:mm (KST)`(API `depositDueAt`), 9인 이상은 방문 2시간 전부터 등록·9인 이상으로 수정 불가(`depositRequestTooLate`, 서버 `422 DEPOSIT_REQUEST_TOO_LATE` 오류 문구 — 사용자 결정 2026.12.18), 전환기 박스 `[Squarespace 결제 확인]` 은 이관 표시(`[이관] 레거시 예약`)가 있는 결제 대기 예약만, `schema.d.ts` 를 API openapi 에서 재생성(`pnpm api:gen`). 정책: api [payment-and-deposit-policy.md](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/docs/policies/payment-and-deposit-policy.md) 3.6절

## 5. 운영 기능

- [x] 시스템 설정 — 지점·공휴일·메일 템플릿·텔레그램 채널·사용자 관리 (4.4절)
- [x] 지점 신규 등록·지점 정보 편집, 공휴일 이름 수정(2026.12.15, v0.11.0) — `지점 · 영업시간 관리` 탭 `[지점 추가]`(`ADMIN`, `POST /admin/branches`: 슬러그·지점명 4개 언어·주소·구글맵 링크·노출 상태(기본 `HIDDEN`)·노출 순서·최대 인원(공휴일 일요일 영업시간 체크박스는 v0.24.0 에서 삭제), `409 SLUG_ALREADY_EXISTS` 안내), 인라인 폼에 지점명·소개·프로모션 4개 언어, 주소, 구글맵 링크, 노출 순서, 신규 오픈 배지, 고객 변경·취소 마감(분) 추가, 슬러그는 읽기 전용 표시(api `PATCH` 가 `slug` 를 받지 않음). 공휴일 `MANUAL` 행 `[이름 수정]`(`Enter` 저장·`Esc` 취소, `PATCH /admin/holidays/:date` `{ name }`). 원 설계의 목록 테이블·등록/수정 `Dialog` 는 드롭다운 + 인라인 폼으로 대체(v0.26.0 에서 목록 → 상세, 노출 순서는 목록 `[순서 편집]` 으로 바뀜. v0.26.0 지점 폼은 지점명 한국어·영어만, 노출 순서·소개·마감 칸 없음 — 마감은 전 지점 공통 예약 정책). e2e `settings-logs.spec.ts`, unit `settings-utils.test.ts` (4.4절 탭 2·5)
- [x] 중복 의심 그룹 보기(2026.12.06) — `중복 의심` 칩 기본 그룹 카드(`GET /admin/reservations/duplicate-groups`, 겹치는 이메일·연락처 표시·강조, 클릭 시 상세), `그룹 보기 / 목록 보기`(`dupView=list`) 전환. 회귀: `tests/e2e/duplicate-groups.spec.ts` (3.2절 6항)
- [x] 메일 템플릿 편집 화면 개선(2026.12.06) — 목록·편집기(수정·`활성` 토글·`[되돌리기]`·삭제 확인 `Dialog`), 그룹별 변수 삽입 버튼(커서 위치), `POST /admin/mail-templates/preview` 실시간 미리보기(빈 `sandbox` iframe), `[[alt_` 사용 시 `requiresAltBranch` 자동 산출(체크박스 없음 — 2026.12.08 개편), 미저장 경고. 목록은 드롭다운, 변수 버튼은 `[변수 삽입]` 선택 창으로 바뀜. 회귀: `tests/e2e/settings-logs.spec.ts` (4.4절 탭 3)
- [x] 자동 발송 메일 편집 + 리치 에디터(2026.12.07) — 메일 템플릿 탭을 `자동 발송 메일`(`GET/PUT /admin/system-mail-templates`, `ADMIN` 만 제목·본문 수정, `자동` 배지, 문구는 DB 한 곳(기본값 불러오기·수정됨 없음), 메일별 `variables` 로 변수 버튼 제한, 미리보기 `systemCode`)과 `수동 메일 템플릿` 두 구역으로 분리. 본문을 **Jodit** 기반 `RichHtmlEditor`(메일용 툴바, 업로드·외부 CDN 끔, 지연 로드, 메일 카드 모양 본문)로 교체. 변수는 영문 키 배지, 저장 값은 항상 `[[key]]`(속성 안 변수는 원문 유지). 툴바 `블록 ▾` 프리셋(`GET /admin/mail-template-presets`, 예약 상세 `<table>`·관리 버튼을 편집 가능한 HTML로 삽입, `data-if` 행 툴팁 표시 후 보존, 점선 표시는 없음, 표 셀 메뉴 `값 없으면 숨김` 행 토글(행의 변수 자동, 변수 없는 행 비활성) + 첫 칸 `숨김` 태그 — e2e `settings-logs.spec.ts`, unit `mail-tokens.test.ts`). 배치는 제목 → 본문, 변수는 편집기 상단 `[변수 삽입]` 선택 창(검색·그룹 접기, 영문 키, 한글은 툴팁 — 오른쪽 변수 패널은 2026.12.08 개편으로 제거), 계산 문단(`deposit_notice`, `reservation_list` 는 이후 삭제)은 해당 메일 `variables` 에만 노출·항상 본문 삽입, `reservation_details`·`manage_button` 은 선택 창에서 제외. 저장 시 편집기 값을 즉시 읽어 마지막 입력 누락 방지. 표 셀 팝업(행·열 추가/삭제·병합 — `select`·`select-cells` 플러그인 누락이 원인) 복구, 새 열은 옆 셀 스타일 상속·새 행은 `data-if` 제거. 메일 제목도 배지 표시 한 줄 입력(`TokenInput`, 평문 + `[[key]]`, Enter·서식 차단). 회귀: `tests/e2e/settings-logs.spec.ts`, `tests/unit/mail-tokens.test.ts` (4.4절 탭 3) — console #49 `dev` · #50 prod 배포(2026.12.07)
- [x] 고객당 방문 예정 예약 1건(2026.12.07, console #49 `dev` · #50 prod 배포): 수동 생성·수정(전화번호)·취소 복구·이메일 교정에서 API `409 ACTIVE_RESERVATION_EXISTS` → "같은 이메일 또는 전화번호로 방문 예정인 예약(결제 대기 포함)이 이미 있습니다" 안내(`src/api/client.ts`). 메일 편집기 placeholder는 Jodit 오버레이(`showPlaceholder: false`) 대신 본문 CSS `data-empty`/`data-placeholder` 로 그려 테두리·불러온 내용과 겹치지 않음(e2e 확인). 링크 재발송 메일은 예약 1건 기준이라 계산 문단 `reservation_list` 제거
- [x] 설정 — 요일별 영업시간·브레이크타임 편집(프리셋·검증), 슬롯 탭(기본 슬롯 편집, 단일·다중 날짜 지정 오버라이드), `?tab=` URL 동기화 (4.4절)
- [x] 설정 — `VIEWER` 읽기 전용 접근(슬롯·지점·메일·공휴일 탭), 편집은 `MANAGER+` + 지점 권한 확인 (2.2·4.4절)
- [x] 활동 로그 뷰 (`ADMIN`) — `actorType`·`action`·`page` URL 동기화, 행 상세 `Dialog`(전체 `details`·`changesJson` Diff·원본 JSON), 예약 대상 `/reservations/:id` 링크 (4.5절)
- [x] 예약 드로어 이메일·텔레그램 발송 이력 — 최근 5건 + 전체 보기, 항목 상세 `Dialog`(잘림 없음) (4.2절)
- [x] 활동 로그 기간(기본 최근 7일)·대상 유형·결과·검색 필터 — api #35 반영 후 URL 동기화로 추가, 상세 `Dialog`에 `ip`·`changesJson` 표시 (4.5절)
- [x] 사용자 탭 — 상태 탭(대기 건수 배지), 승인 `Dialog`(역할 기본 `VIEWER`, `전체 지점` 또는 검색형 지점 멀티셀렉트·칩, `ADMIN`은 전 지점 안내), 역할·지점 수정 `Dialog`(같은 UI 재사용, 세션 무효화 안내), 거절(사유 5자+)·재심사·직접 승인(사유)·비활성화·재활성화(사유) 확인 `Dialog`, 마지막 활성 `ADMIN` 보호 표시, API 타입 재생성 (4.4절 탭 4)
- [x] 사용자 탭 슈퍼 관리자 — 역할 선택 `SUPER ADMIN · 슈퍼관리자`(로그인 사용자가 슈퍼 관리자일 때만, `{ role: 'ADMIN', isSuperAdmin: true }`), `SUPER ADMIN` 배지, 비 슈퍼 관리자는 슈퍼 관리자 행 수정·비활성화 비활성, 역할 라벨 `관리자`/`슈퍼관리자`/`지점관리자`/`열람전용` (4.4절 탭 4) — console #43, dev·prod 배포
- [x] 사용자 탭 `[사전 계정 등록]`(`POST /admin/users` — 이메일 소문자·이름·역할·지점, `409 EMAIL_ALREADY_REGISTERED`), `400 details.unknownBranchIds`·`409 INVALID_ACCOUNT_STATE` 안내 + `409` 시 목록 재조회 (4.4절 탭 4)
- [x] 통계 화면 `GET /admin/analytics/overview` 이전 — 레거시 필드(`count`·`depositAuthorizedUsd`) 사용 제거, api 별칭 `/admin/analytics` 제거 가능 (4.6절)
- [x] 예약 상세 `emailLogs[].providerMessageId`·전체 오류(최대 8KB, api #48) 반영 — 발송 이력 타임라인은 오류 3줄 요약(툴팁 전문), 항목 상세 `Dialog`에서 전문. 공휴일 탭 `adminOverride` `관리자 지정` 배지, `[동기화]` 결과(추가·갱신·비활성화 건수), `502 HOLIDAY_SYNC_FAILED` 안내 (4.2·4.4절)
- [x] 슬롯 탭 `전체 지점` 시간대 × 지점 피벗 표(`/admin/slots/effective`, 셀 클릭 오버라이드), 기본 슬롯 `선택 지점에 일괄 적용`(지점별 순차 `PUT`·결과), 임시 마감 시 기존 예약 건수 확인 창 (4.4절 탭 1)
- [x] 예약 통계 뷰 (4.6절) — 기간 프리셋·직접 지정(366일·순서 검증)·`groupBy`·지점 필터 URL 동기화, KPI 4종(유효 예약·노쇼율·취소율·예약금 순승인액 — 예약율 KPI는 2026.12.06 제거, 비율 `null` → `—`), 추이·지점별·시간대별·국가별 표 + 막대
- [x] 통계 차트 Recharts 도입 — `AnalyticsPage` `React.lazy` 분리, 추이(누적 막대)·지점별·시간대별·국가별 차트 + 상세 표 (4.6절)
- [x] 통계 탭 분리 — `예약금`(`/analytics/deposits`)·`해외 카드 결제`(`/analytics/card-payments`), `/analytics` 는 쿼리 유지 리다이렉트. 카드 결제 탭은 임시로 Apps Script 페이지 `iframe`(`GET /admin/analytics/card-payments` 의 `available` 확인 후 표시, 아니면 500 공통 화면), CSP `frame-src` 추가 (`analytics.spec.ts`). `iframe` 은 숨긴 채 불러와 하위 프레임이 생긴 것을 확인한 뒤에만 표시 — Apps Script 오류 페이지(`200`)·삽입 거부·연결 거부·`403` 은 10초 뒤 500 공통 화면(2026.12.14 수정)
- [x] 메일 변수 `cancel_reason`(2026.12.15, v0.11.0) — 계산 문단 그룹에 추가(`COMPUTED_VARS`, 영문 키 배지·한글은 툴팁), `variables` 에 있는 자동 발송 메일(`BOOKING_CANCELLED`)에서만 보이고 제목에 넣으면 본문으로 들어감, 수동 템플릿에는 안 보임. 변수 정의는 api `notifications/templates.ts`(api 변경은 별도 PR, `openapi.json` 에 변수 목록이 없어 `api:gen` 영향 없음). e2e `settings-logs.spec.ts` (4.4절 탭 3)
- [x] 메일 변수 `change_summary`(2026.12.15, v0.11.1) — 계산 문단 그룹에 추가(`COMPUTED_VARS`, 툴팁 `변경 내역 표`), `variables` 에 있는 자동 발송 메일(`BOOKING_MODIFIED`)에서만 보이고 제목에 넣으면 본문으로 들어감, 수동 템플릿에는 안 보임. 변수 정의는 api `notifications/templates.ts`(api 변경은 별도 PR). 같은 api PR 의 공개 예약 응답 `manageToken` 으로 `api:gen` 재생성(`schema.d.ts` 2줄, 콘솔은 사용 안 함). e2e `settings-logs.spec.ts` (4.4절 탭 3)
- [ ] 해외 카드 결제 통계 직접 구현(임시 `iframe`·api `card-payments` 경로 제거) — 보류(2026.12.15 확인): 임시 페이지는 배포자 계정만 볼 수 있는 Apps Script 웹 앱이고 데이터는 그 스크립트 쪽(Google 계정 소유 자료)에 있다. api DB 에는 예약의 예약금 결제(`reservation_payments`)만 있고 매장 해외 카드 결제 테이블·조회 API 가 없어 콘솔만으로는 만들 수 없다. 먼저 데이터 원천(시트·카드 단말 정산 자료 등)과 api 수집·집계 경로를 정해야 한다 — 계속 대기(사용자 결정 2026.12.18)
- [x] 통계 국가별 도넛(상위 5개국 + `기타`)·표 이모지 국기(`countryFlag`, 의존성 추가 없음) (4.6절)
- [x] 캘린더 월간 빈 날짜 배지 — api 월간 응답이 모든 날짜 × 지점·유효 정원(`slotCapacity`)을 담으므로 유효 정원 0인 날 `휴무` (4.3절)
- [x] 설정 `마이그레이션` 탭(슈퍼 관리자 `isSuperAdmin` 전용) — 예약 데이터 CSV 선택(10 MB 사전 검사) → 미리보기 요약·제외/시각 보정 표 → 확인 `Dialog` 후 가져오기, 누락 컬럼 이름 안내, 완료 후 예약·캘린더·통계 쿼리 무효화, e2e(`tests/e2e/migration.spec.ts`) (4.4절 탭 7)
  - [x] 원화 의심 금액 표(원화·변환 USD) + 필수 `적용 환율 (실행일 기준, 원/USD)` 입력(양수 검증) → 환율 포함 재미리보기, `인원 입력 필요` 표 + 행별 인원 입력(1~100) → `paxOverrides`, 미리보기한 값 그대로일 때만 `[가져오기]` 활성, 확인 창에 환율·인원 입력 건수 표시, e2e 갱신 — console #43, dev·prod 배포
- [x] 파비콘·apple-touch-icon — booking과 같은 로고(`public/favicon.png` 48px, `public/apple-touch-icon.png` 180px), CSP `img-src 'self'` 범위라 헤더 변경 없음
- [x] 예약 목록 UI 피드백(2026.12.06, console #43 배포): 진입 기본 필터 `예약요청일` 어제~오늘, `오늘`·`7일`(예약요청일은 지난 7일·방문일은 앞으로 7일) 범위 일치 시 선택 표시·`전체` 버튼 제거, 상태·예약금 필터 다중 선택(`MultiSelect`, 기본 전체 선택·`전체 선택`/`전체 선택 해제` 단일 토글(전체 선택일 때만 해제 문구)·0개 선택 가능(`(0/N)`, URL `none`, 결과 없음·요청 생략)·`전체 예약 상태`/`예약 상태 (n/N)` 표기·X 버튼 없음, 지점 필터도 동일), 텔레그램 컬럼·`텔레그램 실패` 칩 제거, 수동 새로고침 버튼(헤더·목록) 제거(SSE 푸시, 연결 문제 시에만 상태 점), 헤더 아이콘 예약 알림 `Bell`·이슈 알림 `TriangleAlert`
- [x] 캘린더 UI 피드백(2026.12.06, console #43 배포): 월간 `점유 n/N` 배지 제거(`휴무`·`예약금`·`날짜 지정`만), 일간 정원 셀 오버라이드 빠른 수정 제거(캘린더 조회 전용, 수정은 설정 → 슬롯 관리), 캘린더·통계 지점 필터도 0개 선택 시 빈 화면(요청 생략)
- [x] 공통 상태 화면 `StatusPage`(예약 사이트와 동일 디자인): 404 페이지(셸 안, 기존 무조건 리다이렉트 대체), 세션 확인 5xx 시 오류 화면(로그인 튕김 방지), e2e `error-page` 3건
- [x] 공통 오류 화면 `ErrorPage`(라우터 `errorElement`, 원문·모듈명 비노출) + 배포 후 청크 로드 실패 시 1회 자동 새로고침(`vite:preloadError`, 10초 루프 방지), e2e `error-page` — dev 통계 진입 `Failed to fetch dynamically imported module` 대응
- [x] 통계 정리(2026.12.06, console #43 배포): 예약율 KPI·선·열 제거(슬롯 정원 변동), 시간대별은 유효 예약 팀 수, 국가별 상위 5개국 도넛·막대·범례 색상 통일(많은 순, `기타` 마지막)·표 상위 5개국 + `더보기`, 천 단위 쉼표(`formatUsd` 포함), e2e
- [x] 이슈 알림 패널 정리(2026.12.06, console #43 배포): `방문 임박` 카테고리 제거(api `upcomingVisits` 삭제, 텔레그램 자동화로 불필요), 종류 배지 + 이름/세부 2줄 말줄임(줄바꿈 제거), 헤더 총 건수, `승인 대기` → 사용자 대기 탭, e2e `issue-panel`
- [x] 예약 목록 업무 프리셋 `신규 예약`(예약요청일 어제~오늘 KST, 요청일 최신순)·`오늘 방문`(방문일 오늘, 하루 전체 시간순) — 누른 시점 KST로 URL 필터·정렬 설정, 일치 시 선택 표시, 모바일 한 줄, e2e `list-calendar` (4.1절)

## 6. 전환

- [x] prod Pages 배포, `admin.` CNAME *(첫 운영 릴리스 #48 2026.12.07, 최신 #97 — `admin.` CNAME·응답 200 확인 2026.12.15)*
- [ ] 직원 가입 승인·역할별 권한 브리핑 (setup-checklist 3절) — 아직: 새 시스템으로 첫 일반·단체(9인+) 예약이 들어오는 것을 확인한 뒤 공지 예정(사용자 운영 작업, 콘솔 코드 작업 없음)
- [x] 레거시 화면 매핑표 확인 (6절) *(2026.12.18 문서 점검에서 현행화 — 상태 필터 4종·`VISITED`, 텔레그램 수동 재발송 제거, 설정 8탭·`결제 연동 관리`, 지점 폼 마감 정책 없음, `시스템 알림`)*
