# Wangbijib RMS Console — 관리자 대시보드 설계서

**프로젝트명:** wangbijib-rms-console  
**문서 유형:** 관리자 프론트엔드 화면·기능 상세설계  
**문서버전:** Draft 0.142
**최근작성일:** 2027.01.02 12:54:12
**상위 문서:** [wangbijib-rms-api/README.md](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/README.md)  
**운영 정책:** [매장·본사 운영 정책 및 SOP (console-operations-policy.md)](policies/console-operations-policy.md)

---

## 1. 서비스 개요 및 레거시 계승·전환 범위

`wangbijib-rms-console`은 왕비집 전 지점의 예약·예약금·슬롯·이메일·텔레그램 직원 알림·감사 로그를 통합 관리하는 관리자 전용 SPA(Single Page Application)이다. Cloudflare Pages(`admin.wangbijib-restaurant.com`)에 배포되며, `wangbijib-rms-api`(`https://api.wangbijib-restaurant.com/api/v1`)와 PostgreSQL을 단일 데이터 원천(Source of Truth)으로 사용한다. 매장 직원이 텔레그램 자동 알림을 수신한 뒤 모바일·태블릿에서 즉시 예약을 확인·응대할 수 있도록 **모바일 반응형 UI** (모바일 카드 뷰, 터치 친화적 컨트롤, 반응형 드로어)를 전 화면에 기본 적용한다.

기존 Google Apps Script 기반 어드민(`wangbijib-rms-admin` v2.3.6)의 검증된 현장 운영 UX를 계승하되, Google Workspace 종속 기능(Google Sheets, Google Calendar, Gmail 스레드/라벨)을 제거하고 PayPal 단체 예약금 관리·자체 캘린더·Fastify SSE 실시간 푸시·트랜잭션 이메일 바운스 추적·지점 운영 정책 관리 기능을 통합한다. 한국 공휴일은 본사가 관리하는 공휴일 목록(`public_holidays`, 공공데이터포털 특일정보 자동 동기화 + 수동 관리)으로 운영하며, 공휴일에는 전 지점이 일요일 영업시간을 적용한다(지점별 옵션 `holidayUsesSundayHours`는 v0.24.0 · API 0.21.0 에서 삭제). 그 밖의 명절·특수일 휴무 및 단축 영업은 지점별 **다중 날짜 지정 오버라이드(`slot_overrides`)** 로 개별 관리한다.

### 레거시(`wangbijib-rms-admin` v2.3.6) 계승·제거·신규 범위

| 구분 | 항목 | 상세 내용 |
|---|---|---|
| **계승** | 예약 통합 리스트 및 다중 필터 | 검색, 지점 멀티셀렉트, 날짜(`방문일` / `예약요청일(createdAt)`), 상태(4종 — `방문완료` 포함), 예약금, 이슈(이메일 오류) 필터, 상태 배지 표시(변경은 상세 드로어), 사용자별 개인 미열람 `NEW` 배지(`reservation_reads`, 레거시 `N` 배지와 같은 모양)·`전체 읽음`, 모바일 반응형 카드 뷰 |
| **계승** | GNB 실시간 알림(Bell) & 실시간 푸시 | Fastify SSE(`GET /api/v1/admin/events`) 기반 1초 이내 자동 리페치 + 변경 행 하이라이트(+ 창 포커스 리페치, 수동 새로고침 버튼 없음), 경량 배지(`GET /admin/notifications/counts`) 및 클릭 시 지연 로딩(`GET /admin/notifications/items`) — 3종 이슈(이메일 오류·텔레그램 실패·가입승인대기) |
| **신규** | 예약 알림 피드 | 헤더 `예약 알림` 활동 피드(`GET /admin/notifications/activity`) — 할당 지점의 예약 생성·변경·취소(고객 변경·결제 관련 취소 포함) 최신순, 사용자별 안 읽음 배지(본인 예약 읽음 `reservation_reads` 기준, v0.20.0) |
| **계승** | 예약 상세·수정 및 3종 메모 | 자체 드로어(데스크톱 우측 드로어 / 모바일 전체 화면) + 공용 `ModalFrame` `Dialog`, 고객 요청(`notes`, 읽기 전용), 매장 공유(`internalNotes`, 텔레그램 알림 포함), 비공개 메모(`privateNotes`, 콘솔 전용·텔레그램 비공개) 구분 |
| **계승** | 이메일 오타 교정 및 템플릿 메일 | API 제공 오타 도메인 추천(`suggestedEmail`)·주소 변경 시 **관리 토큰 재발급(회전)** + 확정메일 재발송, 직원 수동 템플릿(명시적 `requiresAltBranch` 토글) 메일 발송 및 `확정 메일 재발송` 옵션 *(자동 발송 메일 문구는 DB(`mail_templates.system_code`) 한 곳에만 있음 — 콘솔 `설정 > 메일 템플릿` 에서 `ADMIN` 이 제목·본문만 수정, 삭제 불가)* |
| **계승** | 지점별 슬롯 목록·날짜 지정 오버라이드 | 지점 슬롯 목록(`slot_defaults`) 기반 시간대별 정원 표(한 번에 한 지점, v1.17.0), 기본 슬롯(지점별 10분 단위 시간대 추가·삭제, `capacity >= 0` 숫자, 기본 `1`, `0` = 마감, `선택 지점에 일괄 적용`), 단일· **다중 날짜(`dates: string[]`)** 오버라이드(`capacity` `1` 열림 / `0` 임시 마감, `capacity: null`로 해제 시 행 삭제 후 기본값 복귀) |
| **계승** | 활동 감사 로그 | 기간·검색·대상 유형·결과 필터, `changesJson` 경량 변경 필드 Diff 테이블 표시(민감 키 자동 제외) |
| **제거** | Google Sheets 상시 동기화 | PostgreSQL 단일 저장소로 전환. 초기 이관된 과거 데이터는 별도 플래그나 읽기 전용 잠금 없이 방문·생성 일자로 자연스럽게 구분 조회 |
| **제거** | Google Calendar iFrame 및 이벤트 동기화 | 지점별 `calendar_id` 입력 및 Google Calendar iFrame 임베드 제거 → 전용 집계 API 기반 자체 캘린더 뷰로 대체 |
| **제거** | Gmail 스레드 ID / 라벨 동기화 | `email_thread_id`, `신규 스레드 생성`, 메일 발송 시 스레드 선택 제약, Gmail 라벨 동기화 제거 → 트랜잭션 이메일 API(`From: noreply@`, `Reply-To: wangbijib@gmail.com`) 직접 발송 |
| **전환기 임시** | Squarespace 외부 환불 링크 | `전환기 임시 작업` 박스(`ADMIN` 전용, 4.2절 예약금 패널 아래) — 이관 예약(`legacy_squarespace`)이면 `[Squarespace 환불처리]` 링크·`[환불 완료 처리]`(PG 호출 없음), 예약금 `결제 대기` 인 이관 예약(비공개 메모 첫 줄 `[이관] 레거시 예약`)이면 `[Squarespace 결제 확인]`(v0.23.0). 둘 다 아닌 예약에는 박스가 없다(`[카톡 전송]` 은 2026.12.24 삭제). 레거시 환불이 끝나면 박스째 삭제한다. 신규 예약은 PayPal·Stripe API 직접 제어 |
| **신규** | PayPal 단체 예약금 관리 | 예약금 대상 인원(현재 설정, 기본 5인 이상) 예약당 활성 가승인 1건(2026.12.26 결정, v1.16.0 — 모든 구간을 예약 정책의 `예약금 구간` 표에서 설정, 기본 5~8인 $50·9~19인 $100·이후 10인마다 +$100, 구간 밖 인원은 예약금 없음. 결정 전에는 9인 이상만)(`INITIAL`, 증원으로 예약금 구간 상승 시 새 전체 금액 재가승인 `INCREMENTAL`로 교체 — 기존 가승인은 해제), 인원 축소 시(예약금 대상 인원 미만 포함) 원래 예약금 유지, 활성 가승인 만료일(`depositExpiresAt`) 표시(날짜 연기로 만료 범위를 넘으면 고객 관리 링크 재가승인, 콘솔 변경은 `REAUTHORIZATION_REQUIRED`), **`totalAuthorizedAmountUsd` 단일 기준 4단계 취소·노쇼 위약금 정책** (D-3+ `0%` Void / D-2 `50%` Partial Capture + `final_capture: true` / D-1·당일·노쇼 `100%` Full Capture), 가승인 상태 관리자 수동 취소 시 `MANAGER` 이상(`ADMIN` 및 할당 지점 `MANAGER`)의 0~2일 전 예외 사유 기반 `VOID`(전액 해제, 청구 없음)/`CAPTURE_50`(50% 승인, 나머지 해제)/`CAPTURE_100`(100% 승인) 선택 지원, 승인 완료(`CAPTURED`) 건의 `MANAGER` 이상 사후 수동 환불(전체 100% / 부분 50%, `PARTIALLY_REFUNDED` 배지 및 `refundedAmountUsd` 표시), 정상 방문 시 현장 즉시 `[예약금 환불]` 및 **방문일 + 2일(`D+2` `00:00 KST` 이후 매시간 배치) 노쇼 미처리 건 자동 `Void`(수수료 `$0`, `CONFIRMED` 유지, 예약금 대상 인원 미만 축소 유지 건 포함)**, 승인 완료 건 결제사 매입 후 수수료(`providerFeeUsd`) 차감 순수령액(`netAmountUsd`) 지점 정산 표시, 결제 처리 실패 시 서버 자동 재시도(`DEAD` 건은 원래 버튼으로 다시 처리) |
| **신규** | 트랜잭션 이메일 발송·바운스 로그 | `email_logs` 기반 도달(`DELIVERED`)/반송(`BOUNCED`) 이력 조회 및 `/admin/emails/bounced` 전용 연동 |
| **신규** | 지점 운영 규칙 · 영업시간 관리 | 통합 다국어 필드(`nameI18n`, `descriptionI18n`, `promoTextI18n`), 3단계 예약 모드(`bookingMode`: `ONLINE` / `WALK_IN_ONLY` / `HIDDEN`), `maxPax`, 전 지점 공통 예약 정책(`bookingCutoffHours` 신규 6시간 전, `modifyCutoffMinutes` 변경 30분 전, `cancelCutoffMinutes` 취소 1분 전, `maxAdvanceDays`, 예약금 구간표 `depositTiers` — 2026.12.26 결정·v1.16.0 — v0.26.0 부터 지점별이 아닌 공통 1벌, 수정은 `ADMIN` 전용) 및 정규화된 **요일별 영업시간·브레이크타임(`branch_operating_hours` / `operatingHours`)** CRUD |
| **신규** | 한국 공휴일 관리 | 설정 `공휴일 관리`(`/settings/holidays`) — 연도별 공휴일 목록(`public_holidays`), 공공데이터포털 특일정보 자동 동기화(`sync-public-holidays`) 결과 확인·`[공휴일 API 동기화]`, 수동(`MANUAL`) 공휴일 추가·삭제, 공휴일 활성/비활성 전환 (변경은 `ADMIN` 전용) |
| **신규** | 자체 예약 현황 캘린더 | 전용 집계 API(`GET /admin/calendar`) 기반 일/주/월 예약·잔여 슬롯 시각화 캘린더 |
| **신규** | 예약 통계 대시보드 (`/stats`) | 기간·지점·시간대별 유효 예약 수, 과거 도래 기준 노쇼율, `EXPIRED` 제외 취소율, **예약금 순승인액(`depositCapturedUsd`) 및 수수료 차감 순정산액(`depositNetSettlementUsd`) 병기** (노쇼 + 늦은 취소 위약금, 전체·부분 환불 차감), 전화번호 국가코드 기준 국가별 예약 분포 및 시계열 추이 차트 |

---

## 2. 인증 및 권한(RBAC) 구조

### 2.1 Google · Kakao 간편가입 및 승인 로그인 흐름

1. 비로그인 사용자는 `/login`으로 리다이렉트된다.
   - 로그인 화면 맨 위에 앱 로고(`/brand/wangbijib-logo.png`, v1.14.0). 로그인에 성공하면 그 수단(`google`·`kakao`)을 이 기기 `localStorage`(`console-last-login`)에 남기고, 다음에 로그인 화면을 열면 그 버튼 오른쪽에 `최근 사용` 배지를 보여 준다.
2. **`Google 계정으로 계속하기`** 또는 **`카카오 계정으로 계속하기`** 클릭 시 백엔드 `GET /api/v1/admin/auth/oauth/:provider/start`를 호출해 서버가 발급한 CSRF `state`와 인가 URL(`authorizeUrl`)로 OAuth 2.0 인증을 수행하고, 콜백에서 발급된 `code`·`state`를 `POST /api/v1/admin/auth/google` 또는 `POST /api/v1/admin/auth/kakao`로 전송한다. *(OAuth Client ID/Secret 및 Redirect URI 화이트리스트는 백엔드가 전담 관리하므로 프론트엔드에는 OAuth 시크릿이 필요하지 않다.)*
3. 백엔드는 OAuth 토큰을 검증해 `admin_users`를 조회하며, 미등록 신규 사용자는 `approval_status = 'PENDING'`(승인 대기)으로 자동 가입 신청된다.
   - `APPROVED`: `admin_sessions` 생성 후 `HttpOnly; Secure; SameSite=Lax` 쿠키 발급 → `/reservations` 진입
   - `PENDING` (`403 ACCOUNT_PENDING_APPROVAL`): 승인 대기 안내 화면(`/pending`, 관리자 승인 안내 문구 + `[로그인 화면으로 돌아가기]`)으로 이동
   - `REJECTED` / `DISABLED` (`403 ACCOUNT_REJECTED` / `ACCOUNT_DISABLED`): 접근 거부 화면(`/denied?reason=<코드>`, 기존 `ViewDenied` 계승 — `[로그인 화면으로 돌아가기]` 버튼) 표시. 안내 문구는 에러 코드로 분기한다: `ACCOUNT_DISABLED` → "비활성화된 계정입니다. 관리자에게 문의해 주세요.", 그 외(`ACCOUNT_REJECTED`) → "가입 신청이 승인되지 않았습니다. 관리자에게 문의해 주세요." 거절 사유는 표시하지 않으며, 거절·비활성화 안내 이메일은 발송되지 않는다.
4. `ADMIN`은 GNB `시스템 알림`(`TriangleAlert`)의 **`가입 승인 대기`** 배지, 텔레그램 가입 알림의 `승인 페이지 열기` 링크(`/settings?tab=users&status=PENDING` — 콘솔이 `/settings/users?status=PENDING` 으로 넘겨 승인 대기 목록이 바로 열림) 또는 `/settings/users`에서 대기 계정에 역할(`ADMIN`/`MANAGER`/`VIEWER`)과 허용 지점을 지정해 `승인`(`POST /admin/users/:id/approve`) 또는 `거절`(`POST /admin/users/:id/reject`) 처리한다.
5. 앱 초기 진입 시 `GET /api/v1/admin/auth/me`로 현재 사용자(`id`, `email`, `name`, `providers`, `role`, `approvalStatus`, `branchIds`)를 로드하고, 명시적 로그아웃은 `로그아웃` 버튼 → 확인창(`logout-confirm-dialog`, `취소`/`로그아웃`)에서 확정해야 하며, 확정 시 `POST /api/v1/admin/auth/logout` 호출 후 캐시를 초기화하고 `BroadcastChannel`로 동일 브라우저의 모든 탭에 로그아웃을 전파한다.
6. **Kakao `email = NULL` 계정 표시 규칙:** 카카오 OAuth에서 이메일을 미제공한 계정은 `email`이 `null`일 수 있다. 사용자 관리(설정 → 사용자)에서는 이메일 자리에 `Kakao · 이메일 미제공`, 계정 설정(`/account`)에서는 `이메일 미제공 (Kakao)` 로 표시하며, 내부 식별은 `id`를 사용한다. 활동 로그는 담당자 이름(없으면 이메일)만 표시한다.

### 2.2 역할별(RBAC) 메뉴 및 액션 매트릭스

역할은 `ADMIN`, `MANAGER`, `VIEWER` 3단계로 구분하며, `MANAGER`와 `VIEWER`는 `user_branch_permissions`에 할당된 지점(`branchIds`) 데이터에만 접근할 수 있다. 권한 없는 지점 요청 시 백엔드가 `403 FORBIDDEN_BRANCH`를 반환하며, UI에서도 허용된 지점만 필터·선택지에 노출하고 `<Can>` / `useCan` 훅으로 액션·지점·필드 단위 제어를 강제한다.

| 메뉴 / 기능 | `ADMIN` (전 지점) | `MANAGER` (할당 지점) | `VIEWER` (할당 지점) |
|---|---|---|---|
| **예약 목록 (`/reservations`)** 조회·검색·필터 | O | O | O |
| **수동 예약 (`POST /admin/reservations`, 전화·현장·80인+ 대형 단체)** | O | O (할당 지점) | X (숨김) |
| 예약 수정·상태 변경(`CONFIRMED`/`NO_SHOW`/`CANCELLED`) | O (`NO_SHOW` → `CONFIRMED` 노쇼 복구·`CANCELLED` → `CONFIRMED` 취소 복구는 `ADMIN` 전용) | O (할당 지점) | X (비활성/숨김) |
| 예약 상세 알림 로그(`emailLogs`/`telegramLogs`) | 슈퍼 관리자: 메일·텔레그램 전체 + 클릭 시 상세 / 그 외 `ADMIN`: 메일 목록(요약)만 | 메일 목록(요약)만 | 메일 목록(요약)만 |
| 슈퍼 관리자 부여·회수, 슈퍼 관리자 계정 수정·비활성화 (설정 → 사용자) | **슈퍼 관리자만** | X | X |
| **계정 설정 (`/account`)** 본인 이름 변경·내 접속 정보 | O | O | O |
| **`[지점 이동]`** (`POST /admin/reservations/:id/transfer`) | O | O ( **원래·대상 지점 모두 할당** 시만, 대상 지점 선택지는 권한 지점만) | X (숨김) |
| **개인 읽음 표시 (`POST /admin/reservations/:id/read`, `전체 읽음` `POST /admin/reservations/read-all`, `reservation_reads`)** | O | O | **O (본인 개인 읽음 상태만 갱신)** |
| 메모 열람 (`notes` / `internalNotes` / `privateNotes`) | O (`notes` 읽기전용) | O (`notes` 읽기전용) | O (3종 모두 읽기 전용; `privateNotes` 열람 분기 없음) |
| 메모 편집 (`internalNotes` / `privateNotes`) | O | O (할당 지점) | X |
| PayPal 예약금 `Void`(정상 방문 해제) / 취소·노쇼 시 `depositAction`(`VOID`/`CAPTURE_50`/`CAPTURE_100`, 수동 취소 예외 선택 포함) | O | O (할당 지점) | X |
| PayPal 예약금 `Refund` (사후 수동 환불: 전체 100% / 부분 50%) | O | **O (할당 지점)** | X |
| 예약금 실패(`DEAD`) 건 원래 버튼으로 다시 처리 (`[예약금 환불]`·`[노쇼 위약금 승인]`(`POST /admin/reservations/:id/deposit/capture`)·`[환불 (Refund)]`) | O | O (할당 지점) | X |
| 이메일 오타 수정 재발송 / 수동 템플릿 메일 발송 (직원 수동 템플릿 또는 `확정 메일 재발송`) | O | O (할당 지점) | X |
| 텔레그램 채널 이력(`telegramLogs[]`) 확인 (슈퍼 관리자 타임라인) / 수동 재발송 | 슈퍼 관리자만 / X (자동 발송 전용) | X / X | X / X |
| **캘린더 (`/calendar`)** 조회 (`GET /admin/calendar`) | O | O | O |
| **통계 (`/stats`)** 조회 (유효 예약·노쇼율·취소율·국가별) | O (전 지점) | O (할당 지점) | X (메뉴 숨김, API `403` — v1.11.0) |
| **정산 (`/settlements`)** 조회·정산서 (v1.18.0) | O (전 지점 + `지점 미연결`) | O (할당 지점, 결제사 숨김) | X |
| **정산 연결·확정·완료·취소** (v1.18.0) | O | X | X |
| **설정 (`/settings`)** — 슬롯 기본·다중 날짜 지정 오버라이드 조회 | O | O | X (설정 메뉴 전체 숨김 — v1.11.0 부터 `VIEWER` 는 예약 목록·캘린더·계정 설정만. 아래 설정 행의 `VIEWER` 칸은 API 권한 기준) |
| 설정 — 슬롯 목록(시간대 추가·삭제·정원)·다중 날짜 지정 오버라이드 수정 | O | O (할당 지점) | X |
| 설정 — 지점 조회 / 정보·정책·예약 모드·요일별 영업시간 수정 | O | O (할당 지점 수정) | O (조회만) |
| 설정 — **공휴일** 목록 조회 (`GET /admin/holidays?year=`) | O | X (탭 숨김, v1.11.0 — 캘린더 공휴일 표시용 조회는 됨) | X (탭 숨김) |
| 설정 — 공휴일 수동 추가·이름 수정(`MANUAL`)·삭제·활성/비활성 전환·`[공휴일 API 동기화]` | O | X (조회만) | X (조회만) |
| 설정 — 지점 텔레그램 채널 ID(`telegramChatId`) 조회·수정 | O | X (필드 숨김, API 응답 제외 · 수정 시 `403 FORBIDDEN`) | X (필드 숨김) |
| 설정 — **결제 연동 관리** 탭: 결제사(PayPal·Stripe) 켜기·끄기 (`GET /admin/payment-providers`, `PATCH /admin/payment-providers/:code`) | O | X (탭 숨김) | X (탭 숨김) |
| 설정 — **텔레그램** 탭: `통합 예약알림`(`HQ`)·`시스템알림`(`ALERT`) 채널 ID 조회·수정 (`GET /admin/telegram-channels`, `PATCH /admin/telegram-channels/:code` — 지점별 채널 ID는 `지점 · 영업시간` 탭에서 수정) | O | X (탭 숨김) | X (탭 숨김) |
| 설정 — 신규 지점 등록 (`지점 · 영업시간 관리` 탭 `[지점 추가]`, `POST /admin/branches`) | O | X (버튼 숨김) | X (버튼 숨김) |
| 설정 — 지점 노출 순서 편집 (`[순서 편집]`, `PUT /admin/branches/order`) | O | X (버튼 숨김) | X (버튼 숨김) |
| 설정 — 예약 정책 (전 지점 공통: 예약 요청 마감·예약 가능 기간·고객 변경 마감·고객 취소 마감·예약금 구간 표(2026.12.26 결정·v1.16.0), `PATCH /admin/booking-policy`) | O (슈퍼 관리자 포함) | 조회만 (읽기 전용) | 조회만 (읽기 전용 — 콘솔은 시스템 설정 메뉴가 없어 보이지 않음, 예약금 구간은 2026.12.26 결정으로 `VIEWER` 비노출) |
| 설정 — **직원 수동 메일 템플릿** CRUD | O | 조회만 (읽기 전용, api 1.10.0 부터 생성·수정·삭제 `403`) | O (조회만) |
| 설정 — **서명 관리** 탭 (공용 메일 서명) | O | X (탭 숨김, v1.11.0) | X (탭 숨김) |
| 설정 — **자동 발송 메일** 제목·본문 수정·`활성` 켜기/끄기 *(삭제 불가)* | O | X (조회만) | X (조회만) |
| 설정 — 사용자·가입 승인 및 지점 권한 관리 (마지막 `ADMIN` 보호) | O | X (탭 숨김) | X (탭 숨김) |
| **활동 로그 (`/activity-logs`)** 조회 | O | X (메뉴 숨김) | X (메뉴 숨김) |

---

## 3. 레이아웃 및 라우팅 구조

### 3.1 전역 레이아웃 (`AppShell`, `LayoutHeader` 계승)

- **테스트 모드 (v1.5.0, API 1.6.0 / 일반 관리자 허용 v1.14.0, API 1.11.0):** 실제 `ADMIN`(`realRole === 'ADMIN'`, 슈퍼 관리자 여부 무관 — 열람전용·지점관리자에게는 메뉴가 없음)이 My 메뉴 `테스트 모드` 를 누르면 창(`test-mode-dialog`)에서 권한(`열람전용`·`지점관리자`·`관리자`, 실제 슈퍼 관리자만 `슈퍼관리자` 도 — 서버도 일반 관리자의 `SUPER_ADMIN` 선택을 거부)을 고르고, `열람전용`·`지점관리자` 는 할당 지점(체크박스, 0개도 가능)을 고른 뒤 `적용`(테마색 버튼) → `PUT /admin/auth/test-mode`. 켜져 있으면 창에 `해제` 도 있다. 켜는 동안 서버가 이 로그인 세션을 그 권한으로 인가하므로(쓰기 `403` 등) 콘솔 메뉴·버튼도 `me` 의 테스트 값(`role`·`isSuperAdmin`·`branchIds`)으로 그대로 보인다. 모든 화면 헤더 아래에 `테스트 모드: ○○ 권한으로 보는 중`(`열람전용`·`지점관리자` 는 ` (N개 지점)`) 안내(`test-mode-banner`, 하늘색 — 테마색 아님)와 `해제` 버튼(`DELETE /admin/auth/test-mode`, 테마색). 켜기·끄기 뒤에는 캐시·SSE 를 새 권한으로 다시 받도록 페이지를 새로 고친다. 로그아웃하면 끝나고, 다른 기기·탭의 다른 로그인에는 영향이 없다. 기록(활동 로그)은 실제 계정으로 남는다.
- **지점 미할당 안내 (현재 구현):** `ADMIN`이 아닌 계정에 할당 지점이 하나도 없으면 헤더 아래에 `할당된 지점이 없습니다. 관리자에게 지점 권한을 요청하세요. 지점이 할당되기 전까지 예약·캘린더·통계가 비어 보입니다.` 안내(`no-branch-banner`)를 모든 화면에 표시한다. 목록·캘린더·통계가 비어 보이는 이유를 알려 데이터 유실로 오해하지 않게 한다.

- **GNB — 상단 바 + 왼쪽 메뉴 (현재 구현, 2026.12.06 상단 헤더에서 사이드바로 이동, v1.2.0 Cloudflare 대시보드 방식으로 재배치):**
  - **상단 바 (v1.2.0, 2026.12.23 macOS 툴바 방식):** 휴대폰은 전 화면폭 56px(아이폰 홈 화면 앱은 위 안전 영역만큼 더), `md` 이상은 떠 있는 사이드바 오른쪽에서 시작하는 60px 툴바. 바탕 없이 스크롤 가장자리 효과만 있어 본문이 아래로 지나가며 흐려진다(`topbar`, 아래 `애플 디자인`). 알림·My 버튼은 하나의 유리 캡슐 안 아이콘 버튼(휴대폰 44px, `md` 이상 36×32px). 왼쪽: (`md` 미만만) 메뉴(햄버거) 버튼 → 브랜드(로고·`왕비집 RMS`·`관리자 콘솔 v<버전>`, 아주 좁은 화면(400px 미만)은 로고만). 오른쪽: 실시간 연결 상태 점(문제 있을 때만) → `예약 알림 피드`(종) → `시스템 알림`(⚠) → **My** 버튼(사람 아이콘 `CircleUser`, `aria-label="내 계정"`·`aria-haspopup="menu"`·`aria-expanded`). 알림 팝업과 My 메뉴는 버튼 바로 아래에 연다(오른쪽 정렬, 좁은 화면의 알림 팝업은 화면 폭). 셋은 한 번에 하나만 열린다 — 하나가 열린 채 다른 버튼을 누르면 먼저 열린 것은 줄어드는 모션 없이 바로 닫히고 새 것이 열린다(2026.12.23 사장님 요청, 겹쳐 보이지 않게).
  - **My 메뉴 (v1.2.0):** My 버튼을 누르면 아래에 폭 240px 둥근 메뉴 카드(`role="menu"`)가 열린다. 맨 위 `내 정보`: 이름·이메일·`역할 라벨 · N개 지점`(앱 버전은 넣지 않음 — 브랜드 옆에만 표시), 구분선 아래 `계정 설정`(`/account`), `앱 설치`(아래, v1.7.0 — 홈 화면 앱으로 열었으면 숨김), `푸시 알림` 스위치 행(아래 웹 푸시, v1.4.0 — 이 기기가 푸시를 지원하고 서버에 VAPID 키가 있을 때만 보임. v1.11.0 부터 `켜기`/`끄기` 글자 대신 이 기기의 지금 상태를 보여 주는 iOS 스위치(켜짐 파랑 — 아래 공통 스위치와 같은 모양) + 아래 작은 글씨 `이 기기에서 받는 중`/`꺼짐`/`바꾸는 중…`, `role="menuitemcheckbox"` `aria-checked` — 행을 누르면 반대로 바뀜), `테스트 모드`(아래, v1.5.0 — 실제 슈퍼 관리자 `realIsSuperAdmin` 일 때만 보임)와 `로그아웃`(빨간 글씨 — 테마색 채움 아님, 누르면 기존 확인 창). 열면 첫 항목에 포커스, `↑`/`↓` 로 이동, `Esc`(포커스는 My 버튼으로)·바깥 클릭·항목 선택으로 닫힌다.
  - **앱 설치 (v1.7.0, 2026.12.19 사장님 요청 — 매장 직원에게 화면 캡처로 설치 방법을 설명하지 않도록):** My 메뉴 `앱 설치`(`install-app-btn`, 다운로드 아이콘). 홈 화면 앱(`display-mode: standalone` 또는 iOS `navigator.standalone`)으로 열었거나 이 탭에서 설치를 마치면(`appinstalled`·설치 창 `accepted`) 숨긴다. `src/features/install/`.
    - **Chrome·Edge·삼성 인터넷(안드로이드·PC):** `main.tsx` 가 시작하자마자 `beforeinstallprompt` 를 잡아 두고(`preventDefault`, 메뉴가 열리기 전에 와도 놓치지 않음) `앱 설치` 를 누르면 그 이벤트의 `prompt()` 로 브라우저 설치 창을 띄운다. 이벤트는 한 번만 쓸 수 있어 누른 뒤 버리고, 거절하면 브라우저가 나중에 다시 보낼 때까지 아래 안내 창을 연다.
    - **iOS·iPadOS:** 설치 API 가 없다(`beforeinstallprompt` 미지원 — MDN 호환표 Safari·Safari iOS·WebView iOS `No`; 홈 화면 추가는 사용자가 공유 메뉴에서만, WebKit 블로그 "Web Push for Web Apps on iOS and iPadOS"). 그래서 안내 창(`install-dialog-ios-safari`)에 순서를 보여 준다: 주소창 왼쪽 끝 버튼(페이지 메뉴 — 사장님 아이폰 화면과 같은 모양의 인라인 SVG: 위 퍼즐 조각 + 아래 줄 두 개) → `공유`(iOS 26 Safari 하단 주소창은 공유가 이 메뉴 안에 있음, 2026.12.24 사장님 아이폰 확인. 주소창 옆에 `공유`·`더 보기` 가 보이면 거기서 눌러도 됨) → 목록에서 `홈 화면에 추가`(없으면 `작업 편집`) → `웹 앱으로 열기` 켜짐·이름 확인 → `추가`(이름은 적지 않음 — 아래 웹 푸시 앱 이름 참고)(Apple 지원 문서 문구, 아이콘은 lucide 인라인 SVG — 외부 이미지·Apple 화면 캡처 없음). 아래 회색 안내(iOS·Android 안내 창 공통, 2026.12.24 문구): `푸시 알림을 받으려면 설치한 앱으로 들어가 My → 푸시 알림을 켜세요.` iPad 는 Mac UA 라 터치 포인트로 구분한다.
    - **앱 안 브라우저(v1.14.1, 아이폰·안드로이드 공통 — UA 에 `KAKAOTALK`·`NAVER(inapp`·`DaumApps`·`Line/`·`Instagram`·`FBAN`/`FBAV`):** 어느 OS 에서도 설치할 수 없다 → 창(`install-dialog-in-app`)에 "카카오톡 등 앱 안에서는 앱 설치가 되지 않습니다. Safari·삼성 인터넷·Chrome 등 브라우저로 다시 들어가 앱 설치 메뉴를 누르세요." 한 줄과 `주소 복사`(테마색)만 — 홈 화면 추가 순서는 보여 주지 않는다. 앱 메뉴의 "기본 브라우저로 열기" 안내나 `kakaotalk://web/openExternal` 버튼은 쓰지 않는다(오너 결정 2026.12.24 — 앱·기기마다 메뉴가 달라 더 헷갈림).
    - **iOS 다른 브라우저(Chrome `CriOS`·Firefox `FxiOS`·Edge `EdgiOS`):** iOS 16.4 부터 다른 브라우저도 공유 메뉴에 `홈 화면에 추가` 를 넣을 수 있다(WebKit 블로그, 브라우저 앱이 지원해야 함) → 창(`install-dialog-ios-other`)에 "있으면 아래 순서대로, 없으면 주소를 복사해 Safari 에서 연 뒤 다시 앱 설치" 와 `주소 복사`(테마색), 같은 순서·푸시 안내.
    - **안드로이드에서 설치 창이 안 올 때(이미 설치·조건 미달·삼성 인터넷 등):** 창(`install-dialog-android`): Chrome 오른쪽 위 메뉴 `⋮` → `홈 화면에 추가`(또는 `앱 설치`) → `페이지를 앱으로 설치` 선택 → `설치`(바로가기 만들기는 브라우저 탭으로 열리니 고르지 않음), 삼성 인터넷은 `≡` → `페이지 추가` → `홈 화면`, 이미 설치했다면 앱 아이콘으로 열라는 안내. PC 는 `install-dialog-desktop`(Chrome·Edge 설치 아이콘·`⋮` → `전송, 저장, 공유` → `페이지를 앱으로 설치`, Mac Safari `파일` → `Dock에 추가`).
    - **테스트:** 유닛 `install-platform`(UA 판별), e2e `install-app.spec.ts`(홈 화면 앱이면 숨김·가짜 `beforeinstallprompt` → `prompt()` 호출 후 숨김·iPhone Safari/Chrome·Android 안내 창), `account-gnb` My 메뉴 순서.
  - **왼쪽 메뉴 (`md`(768px) 이상, v1.2.0):** 창 가장자리에서 10px 떨어져 위아래로 떠 있는 둥근 유리 사이드바(2026.12.23, macOS 26 — 이전 상단 바 아래 고정). 순서: `예약 목록`, `캘린더`, `통계`, `정산`[`MANAGER+`, v1.18.0, 아이콘 지폐 `BanknotesIcon`], `로그`[`ADMIN`] — 로그 아이콘은 `History`(v1.18.0 전 `ScrollText`), `시스템 설정`(로그 바로 아래, 하위 메뉴) — 맨 아래 접기·펼치기 토글(펼침·접힘·호버 펼침 어느 상태에서도 같은 자리 — 왼쪽 정렬, 레일 아이콘과 같은 왼쪽 여백·같은 높이라 연달아 눌러도 마우스를 옮길 필요가 없다, 2026.12.18 사장님 결정. 아이콘만 « / » 로 바뀐다). 알림·계정 설정·사용자 정보·로그아웃은 상단 바로 옮겼다. **펼침(고정)** 은 폭 240px 로 본문을 민다. **접힘** 은 64px 아이콘 레일이며, 레일에 마우스를 올리거나(약 150ms 지연, 깜빡임 방지) 키보드 포커스가 들어오면 본문을 밀지 않고 위에 겹쳐 240px 로 잠시 펼쳐지고(그림자, 상단 바보다 위에 떠서 로고·제목을 덮는다 — v1.11.1, 이전에는 상단 바 아래로 들어가 로고가 메뉴를 가렸다). 상단 바 유리 배경은 창 왼쪽 끝까지 깔리고 사이드바가 그 위에 뜬다(macOS 26 — 이전에는 로고 왼쪽에서 배경이 세로로 끊겼다). 층 순서: 상단 바 `z-40` < 사이드바 `z-45` < 모달 `z-50`, 마우스가 나가거나 포커스가 빠지면 다시 접힌다. 토글로 펼치면 펼침 상태를 유지한다(`localStorage` `console-gnb-collapsed`, 새로고침 후에도 유지). 하위 메뉴는 펼침·호버 펼침 상태에서 보인다.
  - **선택(활성) 표시 (v1.2.0, 2026.12.18 사장님 결정 — 샌드로 통일):** 1단계·2단계 메뉴의 현재 항목은 모두 예약 사이트와 같은 샌드 선택색이다(`--select-bg: #ECDFCC` 배경, `--select-fg: #6E4B2A` 글자·아이콘, 대비 5.9:1, 테두리 없음). 접힌 레일의 현재 아이콘도 같은 샌드 알약. 비활성 항목의 마우스 오버는 유리 위에서도 보이는 옅은 회색(quaternarySystemFill `--fill-4`). 브랜드색 `#8B2635` 은 메뉴 활성 표시에 쓰지 않는다(액션 버튼 전용).
  - **모션 (v1.6.0, 2026.12.19 사장님 요청 — 같은 동작이라도 애니메이션이 있어야 고급스럽다):** 길이·곡선은 `index.css` 의 공용 변수(`--motion-fast` 150ms, `--motion-base` 220ms, `--ease-out`·`--ease-in`) 한 벌로 맞추고, 휴대폰에서도 매끄럽도록 `transform`·`opacity`(+ 행 접힘만 `grid-template-rows`)만 움직인다. 기기 설정 **동작 줄이기** (`prefers-reduced-motion: reduce`, 아이폰 기본 켜짐인 경우가 많음)와 상관없이 모든 기기에서 같은 모션이 나온다(v1.6.4, 2026.12.19 사장님 결정 — 아이폰 사파리·홈 화면 앱에서 모션이 안 나오던 원인). 모션을 끄는 것은 e2e 전용 스위치뿐이다: 브라우저 저장소 `console-motion=off` 면 `<html data-motion="off">` 가 붙어 아무것도 움직이지 않고 상태만 즉시 바뀐다(`playwright.config.ts` 기본값, 모션 확인 테스트만 지운다). 공용 코드는 `src/components/ui/motion.ts`.
    - **버튼 (2026.12.23 애플 방식으로 변경):** 누르는 순간 살짝 작아지고(0.97배) 어두워졌다가 놓으면 스프링으로 돌아온다(아래 `애플 디자인` 모션 토큰). 마우스 오버로 커지는 효과는 없앴다. 모든 `<button>` 에 전역 CSS 로 적용하고, 비활성 버튼은 그대로, 폭 전체 행 버튼(`w-full`·`block`)·메뉴/옵션 항목은 줄지 않고 회색으로 짙어진다.
    - **창:** 확인 창·상세 창·수동 예약 등록·커스텀 슬롯 창은 어두운 배경이 서서히 나타나고 창이 살짝 아래에서 커지며 나타나고, 닫힐 때 반대로 사라진다(640px 미만의 바텀 시트는 아래에서 올라오고 아래로 내려간다 — 위 `애플 디자인`). 예약 상세 드로어는 오른쪽에서 밀려 들어오고 나간다. 휴대폰 왼쪽 메뉴(드로어)의 어두운 배경도 밀려 들어오는 메뉴와 함께 서서히 나타나고 사라진다. 닫힘은 React 가 창을 지운 뒤 화면에 남긴 정지된 복사본(클릭·포커스 불가)이 사라지는 방식이라 닫힘 처리·포커스 복귀는 늦어지지 않는다. 화면 안에 자리 잡은 패널(지점 선택)의 복사본은 닫히던 자리에 고정되고, 창 안의 메뉴 복사본은 그 창보다 위에 그려진다.
    - **메뉴·팝오버 (v1.7.1, 2026.12.19 사장님 요청 — 아이콘에서 나왔다가 아이콘으로 들어가는 표현):** 예약 알림·시스템 알림 팝오버, My 메뉴, 셀렉트, 지점 선택, 사용자 `⋮` 메뉴는 누른 버튼의 가운데를 기준점(`transform-origin`, 열 때 실제 버튼 위치로 계산 — 휴대폰 전체 폭 패널 포함)으로 0.9배에서 커지며 나타나고(SwiftUI `.snappy` 스프링, 2026.12.23 — 이전 200ms), 닫힐 때 같은 점으로 줄어들며 사라진다(150ms). 공용 코드 `menuMotion`(`motion.ts`)·`.motion-menu`.
    - **내용 (v1.7.1):** 알림 팝오버는 목록이 다 채워진 채로 열린다(항목이 위에서부터 한 줄씩 내려오는 등장 모션 없음 — 사장님 요청). 시스템 알림 항목은 배지 수가 있으면 미리 불러 두어 열 때 로딩 표시 없이 바로 보인다. 지우기·전체 비우기는 아래 `지우기·전체 비우기` 처럼 왼쪽으로 사라진다(도미노). 화면(메뉴 단위, 시스템 설정·통계는 하위 탭 단위)을 옮기면 본문이 서서히 나타난다(첫 프레임부터 — 새 화면이 한 번 보였다가 깜박이지 않음). 왼쪽 메뉴의 하위 메뉴(통계·시스템 설정)는 높이가 부드럽게 펼쳐지고 접힌다. 헤더 알림 배지는 나타나거나 숫자가 바뀔 때 살짝 튀어 오른다. 토스트(저장 완료·오류·예약 이동 안내)는 위에서 내려오는 유리 배너로 나타나고(2026.12.23 — 이전 아래에서 올라옴) 오류·안내 토스트는 서서히 사라진다.
    - **로딩 (v1.7.1):** 로딩 표시(스피너)는 200ms 가 지나야 서서히 나타나 빠른 응답에서는 깜박이지 않는다. 예약 목록·캘린더(같은 보기 안의 기간 이동)·로그·통계는 필터·페이지·기간을 바꾸면 새 결과가 올 때까지 지금 결과를 그대로 두고(150ms 넘게 걸리면 흐리게) 스피너로 바꾸지 않아 표 높이가 접혔다 펴지지 않는다.
    - **저장할 수 없는 입력:** 저장을 눌렀는데 입력 검사에 걸리면 폼(창이면 창)이 좌우로 짧게 흔들리고 문제 칸이 빨간 테두리(`--error` = rose-600, 오류 글자색 계열 — 테마색 아님)가 된다. 고치기 시작하면 테두리가 사라진다. 브라우저 입력 검사(`required`·`min`·`max` 등)를 쓰는 모든 폼은 전역 `invalid` 이벤트로 자동 적용되고(예: PayPal 사용 중 `예약 가능 기간` 30일), 직접 검사하는 창은 같은 함수(`rejectSave`)를 부른다 — 사전 계정 등록·권한 변경 창(이메일·이름·지점·사유), 커스텀 슬롯 창(날짜 범위·시간대·정원). 입력하는 동안 검사하는 칸(`aria-invalid`, 예: 수동 예약의 이름·이메일·전화)도 같은 빨간 테두리를 쓴다. 저장 버튼이 아예 비활성인 폼(수동 예약 등록 등)은 그대로 둔다.
  - **애플 디자인 · Liquid Glass (2026.12.23, 사장님 요청 — 데스크톱은 macOS 26(Tahoe), 휴대폰은 iOS 26처럼, 값은 임의로 정하지 않고 Apple 공식 문서·API 기본값 기준):** 새 의존성 없이 `index.css` 맨 위 토큰 한 곳(그룹마다 출처 주석, 근사치는 `≈` 표시)과 공용 클래스로 구현한다.
    - **창 구조(데스크톱):** 왼쪽 메뉴는 창 가장자리에서 10px 떨어져 떠 있는 둥근(22px) 유리 사이드바, 상단 바는 사이드바 오른쪽에서 시작하는 투명 툴바(높이 60px)로 바탕 없이 스크롤 가장자리 효과(아래로 갈수록 흐림·옅어짐)만 있다. 알림·My 버튼은 하나의 유리 캡슐에 모았다(`.glass-group` — 재질을 `::before` 에 그려 안의 고정 팝업 위치가 바뀌지 않음). 각 화면 제목은 본문 맨 위 제목(`main h1` 전역 규칙, macOS Title 2 17pt Bold, 예약 목록에도 `예약 목록` 제목 추가). 본문 카드는 테두리 없이 옅은 그림자의 흰 그룹 상자, 표 머리글은 작은 보조 글자, 행은 누르면 회색으로 잠깐 짙어진다.
    - **켜기/끄기 설정 = 알약 스위치 (v1.11.0):** 상태를 켜고 끄는 설정은 체크박스·`켜기`/`끄기` 버튼 대신 iOS 스위치(`<input type="checkbox" role="switch" class="switch">`, 38×22px, 켜짐 iOS systemBlue `#007AFF` = `--switch-on` — 사장님 요청으로 초록 아님)를 쓴다: 메일 템플릿 `활성`, 지점 `신규 오픈 배지`, 공휴일 `활성`, 예약 사이트 `전 지점 지도`, My `푸시 알림`. 목록 필터(`취소 표시`·`안 읽음`·`비활성 포함`·`지난 건 포함`), 여러 개 고르기(지점·일괄 적용), 확인 체크(지각 유예·정원 초과 허용), 요일별 `휴무` 칸은 체크박스로 둔다. 결제사는 한 곳만 켜는 선택이라 `이 결제사로 바꾸기` 버튼 유지.
    - **휴대폰:** 상단 바는 둥근 유리 메뉴 버튼 + 로고 + 유리 캡슐(알림·My), 제목은 iOS Title 3(20pt Bold, Large Title 34pt 는 너무 커서 쓰지 않음), `시스템 설정 · `·`통계 · ` 접두어는 한 줄에 들어가도록 휴대폰에서만 숨긴다(글자는 DOM 에 남음). 아래 탭 바는 화면 아래에서 떠 있는 유리 캡슐, 현재 탭은 옅은 렌즈 알약 + 샌드 글자(와인 아님). 창(`ModalFrame`·상세 창·수동 예약 등록 등)은 위 모서리 38px·그래버(36×5pt) 바텀 시트로 아래에서 스프링으로 올라온다. 큰 제목이 스크롤하면 작아지는 동작과 시트 끌어내려 닫기는 넣지 않았다(닫기 버튼·배경 탭·`Esc`).
    - **유리(기능 층만, HIG Liquid Glass "두 층"):** 사이드바·탭 바·툴바 캡슐·메뉴/팝오버·확인 창·토스트. 카드·표 같은 본문 층과 시트 본체는 유리를 쓰지 않는다(시트 본체에 `backdrop-filter` 를 주면 안의 셀렉트 목록 위치 기준이 시트로 바뀌어 화면 밖으로 나간다). 빛: 위·왼쪽에서 오는 빛이 가장자리에 맺히는 1px 반사 테두리(왼쪽 위 밝게, 오른쪽 아래 약하게) + 떠 있는 넓은 그림자. 렌즈(굴절): `index.html` 의 SVG 변위 필터를 `backdrop-filter: url(#liquid-glass)` 로 얹는데 이 기능은 Chromium(크롬·엣지·삼성 인터넷)만 그린다 — `main.tsx` 가 크롬 계열에만 `html.lg-refract` 를 붙이고, 사파리(맥·아이폰)는 흐림 유리만 보인다.
    - **컨트롤·반응:** 버튼은 캡슐(와인 주 버튼은 와인 채움, 보조는 회색 채움·테두리 없음 — 전역 CSS), 누르는 순간 0.97배 + 살짝 어둡게, 놓으면 interactive spring 으로 돌아온다(마우스 오버로 커지는 효과는 없앰 — macOS 에 없는 동작). 폭 전체 행·메뉴 항목은 줄지 않고 회색으로 짙어진다. 키보드 포커스는 샌드 색 후광(macOS 포커스 링). 체크박스는 둥근 사각형에 샌드 채움 + 흰 체크(스프링으로 나타남). 빠른 필터·중복 그룹/목록 보기는 세그먼트 컨트롤(회색 트랙 + 흰 볼록 선택). 확인 창(`confirmDialog`)은 iOS 알림: 가운데 정렬 제목(17pt)·본문(13pt), 나란한 캡슐 두 개 — `취소` 회색 채움 굵게, 기본 동작 와인 채움, 위험 동작은 회색 채움에 빨간 글씨. 메뉴 항목은 메뉴 안쪽으로 들어간 둥근 강조 알약. 토스트는 iOS 배너처럼 위에서 내려오는 유리 캡슐(휴대폰 가운데, 데스크톱 오른쪽 위).
    - **접근성:** `투명도 줄이기`·`backdrop-filter` 미지원은 불투명 `#f6f6f8`(렌즈 포함 해제), `대비 증가` 는 선·유리 불투명도를 올린다. 모션은 위 `모션` 결정대로 기기 설정과 상관없이 같다. 44pt 터치 타깃·안전 영역은 그대로.
    - **Apple 디자인 토큰 근거:**

      | 토큰 그룹 | 값 | 출처 |
      | --- | --- | --- |
      | 글꼴 | `-apple-system`/SF Pro, 한글 Apple SD Gothic Neo, 숫자는 SF 고정폭 숫자(`tabular-nums` — 예약번호·날짜도 SF), 코드 칸만 SF Mono | HIG Typography |
      | 큰 제목 | iOS 34/41pt Bold +0.40pt, macOS 26/32pt Bold +0.22pt; 시트 제목 iOS 17/22pt Semibold −0.43pt, macOS 15/20pt −0.23pt; 탭 라벨 10pt | HIG Typography 텍스트 스타일·트래킹 표 |
      | 회색·글자·구분선·채움 | System Gray~Gray 6(`#8e8e93`…`#f2f2f7`), label `#000`, secondaryLabel `rgb(60 60 67/.6)`, separator `rgb(60 60 67/.29)`, systemFill~quaternary(`120/120/128 .2` … `116/116/128 .08`), systemGroupedBackground `#f2f2f7` | HIG Color 표 + UIKit `UIColor` 라이트 값 |
      | 강조색 | 선택 = 샌드(브랜드 강조색), 액션 = 와인 | HIG Color "단색 위주 앱은 브랜드색을 강조색으로", 사장님 색 역할 규칙 |
      | 유리 재질 | 흐림 24px, 채도 180%, 흰 채움 툴바·탭 바 60% / 사이드바 68% / 메뉴·알림 78% | HIG Liquid Glass 웹 변환 범위(regular 20–40px·60–80%), "사이드바가 더 불투명", 채도는 apple.com 내비 `saturate(180%)` — 정확한 수치는 Apple 미공개라 범위 안 근사 |
      | 빛(반사 테두리·그림자) | 빛 방향 위·왼쪽, 가장자리 흰 0.85/0.5, 그림자 `0 8px 32px −6px /.16` | WWDC25 "Meet Liquid Glass"(빛 반사·그림자 설명, 수치 없음) — 근사 |
      | 렌즈 | SVG 변위(scale 36) | WWDC25 "빛을 굴절" 설명 — 근사, 크롬 계열만 |
      | 모서리 | 버튼 캡슐, 그룹 상자 16pt, 목록 섹션 26pt, 시트 26pt(휴대폰 38pt), 확인 창 28pt, 메뉴 14pt, 겹친 요소는 안쪽 = 바깥 − 여백 | HIG Layout 동심원 모서리; pt 값은 iOS 26 / macOS 26 Apple Design Resources 에서 잰 근사 |
      | 모션 | 누름 SwiftUI `.interactiveSpring()`(response 0.15, damping 0.86 → 192ms), 메뉴·세그먼트·토스트 `.snappy`(0.5s, bounce 0.15 → 642ms), 확인 창·화면 전환 `.smooth`(0.5s, bounce 0 → 674ms), 시트·드로어 WWDC18 Designing Fluid Interfaces 시트 스프링(response 0.3, damping 0.8 → 384ms). 스프링 식을 샘플링한 CSS `linear()`(`--spring-*`) | SwiftUI/WWDC 기본값 — 닫힘(150·220ms ease-in)과 확인 창 1.08배 확대 등장, 누름 0.97배는 근사 |
      | 딤 | 검정 20% + 4px 흐림 | UIKit 딤 뷰 기본 근사(흐림은 깊이 표현용 추가) |
      | 레이아웃 | 터치 44pt, 탭 바·바텀 시트 안전 영역, 사이드바 여백 10px | HIG Layout·Accessibility(44pt); 사이드바 여백은 macOS 26 근사 |
  - **색 역할 규칙 (v1.2.0, 2026.12.18 사장님 결정):** **샌드 = 선택 상태 전용, 와인 = 핵심 액션 전용, 배지는 둘 다 쓰지 않음.** 프라이머리 컬러(와인 `#8B2635`)는 화면당 핵심 액션 버튼에만 쓴다(예: 결제 연동 관리의 `켜기` — 그 화면에서 할 수 있는 유일한 액션이라 와인 유지(2026.12.18 사장님 확인), 예약 목록 `수동 예약 추가`, 창·폼의 주 확인/저장 버튼, 목록 위 `지점 추가`·`사전 계정 등록`). 선택·토글된 상태는 모두 샌드(`--select-bg` `#ECDFCC` / `--select-fg` `#6E4B2A`, 대비 5.9:1) — 메뉴, 예약 목록 빠른 필터(`오늘`·`7일`·`신규 예약`·`오늘 방문`·`내일 방문`)·`미열람만` 칩, 캘린더 월/주/일 전환, 통계 기간 프리셋, 사용자 관리 상태 필터, 셀렉트 선택 항목, 슬롯 `전체` 토글, 메일 템플릿 `새 템플릿` 선택. 보조 버튼은 회색 채움 캡슐(테두리 없음, 2026.12.23 — 이전 흰 바탕·회색 테두리), 삭제·거절 같은 위험 동작은 빨강(rose) 그대로. 배지·칩·라벨(역할, `신규오픈`, 메일 변수 칩, 오늘 날짜 표시 등)은 샌드·와인 모두 쓰지 않고 중립색(stone·slate)을 쓴다. 예외로 `신규오픈` 배지는 파랑(blue-50 바탕 · blue-800 글자 · blue-200 테두리, 대비 8.0:1 — 2026.12.18 사장님 결정, 슬레이트 `슈퍼관리자`·주황 `프로모션` 과 구분). 체크박스·라디오 색(`accent`)과 텍스트 링크는 샌드 글자색(`--select-fg`)·회색, 입력 포커스는 샌드 후광(macOS 포커스 링, 2026.12.23 — 이전 `stone-500` 테두리). 아이콘 장식(머리글 아이콘·스피너·상태 화면 큰 숫자)도 회색. 알림 개수 배지는 rose-600.
  - **브랜드 로고·홈 이동 (2026.12.14):** 브랜드 영역의 로고는 앱 로고 이미지(`/brand/wangbijib-logo.png`, `gnb-home-logo`)이고, 로고와 앱 이름 `왕비집 RMS`(`gnb-home-title`)는 모두 홈(`/` → 예약 목록)으로 가는 링크다.
  - **앱 버전 표기 (2026.12.13):** 브랜드의 `관리자 콘솔` 옆에 콘솔 버전을 `v0.2.0` 형식(작은 회색 고정폭 글씨, `app-version`)으로 표시한다. 값은 콘솔 `package.json` 의 `version`(빌드 시 포함)이며, 버전 뒤에 ⓘ 아이콘(`app-version-info`)을 둔다. 버전이나 아이콘에 마우스를 올리면(키보드 포커스 포함) 자체 툴팁(`app-version-tip`, 브라우저 기본 `title` 아님)으로 `UI v0.2.0` / `API v0.2.0` 을 두 줄로 보여 주고, 아이콘을 클릭하면 다른 곳을 클릭할 때까지 계속 보인다 — api 버전은 `GET /health` 의 `version`(API `package.json`)이고 받지 못하면 `확인 불가`. 사이드바를 접으면 브랜드 글자와 함께 숨는다. 버전 규칙은 `AGENTS.md` "앱 버전".
  - **시스템 설정 하위 메뉴 (v1.2.0, 2단계 메뉴, 메뉴 이름 `설정` → `시스템 설정`):** 설정 화면 안의 탭 줄을 없애고 GNB `시스템 설정` 아래에 하위 항목(`슬롯 관리`·`지점 · 영업시간 관리`·`메일 템플릿 관리`·`서명 관리`·`공휴일 관리`·`텔레그램 채널 관리`·`결제 연동 관리`·`사용자 관리`·`마이그레이션`)을 둔다. 항목마다 주소가 따로 있다(`/settings/<탭>`, 3.2절). 하위 항목은 역할별로 예전 탭과 똑같이 보인다(`telegram`·`payments`·`users` 는 `ADMIN`, `migration` 은 슈퍼 관리자, 4.4절). `시스템 설정` 행(하위 메뉴가 있는 1단계 행, 2026.12.18 사장님 결정)은 링크가 아닌 버튼(`aria-expanded`·`aria-controls`, 오른쪽 `ChevronDown`)이며 아이콘·글자·화살표 어디를 눌러도 하위 메뉴를 접고 펴기만 한다 — 어느 화면에서 눌러도 주소는 바뀌지 않고, 페이지 이동은 하위 항목을 눌렀을 때만 한다. 모바일 드로어에서는 1단계 행을 눌러도 드로어가 열린 채로 있고 하위 항목을 누르면 이동하며 닫힌다. 접힌 데스크톱 레일에서 1단계 아이콘을 누르면 호버와 같이 레일이 바로 240px 로 펼쳐지며 그 하위 메뉴가 열린다(이동 없음). 해당 화면에 들어오면 하위 메뉴를 자동으로 편다. 선택 표시: 샌드 채움은 화면에 보이는 선택 항목 하나에만 — 하위 메뉴가 보이면 현재 하위 항목만 샌드이고 1단계 행은 굵은 진한 글씨(`font-bold`·`stone-900`)로 현재 구역임을 알린다. 하위 메뉴를 접었거나 레일이 접혀 하위 항목이 안 보이면 1단계 행이 샌드로 선택 표시된다. 화면 머리글은 `시스템 설정 · <탭 이름>`. *(v1.2.0 검수 수정: 모바일 드로어에서 탭이 안 되던 문제 — 데스크톱 전용 접힘 상태(`console-gnb-collapsed`)가 드로어에도 적용돼 토글을 막고 있었다.)*
  - **메뉴 드로어 (`md` 미만, v1.2.0 — 이전 가로 스크롤 메뉴 행 대체, Cloudflare 대시보드 참고):** 상단 바 구조는 데스크톱과 같고 맨 왼쪽 위에 메뉴(햄버거, `Menu`) 버튼이 있다. 메뉴 버튼(`aria-label="메뉴 열기"`, `aria-expanded`, `aria-controls="gnb-drawer"`)을 누르면 왼쪽 메뉴가 드로어(화면 폭 80%, 최대 320px, 왼쪽에서 밀려 나옴)로 페이지 위에 열리고 뒤는 어둡게 가린다. 드로어 맨 위에 로고와 오른쪽 위 닫기(`X`, `메뉴 닫기`) 버튼, 그 아래 데스크톱과 같은 메뉴(`시스템 설정` 하위 메뉴 포함 — 사용자 정보·로그아웃은 My 메뉴로)가 있다. 닫기 버튼·뒤 어두운 영역 탭·`Esc`·메뉴 항목 선택(링크)으로 닫힌다(`시스템 설정` 행은 하위 메뉴를 펼치므로 드로어가 열린 채 남는다). 열려 있는 동안 포커스는 드로어 안에 갇히고(`role="dialog"`·`aria-modal`, 첫 포커스는 닫기 버튼) 뒤 페이지는 스크롤되지 않으며, 닫으면 메뉴 버튼으로 포커스가 돌아온다(`useDialogLayer`). 화면을 `md` 이상으로 넓히면 닫힌다.
  - **역할 라벨:** `ADMIN` `관리자`(기존 `최고관리자`), 슈퍼 관리자 `슈퍼관리자`, `MANAGER` `지점관리자`, `VIEWER` `열람전용`(`src/features/auth/roles.ts`).
  - **유틸리티 (알림·연결 상태):**
    1. **실시간 연결 상태(SSE), 수동 새로고침 없음:** 화면은 푸시로만 갱신하므로 헤더·예약 목록의 수동 새로고침 버튼은 두지 않는다(2026.12.06 사용자 결정 — 활동 로그 화면의 `새로고침` 아이콘 버튼만 예외). `useAdminEvents()` SSE 훅(`GET /api/v1/admin/events`) 연결 상태는 연결됨일 때 아무것도 표시하지 않고, 문제가 있을 때만 헤더 우측에 상태 점(`role="status"`, 툴팁 안내)을 띄운다(연결 중·재연결 중 주황 / 연결 제한 빨강 — 스트림이 HTTP 오류(`401`, 세션당 5개 초과 `429 RATE_LIMITED`)로 닫힌 상태. 세션을 재확인(`401`이면 `/login`)하고 60초 뒤 재연결을 시도한다). 끊겼다가 다시 연결되면(다른 탭이 연결을 넘겨받은 경우 포함, 처음 연결은 제외) 끊긴 동안의 이벤트는 다시 오지 않으므로 `['admin']` 쿼리 전체를 한 번 다시 불러온다(v0.15.0, 서버 재시작·배포 뒤 화면이 낡은 채 남지 않게), 서버 이벤트 수신 시 **1초 이내** 관련 TanStack Query 키를 자동 리페치하고 변경된 예약 행·카드·캘린더 칩을 하이라이트한다(5.3절 5항). `refetchOnWindowFocus: true`를 보조 안전망으로 병행한다(주기 폴링 없음). 헤더 아이콘은 예약 알림 피드 = 종(`Bell`, 초록 배지), 시스템 알림(v0.21.0 전 `이슈 알림`) = 경고 삼각형(`TriangleAlert`, 브랜드색 배지)이다.
    2. **예약 알림 피드 (`ActivityFeed`, `GET /admin/notifications/activity`):** 시스템 알림(`TriangleAlert`)과 별도의 헤더 아이콘(종 `Bell`).
       - 할당 지점(`ADMIN`은 전 지점)의 예약 생성·변경·취소 이벤트(고객 변경, 결제 관련 취소 포함)를 최신순으로 표시한다. 서버는 `activity_logs`의 `RESERVATION_CREATE` / `RESERVATION_UPDATE` / `RESERVATION_STATUS_CHANGE` / `RESERVATION_CANCEL` / `RESERVATION_TRANSFER` 액션을 지점 범위로 조회하며, API는 `?limit=&before=` 커서를 지원하지만 콘솔은 최근 20건(`limit=20`, 패널 머리글 `최근 20건`)만 불러오며 더 보기는 쓰지 않는다(더 보기 — 구현 예정). 지점 이동은 지점 텔레그램 채널처럼 원래 예약 `취소`·새 예약 `신규` 2건으로 보인다(api 1.6.3, 오너 결정 2026.12.19 — 웹 푸시도 같음, 역할 구분 없음).
       - 각 항목: 변경 유형 배지(`changeType` — `CREATED` → `신규` 초록 / `UPDATED` → `변경` 주황 / `CANCELLED` → `취소` 빨강), 예약번호·고객명·지점·방문일시 요약, 수행 주체(`actorType` — `GUEST` 고객 / `ADMIN` 관리자 / `SYSTEM` 시스템 / `WEBHOOK` 결제), 발생 시각. 클릭 시 예약 상세 드로어(`/reservations/:id`)로 이동한다(예약 목록 화면에서 열면 현재 목록 필터 쿼리를 유지해 드로어 뒤 목록과 닫은 뒤 목록이 그대로다, v0.22.2).
       - *(현재 구현: 발생 시각은 KST로 변환해 오늘(KST) 항목은 `HH:mm`, 그 외는 `MM/DD HH:mm`으로 표시한다(`formatKstFeedTime`, UTC 원문 `slice` 금지). 요약은 13px(`sm+` 14px), 주체·지점·시각 메타 줄은 12px.)*
       - **지우기·전체 비우기 (v0.15.0, API 0.13.0):** `예약 알림`·`시스템 알림`(v0.21.0 전 `이슈 알림`) 두 팝오버 모두 항목 오른쪽 위 `✕`(`aria-label` `<요약> 알림 지우기`, 회색 — 테마색 미사용)로 1건을 지우고(`DELETE /admin/notifications/activity/:id`·`DELETE /admin/notifications/items/:id`, 시스템 알림 항목은 `id` 그대로 `bounce:…`·`tg:…`·`deposit:…`·`user:…`), 머리글 오른쪽 `전체 비우기` 텍스트 버튼은 확인 `Dialog`(`시스템 알림을/예약 알림을 모두 비우시겠습니까? 내 화면에서만 지워지며, 이후 새 알림은 다시 표시됩니다.`, `[취소]`·`[비우기]`) 후 `POST .../items/clear`·`POST .../activity/clear` 를 부른다. 로그인한 직원 본인 화면에서만 지워지고 원본 데이터·다른 직원 화면은 그대로이며, 배지 수도 함께 줄고 이후 새 알림은 다시 보인다. 가입 승인 대기 알림을 지워도 사용자 관리의 승인 대기 목록에는 그대로 남는다. 실패하면 머리글 아래 `알림을 지우지 못했습니다. 다시 시도하세요.`(`role="alert"`). 지우는 모션(v1.6.0): `✕` 를 누르면 그 항목이 왼쪽으로 밀려나며 사라지고 빈자리가 부드럽게 닫힌 뒤 API 를 부른다. 아래 항목은 한 번에 제자리까지 올라온다 — 빈자리는 높이 0 까지 접히고(항목 간격은 접히는 칸 안의 `margin` 이라 함께 접힘), API 응답 뒤 항목이 목록에서 빠질 때 더 움직이지 않는다(v1.6.5, 이전에는 6px 남았다가 응답 뒤 한 번 더 붙음). `[비우기]` 를 누르면 확인 창이 닫히고(팝오버는 열린 채 — 확인 창 안 클릭은 바깥 클릭으로 치지 않는다) 항목들이 위에서부터 50ms 간격으로 차례로(도미노) 밀려나며 사라진 뒤 API 를 부르고 빈 안내가 나타난다. 실패하면 항목이 제자리로 돌아온다.
       - **🔔 `예약 알림` 전체 읽음 (v1.2.0, 2026.12.18):** `예약 알림` 팝오버 머리글의 `전체 비우기` 옆에 같은 회색 글자 버튼 `전체 읽음`(`activity-read-all-btn`, 보조 동작 — 테마색 아님)을 둔다. 안 읽은 예약 알림(`unreadCount`)이 0이면 비활성. 누르면 확인 창(`예약 목록의 안 읽음 표시도 함께 사라집니다` 안내) 후 예약 목록 `[전체 읽음]` 과 같은 `POST /admin/reservations/read-all` 을 `branchIds` 없이(내 권한 범위 전체) 보낸다. 성공하면 예약 알림(`GET /admin/notifications/activity`)·예약 목록·상세를 다시 불러와 배지·점·목록 안 읽음 표시가 함께 사라진다. `시스템 알림` 의 `전체 비우기`(숨기기)와는 다른 동작이다.
       - **탭 제목 알림 수 (v0.15.0):** 브라우저 탭 제목 앞에 두 헤더 배지 수의 합(`예약 알림` 안 읽음 `unreadCount` + `시스템 알림` `totalBadgeCount`)을 `(N) ` 으로 붙인다(예: `(3) Wangbijib RMS — 관리자 콘솔`, 개발 환경은 `(3) [DEV] Wangbijib RMS — 관리자 콘솔`). `예약 알림` 이 20건을 넘으면 20으로 더하고 `+` 를 붙인다(예: `(20+) …`, 시스템 알림 3건이면 `(23+) …`, v0.20.0). 0이면 붙이지 않고, 쿼리·SSE 갱신과 지우기·전체 비우기에 맞춰 바로 바뀌며, 로그아웃(콘솔 화면 해제) 시 원래 제목으로 돌린다.
       - **앱 아이콘 배지 (v1.4.0):** 홈 화면에 추가한 앱(설치된 PWA)에서는 같은 합계를 앱 아이콘 배지 숫자로도 맞춘다(`navigator.setAppBadge`, 0이면 `clearAppBadge`, 로그아웃 시 지움). 숫자만 표시되므로 `20+` 는 20으로 더한 값. 앱이 닫혀 있을 때는 푸시가 올 때 서비스 워커가 바꾼다(아래 웹 푸시).
       - **읽음·안 읽음 = 예약 읽음 (v0.20.0, API 0.18.0):** 항목의 읽음 여부는 API 가 내려 주는 `isRead`(본인이 그 이벤트 이후 해당 예약을 열었는지 — `reservation_reads.read_at` 기준, 이미 읽은 예약도 새 변경이 생기면 그 항목은 다시 안 읽음, 본인이 한 변경은 읽음)를 따른다. 안 읽은 항목은 요약 왼쪽에 초록 점(`aria-label` `읽지 않음`, 배지와 같은 `emerald-600` — 테마색 미사용), 읽은 항목은 흐리게(`opacity-60`) 그대로 목록에 남는다. 초록 배지는 `unreadCount`(숨김·비우기·지점 범위 적용, 받은 20건 안이 아니라 전체 기준, API 가 21에서 멈춤)이며 20 초과면 `20+`. 패널을 여는 것만으로는 배지를 비우지 않는다(이전 `POST .../activity/seen` 방식 삭제). 예약 상세 드로어가 읽음 호출(`POST /admin/reservations/:id/read`)을 보내면 — 열 때마다, 열어 둔 동안 예약 `version` 이 바뀔 때마다(이미 읽은 예약 포함) — 또는 목록 `전체 읽음` 이 성공하면 피드 쿼리를 다시 불러와 배지·점·탭 제목이 바로 바뀐다. 개별 읽음은 진행 중인 피드·목록 조회를 먼저 취소하고 다시 불러온다 — 텔레그램 링크로 새로 열면 첫 조회가 읽음보다 먼저 나가 응답 전일 수 있고, 무효화만으로는 그 조회에 합쳐져 읽기 전 숫자가 남는다(v0.22.1). SSE `RESERVATION_CHANGED` 수신 시에도 리페치하고, 같은 계정의 다른 탭은 창 포커스 리페치로 맞춘다(읽음은 본인 전용이라 SSE 이벤트가 없음).
    3. **시스템 알림(`TriangleAlert`, v0.21.0 전 `이슈 알림`) 드롭다운 (`GET /admin/notifications/counts` + 지연 로딩 `GET /admin/notifications/items`):**
       - 헤더 배지 숫자는 경량 엔드포인트 `GET /admin/notifications/counts`로 유지하며 SSE 이벤트 수신 시 실시간 갱신된다.
       - 사용자가 시스템 알림 아이콘(`TriangleAlert`)을 클릭할 때만 `GET /admin/notifications/items`를 지연 호출(Lazy Fetch)하여 권한 범위(할당 지점 및 역할) 내 4종 미결 항목 요약 리스트를 표시한다(버튼 `aria-label`·패널 머리글 `시스템 알림`, 빈 목록 `확인할 시스템 알림이 없습니다.`)(방문 임박은 수동 카톡 안내 시절의 누락 방지용이라 텔레그램 자동 알림 도입 후 제거). 각 항목은 왼쪽 종류 배지(`반송` 장미·`텔레그램` 호박·`미결제` 주황(orange)·`승인 대기` 보라, 테마색 미사용) + 첫 줄 이름(고객·가입자) + 둘째 줄 세부(이메일·예약번호·지점)로, 각 줄은 줄바꿈 없이 말줄임(전체 문구는 툴팁)한다. 헤더에는 총 건수만 표시하고, `승인 대기` 는 설정 → 사용자(대기) 탭으로, 나머지는 예약 상세 드로어(`/reservations/:id`)로 이동한다(예약 목록 화면에서 열면 현재 목록 필터 쿼리 유지, v0.22.2). `미결제`(v0.21.0, API 0.19.0)는 `DEPOSIT_PENDING`·`AUTH_FAILED` 방문 예정 확정 예약으로 첫 줄 고객명, 둘째 줄 `예약번호 · 기한 MM/DD HH:mm · 미결제 시 자동 취소`(고객이 아직 결제 가능, 기한까지 미결제면 서버 5분 주기 작업이 자동 취소 — 기한은 직원이 만든 결제 대기 예약이면 생성(수정) + 1시간(이메일이 없어도 같음), 이관 결제 대기·가승인 실패는 방문 2일 전 00:00 KST — 화면에는 전날 `23:59` 로 표시) 또는 `예약번호 · 직원 연락 필요`(자동 취소 대상 아님) · 지점이며, 결제·취소·방문일 경과 시 저절로 빠진다. `승인 대기` 는 승인 권한이 있는 `ADMIN` 에게만 온다. *(결제 대기 임시 점유(`PENDING_PAYMENT`)·결제 미완료(`EXPIRED`) 예약은 시스템 알림 배지·드롭다운을 포함한 직원 화면 어디에도 노출하지 않는다 — 아래 예약 목록 상태 필터 참고.)*
       ```ts
       interface NotificationCountsResponse {
         totalBadgeCount: number;
         counts: {
           bouncedEmails: number;           // 이메일 반송(BOUNCED) 미조치 건수
           failedTelegram: number;          // 텔레그램 발송 실패(FAILED/PARTIAL_FAILED) 건수 (전 역할 노출, VIEWER는 조회만)
           unpaidDeposits: number;          // 예약금 미결제(DEPOSIT_PENDING/AUTH_FAILED) 방문 예정 확정 예약 건수 (전 역할)
           pendingApprovalUsers: number;    // ADMIN 전용(승인 권한과 동일) — PENDING 간편가입 신청 건수 (비 ADMIN은 0)
         };
       }

       interface NotificationItemsResponse {
         items: Array<{
           id: string;
           category: 'bouncedEmails' | 'failedTelegram' | 'unpaidDeposits' | 'pendingApprovalUsers';
           reservationId: string | null;    // 카테고리에 따라 null/생략 가능 (pendingApprovalUsers 등)
           reservationCode: string | null;
           branchId: string | null;
           branchNameKo: string | null;
           summary: string;
           occurredAt: string;
         }>;
       }
       ```
       - 항목 클릭 시 `승인 대기` 는 `/settings/users?status=PENDING`, 그 외는 해당 예약 상세 드로어(`/reservations/:id`)로 이동한다(예약 ID가 없으면 필터 없는 `/reservations`).
    - **헤더 팝오버 배치 (현재 구현, 시스템 알림·예약 알림 피드 공통):** 좁은 화면에서는 우측 버튼 묶음이 메뉴 아래 줄로 내려가 왼쪽에 놓이므로, 버튼 기준 `absolute right-0`(폭 320px) 배치는 화면 왼쪽 밖으로 잘리고, sticky 헤더 안 패널은 스크롤로 닿을 수 없어 짧은 가로 화면에서 아래가 잘렸다. 지금은 열 때 버튼 위치를 재서 `position: fixed`로 둔다 — 640px(`sm`) 미만은 좌우 8px 꽉 찬 패널, 그 이상은 버튼 오른쪽 끝에 맞춘 320px 패널(화면 안으로 보정, 데스크톱 모양 동일). 최대 높이는 `calc(100dvh - 패널 top - 8px)`이고 목록만 내부 스크롤(`sm+`는 기존 `max-h-72` 유지). 640px 미만에서 열려 있는 동안 뒤 페이지 스크롤을 잠근다. ESC·바깥 탭으로 닫히고, 화면 회전·크기 변경 시 닫힌다.
  - **텔레그램 채널 미설정 배너 (`ADMIN` 전용):** `ADMIN` 로그인 시 `GET /admin/telegram-channels`를 조회해 `HQ.chatId === null`이면 헤더 아래에 `"텔레그램 채널 미설정 — 통합 예약알림 채널이 비어 있어 통합 예약알림 텔레그램이 발송되지 않습니다"` 경고 배너와 `[설정으로 이동]`(`/settings/telegram`) 버튼을 표시한다. `MANAGER`/`VIEWER`에게는 렌더링하지 않는다.
    4. **사용자 정보:** 상단 바 My 메뉴의 `내 정보`(이름·이메일·`역할 라벨 · N개 지점`)와 `로그아웃`(v1.2.0, 전에는 사이드바 하단). 이메일·로그인 방식·접근 지점은 **계정 설정** (`/account`)에서 본다. 로그아웃 아이콘은 전원 모양(`Power`)이다 — 화살표 모양을 쓰지 않는다(2026.12.14).
    5. **공통 스피너 (`Spinner`, 2026.12.14):** 시간이 걸리는 불러오기는 모두 같은 회전 아이콘 + 문구(`role="status"`)로 표시한다 — 앱 초기 진입(세션 확인), 로그인 인증 확인, 예약 목록·중복 의심·예약 상세, 캘린더, 통계(집계), 활동 로그, 시스템 알림, 슬롯 설정, 메일 편집기.
  - **모바일 (`< md`):** 위 상단 바 + 왼쪽 메뉴 드로어(v1.2.0) + 아래 유리 탭 바(위 `애플 디자인`). 매장 직원이 텔레그램 알림 수신 후 스마트폰·태블릿에서 바로 조작할 수 있도록 최소 `44px` 터치 타깃과 반응형 간격을 적용한다.

### 3.2 라우팅 테이블 (React Router v7)

| 경로 | 화면 컴포넌트 | 접근 권한 | 비고 |
|---|---|---|---|
| `/login` | `LoginPage` | 비로그인 | Google / Kakao 간편가입·로그인 (로그인 상태여도 자동 리다이렉트 없이 로그인 화면을 그대로 표시). 비로그인으로 보호 경로(예: 텔레그램 딥링크 `/reservations/:id`)에 진입하면 경로를 `sessionStorage`에 저장했다가 OAuth 콜백 성공 후 그 경로로 복귀(같은 출처 상대 경로만 허용, 기본 `/reservations`) |
| `/auth/:provider/callback` | `OAuthCallbackPage` | 비로그인 | OAuth 콜백 — `code`·`state` 를 백엔드로 보내 로그인 처리 후 저장된 경로로 복귀, 실패 시 오류 문구 + `[로그인 화면으로 돌아가기]`. 성공·`/pending`·`/denied`·로그인 화면 복귀는 SPA 이동이 아니라 전체 페이지 이동(`location.replace`)으로 나간다(v1.2.0): Google 이 돌려주는 콜백 주소의 쿼리(`iss=https://accounts.google.com`, `scope=…https://www.googleapis.com/…`)가 Google 페이지용 브라우저 확장(예: `Dark Theme for Google`)의 URL 규칙에 걸려 확장 스타일이 콜백 문서에 들어가고, SPA 이동이면 새로고침 전까지 모든 화면에 남기 때문(새 문서는 일회용 `code` 도 주소에서 지움) |
| `/pending` | `AuthStatusPage` (`mode="pending"`) | 가입 대기 | 간편가입 신청 완료 및 관리자 승인 대기 안내 |
| `/denied` | `AuthStatusPage` (`mode="denied"`) | 거절/비활성 | 가입 거절(`REJECTED`) 또는 비활성(`DISABLED`) 계정 안내 (상태별 문구 분기, 거절 사유 비노출) |
| `/` | Redirect | 로그인 필수 | `/reservations`로 리다이렉트 |
| `/reservations` | `ReservationsPage` | `VIEWER+` | **URL Search Params 단일 원천** (`GET /admin/reservations` 쿼리명 그대로: `?branchIds=&dateType=&dateFrom=&dateTo=&status=&depositStatus=&emailBounceStatus=&search=&unreadOnly=&duplicatesOnly=&transferRequested=&sortBy=&sortOrder=&page=&pageSize=` + 화면 전용 `dupView=`·`includePast=`) |
| `/reservations/:id` | `ReservationsPage` + `ReservationDrawer` (`ReservationRouteDrawer` 가 라우트에 연결) | `VIEWER+` | 예약 상세 드로어 딥링크 지원 (텔레그램·알림·캘린더·로그에서 직접 진입). api 텔레그램 링크 형식은 `{CONSOLE_ORIGIN}/reservations/<예약 UUID>`. 목록·시스템 알림·예약 알림 피드에서 열면 이 경로로 push하고 닫으면 `/reservations`로 돌아간다(목록 필터 상태 유지). 캘린더 칩에서 열면 캘린더를 배경으로 유지하고 닫으면 캘린더로 돌아간다. 상세 조회가 `4xx`(없음·권한 없음·잘못된 ID)면 토스트 후 `/reservations`로 이동 |
| `/calendar` | `CalendarPage` | `VIEWER+` | 일/주/월 캘린더 및 슬롯 잔여 현황 (`GET /admin/calendar`) |
| `/stats/reservations` | `AnalyticsTabs` → `AnalyticsPage` | `MANAGER+` | 통계 `예약현황 통계`(v1.2.0 전 `예약금` 탭, `/analytics/deposits`) — 유효 예약·노쇼율·취소율·국가별 예약 분포 통계 대시보드 ( **코드 스플리팅** ). `/stats` 와 그 밖의 하위 경로는 쿼리를 유지한 채 이 경로로 넘긴다 |
| `/settlements` | `SettlementsPage` | `MANAGER+` | `정산` — 지점별 레거시·신규 예약금 정산(4.6.1절, **코드 스플리팅** ). `VIEWER` 는 예약 목록으로 보낸다 |
| `/stats/overseas-cards` | Redirect | `MANAGER+` | 통계 `해외 카드 결제` — 2026.12.26 삭제, 추후 네이티브 기능으로 재추가 예정. 옛 즐겨찾기를 위해 `/stats/reservations` 로 넘긴다(`/stats/*` 공통 규칙) |
| `/analytics/*` | `LegacyAnalyticsRedirect` | `VIEWER+` | v1.2.0 전 주소 — 모두 `/stats/reservations` 로 쿼리를 유지한 채 넘긴다(`/analytics/card-payments` 포함, 2026.12.26) |
| `/settings/:tab` | `SettingsRoute` → `SettingsPage` | `MANAGER+` | 설정 하위 화면 `slots`·`branches`·`mail`·`users`·`holidays`·`telegram`·`payments`·`migration` (GNB `시스템 설정` 하위 메뉴, `mail` 탭 에디터 **코드 스플리팅** ). `/settings` 는 `/settings/slots` 로, 이전 형식 `/settings?tab=<탭>`(텔레그램 가입 알림 링크·즐겨찾기)은 다른 쿼리를 유지한 채 `/settings/<탭>` 으로 넘긴다(v1.2.0). 권한 없는 탭·없는 탭은 `/settings/slots` 로, 설정 탭이 하나도 없는 `VIEWER` 는 `/reservations` 로(통계 `/stats/*` 도 같음) |
| `/account` | `AccountPage` | `VIEWER+` | **계정 설정** — 이름(닉네임) 수정 폼(`PATCH /admin/auth/me`, 1~50자)과 읽기 전용 **내 접속 정보** (이메일, 로그인 수단, 권한, 접근 지점) |
| `/activity-logs` | `ActivityLogsPage` | `ADMIN` | 비 `ADMIN` 접근 시 `/reservations` 리다이렉트. 구 경로 `/logs`는 `/activity-logs`로 리다이렉트 |

- **공통 상태 화면 (`StatusPage`, 예약 사이트와 같은 디자인):** `404`(없는 주소 — 헤더·메뉴는 유지, `[예약 목록으로]`; `/`는 예약 목록으로 이동, 비 `ADMIN`의 `/activity-logs`는 예약 목록으로 리다이렉트), `500`(세션 확인 `GET /admin/auth/me` 는 `401`·`403` 만 로그아웃으로 본다. `429`·5xx·네트워크 오류는 백오프로 2번 다시 시도하고(`429` 는 `Retry-After`, 최대 30초), 이미 불러온 세션이 있으면 화면을 그대로 유지하며, 처음 진입 때 끝내 실패하면 로그인으로 보내지 않고 오류 화면 — v0.15.0), 새 버전(아래). 입력·저장 중 서버 오류는 전체 화면으로 넘기지 않고 그 자리에 안내한다(입력값 보존).
- **공통 오류 화면 (`ErrorPage`, 라우터 `errorElement`):** 화면 렌더링·지연 로딩 중 예외가 나면 원문 오류·모듈 이름 없이 안내 문구 + `[새로고침]`·`[처음 화면으로]`만 보여 주고 원문은 브라우저 콘솔에만 남긴다. 배포로 지연 로딩 파일(해시 청크)이 바뀐 뒤 열려 있던 탭이 옛 파일을 요청해 실패하면(`vite:preloadError`) 자동으로 한 번 새로고침하고, 10초 안에 다시 실패하면 반복하지 않고 `새 버전이 배포되었습니다` 화면을 보인다.
- **새 빌드 자동 적용 (v1.6.2):** 홈 화면 앱(iOS·Android)은 다시 열어도 새로 읽지 않아 배포 후에도 옛 빌드가 계속 돈다. 앱(탭)이 다시 화면에 나올 때마다(`visibilitychange`) `index.html` 을 캐시 없이 받아 지금 실행 중인 번들 파일명이 없으면 새로고침한다(`src/utils/newBuild.ts`). 저장하지 않은 편집이 열려 있으면 새로고침하지 않고, 오류 응답·개발 서버(`/assets/` 없음)는 무시한다.

---

## 4. 화면별 상세 설계

### 4.1 예약 목록 뷰 (`/reservations`, `ViewList` 계승)

**연동 API:** `GET /admin/reservations`, `POST /admin/reservations`, `PATCH /admin/reservations/:id/status`, `POST /admin/reservations/:id/read`, `POST /admin/reservations/read-all`, `GET /admin/emails/bounced`

#### 필터 및 검색 바 (URL Search Params 동기화 · 데스크톱 1행 flex-wrap / 모바일 아코디언)
1. **통합 검색 (`search`):** 예약번호(`WBJ-` + 6자, 예: `WBJ-8K3P2M`), 고객명, 이메일, 전화번호, 메모 부분 일치 (디바운스 300ms 후 URL 쿼리 반영).
2. **날짜 범위 및 정렬:** 기준 선택(`방문일` `dateType=reserved` / `예약요청일` `dateType=created`) + `dateFrom ~ dateTo` + 업무 프리셋 `신규 예약`(툴팁·`aria-label` `어제·오늘 들어온 예약` = `dateType=created`·어제~오늘·`sortBy=createdAt&sortOrder=desc`)·`오늘 방문`(`오늘 방문 예정 예약` = `방문일`·오늘~오늘·`sortBy=reservedAt&sortOrder=asc`, 이미 지난 오늘 방문도 포함해 하루 전체를 시간순으로)·`내일 방문`(`내일 방문 예정 예약` = `방문일`·내일~내일(KST)·`sortBy=reservedAt&sortOrder=asc`, v1.3.0)을 둔다. 프리셋은 누른 시점의 KST 날짜로 URL 필터(`dateType`·`dateFrom`·`dateTo`·`sortBy`·`sortOrder`)만 바꾸고 다른 필터는 유지하며, 날짜 기준·범위가 일치하면 선택 표시된다(진입 기본값 = `신규 예약`). 빠른 범위 버튼 `오늘`·`7일` 은 v1.13.1 에서 없앴다(사장님 결정: 프리셋 3개면 충분). 프리셋 3개는 날짜 칸 맨 앞(날짜 기준 왼쪽)에 둔다 — 휴대폰에서 필터를 접고 펼쳐도 프리셋 위치가 바뀌지 않게(v1.13.1). 날짜 칸은 기기 언어와 관계없이 `2026/12/24`(연/월/일)로 보인다 — 콘솔의 모든 날짜 입력은 공용 `DateInput`(투명한 기본 날짜 입력 위에 연/월/일 글자를 얹음, 달력 아이콘 없음, 누르면 기기 날짜 선택기)을 쓴다(v1.13.1). 필터 없이 진입하면 `예약요청일` 기준 어제~오늘(KST)로 시작한다. 목록 화면에 머문 채 쿼리 없는 `/reservations` 로 이동해도(GNB `예약 목록` 등) 같은 기본값을 다시 넣는다(v0.22.2 — 전에는 첫 진입 때만 넣어 쿼리가 비면 목록 조회가 멈추고 `조건에 맞는 예약이 없습니다` 가 남았다). 정렬은 표 머리글 `방문 일시`(`sortBy=reservedAt`)·`예약요청일`(`sortBy=createdAt`, 기본 `desc`) 클릭으로 바꾸며(`sortOrder=asc|desc`), 인원(`pax`) 정렬은 없다.
3. **상태 필터 (`status`, 4종, 다중/단일):** 전체 / `CONFIRMED`(확정 — 방문 전) / `VISITED`(방문완료) / `NO_SHOW`(노쇼) / `CANCELLED`(취소). *(v0.14.0: `방문완료` 는 저장된 상태가 아니라 표시 상태다 — DB 는 `CONFIRMED` 그대로이고, 방문 시각 + 10분(노쇼 확정이 가능해지는 시각)이 지나면 API(0.12.0+)가 `displayStatus = 'VISITED'` 로 내려 준다. 필터 `CONFIRMED` 는 그 전의 확정만, `VISITED` 는 그 뒤의 확정만 고른다. 10분 규칙은 API 한 곳에만 있고 콘솔은 `displayStatus` 를 그대로 표시한다.)* 공용 `MultiSelect`의 `renderOption`으로 옵션 목록을 표와 같은 색상 `StatusBadge`로 표시한다(트리거는 `전체 예약 상태` / `예약 상태 (n/4)` 문구, 5.2절 UI 컴포넌트 규칙).
   - **확정된 예약만 노출:** 직원 화면(목록·검색·캘린더·상세 드로어·시스템 알림·이메일 오류)은 한 번이라도 `CONFIRMED` 가 된 예약만 보여 준다. 예약금 대상 인원(현재 설정, 기본 5인 이상)의 결제 대기 임시 점유(`PENDING_PAYMENT`)와 결제 미완료·카드 실패·이탈로 끝난 예약(`EXPIRED`)은 API가 반환하지 않으며(상세는 `404`) DB와 시스템 로그에만 남는다. 예약금 대상 예약은 PayPal 가승인 확정 시점에 처음 목록에 나타나고 SSE·텔레그램 `[신규]` 알림도 그때 온다.
4. **예약금 필터 (`depositStatus`, v0.18.0 6묶음):** 전체 / `N/A`(`NA`) / `대기`(`DEPOSIT_PENDING,AUTH_FAILED` — 결제 대기 + 가승인 실패) / `가승인`(`CARD_SAVED,AUTHORIZED`) / `승인 거절`(`CAPTURE_DECLINED`) / `환불`(`VOIDED,EXPIRED,TRANSFERRED,REFUNDED`) / `매입`(`CAPTURED,PARTIALLY_REFUNDED` — 승인·부분 승인·부분 환불). 필터만 묶고 배지·상세 문구는 종전대로 자세히(`카드 등록`·`가승인 실패`·`결제 대기`·`부분 환불` 등) 표시한다.
5. **다중 선택 필터(지점·예약 상태·예약금 상태, 캘린더·통계 지점 포함):** 기본은 전체 선택이며 `전체 지점`/`전체 예약 상태`처럼 표시하고, 일부만 고르면 `지점 (n/N)`. 패널 상단 토글 버튼 하나 — 일부 선택·0개일 때 `전체 선택`, 전체 선택일 때만 `전체 선택 해제`. 모두 해제하면 `(0/N)`이 되고 결과가 없다(요청을 보내지 않고 빈 목록·캘린더·통계 표시). URL은 전체 선택이면 파라미터 생략, 0개면 `none`, 그 외 쉼표 목록. 지점은 권한 내 지점만 노출.
6. **빠른 이슈·상태 토글 칩:**
   - `안 읽음` (`unreadOnly=true`, 현재 로그인 사용자의 개인 읽음 상태 `reservation_reads` 기준)
   - `중복 의심 (N)` (`duplicatesOnly=true`, 방문 예정 `CONFIRMED` 중 이메일·연락처가 겹치는 예약, 날짜 범위 무시). 켜면 기본 **그룹 보기** — `GET /admin/reservations/duplicate-groups`로 이메일·연락처로 이어지는 예약을 그룹 카드 하나로 묶어 보여 준다(헤더: `그룹 N · K건`과 겹치는 이메일·연락처, 행: 예약번호·방문 일시·고객명·인원·지점·이메일·연락처(겹치는 값 보라색 굵게)·예약금·상태, 클릭 시 상세 드로어). 칩 옆 `그룹 보기 / 목록 보기` 전환(`목록 보기`는 URL `dupView=list`, 기존 표·페이지네이션), 칩을 끄면 `dupView`도 지운다. 그룹 보기는 지점 필터만 반영한다.
   - `이메일 오류 (N)` (`emailBounceStatus=BOUNCED` 건 필터, `지난 건 포함` 체크박스 제공 — 이슈 필터 시 상단 날짜 범위 무시)
   - `변경 문의중` (`transferRequested=true`, v1.8.0 — 지점 변경 요청 메일을 보내고 손님 답을 기다리는 `CONFIRMED` 예약만. 회색 점선 칩, 개수 표시 없음, 다른 필터와 함께 적용)
   - *(텔레그램 상태 컬럼·`텔레그램 실패` 칩은 목록에서 제거 — 2026.12.06 사용자 결정. 텔레그램 실패는 헤더 시스템 알림과 예약 상세에서 확인)*
7. **총 건수 표시** 및 서버 페이지네이션(`pageSize`: 50 기본, 100/200 선택).
   - *(현재 구현: 필터·검색·정렬·`page`·`pageSize`는 모두 URL 쿼리(API 쿼리명 그대로, 기본값은 생략)에 두고 바꿀 때 `replace`로 갱신하며 필터 변경 시 `page`를 1로 되돌린다. 검색은 300ms 디바운스. 목록에서 드로어를 열고 닫아도 쿼리 문자열을 유지한다. 정렬 기본값은 `createdAt desc`. `이메일 오류` 칩 건수는 `GET /admin/emails/bounced`의 `BOUNCED` 건(지점 필터 반영, `지난 건 포함`이 꺼져 있으면 오늘 이후 방문 건만)이고, 칩을 켜면 상단 날짜 입력을 비활성화하고 `dateFrom=오늘`(지난 건 포함 시 날짜 조건 없음)로 조회한다(URL `includePast=true`). 모바일 카드에는 예약금·메일 반송 배지를 표시한다. 목록에는 텔레그램 열·`텔레그램 실패` 칩이 없다.)*
8. **`[수동 예약]` 버튼 (`MANAGER+`):** 전화·현장·80인 이상 대형 단체 예약을 직접 입력하는 `CreateReservationModal`(제목 `수동 예약 등록`, 확정 버튼 `[예약 등록]`)을 연다.
   - 입력: 지점(권한 지점), 날짜, 시간(10분 단위 슬롯, 잔여 정원 표시), 인원, 고객명, 이메일, 전화번호, 내부 메모. (메일에는 언어 개념이 없어 고객 언어를 받지 않는다 — API notification 정책 4.1절)
   - **기본값 없음 (2026.12.15, v0.12.0):** 지점은 `선택 없음` 이 기본이고 날짜·인원·시간도 비어 있다. 시간은 지점과 날짜를 고른 뒤에만 고를 수 있다(그 전에는 `시간 선택` 으로 비활성). `POST /admin/reservations` 필수 항목(지점·날짜·시간·인원 1~100·고객명·이메일·전화번호)이 모두 올바르고, `정원 초과 허용` 을 켰다면 사유까지 채워야 `[예약 등록]` 이 활성화된다. 서버 검증 오류는 지금처럼 모달 상단에 표시한다.
   - **필수 표시 (v1.12.0, 2026.12.24 사장님 요청):** 내부 메모를 뺀 모든 칸(지점·날짜·시간·인원·고객명·이메일·전화번호) 이름 옆에 빨간 `*`. 표시만 더한 것이고, 원래도 이 칸이 모두 올바르게 채워져야 `[예약 등록]` 이 켜진다(`isCreateFormComplete`).
   - **전화번호 (예약 사이트와 동일):** 국가 번호 선택(공용 `Select` + 목록 맨 위 검색칸 `국가명·국가번호 검색` — 국가명·`+82` 같은 번호·ISO 코드로 거르고 Enter 로 첫 결과 선택, 예약 수정 폼도 같음, v1.12.0, 국기·한국어 국가명·번호 순 — 예: `대한민국 +82`(2026.12.23 사장님 요청, ISO 코드는 보이지 않음), 미국·일본·대만·홍콩·싱가포르·중국·한국·캐나다·영국·호주 우선, 기본 미국 `+1` — 예약 사이트 기본값) + 번호 입력. 숫자 외 문자와 앞자리 `0` 을 빼고 국가 번호와 합쳐 E.164(`+821012345678`)로 보낸다. 형식이 틀리면 입력란 아래 오류 문구.
   - **이메일 (예약 사이트와 동일):** 아이디 + `@` + 도메인 선택(gmail.com 등 12개 + `직접 입력`). 전체 주소를 붙여 넣으면 자동으로 나눈다. 앞뒤 공백 제거·소문자로 바꿔 보내며, 형식이 틀리면 칸을 벗어날 때 오류 문구, 흔한 도메인 오타(예: `gmial.com`)는 `혹시 … 인가요?` 추천 버튼으로 고칠 수 있다.
   - **고객명은 영문만** (고객 예약과 동일 규칙 — 2~50자, 영문·공백·`.`·`-`·`'`, 첫 글자 영문, API 1.2절). 한글 등 허용 외 문자는 인라인 에러로 저장을 막는다. 예약 상세의 고객명 편집(4.2절, API 6.6절 `PATCH /admin/reservations/:id`)도 같은 규칙이며, 레거시 이관 예약의 기존 이름은 그대로 표시하고 이름을 고칠 때만 검증한다.
   - 정원·지점 `maxPax` 초과 시 저장이 막히며, 예외가 필요하면 `정원 초과 허용 (사유 필수)` 체크 + 사유 입력(최대 100인).
   - **예약금 대상 인원 (2026.12.26 사장님 결정, v1.16.0):** 예약금은 예약 정책의 `예약금 구간` 표(`depositTiers: {minPax, maxPax, amountUsd}[]`, 기본 5~8명 $50, 9~19명 $100, 이후 10명마다 +$100 ~ 70~79명 $700)로 정하며 **구간 밖 인원은 예약금이 없다** (구간 사이가 비거나 구간이 하나도 없을 수 있음). 표는 4.4절 `예약 정책 (전 지점 공통)` 카드에서 `ADMIN` 이 바꾼다. 콘솔은 인원·금액을 하드코딩하지 않고 예약 정책 값(`GET /public/booking-policy`)을 읽어 안내 문구와 `deposit.ts`(`depositUsdForPax`·`depositStartPax`·`depositTooLateMessage`) 판단에 쓰며, 금액의 최종 결정은 서버가 한다(정책을 아직 못 읽었으면 예약금 없음으로 보고 서버가 다시 검사). 아래 문서의 `{N}` 은 첫 구간의 시작 인원이다. 모든 구간 예약은 같은 예약금 흐름(직원 생성·증원 시 `결제 대기`·결제 요청 메일·1시간 결제 기한, 방문 2시간 전 제한, 예약금 패널 해제·매입·환불, 위약금)을 따른다. 구간표를 바꿔도 **기존 예약의 저장된 예약금은 바뀌지 않는다** (소급 없음 — 이후 새 예약·인원 변경부터 적용, 인원 변경은 변경 시점의 현재 구간표 기준 — 4.2절 `인원 변경 결제 대기`).
   - 안내 문구 (v1.1.0): `"관리자 생성 예약은 즉시 확정되며 고객 이메일로 확정 메일과 관리 링크가 발송됩니다. 8인 이하는 예약금이 적용되지 않습니다. 9인 이상은 예약금 결제 대기 로 만들어지며, 고객에게 예약금 결제 요청 메일이 바로 발송되고, 1시간 안에 결제하지 않으면 예약이 자동 취소됩니다. 9인 이상 예약은 방문 2시간 전까지만 추가할 수 있습니다."` — 예약금 구간표(2026.12.26 결정) 이후에는 `"… {N-1}인 이하는 예약금이 적용되지 않습니다. {N}인 이상(예약금 구간에 해당하는 인원)은 예약금 결제 대기 로 만들어지며, … 예약금 대상 예약은 방문 2시간 전까지만 추가할 수 있습니다."` 로 보여 준다(`{N}` 이 1이면 `예약금이 적용되지 않습니다` 문장은 빼고, 구간이 하나도 없으면 `예약금 구간이 없어 예약금이 적용되지 않습니다.` 만 보인다) (v1.12.0 — 이메일이 필수라 `이메일이 없으면 텔레그램 … 결제 링크를 직접 전달` 문장과 `(리마인더 없음)` 은 뺐다) — 결제 요청은 서버가 자동으로 하며 버튼·끄기 옵션은 없다(api payment-and-deposit-policy.md 3.6절).
   - **결제 기한·2시간 제한 (사용자 결정 2026.12.18):** 직원이 만든 예약금 대상 인원 예약(9인 미만 구간 포함, 2026.12.26 결정)의 결제 기한은 방문일과 무관하게 생성 시각 + 1시간이고, 리마인더 메일은 없다. 입력 인원이 예약금 구간에 해당하면서(`depositUsdForPax > 0`, 구간 밖 인원은 제외) 방문 시각(날짜 + 시간, KST)까지 2시간이 안 남으면 `[예약 등록]` 을 비활성화하고 빨간 안내 `"방문 2시간 전부터는 9인 이상 예약(예약금 결제 필요)을 추가하거나 9인 이상으로 늘릴 수 없습니다."`(`create-deposit-too-late`)를 보인다(`depositRequestTooLate`, `deposit.ts`). 예약 수정 폼도 예약금이 더 필요한 인원으로 늘릴 때(아래 4.2절 `인원 변경 결제 대기`) 같은 안내(`edit-deposit-too-late`)로 `[저장]` 을 막는다. 안내 문구는 v1.15.0 부터 `"방문 2시간 전부터는 9인 이상 예약(예약금 결제 필요)을 추가하거나, 예약금이 더 필요한 인원(8명 이하 → 9명 이상, 19명 이하 → 20명 이상 등)으로 늘릴 수 없습니다."` 이다. 예약금 구간표(2026.12.26 결정) 이후에는 `"방문 2시간 전부터는 {N}인 이상 예약(예약금 결제 필요)을 추가하거나, 예약금이 더 필요한 인원({N-1}명 이하 → {N}명 이상, 8명 이하 → 9명 이상, 19명 이하 → 20명 이상 등)으로 늘릴 수 없습니다."` 처럼 구간표에서 예약금이 한 명 적을 때보다 커지는 인원을 앞에서 3개까지 보이고 더 있으면 `등` 을 붙인다(`depositTooLateMessage`). 예약금 대상 인원 미만은 영향 없다. 서버는 `422 DEPOSIT_REQUEST_TOO_LATE` 로 거부하며 콘솔 오류 문구가 있다.
   - *(현재 구현: 시간은 위 잔여 슬롯 드롭다운, 고객명은 입력 즉시 영문 규칙 인라인 에러 + 등록 버튼 비활성. 슬롯 목록이 없거나 불러오지 못하면 시간은 `HH:MM` 직접 입력으로 바뀐다.)*
9. **휴대폰 검색·필터 접기 (v1.13.0, 검색창·프리셋 상시 표시 v1.13.1, 2026.12.24 사장님 요청):** 휴대폰(`sm` 미만, 640px 미만)에서는 검색창과 업무 프리셋 `신규 예약`·`오늘 방문`·`내일 방문` 은 항상 보이고, 나머지 상세 필터(날짜 기준·시작일 ~ 종료일, 예약 상태·예약금·지점, `중복 의심`·`이메일 오류`·`변경 문의중`·`안 읽음`)만 검색창 오른쪽 `필터` 버튼으로 접어 둔다(진입 시 접힘, 상태는 기억하지 않아 새로고침·재진입 때 다시 접힘). 버튼은 아이콘 + `필터` + 기본값과 다른 필터 개수 배지 + 펼침 화살표(`aria-expanded`·`aria-controls="reservation-filters"`)이고, 개수는 날짜(`신규 예약` 기본 범위가 아니거나 `이메일 오류` 켜짐)·검색어·예약 상태·예약금·지점·`안 읽음`·`중복 의심`·`변경 문의중` 중 켜진 것의 수다. 펼치면 프리셋 아래 줄에 날짜 기준·시작일 ~ 종료일이 한 줄로 붙는다(360px 폭부터). 아래 줄(`전체 읽음`·`총 N 건`·페이지당 건수·`[수동 예약]`)은 접어도 그대로 보인다. 데스크톱(가로 640px 이상, 가로로 돌린 휴대폰 포함)은 두 줄이라 버튼 없이 종전대로 모두 펼쳐 보인다.

#### 데스크톱 테이블 & 모바일 카드 컬럼 구성
| 컬럼 | 표시 및 인터랙션 |
|---|---|
| NO. | 페이지 내 순번 |
| 방문 일시 | `YYYY-MM-DD` + `HH:mm`. (좌측 고정·취소 건 흐림·지점 이동 배지는 목록에 없음 — 이동 관계는 상세 드로어에서 표시) |
| 지점 | 지점 한글명 (`branches.nameI18n.ko`) |
| 고객명 | 이름(말줄임) + 중복 의심 시 보라색 `중복` 배지, 아래 줄에 예약번호 + 본인 미열람 시 예약번호 오른쪽 `NEW` 배지 |
| 이메일 | 말줄임 + 원클릭 복사 버튼. `emailBounceStatus === 'BOUNCED'` 시 장미색 `반송` 배지 (`CORRECTED` 표시는 없음) |
| 인원 | 숫자 |
| 예약 상태 | 공용 `StatusBadge`(확정 초록·방문완료 회색·노쇼 호박·취소 장미, 5.2절) 읽기 전용 표시 — 값은 `displayStatus`. `transferRequestedAt` 이 있으면 아래(모바일 카드는 왼쪽)에 회색 점선 `변경 문의중` 배지(`TransferRequestBadge`, 툴팁 `지점 변경 요청 메일 발송 YYYY-MM-DD HH:mm — 손님 답변 대기`)를 붙인다(v1.8.0, 캘린더 주간·일간 칩 안에도 같은 배지). `transferRequestedBranchNameKo`(문의한 지점)가 있으면 `종로점 변경 문의중` 처럼 짧은 지점명(`shortBranchName`)을 앞에 붙이고 툴팁은 `왕비집 종로점 변경 문의중 · …` 로 시작한다(v1.17.0, 좁은 칸에서는 한 줄 말줄임, `null`·없음이면 기존 `변경 문의중`). 필드가 없으면(이전 API) 배지 없음. 목록에는 인라인 상태 선택이 없으며, 상태 변경(노쇼·취소·복구 및 예약금 처리 확인 `Dialog`)은 예약 상세 드로어(4.2절)에서만 한다. |
| 예약금 | `pendingPaxChange` 가 있으면 칩 아래(모바일 카드는 `고객명 · N명` 줄 아래)에 호박색 점선 배지 `인원 변경 결제 대기 8→12명 · HH:mm까지`(`PendingPaxBadge`, 결제 기한 KST, v1.15.0 — 아래 4.2절). 회색 칩 하나에 문구만 표시 — `가승인 $금액` / `승인 $금액` / `부분 승인 ($가승인액 중 $승인액)` / 그 외 상태 라벨(`카드 등록`·`가승인 실패`·`결제 대기`·`가승인 취소`·`승인 거절`·`부분 환불`·`전액 환불`). 상태별 색상 배지·`penaltyRate`·환불액 요약은 목록에 없음(상세 드로어에서 확인). 인원이 예약금 대상 인원 미만으로 축소되었더라도 `depositStatus === 'AUTHORIZED'`이면 동일 표시 |
| 메모 3종 | 고객 메모(`notes`), 관리자 메모(`internalNotes`), 비공개 메모(`privateNotes`) 각 말줄임 + hover 툴팁 (`VIEWER` 포함 전 역할 열람 가능) |
| 예약요청일 (`createdAt`) | `YYYY-MM-DD` (`createdAt` 을 KST 로 바꾼 날짜 — 2026.12.14 수정) |

- **데스크톱 표 정렬 (현재 구현):** 머리글(`th`)은 모두 가운데 정렬한다. 셀은 짧은 값인 NO.·방문 일시·지점·인원·상태·예약금·예약요청일을 가운데 정렬하고, 길이가 들쭉날쭉하고 말줄임되는 고객명(+예약번호·`중복` 배지)·이메일(+복사 버튼)·메모 3종은 읽기 쉽도록 왼쪽 정렬을 유지한다.
- **행 클릭 및 개인 읽음 처리 (`reservation_reads`):** 행(또는 모바일 카드) 클릭 시 예약 상세 드로어(`ReservationDrawer`)를 연다. 현재 로그인 사용자 기준 미열람(`isRead === false`) 상태이면 **`ADMIN`, `MANAGER`, `VIEWER` 모든 역할에서** `POST /admin/reservations/:id/read`를 호출해 해당 직원의 개인 읽음 상태만 갱신한다. 각 직원은 자신만의 독립된 읽음 상태를 가지므로 다른 직원의 미열람 배지에 영향을 주지 않으며, `VIEWER`는 개인 읽음 표시 외의 모든 공유 데이터 수정·발송 액션이 여전히 차단된다.
- **미열람 `NEW` 배지 (현재 구현):** 본인 미열람(`isRead === false`) 예약은 데스크톱 표와 모바일 카드 모두 예약번호 바로 오른쪽에 `NEW` 배지를 붙인다. 모양은 레거시 어드민(`ViewList.html`)의 `N` 배지와 같다 — 빨간 바탕(`bg-red-500`)·흰 글씨·`10px` 굵은 글씨·작은 둥근 모서리, 깜빡임(`animate-pulse`). 레거시 `N` 과 같은 뜻이라 직원이 익숙한 빨간색을 그대로 쓰고, 브랜드색(`#8B2635`, 액션 버튼 전용)과 연한 바탕의 `중복`(보라)·`반송`(장미) 배지와는 진한 단색이라 구분된다. 화면 읽기 프로그램에는 `읽지 않은 예약`(`aria-label`·`title`)으로 읽힌다. 예전의 브랜드색 점·노란 행 배경·카드 테두리 강조는 없앴다.
- **`전체 읽음` (현재 구현):** 현재 목록에 안 읽은 행이 있을 때만 툴바 오른쪽(총 건수 앞)에 흰 바탕 보조 버튼 **`[전체 읽음]`** 이 보인다. 툴바 오른쪽 묶음(`전체 읽음`·`총 N 건`·`50개씩`·`수동 예약`)은 글자가 버튼 안에서 줄바꿈되지 않고, 폭이 모자라면 버튼째 다음 줄로 넘어간다(v1.12.1, 345~412px E2E 확인). 누르면 확인 창(`ModalFrame`, 알림 `전체 비우기` 와 같은 형식)이 뜨고, 확인하면 `POST /admin/reservations/read-all` 을 지점 필터(`branchIds`, 전체 선택이면 생략)와 함께 보낸다. 날짜·검색 등 다른 필터와 관계없이 그 지점들의 안 읽은 예약 전체가 본인 계정에서만 읽음으로 바뀐다(확인 창에 안내). 성공하면 목록·상세 쿼리와 헤더 `예약 알림` 피드를 다시 불러온다 — 그 지점들의 예약 알림이 읽음이 되어 배지·탭 제목 숫자도 줄어든다(v0.20.0).
- **모바일 반응형 카드 뷰:** 매장 직원이 텔레그램 자동 알림 수신 후 모바일·태블릿에서 바로 예약을 점검·응대할 수 있도록 `< md` 화면에서는 카드 레이아웃으로 전환해 방문일시·지점·고객명·인원·상태·예약금·이슈 배지를 한눈에 표시한다. 최신 데이터 동기화는 SSE 실시간 푸시으로 처리한다.

---

### 4.2 예약 상세·수정 드로어 (`ReservationDrawer` + 공용 `ModalFrame` `Dialog`)

**연동 API:** `GET /admin/reservations/:id`, `PATCH /admin/reservations/:id`, `POST /admin/reservations/:id/transfer`, `PATCH /admin/reservations/:id/status`, `POST /admin/reservations/:id/deposit/void`, `POST /admin/reservations/:id/deposit/capture`, `POST /admin/reservations/:id/deposit/refund`, `POST /admin/reservations/:id/email/correct-and-resend`, `POST /admin/reservations/:id/email/send-template`

- **반응형 오버레이 구조:** 데스크톱(`md+`)에서는 우측 슬라이드오버 드로어(목록 컨텍스트 유지), 모바일(`< md`)에서는 전체 화면/바텀 시트로 표시된다. 예약금 처리 이중 확인, 수동 메일 발송 등 하위 상호작용은 외부 UI 라이브러리 없이 공용 `ModalFrame`(`useDialogLayer` 스택 — 포커스 트랩·계층형 ESC 닫힘)으로 렌더링하고, 미저장 이탈·이메일 교정 확인은 공용 확인 창(`ConfirmDialog`, 아래 7절 미저장 이탈 경고 참고)을 쓴다.
- **ESC·포커스 규칙 (현재 구현, `useDialogLayer` 공용 훅):** 열린 오버레이(예약 드로어, 수동 예약 모달, 시스템 알림·예약 알림 피드 드롭다운, 지점 멀티셀렉트, 공용 `Select` 드롭다운)를 하나의 스택으로 관리하고 문서 keydown 핸들러 하나가 ESC 시 **최상위 레이어만** 닫는다(레거시 `javascript.html` 순서: 확인/알림 → 하위 모달·드롭다운 → 기본 모달). 공용 확인 창(`ConfirmDialog`)도 같은 스택에 올라가 항상 최상위다. 드로어는 요청(상태 변경·메일·텔레그램·예약금 등) 진행 중에는 ESC를 무시하고, 지점 이동 폼이 열려 있으면 그 폼만 닫는다. 수정 폼이 Dirty면 닫기(X/ESC) 전에 확인을 받는다. 모달은 열릴 때 첫 포커스 가능 요소로 포커스를 옮기고 Tab을 내부에 가두며, 닫히면 연 요소로 포커스를 되돌린다. 모달·드로어(`trap`)가 열려 있는 동안 뒤 페이지 스크롤을 잠근다(`lockScroll`, `html { overflow: hidden }`, 스크롤바 자리는 `scrollbar-gutter: stable`로 유지). 공용 `ModalFrame`(예약금 처리·Void·Refund·메일 발송·사용자 승인/사유 `Dialog`)과 수동 예약 모달은 화면 높이를 넘지 않고(`max-h-full`) 본문만 내부 스크롤한다 — 짧은 가로 화면(예: 740×360)에서 상단이 화면 밖으로 잘리던 문제 수정. 레거시와 같이 예약 드로어는 배경(오버레이) 클릭으로 닫히지 않는다.
- **드로어 보강 (현재 구현):**
  - `409 VERSION_CONFLICT`(수정·상태 변경·지점 이동·메일·텔레그램 등 드로어 요청)는 일반 오류 대신 상단 충돌 배너 + `[최신 데이터 불러오기]`(상세 재조회 후 폼을 최신 값으로 다시 채움)로 표시한다. 수정 `PATCH`의 `version`은 **편집을 시작한 시점** 의 값을 보내며(편집 중 SSE·포커스 재조회로 받은 새 `version`을 쓰지 않음), 편집 중 재조회는 입력 중인 폼 값을 덮어쓰지 않는다. `[최신 데이터 불러오기]` 를 누르면 폼을 최신 값으로 다시 채우고 그 `version`으로 다시 저장할 수 있다. 예약금 `Dialog` 안의 충돌은 `Dialog` 안에 표시한다.
  - 헤더에 예약번호 복사, 메타 줄에 `version`·생성일시(KST)를 표시하고, 이메일·연락처 옆에 복사 버튼을 둔다.
  - 방문 시간(수정 폼·지점 이동 폼·수동 예약 모달)은 `GET /admin/slots/effective?branchId=&dateFrom=&dateTo=`(같은 날짜) 기반 드롭다운이다. `HH:mm (잔여 n)`, 마감 `(마감)`, 정원 0은 `(운영 안 함)`으로 표시하고, 마감·운영 안 함 슬롯은 `정원 초과 허용` 체크 시에만 고를 수 있다. 슬롯 목록이 비었거나 조회 실패면 `HH:MM` 직접 입력으로 대체한다. SSE 예약·결제 이벤트는 열린 상세와 잔여 슬롯 쿼리도 함께 다시 불러온다.
  - 고객명은 바꿨을 때만 영문 규칙(정규화 후 2~50자, `^[A-Za-z][A-Za-z .'-]*$`)을 검사하고 전송한다(이름을 그대로 두면 `guestName`을 보내지 않아 레거시 이름 유지).
  - `[메일 발송]` `Dialog`: `확정 메일 재발송`(고정 첫 옵션) + 활성(`isActive`) 직원 템플릿(이름). 각 옵션 앞에 메일 템플릿 관리와 같은 `자동`(하늘색)·`수동`(회색) 배지(공용 `TemplateKindBadge`, v1.12.0 — 이전 `(자동 템플릿)` 글자 대신). 첫 옵션 이름은 DB 에 저장된 자동 메일 이름(`GET /admin/system-mail-templates` 의 `BOOKING_CONFIRMED` `name`, 시드 `예약 확정`)을 그대로 쓰고, 불러오기 전·실패 시에만 `확정 메일 재발송`. 메일은 저장된 내용 그대로 발송하며(언어 개념 없음), `requiresAltBranch` 템플릿은 현재 지점을 뺀 대체 지점 선택이 필수다. `[발송]` 을 누르면 공용 확인 창(`메일 발송`)을 한 번 더 띄우고 확인해야 발송한다(v1.17.0): `requiresAltBranch` 템플릿은 `왕비집 종로점으로 지점 변경 안내메일을 보내시겠습니까?` 와 `지점: 현재 → 변경`·`템플릿`·`수신자` 줄, 그 외는 `'{템플릿 이름}' 메일을 보내시겠습니까?` 와 `수신자` 줄. 취소하면 고른 내용 그대로 발송 창으로 돌아간다.
  - 텔레그램: 텔레그램은 자동 발송만 하고 콘솔에서 수동 재발송하지 않는다(2026.12.15, `[텔레그램 재발송]` 버튼·드로어 텔레그램 상태 배지·`최근 텔레그램 발송` 제거). 발송 결과는 슈퍼 관리자가 발송 로그 타임라인으로 확인한다.
  - **Danger Zone (현재 구현, 2026.12.15 정리):** 되돌릴 수 없는 동작(예약 상태 변경, 예약금 `[예약금 환불]`·`[노쇼 위약금 승인]`·`[환불 (Refund)]`)은 모두 빨간 테두리 박스 하나에 모은다. 박스 제목은 `Danger Zone` 하나이고, 안은 두 묶음으로 나눈다 — **`예약 상태`** (회색 한 줄 `변경 즉시 저장되고 알림이 발송됩니다.`, `사유` 라벨이 붙은 사유 입력란, 노쇼·취소·복구 버튼)와 그 아래 구분선 뒤 **`예약금`** (회색 한 줄 `{결제사}에 즉시 반영되며 되돌릴 수 없습니다.`, 해제·환불 버튼). 모든 버튼은 같은 크기·같은 스타일(흰 바탕·빨간 테두리·빨간 글씨, 테마색 아님)로 2열 격자(모바일 1열)에 둔다. 노쇼 가능 시간 안내(`방문 시각 10분 후 ~ 방문일+1일에만 가능`)는 노쇼 버튼이 비활성일 때만 그 버튼 바로 아래 한 줄로 보이며 툴팁도 유지한다. 바꿀 상태가 없으면(예: 비 `ADMIN` 의 취소·노쇼 건) `예약 상태` 묶음에 `지금 상태에서 바꿀 수 있는 작업이 없습니다.` 만 표시한다. 액션별로 나가는 알림은 박스에 쓰지 않고 각 확인 `Dialog` 에 표시한다(`ConfirmStatusDialog` 알림 영향, `DepositStatusDialog` 최종 확인, 예약금 해제·환불 확인). 예약금 묶음은(`{결제사}` 는 `ADMIN` 에게 `PayPal`·`Stripe`, 그 외 역할에게 `결제사` — 아래 결제사 표시 규칙, `DepositActions`, 노출 조건은 아래 금전 액션과 같음), `DepositPanel`은 보기 전용(요약·결제 상세·이력·실패 안내)이다. 취소 복구 확인 문구에 "승인(청구)된 예약금은 Danger Zone의 [환불]로 따로 처리"를 안내한다. 예약금 없는 상태 변경(취소·노쇼·노쇼 복구·취소 복구)은 모두 확인 `Dialog`(`ConfirmStatusDialog`)를 거치며 예약 요약·알림 영향·Danger Zone 사유 입력란에 적은 사유를 보여 준다(복구는 사유를 입력해야 확정 버튼 활성). `AUTHORIZED` 예약금 보유 건의 취소·노쇼는 기존 `DepositStatusDialog`를 쓴다. `CANCELLED` 예약에는 `[취소 복구 (ADMIN)]` 버튼을 두며 `ADMIN`이 아니거나 지점 이동으로 취소된 예약(`transferredTo`)이면 숨긴다. 예약금 없는 상태 변경의 서버 오류(`409 SLOT_FULL`/`BRANCH_CLOSED`/`CONFLICT` 등)는 확인 `Dialog`(`ConfirmStatusDialog`)를 열어 둔 채 그 안에 표시한다(모바일에서는 드로어 상단이 화면 밖이라 보이지 않으므로, v0.15.0 — `VERSION_CONFLICT` 는 `Dialog` 안 문구 + 드로어 충돌 배너). 성공하면 `Dialog` 를 닫고 드로어 상단 안내(`drawer-notice`: `예약을 취소했습니다.`·`노쇼로 확정했습니다.`·`예약을 확정으로 복구했습니다.`)를 띄운다. 드로어 상단 안내·오류·충돌 배너가 새로 뜨면 드로어 본문을 맨 위로 스크롤해 보이게 한다(`DepositStatusDialog` 완료 안내 포함).
  - **`예약 삭제` 묶음 (v0.19.0, `ADMIN` 전용 — `MANAGER`·`VIEWER` 에게는 묶음 자체가 없음):** `예약금` 묶음 아래 구분선 뒤 세 번째 묶음(회색 한 줄 `테스트 예약 등을 영구 삭제합니다. 되돌릴 수 없습니다.`, `[예약 삭제]` 버튼 — 다른 Danger Zone 버튼과 같은 `DANGER_BTN`). 버튼은 확인 `Dialog`(`DeleteReservationDialog.tsx`)를 열어 예약번호·고객명·인원, 빨간 안내(결제 기록·메일/텔레그램 기록이 함께 지워지고 목록·캘린더·통계에서 빠짐, 되돌릴 수 없음, 고객 메일·텔레그램 없음, 예약금이 잡혀 있거나 받은 예약금이 남아 있으면 먼저 취소·환불, 환불한 뒤에도 정산할 금액이 있으면 해당 월 확정 필요)를 보여 주고, 입력란에 예약번호를 그대로 입력해야(대소문자 무시) `[영구 삭제]` 가 활성된다. 실행 버튼은 다른 Danger Zone 확인 `Dialog` 와 같은 `DialogButtons`. API `DELETE /admin/reservations/:id`(api 0.17.0)가 `409` 를 주면 `Dialog` 를 열어 둔 채 그 안에 이유를 표시한다(`details.reason`: `DEPOSIT_HELD` 가승인·저장 카드 남음, `DEPOSIT_CAPTURED` 받은 예약금 남음, `LEGACY_REFUND_REQUIRED` 레거시 환불 전, `SETTLEMENT_PENDING` 아직 정산하지 않은 결제 있음(v1.18.0), `CHECKOUT_IN_PROGRESS` 고객 결제 중, 그리고 `DEPOSIT_JOB_IN_PROGRESS`). 성공하면 `Dialog`·드로어를 닫고 목록으로 돌아가 하단 토스트 `예약 WBJ-… 을(를) 삭제했습니다.` 를 띄우며, 상세 캐시는 지우고 목록·캘린더·잔여 슬롯·통계·알림 쿼리를 다시 불러온다. 다른 콘솔은 SSE `RESERVATION_CHANGED` 로 목록·캘린더를 갱신한다.
  - `[교정·재발송]`은 공용 확인 창에 `"기존 예약 관리 링크는 보안상 즉시 무효화되며 새 링크가 발송됩니다"`를 띄운 뒤 실행한다.

#### 헤더 영역 및 가드 배너
- 예약번호(예: `WBJ-8K3P2M`, 복사 버튼) + `고객명 · N명`. 본문 첫 줄에 읽기 전용 상태 배지(`StatusBadge`, `displayStatus` — 방문 시각 + 10분이 지난 확정은 `방문완료`)와 지점 칩을 두며, 상태 변경은 아래 Danger Zone 버튼으로만 한다(드롭다운 없음). 드로어 알림 영역 제목은 `이메일 알림` 이며 텔레그램 상태 배지·재발송 버튼은 없다(텔레그램은 자동 발송 전용).
- 메타 정보: 예약 생성일시(`생성 YYYY-MM-DD HH:mm`, `createdAt` 한국 시각)만 표시한다. 예약 버전(`version`)과 예약 ID(UUID)는 화면에 표시하지 않는다(버전은 저장·상태 변경 요청의 낙관적 잠금 값으로만 보냄, 2026.12.15).
- 우측 액션: `닫기(X)` 버튼만(Dirty 상태에서 닫으면 공용 확인 창 `"저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?"`). 수정은 `MANAGER+` 에게 보이는 `[예약 수정]`(카드 맨 위 머리 줄 오른쪽, 왼쪽 제목 `예약 정보`) 으로 폼을 열고, 폼도 같은 머리 줄(제목 `예약 수정`) 오른쪽의 `취소`/`저장` 으로 끝낸다 — 보기·수정의 카드 높이가 달라도 버튼이 위아래로 튀지 않게 카드 위쪽 같은 자리에 둔다(2026.12.24 오너 결정, 폼 하단 버튼 없음). 연락처 옆 국가는 `🇵🇭 필리핀` 처럼(가운데점 없음) 국기 + 한국어 이름. `[지점 이동]` 은 그 아래 별도 줄(이동 가능한 확정 예약에만)(`저장` 은 요청 중·재승인 필요·고객명 오류일 때만 비활성 — Dirty 여부는 보지 않는다).
- **낙관적 락 충돌 배너 (`409 VERSION_CONFLICT` 응답 시):** `"다른 담당자 또는 고객이 예약을 먼저 수정했습니다."` 경고와 함께 **`[최신 데이터 불러오기]`** 버튼을 제공하여 덮어쓰기를 방지하고 재조회·재적용을 유도한다.

#### 기본 정보 및 메모 섹션 (`PATCH /admin/reservations/:id`)
- **수정 가능 필드 (`version` 낙관적 락 필수 전송):** `reservedDate`, `slotTime`, `pax`, `guestName`, `guestPhone`, `internalNotes`, `privateNotes`, 그리고 정원 예외용 `allowOverbooking` + `reason`. ( **지점은 읽기 전용** — `PATCH`로 변경 불가)
- **지점 (읽기 전용) + `[지점 이동]` 버튼 (`CONFIRMED` & `MANAGER+`, 원래·대상 지점 모두 권한 보유 시):** `[지점 이동]` 버튼이 드로어 안 인라인 폼을 연다(별도 `Dialog` 아님).
  - 입력: 대상 지점(현재 지점 제외, 권한 지점만), 날짜·시간(기본값은 현재 값, 대상 지점 잔여 슬롯 표시), `대상 지점 정원 초과 허용` 체크, **이동 사유(`reason`, 5자 이상 필수)**, `[지점 이동 확정]`. 인원은 바꿀 수 없다(`pax` 미전송 — 이동 후 새 예약에서 수정. 이동 폼에서 인원 변경은 구현 예정).
  - 안내: 폼 제목 `지점 이동 (기존 예약 취소 + 새 예약 생성)`. 예약금 보유 건은 `"가승인은 새 예약으로 이전됩니다 (해제·재승인·위약금 없음)"` 를 추가 표시. (고객 이동 안내 메일 발송 문구는 폼에 없다.)
  - `POST /admin/reservations/:id/transfer` (`Idempotency-Key` 포함, `retry: false`, Optimistic UI 금지, 요청에 `version`). 성공 시 새 예약 상세로 시트를 전환한다. 오류는 모두 드로어 상단 오류 배너에 `formatApiError`(`src/api/client.ts`) 문구로 표시하며 자동 재조회는 없다(`409 VERSION_CONFLICT`만 충돌 배너 + `[최신 데이터 불러오기]`): `409 REAUTHORIZATION_REQUIRED` `"새 날짜가 예약금 승인 유효기간을 넘습니다. 원래 날짜로 두거나, 고객이 관리 링크에서 직접 날짜를 변경(카드 재승인)하도록 안내하세요."`, `409 CONFLICT`(이미 취소·만료되어 `CONFIRMED`가 아님) `"현재 상태에서는 처리할 수 없는 요청입니다."`, `409 SLOT_FULL` `"선택한 시간대의 예약 정원이 마감되었습니다. 정원 초과 허용을 체크해 진행할 수 있습니다."`, `400 MAX_PAX_EXCEEDED` `"지점 최대 인원을 초과했습니다. 정원 초과 허용을 체크해 진행할 수 있습니다."`, `409 BRANCH_CLOSED` `"선택한 날짜는 해당 지점 휴무일입니다."`, `409 IDEMPOTENCY_MISMATCH`/`IDEMPOTENCY_IN_PROGRESS` `"처리 중이거나 이미 다른 요청으로 처리되었습니다. 상태를 새로고침해 확인하세요."`, `403 FORBIDDEN_BRANCH` `"접근 권한이 없는 지점입니다."`.
- **인원 변경 결제 대기 (v1.15.0, 2026.12.24 사장님 결정, API `pendingPaxChange`):** 직원이 인원을 예약금이 더 필요한 구간으로 늘리면(예약금 없는 인원 → 예약금 대상 인원, 또는 가승인(`AUTHORIZED`) 예약금보다 큰 구간 — 예: 11 → 21명, 기본 구간표에서는 6 → 10명($50 → $100)도 포함, 금액은 예약 정책의 현재 구간표, `depositUsdForPax`) 예약은 이전 인원 그대로 두고 고객에게 새 예약금 결제 요청 메일이 간다. 1시간 안에 결제하면 새 인원으로 바뀌고, 결제하지 않으면 **아무것도 바뀌지 않는다** (이전 인원 유지, 예약 취소 없음). 고객이 직접 인원을 늘려 결제 중일 때도 API 가 같은 값을 준다. 상세·목록 항목의 `pendingPaxChange: { pax, depositAmountUsd, expiresAt } | null` 이 있으면 드로어 상태 배지 줄에 `인원 변경 결제 대기 8→12명 · HH:mm까지` 배지, 그 아래 호박색 점선 박스(`pending-pax-box`) `인원 변경 결제 대기 · 고객이 $200.00 예약금을 결제하면 12명으로 바뀝니다. HH:mm까지 결제하지 않으면 8명 그대로 유지됩니다.` 를 보인다(테마색 아님). 수정 폼의 안내(`edit-deposit-request-note`)는 `"N명은 예약금 $X 이 필요해 저장해도 인원은 바로 바뀌지 않습니다. … 1시간 안에 결제하면 N명으로 바뀌며, 결제하지 않으면 지금 인원(M명) 그대로 유지됩니다(예약은 취소되지 않습니다). 고객 이메일이 없으면 … 예약 관리 링크를 직접 전달해 주세요."` 이고, 저장 응답에 `pendingPaxChange` 가 있으면 안내 `저장했습니다. 고객이 HH:mm까지 예약금을 결제하면 N명으로 바뀝니다.` 를 띄운다. 수동 예약 등록의 예약금 대상 인원(결제 대기, 1시간 미결제 시 자동 취소)은 바뀌지 않는다. **미납 예약 증원 (2026.12.26 사장님 결정):** 결제 대기·가승인 실패 예약을 늘려 미납액이 오르면 같은 `pendingPaxChange`(기한 = 원래 결제 기한)로 같은 배지·박스를 보이되, 박스 끝 문구는 `HH:mm까지 결제하지 않으면 예약이 자동 취소됩니다(미납 예약금 규칙).`, 수정 폼 안내(`edit-deposit-request-note`)는 `"N명은 예약금 $X이 필요해 저장해도 인원은 바로 바뀌지 않습니다. 고객에게 예약금 변경 안내 메일이 바로 발송되고, 원래 결제 기한까지 새 금액을 결제하면 N명으로 바뀝니다. 기한까지 결제하지 않으면 예약이 자동 취소됩니다. 고객 이메일이 없으면 … 기한 안에 예약 관리 링크를 직접 전달해 주세요."`, 저장 안내 끝에 ` 기한까지 결제하지 않으면 예약이 자동 취소됩니다.` 를 붙인다. 방문 2시간 전부터는 같은 `edit-deposit-too-late` 로 저장을 막는다. 회귀: `tests/e2e/drawer-gaps.spec.ts`
- **인원 변경 시 예약금 규칙 (2026.12.26 사장님 결정, 운영 정책 [console-operations-policy.md](./policies/console-operations-policy.md) 1.1.1절):** 기준은 인원 변경 시점의 현재 구간표다. 증가는 새 인원의 현재 구간 금액이 이미 낸 예약금(또는 미납 청구액)보다 클 때만 그 금액으로 다시 가승인(직원 변경은 결제 요청 메일 + 1시간, 미결제 시 증원 요청만 취소 — 결제 대기·가승인 실패 예약은 원래 결제 기한까지 결제 후 반영, 미결제 시 예약 자동 취소), 같거나 작으면 기존 예약금 유지. 감소는 추가 결제·결제 요청 없음, 낸 예약금 유지(차액 환불 없음), 미납 청구는 새 인원 기준으로 다시 계산. 인원을 바꾸지 않는 변경은 재계산 없음, 구간표 변경은 소급 없음, 방문 2시간 전부터는 예약금이 늘어나는 증가만 막는다. 구간이 금액 순서가 아니거나 비어 있을 수 있으므로 드로어는 구간 순서를 가정하지 않고 `pax > 현재 인원` 이면서 `depositUsdForPax(pax) > 현재 예약금`(예약금 없음이면 0)일 때만 `edit-deposit-request-note`·`edit-deposit-too-late` 를 보인다(예: 5~8·9~19명 구간만 있을 때 예약금 없는 6 → 25명은 안내·제한 없음). 회귀: `tests/e2e/drawer-gaps.spec.ts`
- **변경 문의 표시 (v1.8.0, 대기 상태 대신 표시 — 2026.12.23 사장님 결정):** 예약 상태는 그대로 `확정` 이고, `requiresAltBranch` 템플릿(지점 변경 요청 메일)을 보내면 API 가 `transferRequestedAt` 을 기록한다(지점 이동·취소·노쇼 때 자동으로 지움). 드로어 상태 배지 줄에 `변경 문의중` 배지, 그 아래 회색 점선 박스 `변경 문의중 · 지점 변경 요청 메일 발송 YYYY-MM-DD HH:mm. 손님이 옮기기로 하면 아래 지점 이동, 안 옮기면 해제하세요.` 를 보여 준다. `transferRequestedBranchNameKo` 가 있으면 배지는 `종로점 변경 문의중`, 박스는 `왕비집 종로점 변경 문의중 · …` 으로 문의한 지점을 함께 적는다(v1.17.0). 예약 수정 권한(`canEditReservation`)이 있으면 박스에 `[해제]`(흰 바탕 회색 테두리, 테마색 아님) — 확인 창(`변경 문의 해제`, 메일 발송 없음 안내) 후 `DELETE /admin/reservations/:id/transfer-request`(204 또는 예약 응답, 어느 쪽이든 상세·목록·캘린더 재조회), 성공 안내 `변경 문의 표시를 해제했습니다.`
- **연결 예약 표시:** 새 예약은 `이전 예약: WBJ-… (지점명)` (`transferredFrom`), 원래 예약은 `이동된 예약: WBJ-… (지점명)` (`transferredTo`) 링크를 상태 배지 줄 아래에 표시하며, 클릭 시 해당 예약 상세로 전환한다(권한 여부와 무관하게 항상 링크이며, 권한 없는 지점이면 상세 조회 `4xx` 토스트 후 목록으로 돌아간다).
- **필수 표시·저장 버튼 (v1.12.0, 2026.12.24 사장님 요청):** 예약 수정 폼의 방문 날짜·시간·인원·전화번호·고객명 이름 옆에 빨간 `*`(공용 `RequiredMark`, 수동 예약 폼과 같음). `[저장]` 은 ① 값이 하나라도 바뀌었을 때만 켜지고(날짜·시간·인원·고객명·전화번호·내부/비공개 메모 비교 — `정원 초과 허용` 체크·사유만으로는 켜지지 않음), ② 필수 칸을 비우면(인원 1~100 아님, 고객명·전화번호 빈칸, 정원 초과 체크 시 사유 빈칸) 꺼진다. 미저장 변경 배너·이탈 확인은 정원 초과 체크·사유까지 포함해 그대로 잡는다.
- **방문 날짜 / 방문 시간 / 인원:**
  - 방문 시간 드롭다운은 해당 지점·날짜의 잔여 슬롯을 표시하며 마감 슬롯은 `(마감)` 표기.
  - 인원은 1~100 입력만 막고, 지점 `maxPax` 초과는 서버 `400 MAX_PAX_EXCEEDED` 로 검증한다.
  - **`정원 초과 허용 (사유 필수)` 체크박스 + 사유(`MANAGER+`):** 마감 슬롯이나 지점 `maxPax`를 넘는 인원으로 바꿔야 할 때 체크하고 사유를 입력하면 `allowOverbooking: true` + `reason`을 함께 전송한다(최대 100인, 감사 로그 기록). 체크 시 마감 슬롯도 선택할 수 있고, 사유가 비면 저장을 막는다. 서버 `409 SLOT_FULL` / `400 MAX_PAX_EXCEEDED` 수신 시 드로어 상단 오류 배너에 위 `SLOT_FULL`/`MAX_PAX_EXCEEDED` 문구를 표시한다(100인 초과는 허용 체크로도 불가).
  - **예약금 예약 날짜 연기 시 재승인 필요 범위 및 D-2 이후 예외 조정 안내:**
    - `depositStatus === 'AUTHORIZED'`인 예약의 새 방문일 + 2일이 활성 가승인 만료일(`depositExpiresAt`)을 넘으면 카드 재승인이 필요하다. 관리자는 고객 카드를 새로 승인받을 수 없으므로 클라이언트에서 사전 경고·저장 차단하고, 서버 `409 REAUTHORIZATION_REQUIRED` 수신 시에도 위 `REAUTHORIZATION_REQUIRED` 문구(고객이 관리 링크에서 직접 날짜를 변경(카드 재승인)하도록 안내)를 표시한다. 범위 이내 연기는 그대로 저장된다. *(현재 구현: 판정식은 api와 같게 `(새 방문일 + 2일) 04:00 KST > depositExpiresAt` 이면 재승인 필요. 예약 수정 폼과 지점 이동 폼 모두 날짜를 바꿨을 때만 검사해 빨간 경고를 띄우고 `저장`/`지점 이동 확정` 버튼을 비활성화한다. 지점 이동 폼에는 예약금 보유 시 "가승인은 새 예약으로 이전됩니다" 안내를 함께 표시한다.)*
    - 예약금이 걸린 예약은 **D-2 이후(`daysUntilVisit <= 2`) 위약금 구간에서 고객 날짜 변경(연기)이 제한** 된다. *(인원 축소는 원래 예약금이 유지되므로 제한 대상이 아니다.)* 고객이 D-2 이후 날짜 연기를 문의하면 매장 관리자가 상황을 확인해 콘솔에서 예외 조정(새 방문일 + 2일이 `depositExpiresAt` 이내인 경우만)하거나 `DepositPanel`/상태 변경 `Dialog`에서 취소(`VOID`/`CAPTURE_50`/`CAPTURE_100`) 처리한다. *(D-2 이후에는 고객 날짜 변경도 막혀 있으므로 만료 범위를 넘는 연기는 취소 후 재예약으로 처리한다.)*
- **고객명 / 연락처 (`guestName`, `guestPhone`):** 수정 폼에서 편집(`MANAGER+`). 상세의 라벨은 `연락처`(국가 코드 없음), 값 옆에 고객 국가를 한국어 이름으로(`+821012345678 · 대한민국`, 모르면 생략). 수정 폼의 `전화번호` 는 수동 예약 등록과 같이 국가 번호 선택(`edit-phone-country`) + 번호 칸(`edit-phone`)으로 나뉜다(2026.12.23 사장님 요청 — 이전 `전화번호 (E.164)` 한 칸): 열 때 저장된 E.164 를 국가 번호(같은 번호를 쓰는 나라가 여럿이면 예약의 `guestCountryCode` 우선)와 나머지 번호로 나누고, 저장 때 다시 합쳐 같은 E.164 `guestPhone` 을 보낸다. 바꾼 번호가 E.164 가 아니면 칸 아래 오류와 함께 저장이 막힌다(폼 흔들림). 복사 버튼은 예약번호·이메일·연락처에만 있다(고객명 복사 버튼 없음).
- **고객 이메일 (API 오타 추천·바운스 대응 및 토큰 회전):**
  - 이메일은 읽기 전용 표시 + 복사 버튼(수정 폼에 없음).
  - **교정 박스 (`MANAGER+`, `emailBounceStatus === 'BOUNCED'` 이거나 `suggestedEmail` 이 있을 때만 표시):** 장미색 박스에 `"이메일 반송이 감지되었습니다."` 또는 `"이메일 도메인 오타가 의심됩니다."` + `추천: {suggestedEmail}` 링크(누르면 입력란에 채움, 예: `gmial.com` → `gmail.com`) + 이메일 입력란 + `[교정·재발송]` 버튼.
  - 반송 실패 사유는 박스에 표시하지 않는다(슈퍼 관리자는 발송 이력 타임라인에서 확인). 반송·오타 추천이 없는 예약은 콘솔에서 이메일을 바꿀 수 없다(고객 수정만 가능 — 일반 예약의 직원 이메일 변경은 구현 예정).
  - **`[교정·재발송]`** 버튼 → 공용 확인 창 → `POST .../email/correct-and-resend` 호출:
    - 이메일 주소 갱신 (`emailBounceStatus`는 `email_logs`에서 조회 시 산출되므로 이전 주소의 반송 이력이 있고 새 주소에 반송이 없으면 자동으로 `CORRECTED` 표시)
    - **기존 예약 관리 토큰 폐기 및 새 관리 토큰 재발급(회전)**
    - 새 관리 링크가 포함된 확정 메일 즉시 재발송 (공용 확인 창에 `"기존 예약 관리 링크는 보안상 즉시 무효화되며 새 링크가 발송됩니다"` 안내 명시)
  - **고객 이메일 수정:** 고객도 관리 화면(`/r/:token`, 이메일 링크 또는 예약번호 + 이메일/전화번호 조회로 진입)에서 이메일 주소를 직접 수정할 수 있으며(`PATCH /public/manage/:token`의 `guestEmail`), 이때도 관리 토큰이 회전되고 `emailBounceStatus`는 새 주소 기준으로 다시 산출되며(이전 주소 반송 이력이 있으면 `CORRECTED`, 없으면 `NONE`) 새 주소로 확정 메일이 발송된다(감사 로그 `EMAIL_CORRECT_RESEND`, 행위자 `GUEST`). 고객이 직접 고칠 수 없는 경우(예약번호 분실 등)에 위 직원 교정 기능을 사용한다. 이름·전화번호는 직원만 수정한다.
- **메모 3종 구분:**
  - `고객 요청사항 (읽기 전용)` (`notes`): **읽기 전용** (고객 입력 원문 보존).
  - `프로모션 (예약 시 적용)` (`promoText`, v0.25.0): 고객이 온라인 예약할 때 적용된 지점 프로모션 문구(영문). 값이 있을 때만 표시하며, 지점 설정의 문구를 나중에 바꿔도 이 예약의 값은 그대로다. 메일 템플릿 변수 목록에도 `[[promo]]` 를 추가했다.
  - `내부 메모 (지점 공유)` (`internalNotes`, 수정 폼 라벨 `내부 메모`): `ADMIN`/`MANAGER` 편집 가능(`VIEWER` 읽기 전용) — 매장·본사 텔레그램 알림에 포함된다(별도 안내 라벨은 없음).
  - `비공개 메모 (콘솔 전용)` (`privateNotes`, 수정 폼 라벨 `비공개 메모`): `ADMIN`/`MANAGER` 편집 가능(`VIEWER` 읽기 전용, 관리자 간 열람 권한 분기 없음) — 고객·텔레그램에 공개되지 않는다(별도 안내 라벨은 없음).

#### 예약금(PayPal) · 이메일 · 텔레그램 알림 섹션

1. **단체 예약금 카드 (`DepositPanel` — 예약당 활성 가승인 1건 PayPal Authorize / Void / Partial·Full Capture / Refund):**
   - **노출 조건 (인원 축소 시 예약금 유지):**
     - `depositStatus === 'NA'`이고 결제 이력(`payments[]`)이 없는 일반 예약(예약금 대상 인원 미만, 또는 설정 변경 전에 예약금 없이 만든 예약)은 `"예약금 대상 아님"` 간략 표시(2026.12.26 결정 전 `(1~8인)` 고정 — 시작 인원이 설정값이 되고 소급하지 않으므로 인원 범위는 붙이지 않는다, v1.16.0).
     - **인원이 예약금 대상 인원 미만으로 축소된 예약이라도 `depositStatus === 'AUTHORIZED'`(또는 결제 이력 `payments[]` 존재)이면 `DepositPanel`과 정상 방문 시 `[예약금 환불]` 버튼을 다른 예약금 예약과 동일하게 노출** 한다. *(예약금 구간 내 축소 및 예약금 대상 인원 미만 축소 모두 예약금 감액·자동 `Void` 없이 원래 예약금을 그대로 유지한다.)*
   - **4단계 취소·노쇼 위약금 정책 (`totalAuthorizedAmountUsd` 단일 기준 · 활성 가승인 1건 대상):**
     - **D-3 이전 (`>= 3일`):** 위약금 `0%` → `Void` (`$0`, 수수료 `$0`, 활성 가승인 해제)
     - **D-2 (`2일 전`):** 위약금 `50%` → `Partial Capture` (활성 가승인 `totalAuthorizedAmountUsd × 50%` 승인 + `final_capture: true`, 잔여 50% 자동 해제)
     - **D-1 (`1일 전`) / 당일 취소 (`<= 0일`) / 노쇼 (`NO_SHOW`):** 위약금 `100%` → `Full Capture` (활성 가승인 `totalAuthorizedAmountUsd` `100%` 승인; 노쇼 수동 마킹은 **방문일 기준 2일 이내(D+0 ~ D+1)** 에만 처리)
     - **정상 방문:** 현장 즉시 수동 `Void` 또는 **방문예정일 + 2일부터(`D+2` `00:00 KST` 이후 매시간 배치) 노쇼 미처리 건 자동 `Void`** (`CONFIRMED` 유지, 수수료 `$0`, 활성 가승인 해제)
     - **결제사 매입 및 지점 정산 (수수료 지점 부담):** 노쇼 `100%` `Capture` 및 늦은 취소 `50%`/`100%` `Capture` 금액은 모두 **사용 중인 결제사(PayPal·Stripe)로 매입** 되며, 본사는 **결제 수수료(`providerFeeUsd`)를 제외한 순수령액(`netAmountUsd`)을 지점에 정산** 한다.
   - **`DepositPanel` 표시 항목 (예약당 활성 가승인 1건):**
     - **요약 헤더:**
       - **대표 상태 배지:** `AUTHORIZED` / `CAPTURED` / `VOIDED` / `EXPIRED` / `PARTIALLY_REFUNDED` / `REFUNDED` / `CAPTURE_DECLINED`(승인 거절 — 매장 손실, 재청구 버튼 없음) / `TRANSFERRED`(지점 이동으로 가승인이 새 예약으로 이전됨 — 모든 금전 액션 비활성, `이동된 예약 WBJ-…` 링크 표시) (결제 처리 재시도 중이면 `재시도 중` 배지 병기, `DEAD` 작업 존재 시 경고 배지)
       - **Stripe 카드 저장 후 가승인 (`CARD_SAVED` / `AUTH_FAILED`):** Stripe 예약은 방문일이 3일보다 많이 남았으면 예약 시 카드만 저장하고(잡힌 금액 없음) 서버가 방문 3일 전 12:00 KST에 직접 가승인한다(PayPal 은 기존과 같이 예약 시 가승인). `CARD_SAVED` 는 회색 배지 `카드 등록` + 안내 `"아직 카드에 잡힌 금액이 없습니다. 방문 3일 전에 자동으로 가승인됩니다."` + `가승인 예정액`(`depositAmountUsd`), 결제 건 상태도 `카드 등록` 이다. 그 가승인이 거절되면 예약은 `CONFIRMED` 그대로이고 `AUTH_FAILED` 가 되어 빨간 배지 `가승인 실패` + 안내 `"저장된 카드로 가승인하지 못했습니다. 고객에게 다시 결제해 달라는 메일을 보냈습니다. 방문 3일 전 23:59까지 재결제가 없으면 예약이 자동 취소됩니다."` 를 표시한다(결제 건 상태 `FAILED` `실패`, 고객에게 `DEPOSIT_AUTH_FAILED` 메일, 지점 텔레그램 알림). 두 상태 모두 잡힌 금액이 없으므로 `[예약금 환불]`·`[환불 (Refund)]` 을 노출하지 않고, 취소·노쇼는 예약금 없는 확인 `Dialog`(`ConfirmStatusDialog`)로 처리한다.
       - **결제 대기 (`DEPOSIT_PENDING`, v1.1.0 — v0.18.0~1.0.x 의 `LEGACY_PENDING`·`레거시 대기` 이름 변경):** 예약금을 아직 내지 않은 예약금 대상 예약 — 직원이 예약금 대상 인원(2026.12.26 결정 전 9인 이상)으로 만든 예약(v1.15.0 부터 예약금 없는 인원 → 예약금 대상 인원 수정은 결제 대기가 아니라 `인원 변경 결제 대기`, 4.2절), 이전 홈페이지에서 가져온 이관 예약. 빨간 배지 `결제 대기` + 안내 `"예약금이 아직 결제되지 않았습니다(직원이 만든 예약금 대상 예약 또는 이전 홈페이지에서 가져온 예약 — 2026.12.26 결정 전 문구는 `직원이 만든 9인 이상 예약`). 고객에게 예약금 결제 요청 메일을 보냈고, 결제 기한까지 결제가 없으면 자동 취소됩니다. 직원이 만든 예약의 기한은 생성 후 1시간입니다. 이메일이 없어 메일을 보내지 못했으면 고객에게 결제 링크를 직접 전달해 주세요."` 를 표시하고, 그 아래 API `depositDueAt`(상세·목록 항목, `DEPOSIT_PENDING` 일 때만 값)이 있으면 `결제 기한: MM/DD HH:mm (KST)`(`deposit-due-at`)를 보인다 — 직원 생성 예약은 생성 + 1시간, 이관 예약은 저장된 기한. 잡힌 금액이 없어 예약금 버튼은 `AUTH_FAILED` 와 같이 노출하지 않는다. 고객이 결제하면 일반 예약과 같이 `가승인`/`카드 등록` 으로 바뀐다.
       - **전환기 임시 작업 (`ADMIN` 전용, 이관 예약만 — 레거시 환불 완료 후 박스째 삭제, `LegacyTransitionBox`):** `ADMIN` 이면 예약금 패널 아래(예약금 패널이 없는 예약도 같은 자리)에 회색 박스 `전환기 임시 작업` 을 보인다(`MANAGER`·`VIEWER` 는 박스 없음). 결제 이력에 `provider === 'legacy_squarespace'` 인 건이 있으면(이관 예약) `[Squarespace 환불처리]`·`[환불 완료 처리]` 가, 이관된 예약금 미결제 예약이면 `[Squarespace 결제 확인]` 이 보이고, 보일 버튼이 없는 예약에는 박스 자체가 없다(2026.12.24 — 전에는 모든 예약에 `[카톡 전송]` 이 있어 박스가 항상 보였다).
         - **`[Squarespace 환불처리]` 링크:** 레거시 어드민과 같은 기기별 주소 — 데스크톱 `https://piccolo-algae-tkjr.squarespace.com/config/commerce/orders` 새 탭, Android 는 Squarespace 앱 실행 intent(앱 없으면 Play 스토어), iOS·iPadOS(`Macintosh` + 터치 지원)는 `squarespace-app://`(새 탭 지정 없음, 앱이 없으면 OS 오류). `rel="noopener"`.
         - **`[환불 완료 처리]`** (레거시 결제 상태가 `CAPTURED` 일 때만, Danger 스타일): 확인 `Dialog` `환불 완료 처리`(Squarespace 에서 먼저 환불하라는 안내, PG 요청 없음·되돌릴 수 없음, 고객 메일은 자동 발송되지 않으니 이메일 알림의 `[메일 발송]`(템플릿 메일)으로 보내라는 안내) → `POST /admin/reservations/:id/deposit/legacy-refunded`(`ADMIN` 전용, 다른 예약금 액션과 같이 `Idempotency-Key` 필수 — 응답 유실 시 같은 키로 재시도, 본문 `reason` 은 보내지 않음. `409 LEGACY_REFUND_NOT_ALLOWED` 는 환불 필요 상태가 아니라는 안내, 레거시 `CAPTURED` 에 일반 환불을 보내면 `409 LEGACY_REFUND_MANUAL`) → 결제·예약의 예약금 `REFUNDED`, 상세·목록 쿼리 무효화.
         - **`[Squarespace 결제 확인]`** (v0.23.0, 예약 `depositStatus === 'DEPOSIT_PENDING'` 이고 비공개 메모 첫 줄이 `[이관] 레거시 예약` 인 이관 예약일 때만 — v1.1.0 부터 직원이 만든 결제 대기 예약은 새 사이트에서 결제하므로 버튼 없음, 보조 버튼 스타일 — 테마색 미사용): 고객이 새 사이트 대신 이전 Squarespace 결제 링크로 예약금을 낸 경우. `ModalFrame` 대화상자 `Squarespace 결제 확인`(안내 "이전 Squarespace 결제 링크로 예약금을 받은 경우. 결제 대기를 해제하고 '환불 필요' 상태로 바꿉니다. 리마인더·자동 취소가 멈춥니다.", `받은 금액 (USD)` 입력 — 기본값 `depositAmountUsd`, 0 초과 10000 이하일 때만 `[결제 확인]` 활성) → `POST /admin/reservations/:id/deposit/legacy-paid`(`ADMIN` 전용, 본문 `amountUsd`, `Idempotency-Key` 필수). 오류는 대화상자 안 `DialogError`(`409 LEGACY_PAID_NOT_ALLOWED` 결제 대기 이관 예약 아님, `409 LEGACY_PAID_CHECKOUT_ACTIVE` 새 사이트 결제 진행 중·카드 등록). 성공 시 안내 문구, 상세·목록·시스템 알림 쿼리 무효화 — 결제 이력에 `legacy_squarespace` `CAPTURED` 가 생겨 `환불 필요` 배지와 `[Squarespace 환불처리]`·`[환불 완료 처리]` 가 이어서 보인다.
         - **레거시 `CAPTURED` 표시:** 예약금 배지를 `환불 필요` 로 바꾸고, 결제사로 가는 `[환불 (Refund)]` 를 숨긴다(레거시 `REFUNDED` 는 일반 `전액 환불` 배지).
       - **카카오톡 공유: 삭제 (2026.12.24 오너 결정 "카톡전송버튼 이제 제거해"):** 전환기 박스의 `[카톡 전송]`(`KakaoShareButton`, Kakao JS SDK)을 없앴다. 전환기 박스는 Squarespace 환불처리 링크·환불 완료 처리·Squarespace 결제 확인 중 하나라도 있는 예약(이전 사이트 결제 또는 이관된 예약금 미결제)에만 보이고, 그 밖의 예약에는 박스가 없다.
       - **결제사 표시 (`ADMIN` 전용):** API는 상세 `payments[].provider`(`paypal` / `stripe` / `legacy_squarespace`)를 `ADMIN`(슈퍼 관리자 포함)에게만 주고 `MANAGER`·`VIEWER` 에게는 `null` 을 준다. `provider` 가 있으면 요약에 `결제사` 줄(`PayPal` / `Stripe`)을 표시하고 수수료 라벨·Danger Zone 문구·환불 확인 문구에 실제 이름을 쓴다(`Stripe 수수료`, `예약금` 묶음 안내 `Stripe에 즉시 반영되며…`). `null` 이면 `결제사` 줄을 숨기고 같은 자리에 중립 단어 `결제사` 를 쓴다(`결제사 수수료`, `결제사에 즉시 반영되며…`). 수동 예약 모달 안내와 `PAYMENT_PROVIDER_ERROR` 오류 문구에도 결제사 이름을 쓰지 않는다.
       - **가승인액 (`totalAuthorizedAmountUsd`):** 현재 활성 가승인 1건(`INITIAL` 또는 증원 재가승인 `INCREMENTAL`)의 `authorized_amount` (위약금 50%/100% 산정의 단일 기준 금액)
       - **승인·환불·정산 금액 (승인 완료·환불 건):** **실승인액 (`capturedAmountUsd`)**, **환불액 (`refundedAmountUsd`)**, **결제 수수료 (`providerFeeUsd`, v1.2.0 전 `paypalFeeUsd`, 화면 라벨 `{결제사} 수수료`)**, **지점 정산액 (`netAmountUsd`)** 을 나란히 표시하여 본사 승인·전액/부분 환불 및 수수료 차감 순수령액(수수료 지점 부담)을 투명하게 확인한다.
       - **가승인 만료일 (`depositExpiresAt`, 활성 가승인의 `expiresAt`):** KST 표기 + 잔여 일수(`D-12`). 날짜 연기 재승인 규칙으로 방문·노쇼 처리 전 만료는 정상적으로 발생하지 않으므로 별도 만료 임박 경고는 두지 않으며, 이상 상황으로 만료된 경우(`EXPIRED`) 빨간 `가승인 취소` 배지 + `"가승인이 만료되어 예약금 처리를 할 수 없습니다. 필요하면 재예약을 안내하세요."` 문구(금전 버튼 없음)를 표시한다.
       - **미해제 방문 완료 건 자동 해제 안내:** 방문 예정일이 경과했으나 아직 `CONFIRMED` + `AUTHORIZED` 상태인 미해제 건에는 **`"방문일+1 밤 12시에 해제 예정 (방문일+1 까지 노쇼 처리 가능)"`** 안내 문구를 표시한다(자동 해제 전까지 현장 즉시 `[예약금 환불]` 실행 가능).
     - **결제 상세 (활성 결제 건 + 이력 `payments[]`):**
       - 현재 활성 결제 건을 상단에 표시하고, 고객 증원·날짜 연기 재가승인으로 교체된 이전 가승인은 접힌 이력으로만 표시한다(활성 가승인은 항상 최대 1건). 교체된 이전 가승인은 즉시 `VOIDED`가 되지 않고 PayPal 해제 작업이 끝날 때까지 **`VOID_PENDING`(화면 표기 `취소 대기`)** 이며, 해제 성공 시 `VOIDED`로 바뀐다.
       - 각 항목 표시 정보: **구분(`INITIAL` → `최초 가승인` / `INCREMENTAL` → `추가 가승인(증원·날짜 연기)`)**, **금액(`authorizedAmountUsd`)**, **상태(`status`)** (`CREATED` / `CARD_SAVED` `카드 등록` / `AUTHORIZED` / `VOID_PENDING` `취소 대기` / `VOIDED` / `CAPTURED` / `PARTIALLY_REFUNDED` / `REFUNDED` / `CAPTURE_DECLINED` / `EXPIRED` / `FAILED`), **만료일(`expiresAt`, KST)**, **`captureReason`** (`NO_SHOW` / `LATE_CANCEL_50` / `LATE_CANCEL_100` / `ADMIN_MANUAL`), **`penaltyRate`** (`0%` / `50%` / `100%`), 승인·환불 완료 시 **실승인액(`capturedAmountUsd`) · 환불액(`refundedAmountUsd`) · 수수료(`providerFeeUsd`) · 지점 정산액(`netAmountUsd`)**, 식별자(`orderId` / `authorizationId` / `captureId` / `refundId` 복사 가능, **슈퍼 관리자 전용** — 그 외 역할은 식별자 줄 자체가 없음. 화면 표시만 제한하며 API 응답에는 그대로 포함), 처리 시각(`authorizedAt` / `voidedAt` / `capturedAt` / `refundedAt`).
     - **금전 액션 버튼 (활성 결제 건 1건 대상 · Optimistic UI 절대 금지 · `retry: false` · `Idempotency-Key` 포함):**
       - **`[예약금 환불]`** (`depositStatus === 'AUTHORIZED'` & `MANAGER+`, 예약 상태 `CONFIRMED`·`CANCELLED`·`NO_SHOW`, **인원이 예약금 대상 인원 미만으로 축소된 예약도 동일 노출** ):
         - 정상 방문 고객 확인 시 현장에서 즉시 실행하는 단독 버튼 (`POST /admin/reservations/:id/deposit/void` — 활성 가승인 해제). `CANCELLED`·`NO_SHOW` 인데 가승인이 남은 건(취소·노쇼 때의 해제·승인 작업 실패)도 이 버튼으로 해제한다.
         - **예약 상태는 바꾸지 않으며** , 확인 `Dialog`에 가승인액(`totalAuthorizedAmountUsd`), `"실제 청구가 일어나지 않아 수수료는 $0입니다. 예약 상태는 바뀌지 않습니다. 카드사 실제 해제는 3~7영업일이 걸릴 수 있습니다."` 문구, 메모(선택) 입력, `[예약금 환불]` 표시.
       - **`[노쇼 위약금 승인]`** (`status === 'NO_SHOW'` & `depositStatus === 'AUTHORIZED'` & `MANAGER+`): 노쇼 확정 때의 승인 작업이 실패해 가승인이 남은 건을 다시 승인하는 버튼(`POST /admin/reservations/:id/deposit/capture` — 100%, 예약 상태 유지). 확인 `Dialog` `노쇼 위약금 승인`(가승인액 100% 승인·되돌릴 수 없음·고객 승인 메일과 지점·통합 예약알림 텔레그램 안내, 메모 선택).
         - 직원이 현장에서 즉시 해제하지 않더라도 방문일 D+1까지 노쇼 처리가 없으면 방문예정일 + 2일(`D+2` `00:00 KST` 이후 매시간 배치)에 시스템이 정상 방문으로 판단해 자동 `Void`(수수료 `$0`) 처리하며, 그전까지는 미해제 방문 완료 건에 `"방문일+1 밤 12시에 해제 예정 (방문일+1 까지 노쇼 처리 가능)"` 안내 문구와 함께 수동 `[예약금 환불]` 버튼을 유지한다.
       - **`[예약 취소]` → 이중 확인 `Dialog` `예약 취소 + 예약금 처리`** (`depositStatus === 'AUTHORIZED'` & `MANAGER+`):
         - 기본은 4단계 위약금 정책 그대로 적용되어 현재 **KST D-Day (`daysUntilVisit`) 기준 정책 기본값** (`D-3+`: `VOID` 100% 해제, `D-2`: `CAPTURE_50` 50% 승인, `D-1/당일`: `CAPTURE_100` 100% 승인)을 자동 선택·제안하며, **항상 총 가승인액(`totalAuthorizedAmountUsd`) 단일 기준** 으로 각 옵션별 예상 승인액(`$0` / `totalAuthorizedAmountUsd × 50%` + `final_capture: true` 잔여 자동 해제 / `totalAuthorizedAmountUsd × 100%`)을 실시간 표시한다.
         - **`MANAGER` 이상 (`ADMIN` 및 할당 지점 `MANAGER`)** 은 0~2일 전에도 예외 사유를 입력한 뒤 선택사항(라디오 그룹)에 따라 **전액 해제 (`VOID`, 청구 없음)** / **50% 승인 (`CAPTURE_50`)** / **100% 승인 (`CAPTURE_100`)** 중 하나를 **명시 선택** 하고 **사유(`reason`)를 필수 입력** 하여 실행할 수 있다(`PATCH .../status` `{ status: "CANCELLED", depositAction: "VOID" | "CAPTURE_50" | "CAPTURE_100", reason, version }`).
         - 정책 기본값과 다른 예외 옵션 선택 시(예: 0~2일 전 `VOID` 또는 `CAPTURE_50` 선택) `"정책 기본값과 다른 예외 처리입니다. 예외 사유를 명확히 기록하세요"` 경고 배너 노출.
       - **`[노쇼 확정]` → 이중 확인 `Dialog` `노쇼 확정 + 예약금 승인` (Capture)** (`depositStatus === 'AUTHORIZED'` & `MANAGER+`):
         - 매장 직원은 **방문일 기준 2일 이내(D+0 ~ D+1)** 에만 수동 노쇼 마킹을 수행하면 되며(`D+2` 자동 `Void` 실행 후에는 승인 불가), 10분 지각 유예 확인 체크박스 + 이중 확인 `Dialog`(예약자명·방문일시· **가승인액 `totalAuthorizedAmountUsd` 100% 전액 승인** 확인) + **노쇼 사유 필수 입력** 후 실행 (`PATCH .../status` `status: "NO_SHOW", depositAction: "CAPTURE_100", reason, version` — 별도 승인 엔드포인트 없음).
       - **`[환불 (Refund)]`** (`depositStatus === 'CAPTURED'` & **`MANAGER+` (`ADMIN` 및 할당 지점 `MANAGER`)** ):
         - 승인 완료(`CAPTURED`) 건의 오조작 정정 또는 사후 위약금 감면·면제용 사후 수동 환불 버튼 (`POST /admin/reservations/:id/deposit/refund` — 승인 완료된 활성 결제 건 환불, Optimistic UI 금지, `retry: false`).
         - 클릭 시 이중 확인 `Dialog`에서 **전체 환불 (`100%`)** 또는 **부분 환불 (`50%`)** 을 라디오 옵션으로 명시 선택하고, 선택 비율에 따른 예상 환불액 확인 및 **환불 사유(`reason`) 필수 입력** 후 실행한다.
         - 처리 완료 시 전체 환불(`100%`)은 `REFUNDED`, 부분 환불(`50%`)은 **`PARTIALLY_REFUNDED`** 배지로 전환되며 `DepositPanel`에 누적 환불액(`refundedAmountUsd`)과 **환불 시 반환 수수료 (`refundedFeeUsd`)** · **최종 부담 수수료 (`providerFeeUsd - refundedFeeUsd`)** · **환불 후 정산액 (`netAmountUsd - refundedAmountUsd + refundedFeeUsd`)** 을 표시한다(PayPal 미보고 시 `-`). 2단계 확인에 "승인 때 낸 {결제사} 수수료는 전부 돌아오지 않을 수 있습니다" 안내를 둔다. `VIEWER` 및 미할당 지점 `MANAGER`에게는 숨김 처리.
     - **결제 처리 실패 (서버 자동 재시도) 및 타임아웃 복구:**
       - 금전 액션은 예약 상태 변경과 결제 작업이 서버 대기열(`outbox_jobs`)에 함께 커밋된 뒤 실행되므로, PayPal 호출이 실패해도 응답은 `200 OK` + `depositProcessing: "RETRYING"`이며 **서버가 자동으로 재시도** 한다. 결제 상세에 `재시도 중`(다음 시도 시각·오류 사유 포함) 상태를 표시하고, 같은 금전 버튼은 다시 누르지 않도록 비활성화한다.
       - 재시도 한도를 넘긴 `DEAD` 작업(상세 `depositJobs[]` 첫 항목 — 최근 갱신순)은 패널에 **실패 안내** `{작업} 실패 · {실패 시각 KST}`(작업: `예약금 해제`·`예약금 승인`·`예약금 환불`) + 오류(`lastError` 3줄, 전문은 툴팁) + `아래 [{버튼}] 버튼으로 다시 처리하세요.`(해제 → `[예약금 환불]`, 노쇼 승인 → `[노쇼 위약금 승인]`, 환불 → `[환불 (Refund)]`, 그 버튼이 화면에 있을 때만 — `VIEWER`·미할당 지점 `MANAGER` 는 안내 문구 없음)를 표시한다. `[재시도]` 버튼은 없다(API `deposit/retry` 삭제). 직원은 원래 버튼을 다시 누르고, 서버가 같은 작업을 되살려 다시 실행한다(PayPal·Stripe 공통). 처리 완료는 SSE `PAYMENT_CHANGED` 이벤트로 자동 갱신된다.
       - 네트워크 타임아웃 등으로 응답을 수신하지 못한 경우 `"결제 처리 결과를 확인할 수 없습니다. 중복 클릭하지 말고 상태를 새로고침하세요"` 안내 + `[상태 재조회]` 버튼 제공.
     - **현재 구현 (콘솔 `DepositPanel` · `DepositStatusDialog`):**
       - **화면 용어 (확정):** 영문 코드(`VOID`/`CAPTURE_50`/`CAPTURE_100`, `INITIAL`/`INCREMENTAL` 등)는 화면에 쓰지 않는다. "매입"은 목록 예약금 필터 묶음 이름에만 쓴다(2026.12.16 사용자 결정, 배지·상세는 `승인`). 예약금 상태 표시(`depositLabel`, 목록·드로어 공통): `가승인 $200.00` / `부분 승인 ($200.00 중 $100.00)` / `승인 $200.00` / `가승인 취소`(무료 취소·방문 후 해제·기한 만료·지점 이동 이전 — 청구 없음) / `승인 거절` / `카드 등록`(`CARD_SAVED`) / `가승인 실패`(`AUTH_FAILED`) / `레거시 대기`(`LEGACY_PENDING`). 금액은 API의 `depositAmountUsd`·`depositCapturedAmountUsd` 로 표시한다. 목록 예약금 필터는 위 4번의 6묶음(`N/A`·`대기`·`가승인`·`승인 거절`·`환불`·`매입`)이다. 처리 옵션은 `가승인 취소`(청구 없음) / `부분 승인 (50%)`(위약금 50% 청구) / `승인 (100%)`(위약금 전액 청구). 관리자 수동 환불(오조작 승인 복구) 건은 `부분 환불`·`전액 환불` 로 따로 표시하며 `부분 승인`·`가승인 취소`와 합치지 않는다.
       - `DepositPanel`은 드로어 본문에 항상 표시되며 `VIEWER`·미할당 지점 `MANAGER`는 읽기 전용(요약·결제 상세·이력만, 금전 버튼 숨김)이다. 메일 발송 목록은 모든 역할에 보이고 텔레그램 기록·항목 상세는 슈퍼 관리자 전용이며(아래 3번), 메일 발송·이메일 교정 버튼만 `MANAGER+`(할당 지점)에게 보인다. 예약금이 없는 예약은 `"예약금 대상 아님"` 한 줄만 표시한다(2026.12.26 결정 전 `1~8인` 고정 문구 `"예약금 대상 아님 (1~8인)"` — 위 참고, v1.16.0).
       - 요약: 상태 배지, 가승인액, 가승인 만료(KST + `D-n`), (`ADMIN` 만) 결제사, 카드(`payments[].cardBrand`·`cardLast4` 가 있으면 `VISA •••• 4206` 형식, 모든 역할. 카드 번호 전체는 서버에도 없다), 승인 건이 있으면 실승인액·환불액·`{결제사} 수수료`·지점 정산액. `CARD_SAVED` 는 가승인액 대신 `가승인 예정액`(`depositAmountUsd`)을 표시한다. 결제 상세는 최신 결제 건 1건을 펼쳐 보이고(구분·금액·상태·`captureReason`·`penaltyRate`·금액 4종·처리 시각·식별자 복사 버튼) 나머지는 `이전 가승인 이력 (N)`으로 접는다. 방문일이 지난 `CONFIRMED` + `AUTHORIZED` 건은 `"방문일+1 밤 12시에 해제 예정 (방문일+1 까지 노쇼 처리 가능)"`을 표시한다.
       - 상태 변경: Danger Zone 상태 버튼 이름은 예약금 여부와 관계없이 `[노쇼 확정]`·`[예약 취소]` 이며, `AUTHORIZED` 예약금이 있는 `CONFIRMED` 예약에서는 이 버튼이 `DepositStatusDialog`(제목 `노쇼 확정 + 예약금 승인`·`예약 취소 + 예약금 처리`)를 열어 예약금 처리를 안내·선택하게 한다(예약금이 없으면 `ConfirmStatusDialog`, 노쇼 제목·실행 버튼도 `노쇼 확정`). 취소는 KST D-Day 정책 기본값을 미리 선택하고 세 옵션의 예상 승인액을 함께 보여 주며, 기본값과 다른 선택 시 예외 경고를 띄운다. 노쇼는 항상 `CAPTURE_100`이며 10분 지각 유예 확인 체크박스가 필요하다. 사유는 두 경우 모두 5자 이상 필수이고, `[다음]` → 요약 문구 확인 → `[실행]` 2단계로 확정한다(요청 본문에 `depositAction`·`reason`·`version`). `[노쇼 확정]` 버튼은 예약금 여부와 무관하게 방문 시각 +10분 ~ 방문일 D+1(KST) 밖에서는 비활성화되며, 이때 버튼 아래에 가능 구간 안내 문구를 항상 표시한다(툴팁만으로 안내하지 않는다). `DepositStatusDialog` 의 `[다음]` 이 비활성인 동안에는 사유 입력란 아래에 충족 조건 목록(`사유 n/5자 이상`, 노쇼는 `지각 유예·연락 두절 확인 체크`)을 미충족·충족 색으로 표시한다.
       - Void 확인 `Dialog`(가승인액·수수료 $0·예약 상태 유지 안내, 메모 선택), 노쇼 위약금 승인 `Dialog`(가승인액 100%·되돌릴 수 없음, 메모 선택)와 Refund `Dialog`(100%/50% 라디오 + 예상 환불액, 사유 5자 이상, 2단계 확인). 요청 오류는 `Dialog` 안에 표시한다(`409 CONFLICT`의 `details.reason` `ALREADY_PROCESSED`/`INVALID_DEPOSIT_STATE`, `IDEMPOTENCY_MISMATCH`/`IN_PROGRESS`, `VERSION_CONFLICT` 등 문구 매핑).
       - `Idempotency-Key`(void·capture·refund): 사용자 동작(버튼 종류)별로 키 1개를 유지한다. 같은 내용으로 다시 보내면(타임아웃 후 재시도·연속 클릭) 같은 키를 재사용해 서버가 최초 결과를 돌려주고, 성공 또는 `409 IDEMPOTENCY_MISMATCH` 시 새 키로 바꾸며, 내용(비율·사유)이 바뀌면 새 키를 쓴다.
       - 응답이 `depositProcessing: "RETRYING"`이면 안내 문구와 `재시도 중` 배지를 띄우고 같은 금전 버튼을 비활성화한다. 예약금 상태가 바뀌거나(SSE `PAYMENT_CHANGED` 재조회) 현재 작업이 실패(`DEAD`)로 바뀌면 해제된다. 새로고침 후에는 `depositJobs[]` 에 `PENDING`/`RUNNING` 작업이 있을 때만 `재시도 중` 으로 보고 금전 버튼을 막는다(`CANCELLED`/`NO_SHOW` 인데 `AUTHORIZED` 가 남은 것만으로는 막지 않는다 — 실패 건을 원래 버튼으로 다시 처리하기 위해).
       - 결제 작업 표시: 상세 응답 `depositJobs[]`(예약금 결제 작업 `paymentJobType`: `PAYMENT_VOID`·`PAYMENT_CAPTURE`·`PAYMENT_REFUND` — PayPal·Stripe 공통, 최근 갱신순. v1.2.0 부터 읽으며 API 1.4.0 이 함께 보내는 옛 `jobType`(`PAYPAL_*`)·`paypalFeeUsd` 는 쓰지 않음) 첫 항목이 `DEAD` 이면 `결제 처리 실패` 경고 배지와 위 실패 안내를 표시하고, 원래 금전 버튼은 막지 않는다(그 버튼으로 다시 처리). 더 최근 작업이 끝났으면 지난 `DEAD` 는 표시하지 않는다. `PENDING`/`RUNNING` 작업이 있으면 `재시도 중` 배지와 시도 횟수·다음 시도 시각(`nextAttemptAt`, KST)·오류를 표시하고 금전 버튼을 숨긴다(서버도 `409 DEPOSIT_JOB_IN_PROGRESS` 로 막는다 — 안내 `"이 예약금의 결제 처리가 아직 진행 중입니다…"`). 응답을 받지 못하면 `Dialog`와 드로어 상단에 위 타임아웃 문구 + `[상태 재조회]`를 표시한다.

2. **고객 응대 이메일 카드 (`emailLogs` 통합):**
   - **수동 템플릿 메일 발송 `Dialog` (`POST .../email/send-template`):**
     - 드롭다운에서 **직원 수동 템플릿** (`mail_templates`, `templateId`) 또는 상단 고정 옵션 **`확정 메일 재발송`** (`systemTemplate: "BOOKING_CONFIRMED"`, API 코드 내 영문 자동 발송 템플릿 그대로 렌더링) 중 하나를 선택한다. 요청 본문은 `{ "templateId": ... }` 또는 `{ "systemTemplate": "BOOKING_CONFIRMED" }` 중 정확히 하나만 보낸다.
     - 선택한 수동 템플릿의 **`requiresAltBranch === true`** 인 경우 **대체 지점 선택 드롭다운** 을 자동 노출(필수)한다.
     - 스레드 ID 제약 없이 트랜잭션 이메일 API로 직접 발송한다.
   - **발송·바운스 이력 타임라인:** 해당 예약의 `emailLogs` 목록(발송 시각, 유형/템플릿명, 수신자, 상태 배지 `SENT`/`DELIVERED`/`BOUNCED`/`FAILED`, 에러 사유) 표시.

3. **텔레그램 직원 알림 (자동 발송 전용, `telegram_logs` 채널별 추적):**
   - **예약 알림 (지점 + `통합 예약알림`):** 신규 예약 확정·변경·취소·정상 예약금 해제·승인, 예약금 매입(위약금 승인) 거절 `CAPTURE_DECLINED`, 예약금 환불 완료, 저장카드 가승인 재시도 중단(예약금 가승인 실패) 시 백엔드가 해당 지점 채널(`BRANCH`, `branches.telegramChatId`) + `통합 예약알림` 채널(`HQ`, `telegram_channels`) 2곳으로 동시 자동 발송한다.
   - **`시스템알림` (`ALERT`, `telegram_channels`, 관리자용 운영 알림, 2026.12.18):** 가입 승인 대기·7일 리마인더·가입 승인 완료·거절, 고객 메일 반송, 지연 승인 자동 해제, 가승인 미확정(결제사 오류). `ALERT` 가 비어 있으면 제목을 유지한 채 `통합 예약알림` 으로 폴백한다.
   - **DEV 채널 (콘솔 비노출):** outbox `DEAD`(`[배치] 알림 발송 작업 - 최종 실패`), PG-DB 불일치(`[예약] 예약금 - PG·DB 불일치`), 백업·배치·공휴일 동기화 실패, 디스크·컨테이너 경고, PayPal 가승인 만료(`[예약] 예약금 - PayPal 가승인 만료`), API 서버 시작·종료 등 기술 알림은 슈퍼 관리자(개발자)만 보는 DEV 채널(서버 환경변수 `TELEGRAM_CHAT_ID_TEST`, 비어 있으면 `시스템알림` 으로 폴백)로 간다. 운영 서버 발송분은 앞에 `[PROD]` 가 붙는다(아래 제목 형식, [notification-and-template-policy.md](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/docs/policies/notification-and-template-policy.md) 1.2절). (`privateNotes`는 페이로드에서 제외)
   - **제목 형식 (2026.12.18):** `시스템알림`·DEV 채널 메시지 제목은 `[분류] 대상 - 상태` 이고, 환경 접두어 `[PROD]`/`[DEV]`/`[LOCAL]` 이 맨 앞에 붙는다(예: `[PROD] ✅ [배포] 콘솔 - 성공`). 분류는 **`[예약]`** (예약 알림방 밖으로 가는 예약금 관련 알림), **`[어드민]`** (가입 신청 승인대기·승인·거절), **`[서버]`**, **`[배치]`**, **`[배포]`** 다. 지점·통합 예약알림 메시지 제목은 그대로다(`🟢 [지점] 신규 예약`).
   - **지점 약칭:** 예약 알림 제목의 `[지점]` 은 지점명에서 `왕비집 명동…` 이면 `왕비집 명동` 을, 그 밖에는 `왕비집` 을 뗀 이름이다(예: `본점`·`중앙점`·`2호점`, `육호점`·`종로점`·`한식 중앙점`·`한식 을지로점`·`한식 명동점`, 예외로 왕비집 시청무교점은 `시청점`). 어드민 GNB `예약 알림`·`시스템 알림` 목록의 지점 표기도 같은 약칭을 쓴다(v1.14.2, `utils/branchName.ts` `shortBranchName` — API 와 같은 규칙, 오너 요청 2026.12.24 "통일성 지켜").
   - **요약 상태:** 드로어에는 텔레그램 상태 배지(`telegramStatus`)를 표시하지 않는다(2026.12.15 제거). 실패 건은 GNB 알림 `failedTelegram` 과 슈퍼 관리자 타임라인으로 확인한다.
   - **슈퍼 관리자 외 (2026.12.15, 현재 구현):** `최근 메일 발송`(`lastEmailSentAt`, 없으면 회색 `발송 내역 없음` — v1.12.0, 이전 `—`) 아래에 메일 발송 목록(시각 · `[메일] {템플릿 이름}` · 상태)을 표시한다. 템플릿 이름(v1.8.1, 2026.12.23 오너 요청 "템플릿 이름으로 보이게" — 예전엔 `MANUAL`·`VISIT_REMINDER` 같은 코드)은 콘솔이 템플릿 목록(`GET /admin/mail-templates`·`GET /admin/system-mail-templates`, `VIEWER`+, 메일 템플릿 탭과 같은 캐시)에서 기록의 `templateId`·`systemTemplateCode` 로 찾는다(API·기록은 ID·코드만 가짐). 목록에 없는 수동 템플릿(삭제됨, `templateId` 가 `null`)은 `수동 메일`, 모르는 시스템 코드는 코드 그대로. 대체 지점 템플릿으로 보낸 메일은 뒤에 `(대체 지점: {지점명})` 을 붙인다(v1.9.0, API `altBranchId` 를 드로어가 가진 지점 목록 — 메일 발송 창의 대체 지점 선택과 같은 목록 — 에서 찾음, 목록에 없으면 생략). 예: `[메일] 지점 변경 문의 (대체 지점: 왕비집 종로점)`. API는 슈퍼 관리자가 아니면 `emailLogs` 를 요약 필드(`id`·`status`·템플릿/시스템 코드·기록/발송 시각)만으로 주고 `telegramLogs` 는 빈 배열로 준다 — 항목은 클릭할 수 없고(버튼 아님, 상세 `Dialog` 없음) 텔레그램 기록은 보이지 않는다. 콘솔은 상세 필드(수신자·제목·오류 등)를 선택 값으로 다뤄 두 응답 형태를 모두 표시한다.
   - **발송 이력 타임라인 (슈퍼 관리자, 현재 구현):** 이메일(`emailLogs[]`)·텔레그램(`telegramLogs[]`) 기록을 최신순 한 목록으로 최근 5건 표시하고 `[전체 보기 (N)]` 로 펼친다. 항목은 줄바꿈되며 오류 메시지를 함께 보여 주되 제공사 전체 응답(최대 8KB)은 3줄로 요약하고(마우스 오버 시 전문), 클릭 시 API가 준 모든 필드(상태·템플릿·수신자·제목·발송 업체·오류/응답·발송/반송/기록 시각 등)와 원본 JSON을 상세 `Dialog`로 연다(ESC는 상세 → 드로어 순으로 닫힘).
   - **채널별 발송 이력 (`telegramLogs[]`):** `BRANCH`(지점 채널)·`HQ`(`통합 예약알림` 채널)·`ALERT`(`시스템알림` 채널, 해당 시)·`DEV`(DEV 채널, 해당 시) 각각의 발송 상태, 발송 시각, 실패 시 오류 메시지를 분리 표시하여 부분 실패(`PARTIAL_FAILED`) 시 어느 채널이 실패했는지 즉시 식별할 수 있다(원본 로그는 슈퍼 관리자에게만 반환되므로 슈퍼 관리자 전용).
   - **수동 재발송 없음 (2026.12.15):** 텔레그램은 자동 발송만 하고 콘솔에서 수동 재발송하지 않는다(2026.12.15, `[텔레그램 재발송]` 버튼·드로어 텔레그램 상태 배지·`최근 텔레그램 발송` 제거). 발송 결과는 슈퍼 관리자가 발송 로그 타임라인으로 확인한다. 콘솔은 `POST /admin/reservations/:id/notify/telegram` 을 호출하지 않는다.

---

### 4.3 캘린더 뷰 (`/calendar`, `ViewCalendar` 계승·재구축)

페이지네이션 한계 없이 월·주·일 전체 예약과 슬롯 정원을 조회할 수 있도록 **전용 집계 API(`GET /admin/calendar`)** 로 자체 캘린더 뷰를 구현한다.

**연동 API:** `GET /admin/calendar` (`view=month|week|day`, `dateFrom`, `dateTo`, `branchIds`, `status`), `GET /admin/branches`, `PATCH /admin/slots/overrides`

- **전용 API(`GET /admin/calendar`) 응답 구조:**
  - **월간(`view=month`):** 페이지네이션 없이 범위 내 모든 날짜의 `days[]`(`date`, `totalReservations`, `totalPax`)와 권한(필터) 내 모든 지점의 지점별 집계 `byBranch[]`(`confirmedCount`, `pendingPaymentCount`, `noShowCount`, `cancelledCount`, `totalPax`, `authorizedDepositCount`, `bookedTeams`, `slotCapacity`, `hasSlotOverride`)를 경량 반환.
  - **주간/일간(`view=week|day`):** 날짜별 `slots[]` — `slotTime`, 유효 정원(`effectiveCapacity`), 점유 팀 수(`bookedTeams`), 정원 출처(`source`: `OVERRIDE` / `DEFAULT` / `OPERATING_HOURS`), 해당 슬롯의 예약 칩 목록 `reservations[]`(`id`, `reservationCode`, `branchId`, `branchNameKo`, `guestName`, `pax`, `status`, `depositStatus`, `isRead`)를 한 번에 반환.
- **상단 컨트롤 바:**
  - 뷰 모드 전환: **월간(Month)** / **주간(Week)** / **일간(Day)** (URL Search Params 유지). 기본 뷰는 데스크톱 **월간** , 휴대폰(768px 미만) **일간** (오늘)이며 버튼 순서는 기기와 상관없이 같다. URL 에 `view` 가 있으면 그 뷰로 연다(뷰 버튼을 누르면 `view` 를 항상 URL 에 남긴다 — 생략 시 기본 뷰가 기기마다 다르기 때문).
  - 지점 선택: `전체 지점(허용 범위)` 또는 개별 지점 선택
  - 날짜 이동 (`◀`, `오늘`, `▶`, 화면 범위를 `dateFrom`·`dateTo`로 변환) 및 상태 필터(`status`, 기본 `CONFIRMED,NO_SHOW` — 취소 건 표시/숨김 토글)
- **월간 뷰:**
  - 각 날짜 셀에 예약 건수·총 인원수(`totalReservations` / `totalPax`, 표기 `12팀 · 48명` — 640px 미만은 칸이 좁아 `12팀` / `48명` 두 줄(2026.12.23, 글자가 한 자씩 세로로 꺾이던 문제), 예약이 있는 지점은 최대 3곳까지 지점별 건수), 단체 예약금 건수(`authorizedDepositCount`) 표시(날짜별 정원 변경 `임시 지정` 표시는 v0.27.0 에서 제거 — `hasSlotOverride` 는 읽지 않음).
  - 날짜 클릭 시 해당 일자의 **일간 뷰** 로 드릴다운.
  - 격자는 월~일 한 주 단위로 채운다: 첫 주·마지막 주의 빈칸에 이전 달·다음 달 날짜를 흐리게(`data-outside`) 보여 주고 그 날짜의 예약도 같이 받는다(조회 범위 = 격자 첫 월요일 ~ 마지막 일요일, API 월간 42일 상한 안, v1.11.0).
- **공통 (v1.11.0):** 공휴일(`GET /admin/holidays?year=` 의 `isActive` 인 날)은 일요일처럼 빨강 — 월간 날짜 숫자, 주간 날짜 머리글, 일간 기간 표시(공휴일 이름 붙임), 마우스를 올리면 이름. 토요일은 파랑. 설정 → 공휴일 관리와 같은 쿼리 키라 그 화면에서 바꾸면 캘린더도 갱신된다. 주간은 항상 월요일~일요일(URL `date` 가 속한 주). 가운데 이동 버튼 글자는 월간 `이번 달`·주간 `이번 주`·일간 `오늘`(너비 고정이라 바꿔도 화살표가 움직이지 않음).
- **주간 / 일간 뷰 (슬롯 잔여 시각화):**
  - 세로축: 지점 슬롯 목록(`slot_defaults`) 시간대(`slotTime`: `"11:30"`, `"11:40"`, ... **10분 단위** , 여러 지점이면 합집합이며 해당 지점에 없는 시간대 셀은 비움), 가로축: 날짜(주간 7칸) 또는 지점(일간). 일간·주간은 같은 표(`SlotGrid`)를 쓰며 예약이 없어도 모든 시간대를 보여 주고 정각 행에 굵은 구분선을 둔다(접지 않음). 정원은 `GET /admin/slots/effective`(주간은 7일 범위 한 번)로 받아 셀마다 `영업 외`(회색)·`마감`(빨강)만 표시한다. 주간 칸은 선택한 지점을 합쳐 보여 주므로 모든 지점이 영업 외일 때만 `영업 외`, 받을 수 있는 지점이 하나도 없을 때만 `마감` 이고, 지점이 여럿이면 예약 칩에 지점명을 붙이며 날짜 머리글에 그날 팀 수를 둔다. 표 왼쪽 위 칸은 비워 두고(팀·인원 합계 없음), 기간의 팀 수(`N팀`)는 모든 뷰에서 페이지 제목의 기간 배지 오른쪽에 둔다(일간 그날, 주간 7일 합, 월간은 격자에 보이는 이전·다음 달 날짜를 빼고 그달 예약만). 휴대폰에서는 시간 열을 고정하고 옆으로 밀어 본다.
  - (원 설계 — 2026.12.14 숫자 제거, 아래 현재 구현) 각 시간대 셀에 **점유/정원 현황** (`bookedTeams` / `effectiveCapacity`) 표시: 예) `1 / 1팀` (현재 기본 1팀 운영, 여유 초록, 마감 빨강, 브레이크타임/휴무(`source = OPERATING_HOURS`) 회색; 날짜별 정원 변경(`source = OVERRIDE`) 표시는 없음).
  - 셀 내부 예약 칩 클릭 시 `ReservationDrawer` 오픈 (`/reservations/:id` 딥링크 연동).
  - 캘린더는 **조회 전용** 이다. 정원·오버라이드 수정은 설정 → 슬롯 관리에서만 한다.
- **현재 구현 (콘솔):** `?view=month|week|day&date=&branchIds=&showCancelled=` URL 동기화(기본 `month`·오늘은 생략). 상태는 기본 `CONFIRMED,NO_SHOW`, `취소 표시` 체크 시 `CANCELLED`를 더해 조회한다(결제 대기·만료 예약 칩은 없음). 월간 날짜 클릭은 그 날짜의 일간 뷰로 이동하고, `◀ ▶`는 월·주(7일)·일(1일) 단위로 이동한다. 일간 뷰는 가로축 = 지점(선택 지점, 기본 권한 내 전 지점, `전체 해제` 시 빈 화면), 세로축 = 시간대(`GET /admin/slots/effective`의 지점 슬롯 합집합 + 예약 칩 시간대, 정각 행 굵은 구분선) 표다. 셀은 `영업 외`(회색, `source = OPERATING_HOURS`)·`마감`(빨강, 정원 0 슬롯) 표시(점유/정원 숫자·여유 색 없음, 아래 2026.12.14 항목)와 그 지점·시간대의 예약 칩을 보여 주며(조회 전용 — 셀을 눌러도 편집하지 않으며 범례 `회색 = 영업 외 · 빨강 = 마감(정원 0). 정원 변경은 설정 → 슬롯 관리에서 합니다.`). 월간 셀에는 `예약금 N`(`authorizedDepositCount`) 배지를 표시한다(`임시 지정`·`날짜 지정` 배지 없음). api 월간 응답은 예약이 없는 날도 포함해 모든 날짜 × 지점을 담고 `slotCapacity`는 유효 정원(영업시간·공휴일·날짜 지정·기본 슬롯 반영, `GET /admin/slots/effective`와 동일) 합계이므로, 모든 지점의 유효 정원이 0인 날은 회색 `휴무` 배지를 표시한다. 팀·인원 합계와 지점 목록은 예약이 있는 날·지점만 표시한다. 주간 뷰는 일간 뷰와 같은 시간대 격자(`SlotGrid`)에 월~일 7개 날짜 열을 놓은 표다(오늘 열 강조, 공휴일 빨강, `영업 외`·`마감` 표시와 예약 칩은 일간과 같음; 결과가 없으면 `선택한 주간에 예약이 없습니다.`).
- **슬롯 수치 제거·요일 표기 (2026.12.14):** 주간·일간 뷰에서 점유/정원 숫자(`18:00 (1/2)`, `1 / 2팀`)와 여유·마감 색을 뺐다(월간과 동일하게 불필요한 정보). 일간 칸에는 `영업 외`(회색), 정원을 0 으로 막은 슬롯의 `마감`(빨강)만 남는다(`임시 지정` 주황 점은 v0.27.0 에서 제거). 날짜는 요일을 함께 적는다 — 일간 `2026-12-24 (목)`, 주간 범위 `2026-12-24 (목) ~ 2026-12-30 (수)` 와 날짜별 제목.

---

### 4.4 시스템 설정 (`/settings`, `ViewSettings` & `ModalSystemSettings` 계승 + 확장)

하위 화면 구성(`/settings/slots|branches|mail|users|holidays|telegram|payments|migration`, GNB `시스템 설정` 하위 메뉴 — v1.2.0 전에는 화면 안 탭 줄과 `?tab=` 쿼리). `users`·`telegram`·`payments` 탭은 `ADMIN`에게만, `migration` 탭은 **슈퍼 관리자** (`GET /admin/auth/me`의 `isSuperAdmin = true`)에게만 노출한다. `holidays`(공휴일) 탭은 전 역할에 노출하되 동기화·추가·이름 수정·삭제 컨트롤은 `ADMIN`에게만 렌더링하고, 행의 `활성`/`비활성` 상태 버튼은 비 `ADMIN`에게 비활성(disabled)으로 보인다. *(공휴일에는 전 지점이 일요일 영업시간을 따르며, 공휴일 예외·특정 날짜 휴무·단축은 `slots` 탭의 다중 날짜 지정 오버라이드를 사용한다.)*

- **현재 구현 (콘솔):** 탭마다 주소가 따로 있고(`/settings/<탭>`, 브라우저 뒤로 가기·딥링크 동작) 기본 탭은 `slots`다. 화면 머리글은 `시스템 설정 · <탭 이름>` 이다. `VIEWER` 에게는 시스템 설정 메뉴가 없다(탭 목록이 비어 있음, 위 2.2). `MANAGER` 는 `slots`·`branches`·`mail` 탭만 본다. 지점 상세 `[저장]`(지점 정보 + 영업시간)·슬롯 수정은 `MANAGER+` 이면서 해당 지점 권한이 있을 때만 렌더링하고, 저장 직전에도 지점 권한을 다시 확인한다. `signature`·`holidays`·`telegram`·`payments`·`users` 탭은 `ADMIN` 전용, `migration` 탭은 슈퍼 관리자 전용이다. 권한 없는 탭을 주소로 직접 열면 기본 탭(`/settings/slots`)으로 돌아간다. 저장·삭제 결과는 화면 아래 토스트로 보여 준다: 성공은 연한 초록 배경으로 2초 뒤 흐려지며 사라지고, 오류는 빨간 배경으로 `×` 를 누를 때까지 남는다.

> **탭 이름 (2026.12.14):** 화면의 탭 이름은 `마이그레이션` 을 빼고 모두 `… 관리` 로 통일한다 — `슬롯 관리` / `지점 · 영업시간 관리` / `메일 템플릿 관리` / `서명 관리` / `공휴일 관리` / `텔레그램 채널 관리` / `결제 연동 관리` / `사용자 관리`(이전 `사용자 승인`) / `마이그레이션`. 이 문서의 다른 곳에 남은 짧은 이름(`지점 · 영업시간` 탭 등)은 같은 탭을 가리킨다.

#### 탭 1. 슬롯 관리 (`/settings/slots`)
**연동 API:** `GET/PUT /admin/slots/defaults`, `GET/PATCH /admin/slots/overrides`
- **메일 템플릿 탭 (2026.12.08 개편):** 템플릿은 목록 대신 드롭다운(`자동`/`수동` 뱃지 + 이름)으로 고르고, 드롭다운 옆 `비활성 포함` 체크박스(기본 해제, 브라우저에 기억)를 켜야 비활성 템플릿이 흐리게 + `비활성` 뱃지로 목록에 나온다(비활성으로 저장하면 자동으로 켜짐). 첫 진입 시 맨 위 템플릿을 보여 준다. 수동 템플릿 추가는 드롭다운 옆 `[새 수동 템플릿]` 버튼이다. 드롭다운 아래는 `편집기 | 미리보기`(폭 1400px 이상에서 좌우, 그보다 좁으면 위아래)이며 이 탭과 예약 목록(`/reservations`, 1.15.0 — 넓은 화면에서 `예약요청일` 칸까지 가로 스크롤 없이 보이도록)에서만 본문 최대 폭을 1920px로 넓힌다. 변수 목록 패널은 없애고 편집기 상단 `[변수 삽입]` 버튼의 떠 있는 선택 창(검색 + 그룹)으로 넣는다: 커서가 메일 제목이나 본문에 있을 때만 활성화되고(템플릿 이름 칸에서는 비활성), 고르면 그 커서 위치에 들어가고 창이 닫힌다. 본문 링크 편집 창은 URL·표시 텍스트만 받고(Class name·No follow·새 탭 열기 칸 없음) URL 칸도 변수를 뱃지로 보여 준다. 조건부 행 뱃지는 `IF VALUE`. `활성` 체크박스는 새 템플릿을 포함한 모든 템플릿에 있고, 자동 발송 메일도 켜고 끌 수 있다(끄면 그 메일은 자동 발송되지 않음, `PUT /admin/system-mail-templates/:code` 의 `isActive`, ADMIN). `대체 지점 선택 필수` 체크박스와 목록의 `대체 지점` 표시는 없애고, 제목·본문에 대체 지점 변수(`[[alt_…]]`)가 하나라도 있으면 저장 시 `requiresAltBranch: true`, 없으면 `false` 로 보낸다.
- **지점 · 영업시간 탭 (2026.12.08, v0.26.0 목록 → 상세 개편):** 지점 목록에서 한 지점을 눌러 상세(카드 제목은 한국어 지점명만)를 연다(아래 탭 2 참고). `bookingMode` 선택 칸의 화면 문구는 `노출 상태`: `노출 (예약 가능)`(`ONLINE`) / `노출 (예약 불가 · 워크인 안내)`(`WALK_IN_ONLY`) / `숨김`(`HIDDEN`) 이며 API 값은 그대로다. 목록의 노출 상태 배지와 지점 등록 성공 토스트(`… 노출 상태는 숨김입니다.`)도 같은 한국어 이름을 쓴다(v0.26.0). 설정 화면에 저장하지 않은 변경(지점 상세·영업시간·노출 순서·메일 템플릿·슬롯 등 `data-dirty` 를 켜는 모든 폼)이 있는 동안 화면 머리글 아래에 `저장하지 않은 변경 사항이 있습니다.` 배너(연한 주황, 항상 있는 `role="status"` 영역 안에 표시)를 띄우고 스크롤해도 화면 위에 붙어 보이게 하며(sticky — 모바일은 상단 바 바로 아래, 데스크톱은 화면 맨 위), 저장하거나 변경을 버리면 사라진다(v0.26.0).
- **현재 구현 (콘솔):** 지점 선택 + 날짜(`◀ [date] ▶`)로 `시간대 | 기본 정원 | 그 날짜 적용 정원` 표를 보여 준다(오버라이드 행은 정원 1 이상이면 `임시 지정`, 0 이면 `임시 마감` 배지 하나만, 오버라이드 없이 기본 정원 0 은 `마감`). `[기본 슬롯 편집]` 은 정원 수정·10분 단위 시간대 추가·삭제 후 지점 전체 목록을 `PUT`으로 교체하며, 삭제되는 시간대가 있으면 오버라이드도 함께 삭제됨을 확인받는다. 표 셀은 읽기 전용이며(단일 날짜 `Dialog` 없음), `[커스텀 슬롯 설정]` 은 날짜 범위(최대 31일, API 제한) + 시간대 체크(점심 17:00 이전 / 오후 17:00 이후 / 종일 프리셋)로 한 번에 `PATCH`한다. 창 구성(v1.8.0, 사장님 메모 — 프리셋은 위·적용은 아래에 떨어져 있었고, 시간 단위 선택을 못 찾아 칸을 하나씩 누른 직원이 있었음): 날짜 범위 아래 회색 박스 하나에 `① 시간대`(프리셋 3개를 붙은 버튼 묶음 + `[초기화]` + `N개 선택`)와 `② 정원`(일괄 정원 입력 + `[체크한 시간대에 적용]` + `0 = 마감`)을 위아래로 붙여 "고르기 → 적용" 이 한 흐름으로 읽히게 하고, 바로 아래 한 줄 안내 `왼쪽 ○○시 버튼을 누르면 그 시간의 칸이 한 번에 선택·해제됩니다…` 와 시간대 격자를 둔다. 각 시간 행 맨 앞의 시간 단위 선택은 작은 체크박스 대신 체크 표시가 든 `11시` 버튼이다(전부 선택 = 선택색, 일부 = 회색 채움). 동작은 그대로(없음·일부 → 전부, 전부 → 없음). 지점 선택은 한 번에 한 지점만 고르는 공용 `Select`(접근 가능한 지점만, `전체 지점`·여러 지점 선택 없음)이며 처음에는 첫 지점이 선택돼 있다. 저장하지 않은 기본 슬롯 편집이 있으면 지점을 바꾸기 전에 확인을 받고, 접근 가능한 지점이 없으면 `접근할 수 있는 지점이 없습니다.` 를 보여 준다(v1.17.0, 2026.12.29 사장님 요청 — 여러 지점을 나란히 보던 시간대 × 지점 피벗 표 삭제). `[기본 슬롯 편집]` 중에는 `선택 지점에 일괄 적용` 체크박스(편집 권한 지점)로 같은 목록을 여러 지점에 순차 `PUT`하고(교체 확인), 지점별 실패는 오류 문구에 모아 표시하며 실패가 있으면 초안을 유지한다. 오버라이드 저장이 `임시 마감(0)`이면 저장 전에 대상 날짜 범위의 `GET /admin/slots/effective`로 선택 시간대의 기존 예약 수(`bookedTeams` — 확정 + 결제 유효시간 안의 `PENDING_PAYMENT`)를 합산해, 1건 이상이면 `기존 점유(확정 + 결제 진행 중) N건` 과 날짜·시간대별 건수(최대 10줄)와 "기존 예약은 자동 취소되지 않으며 신규 예약만 차단됩니다" 확인 창을 띄운다.
- **상단 바:** 날짜 네비게이션(`◀ [date] ▶`), 지점 선택 드롭다운(한 지점씩), `[커스텀 슬롯 설정]`, `[기본 슬롯 편집]`(편집 중 `[취소]`·`[기본 슬롯 저장]`).
- **슬롯 표 (선택한 한 지점):**
  - 행: 선택 지점의 슬롯 목록(`slot_defaults`) 시간대(`slotTime`, 예: `"11:30"`).
  - 셀 표시: 유효 정원 숫자(`capacity >= 0`, 기본 `1`) + 오버라이드 행이 있으면 정원 1 이상은 `임시 지정`(주황), 0 은 `임시 마감`(회색) 배지 하나만, 오버라이드 없는 기본 정원 0 은 `마감`(회색).
  - 셀은 읽기 전용이다(셀 클릭 단일 날짜 오버라이드 `Dialog` 는 2026.12.08 개편으로 제거). 오버라이드 저장 규칙(`PATCH /admin/slots/overrides`):
    - `slot_overrides`에는 별도 `enabled` 컬럼이 없으며, **오버라이드 적용 시 `capacity` `1`(열림) 또는 `0`(임시 마감)** 을 저장하고 **기본 정원과 같은 값으로 저장하면(기본값 복귀) `capacity: null`** 을 전송해 오버라이드 행을 삭제한다.
    - **현재 구현 (2026.12.08 개편):** 셀 단건 수정은 없앴다. 표의 셀은 읽기 전용이며(가운데 정렬, 날짜 옆 요일 표시), 정원 변경은 지점을 고른 뒤 `[커스텀 슬롯 설정]` 창 하나로만 한다.
    - **`[커스텀 슬롯 설정]` 창:** 맨 위에 선택 지점과 날짜(`왕비집 종로점 · 2026-12-29 (화)`, 여러 날이면 `시작 ~ 종료`, 창 안에서 날짜를 바꾸면 따라 바뀜, 범위가 잘못되면 `날짜 범위를 확인해 주세요`)를 보여 준다(v1.17.0). 날짜 범위 + 시간대를 1시간 단위 줄로 묶고 줄 왼쪽에 3단계 체크박스(없음 → 전체 선택, 일부 → 전체 선택, 전체 → 해제)를 둔다. 시간대마다 정원 입력 칸이 있고(레거시 일괄 창 계승) 보고 있던 날짜의 적용 정원이 미리 채워진다. 칸에 입력하면 그 시간대가 체크된다. `정원 (일괄)` + `[체크한 시간대에 적용]` 은 체크된 칸만 화면에서 채운다. 프리셋 `점심`/`오후`/`종일` 은 체크만 바꾸고, `[초기화]` 는 모든 칸을 기본 슬롯 정원으로 되돌리고 체크를 푼다(화면만). 저장 버튼은 `[저장]` 하나이며 체크한 시간대만 저장한다: 기본 정원과 같은 값은 `capacity: null`(오버라이드 해제), 그 외는 값별로 `PATCH /admin/slots/overrides` 를 나눠 보낸다(API가 호출당 정원 1개). `[임시 마감(0)]`·`[기본값 복귀(해제)]` 버튼은 제거했다.
    - 사유(`reason`, 선택 — 감사 로그 기록) 입력 및 안내 문구: `"체크한 시간대만 저장됩니다. 초기화는 모든 칸을 기본 슬롯 정원으로 되돌리고 체크를 풉니다(화면만 바뀜). 기본 정원과 같은 값으로 저장하면 그 날짜의 커스텀 설정이 해제됩니다. 정원 0은 신규 예약만 막으며 기존 확정 예약은 자동 취소되지 않습니다."`
- **`[기본 슬롯 편집]` 모드 / `[커스텀 슬롯 설정]` 창 (기본 슬롯 vs 다중 날짜 지정 오버라이드 — 별도 `SlotBatchDialog` 는 없음):**
  - **기본 슬롯 — `[기본 슬롯 편집]` (`slot_defaults`, `PUT /admin/slots/defaults`):**
    - `slot_defaults`가 곧 지점의 슬롯 목록이다(행이 있으면 해당 시간대가 존재, 없으면 존재하지 않음). 별도 `enabled` 토글 없이 시간대(`slotTime`)별 **`capacity >= 0` 숫자 입력** 으로 평소 운영 정원을 관리한다(기본 `1`, `0` = 상시 마감). 현재 운영 기준은 슬롯당 1팀이며, 향후 증설 시 값만 늘린다.
    - **지점별 시간대 추가·삭제:** 10분 단위 시간대 `[+ 시간대 추가]` / 행 삭제 버튼을 제공하며, 저장 시 해당 지점의 전체 목록을 교체한다(`PUT /admin/slots/defaults?branchId=`). 시간대 삭제 시 그 시간대의 임시 지정도 함께 삭제됨을 확인 `Dialog`로 안내한다.
    - **`선택 지점에 일괄 적용`:** 편집한 슬롯 목록을 체크한 여러 지점(권한 지점)에 동일하게 적용한다(지점별 `PUT` 순차 호출, 지점별 성공/실패 결과 표시).
  - **다중 날짜 지정 오버라이드 — `[커스텀 슬롯 설정]` (`slot_overrides`, `PATCH /admin/slots/overrides`):**
    - **다중 날짜 선택 (`dates: string[]`):** 멀티 날짜 피커 또는 날짜 범위(Date Range) 선택 UI를 제공하여 연휴·공휴일 등 여러 날짜에 동일한 정원·임시 마감 오버라이드를 한 번의 액션으로 일괄 적용·해제할 수 있다.
    - 시간대별 입력: **`capacity >= 0` 숫자 입력** (오버라이드 적용, `0` = 임시 마감) 이며, 기본 정원과 같은 값으로 저장하면 `capacity: null` 을 보내 해당 날짜·시간대 오버라이드 행을 삭제한다(별도 `기본값 복귀(해제)` 버튼 없음).
    - 상단 일괄 입력 + 프리셋: 프리셋 `점심 (17:00 이전)`·`오후 (17:00 이후)`·`종일` 은 시간대 체크만 바꾼다(누를 때마다 체크를 다시 잡는 동작 버튼이라 세그먼트가 아니라 `초기화` 와 같은 회색 캡슐 버튼 세 개로 둔다 — v1.12.1, 이전에는 한 테두리 안의 칸 버튼이라 공통 캡슐 규칙이 `오후`·`종일` 에만 걸려 모양이 달랐음). 임시 마감은 체크한 칸에 정원 `0` 을 넣어 저장하고(`정원 (일괄)` + `[체크한 시간대에 적용]`), 해제는 기본 정원과 같은 값으로 저장한다(원클릭 `[점심 임시 마감(0)]` 등의 버튼은 없음).
    - 저장 시 기본 슬롯과 정원이 동일한 오버라이드 항목은 백엔드에서 자동 정리됨을 안내.
  - **기존 확정 예약 보호 경고:** 확정(`CONFIRMED`) 예약이 있는 시간대를 `임시 마감(0)`으로 저장할 때, 영향받는 날짜·시간대와 기존 확정 예약 건수를 표시하는 확인 `Dialog`를 띄운다(기존 예약은 자동 취소되지 않으며 신규 예약만 차단됨을 명시).
- **슬롯 평가 우선순위 (4단계):** (1) `branches.bookingMode` (`ONLINE`인 지점만 온라인 예약 가능) → (2) `branch_operating_hours` (정기 휴무 / 영업시간 외 미노출 / 브레이크타임 `BREAK_TIME`; 활성 공휴일(`public_holidays.is_active`)이면 전 지점 일요일(`dayOfWeek = 0`) 행을 적용) → (3) `slot_overrides` (행 존재 시 `capacity >= 0` 우선, `capacity: null` 해제 시 행 삭제 후 기본값 복귀) → (4) `slot_defaults` (`capacity >= 0`, 기본 `1`, `0` = 마감). `slot_defaults`에 없는 시간대는 해당 지점에 존재하지 않는다.

#### 탭 2. 지점 · 영업시간 관리 (`/settings/branches`, `SettingsPage` 인라인 폼 + `OperatingHoursEditor`)

- **Google Maps Embed URL 입력 (2026.12.14):** Google 지도 `지도 퍼가기` 의 HTML(`<iframe src="…" …></iframe>`)을 그대로 붙여 넣으면 `src` 주소만 남긴다(`&amp;` 는 `&` 로 복원). 주소만 넣으면 그대로 둔다.
- **지점 목록 (현재 구현, v0.26.0):** 탭에 들어오면 지점을 예약 사이트 노출 순서대로 보여 준다(행 = 순번·한국어 지점명·`/slug`·`신규오픈`(`isNew`)·`프로모션` 배지·`최대 N명`(`sm` 이상)·노출 상태 배지). 머리글은 `지점 N개` 만 표시한다(v0.27.0 에서 `· 예약 사이트 노출 순서` 삭제). `MANAGER`·`VIEWER` 는 할당 지점만 보이므로 순번 열을 숨긴다(순번이 예약 사이트 위치와 다르기 때문). 행을 누르면 상세(`/settings/branches?branch=<id>`, 브라우저 뒤로 가기로 목록 복귀)가 열리고, 상세 맨 위 `[지점 목록]` 으로 돌아간다(편집 중인 폼이 있으면 버릴지 확인). 미저장 변경이 있을 때 브라우저 뒤로·앞으로 가기로 탭(`/settings/<탭>`)이나 `?branch=` 만 바뀌는 이동도 같은 확인을 묻고(`UnsavedChangesBlocker` 가 경로 변경과 같은 경로의 `POP` 이동을 막음), 확인 후 이동하면 이전 폼의 미저장 표시는 지운다. 목록 위에 전 지점 지도 스위치(`ADMIN`), 예약 정책(전 역할 조회, `ADMIN` 만 수정, 아래)과 `[지점 추가]`(`ADMIN`)가 있다.
- **예약 정책 (전 지점 공통, 현재 구현 v0.26.0, 수정은 `ADMIN` 전용 — v1.8.0 부터 `MANAGER`·`VIEWER` 는 읽기 전용, `BookingPolicyForm`):** 지점 목록 화면의 전 지점 지도 스위치 아래 카드 `예약 정책 (전 지점 공통)`. 네 값은 두 줄로 놓는다(v1.2.0, 2026.12.18 사장님 결정 — 모바일은 한 줄에 하나): 1줄 `예약 요청 마감` `방문 [__] 시간 전`(`bookingCutoffHours`, 0~720) · `예약 가능 기간` `오늘부터 [__] 일 후까지`(`maxAdvanceDays`, 1~30, v1.2.0 전 이름 `사전예약 최대일`), 2줄 `고객 변경 마감` `방문 [__] 분 전`(`modifyCutoffMinutes`, 0~43200) · `고객 취소 마감` `방문 [__] 분 전`(`cancelCutoffMinutes`, 0~43200). 단위는 라벨에 넣지 않고 좁은 숫자 칸 앞뒤 글자로 붙이며, 칸의 `aria-label` 은 `라벨: 앞 N 뒤` 전체 문구다. 이 모든 지점에 하나로 적용된다(지점별로는 `최대 인원` 만 남음). 값은 `GET /public/booking-policy` 로 읽고 카드의 `[저장]` 으로 서버 값과 달라진 칸만 `PATCH /admin/booking-policy` 에 보낸다(API 는 `maxAdvanceDays` 가 본문에 있을 때만 PayPal 한도를 검사하므로, 다른 칸만 고치면 기존 예약 가능 기간 때문에 거절되지 않는다). `[저장]` 은 서버 값과 달라진 칸이 있을 때만 켜지고(지점 상세와 같은 비교 — 숫자는 수치 비교, 되돌리면 꺼짐) 저장 중에는 `저장 중...` 과 입력 잠금, 성공하면 `예약 정책을 저장했습니다. 모든 지점에 적용됩니다.` 를 띄운다. 미저장 변경은 `booking-policy` 키로 미저장 배너·이탈 확인에 함께 잡힌다. `MANAGER`·`VIEWER` 에게는 같은 카드를 읽기 전용으로 보여 준다(v1.8.0, 2026.12.23 오너 결정 "수정권한 없는 계정도 읽기전용으로 내용은 보여줘"): 네 값은 잠긴 입력 칸으로 보이고 `[저장]` 은 없으며 설명 끝에 `(읽기 전용 — ADMIN 만 수정)` 을 붙인다. 결제사 목록(`GET /admin/payment-providers`, `ADMIN` 전용)은 부르지 않으므로 PayPal 안내 문구도 나오지 않는다(수정할 때만 의미 있음). **PayPal 한도:** 결제사 목록(`GET /admin/payment-providers`, 결제 연동 탭과 같은 캐시)에서 PayPal 이 사용 중이면 `예약 가능 기간` 의 `max` 를 21로 두고 21보다 큰 값은 입력은 되지만 저장이 막힌다 — `[저장]` 을 누르면 브라우저 입력 검사(`max`)가 저장을 멈추고 폼이 흔들리며 그 칸이 빨간 테두리가 된다(v1.6.0, 위 3.1 `모션`; 이전에는 입력 즉시 21로 바꿈)(저장된 값이 이미 21보다 크면 `max` 는 그 값 — 그대로 두거나 낮출 수만 있고 올릴 수 없다) `예약 가능 기간` 칸 바로 아래에 `PayPal 사용 중에는 가승인 유지기간(약 29일) 때문에 예약 가능 기간을 최대 21일까지만 설정할 수 있습니다.` 를 표시한다(칸의 `aria-describedby`)(꺼져 있으면 `max` 30, 같은 방식으로 30 초과 저장 차단). 그래도 API 가 `400 VALIDATION_ERROR`(`details.reason = PAYPAL_MAX_ADVANCE_DAYS_EXCEEDED`)로 거절하면 `PayPal 사용 중에는 예약 가능 기간을 21일 넘게 설정할 수 없습니다.` 를 보여 주고, 이 `400` 이나 `409` 를 받으면 결제사 목록을 다시 불러와 한도·안내 문구를 바로 갱신한다(다른 탭에서 PayPal 을 켠 경우).
  - **예약금 구간 (2026.12.26 사장님 결정, 전체 구간 편집, v1.16.0 — API `depositTiers`):** 위 네 칸 아래 같은 카드 안에 `예약금 구간` 소제목과 표를 둔다(`data-testid="deposit-tiers"`). 표 머리글은 `인원` · `예약금 (USD)` · `삭제` 이고, 한 줄은 `[시작 인원] ~ [끝 인원] 명` | `$ [금액]` | 삭제 아이콘(`X`, 슬롯 관리 시간대 표의 줄 삭제와 같은 모양, `aria-label` `N번째 구간 삭제`, 확인 없이 표에서만 빠지고 `[저장]` 해야 반영) 으로 열이 맞춰지며 휴대폰에서도 한 줄로 보인다(2026.12.26 사장님 검수 — 이전의 `명 · $` 가운데점 표기 대신 머리글로 구분). 금액 칸은 $10,000(5자리)까지 잘리지 않는 너비다. 줄은 시작 인원 순으로 보이고, 시작 칸을 벗어날 때 다시 정렬한다(입력 중에는 줄이 움직이지 않음). `[+ 구간 추가]` 는 마지막 줄 끝 인원 + 1 부터 시작하는 새 줄(끝 = 시작 + 9, 최대 79, 금액 빈칸)을 더하며, 20줄이거나 마지막 끝 인원이 79면 비활성. 구간이 없으면 `설정된 구간이 없습니다. 모든 예약에 예약금이 없습니다.` 를 보인다. **최대 인원 경고 (2026.12.26 사장님 검수):** 설정 화면이 불러온 지점 목록(`GET /admin/branches`, `MANAGER` 는 할당 지점만)에서 `maxPax` 가 가장 큰 지점의 인원이 입력 중인 표의 어느 구간에도 들지 않으면(구간이 없을 때 포함) 표 아래에 노란 경고 `지점 최대 인원 {N}명({지점명})이 예약금 구간에 포함되지 않습니다. 구간 밖 인원은 예약금 없이 예약됩니다.`(`deposit-tier-max-pax-warning`)를 입력하는 대로 보인다. 구간 사이가 빈 경우(이빨 빠진 구간 — 채워진 줄을 시작 인원 순으로 보아 앞 줄 끝 + 1 < 다음 줄 시작, 첫 줄 아래 소인원은 의도된 무료라 제외)도 같은 노란 경고 `{a}~{b}명은 예약금 구간이 없어 예약금 없이 예약됩니다.`(한 명이면 `{a}명은 …`, 여러 곳이면 `9명, 20~29명은 …` 처럼 한 줄, `deposit-tier-gap-warning`)를 보인다. 두 경고 모두 경고일 뿐 `[저장]` 은 막지 않는다. 아래 도움말 `"구간 밖 인원은 예약금이 없습니다. 변경은 이후 새 예약·인원 변경부터 적용되며, 기존 예약의 예약금은 그대로입니다."`. **검사 (서버와 같음):** 0~20줄, 정수, 1 ≤ 시작 ≤ 끝 ≤ 79, 금액 $1~$10,000, 앞 구간과 겹치지 않음(빈 인원 허용) — 틀린 줄 아래 빨간 안내(`인원은 1~79 사이 정수로 입력하세요.` / `시작 인원이 끝 인원보다 클 수 없습니다.` / `금액은 $1~$10,000 사이 정수로 입력하세요.` / `앞 구간(a~b명)과 겹칩니다.`)를 보이고 그동안 `[저장]` 을 막는다. **저장:** 카드의 한 `[저장]` 이 네 칸과 표를 함께 저장하며(미저장 변경 배너도 같음), 표가 서버 값과 다를 때만 `PATCH /admin/booking-policy` 에 `depositTiers`(정렬된 전체 표, 전체 교체)를 넣는다. API `400 VALIDATION_ERROR` 도 오류로 보여 준다. **되돌리기 (2026.12.26 사장님 검수):** `[저장]` 왼쪽의 `[되돌리기]`(서명·메일 템플릿과 같은 테두리 버튼)는 카드에 미저장 변경이 있을 때만 켜지고 저장 중에는 꺼지며, 네 칸과 구간 표를 모두 서버 값으로 되돌리고 미저장 배너를 지운다. **권한 (2026.12.26 사장님 결정):** 수정은 `ADMIN`(슈퍼 관리자 포함)만, `MANAGER`(지점관리자)는 읽기 전용(잠긴 칸, 삭제 아이콘·`[+ 구간 추가]`·`[되돌리기]`·`[저장]` 없음, `(읽기 전용 — ADMIN 만 수정)`), `VIEWER` 는 볼 수 없다(시스템 설정 메뉴가 없고 `/settings/*` 직접 진입도 막힘 — 3.2절 라우트 `MANAGER+`). 서버도 `PATCH` 는 `ADMIN` 만 허용한다.
- **노출 순서 편집 (현재 구현, v0.26.0, `ADMIN` 전용):** 목록 머리글 `[순서 편집]`(지점 2곳 이상) → 행을 끌어서 놓거나(HTML5 드래그) 행 오른쪽 `↑`/`↓` 버튼(`aria-label` `<지점명> 위로`/`아래로`)으로 순서를 바꾼 뒤 `[순서 저장]`(바뀐 것이 없으면 비활성) → `PUT /admin/branches/order` `{ branchIds }`(전 지점을 새 순서로 한 번씩) → 목록을 다시 불러오고 "지점 노출 순서를 저장했습니다." 표시. 예약 사이트는 이 순서를 따르되 `노출 (예약 불가 · 워크인 안내)`(`WALK_IN_ONLY`) 지점은 항상 `노출 (예약 가능)`(`ONLINE`) 지점 뒤에 따로 묶어 보여 주고, `숨김`(`HIDDEN`) 지점은 보여 주지 않는다(편집 중 안내 문구는 v0.27.0 부터 "끌어서 놓거나 ↑↓ 로 순서를 바꾼 뒤 저장하세요." 만). 순서 편집 중이 아닐 때는 행을 끌어도 순서가 바뀌지 않는다. `[취소]` 는 서버 순서로 되돌린다. 저장 전 순서는 미저장 변경으로 보아 탭 전환·이동 시 확인한다. 그사이 지점이 추가·삭제되어 목록이 어긋나면 API가 `400`(`details.reason = BRANCH_LIST_MISMATCH`)을 돌려주며, 편집 상태를 유지한 채 "그사이 지점 목록이 바뀌었습니다. [취소] 후 최신 목록에서 다시 정렬해 주세요." 를 보여 주고 목록을 다시 불러온다. 숫자 `노출 순서`(`displayOrder`) 입력 칸은 없애 상세 폼·`[지점 추가]` 창에서 보내지 않는다(API `POST`/`PATCH` 가 받지 않음, 새 지점은 맨 뒤). `MANAGER`·`VIEWER` 는 목록만 보고 `[순서 편집]` 이 없다.
- **구글맵 커스텀 지도 안내 (현재 구현, v0.27.0, `ADMIN` 전용):** 예약 사이트 전 지점 지도(Google My Maps)의 핀 번호는 손으로 매기므로, 목록 위 `전 지점 지도` 카드에 `구글맵 커스텀 지도 편집 (예약 사이트 지점 핀 번호)` 링크(새 탭)를 두고, `[순서 저장]` 이 성공하면 목록 아래에 "구글맵 커스텀 지도의 지점 핀 순서(번호)도 이 순서에 맞게 직접 바꿔 주세요." 안내와 지도 링크를 띄운다(다음 `[순서 편집]` 때 사라짐).
- **현재 구현 (콘솔, 2026.12.15 v0.11.0, v0.26.0 상세 화면):** 목록에서 고른 한 지점의 상세 인라인 폼에서 `노출 상태`(`bookingMode`), `최대 인원`(`maxPax`, 클라이언트 범위 검증 없음 — 예약 요청 마감·예약 가능 기간·고객 변경/취소 마감은 v0.26.0 부터 지점 목록의 전 지점 공통 예약 정책으로 옮겨 상세 폼과 `PATCH` 본문에서 뺐다), `지점명` 한국어·영어(`nameI18n.ko`·`.en`, 필수, 100자 — 일본어·중국어 칸은 숨김: 스키마의 `nameI18n.ja`·`.zh` 는 그대로 두고, 저장할 때 저장돼 있던 값을 그대로 함께 보내 지워지지 않게 한다), `주소`(`address`, 300자), `Google Maps 링크 (길찾기)`(`googleMapLink`, `https://` 만, 비우면 `null`), `Google Maps Embed URL`(`googleMapEmbedUrl`), `지점 텔레그램 Chat ID`(`telegramChatId`, `ADMIN`만), `신규 오픈 배지`(`isNew`), `프로모션 문구` 4개 언어(`promoTextI18n`, 모두 비우면 `null` = 배너 없음)를 수정한다(`[저장]` → `PATCH /admin/branches/:id`). 다국어 칸은 앞뒤 공백을 지우고 빈 언어는 빼고 보낸다(API가 객체 전체를 바꾸므로 지운 언어는 삭제됨). 카드 제목 옆에 슬러그(`/slug`)를 읽기 전용으로 보여 준다 — API `PATCH` 가 `slug` 를 받지 않으므로 슬러그는 등록할 때만 정한다. 저장하면 관리용·공개 지점 목록 쿼리를 함께 새로 고친다. 지점 정보 폼(노출 상태·최대 인원·지점명 등 — 마감 정책 없음, 전 지점 공통 예약 정책은 지점 목록 화면) 아래에 7요일 영업시간 편집기(휴무 토글, 영업·브레이크 시간을 요일마다 직접 입력, 아래 검증 규칙 실시간 표시)를 둔다. 저장 버튼은 상단 `[저장]` 하나다(v0.26.0, 기준 요일·복사 프리셋·별도 `[영업시간 저장]` 삭제): 바뀐 부분만 보낸다 — 지점 정보가 바뀌었으면 `PATCH /admin/branches/:id` 를 먼저, 영업시간이 서버 값과 다르면 이어서 `PUT /admin/branches/:id/operating-hours`(7행 전체). `[저장]` 은 바뀐 것이 있을 때만 켜진다: 지점 정보는 각 입력을 서버 값과 비교하고(노출 상태는 서버의 `bookingMode` 와 비교), 영업시간은 서버 7행과 비교하므로 고쳤던 값을 원래대로 되돌리면 다시 꺼지고 미저장 배너도 사라진다. 저장에 성공해도 꺼진다. 읽기 전용 역할은 버튼 없이 `읽기 전용` 표시만 둔다. **`지점 소개`(`descriptionI18n`)는 콘솔 화면에서 숨김** (2026.12.17, 운영·dev 9개 지점 모두 비어 있어 쓰지 않음): 입력 칸이 없고 `PATCH` 본문에 `descriptionI18n` 을 아예 보내지 않아(API 는 보낸 키만 고침) 저장된 값은 그대로 남는다. 스키마(API·DB)는 유지하며, 예약 사이트는 값이 있을 때만 소개를 보여 준다. 저장 요청이 끝날 때까지 `[저장]` 은 `저장 중...` 으로 바뀌어 비활성이 되고 폼 입력과 영업시간 편집기도 잠긴다(중복 전송·저장 중 입력 유실 방지). 영업시간 검증 오류가 있으면 `[저장]` 이 비활성이고 오류 문구는 표 아래에 남는다. 성공하면 토스트 `<지점명> 설정을 저장했습니다.` 하나, `PUT` 이 실패하면 `영업시간은 저장하지 못했습니다: …`(지점 정보를 먼저 저장했다면 `지점 정보는 저장했지만 영업시간은 저장하지 못했습니다: …`)를 띄우고 저장 못 한 입력은 화면에 그대로 두며 저장된 부분은 새로 고친다. 영업시간 편집도 미저장 변경으로 세어 탭 이동·`[지점 목록]`·메뉴 이동 시 확인을 묻는다.
- **`[지점 추가]` (현재 구현, `ADMIN` 전용, 지점 목록 위 오른쪽):** `지점 추가` 창(`ModalFrame`, ESC·X 닫기)에서 `POST /admin/branches` 가 받는 항목만 입력한다 — 슬러그(필수, 영문 소문자·숫자·하이픈, 50자, 브라우저 형식 검사), 지점명 한국어·영어(둘 다 필수 — 일본어·중국어 칸 없음), 주소, Google Maps 링크, 노출 상태(기본 `HIDDEN`), 최대 인원(노출 순서는 받지 않고 새 지점은 목록 맨 뒤 — 목록의 `[순서 편집]` 으로 옮김). 안내 문구: 등록하면 매일 11:30~21:00 영업시간과 10분 단위 슬롯(정원 1)이 만들어지므로 영업시간·슬롯을 확인한 뒤 노출 상태를 바꾼다. 같은 슬러그가 있으면 `409 CONFLICT`(`details.reason = SLUG_ALREADY_EXISTS`) → 창 안에 "이미 사용 중인 슬러그입니다. 다른 슬러그를 입력해 주세요." 등록되면 새 지점의 상세를 연다(프로모션·텔레그램은 그 폼에서 입력 — 마감 정책은 지점 목록 화면의 전 지점 공통 예약 정책). 편집 중인 폼이 있으면 창을 열기 전에 버릴지 확인한다.
- **원 설계와 다른 점:** 아래 목록 테이블·등록/수정 `Dialog` 대신 지점 목록(순서 편집) → 상세 인라인 폼 + `[지점 추가]` 창을 쓴다(v0.26.0 전에는 지점 드롭다운으로 한 지점씩 보고 숫자 `노출 순서` 칸으로 순서를 정했음).
**연동 API:** `GET /admin/branches`, `POST /admin/branches`(`ADMIN`), `PATCH /admin/branches/:id`, `PUT /admin/branches/order`(`ADMIN`, v0.26.0), `PUT /admin/branches/:id/operating-hours`
- **목록 테이블 (원 설계 — 위 지점 목록으로 간소화해 채택, 마감 정책은 전 지점 공통 예약 정책으로 이동):** 지점명(`nameI18n.ko` / `nameI18n.en`), `slug`, **예약 모드(`bookingMode`: `ONLINE` 온라인 예약 / `WALK_IN_ONLY` 현장 방문 전용 / `HIDDEN` 숨김)**, `maxPax`, 마감 정책(`bookingCutoffHours` / `modifyCutoffMinutes` / `cancelCutoffMinutes`), 프로모션 배너 여부(`promoTextI18n`). 우측 상단 `[지점 추가]`(`ADMIN` 전용). 신규 지점 등록(`POST /admin/branches`) 시 서버가 요일별 영업시간의 가장 이른 `openTime` ~ 가장 늦은 `closeTime` 구간을 10분 간격으로 나눈 슬롯 목록(`slot_defaults`, 정원 `1`)을 자동 생성하며, 이후 슬롯 관리 탭에서 시간대를 추가·삭제한다.
- **지점 등록/수정 항목 (원 설계 — 화면은 위 인라인 폼과 `[지점 추가]` 창, 슬러그는 등록 시에만):**
  - 기본 정보:
    - 통합 다국어 지점명 **`nameI18n`** (`ko` / `en` / `ja` / `zh`)
    - URL 슬러그(`slug`), 노출 순서(`displayOrder` — v0.26.0 부터 목록의 `[순서 편집]` 으로만 바꿈), 신규 오픈 배지(`isNew`)
    - 통합 다국어 소개 **`descriptionI18n`** (`ko` / `en` / `ja` / `zh`) — 스키마만 유지, 콘솔 화면에는 입력 칸 없음(2026.12.17, 위 현재 구현 참고)
    - 주소(`address`), 구글맵 링크(`googleMapLink`, 예약 확정·관리 화면 길찾기용), 구글맵 임베드 URL(`googleMapEmbedUrl`, 예약 1단계 **위치 보기** 지도 임베드용 — 구글 지도 `지도 퍼가기`의 `<iframe src="...">` HTML을 그대로 붙여넣어도 `src` URL(`https://www.google.com/maps/embed?pb=...`)만 자동 추출해 저장하며, 미입력 시 주소 기반 지도로 폴백)
    - **3단계 예약 모드 `bookingMode`:** `ONLINE`(온라인 예약 정상 오픈) / `WALK_IN_ONLY`(온라인 예약 비활성 · 현장 방문 안내 표시) / `HIDDEN`(고객 예약 화면 미노출)
  - 예약 정책 (v0.26.0 전 지점별 묶음 — 지점별로 남은 것은 최대 인원뿐, 마감 3종·최대 사전 예약 일수는 전 지점 공통 예약 정책으로 이동, API 0.26.0):
    - 최대 인원(`maxPax`, 0~79) — 지점별. 아래 마감 3종·최대 사전 예약 일수는 v0.26.0 부터 전 지점 공통 1벌(`ADMIN` 전용, 위 예약 정책 카드)
    - *(전 지점 공통으로 이동)* **신규 예약 마감(`bookingCutoffHours`, 기본 `6` = 방문 6시간 전):** 신규 예약 및 고객이 기존 예약을 다른 일시로 변경할 때 새 대상 슬롯에 동일 적용
    - *(전 지점 공통으로 이동)* **고객 변경 마감(`modifyCutoffMinutes`, 기본 `30` = 기존 방문 예정 시각 30분 전)** *(예약금이 걸린 예약은 D-2 이후 위약금 구간에서 고객 **날짜 변경(연기)** 만 제한; 인원 축소는 원래 예약금 유지)*
    - *(전 지점 공통으로 이동)* **고객 취소 마감(`cancelCutoffMinutes`, 기본 `1` = 기존 방문 예정 시각 1분 전)** *(예약금이 걸린 예약은 KST D-Day `totalAuthorizedAmountUsd` 단일 기준 4단계 위약금 정책 자동 적용)*
    - *(전 지점 공통으로 이동)* 최대 사전 예약 일수(`maxAdvanceDays`, 기본 21=3주)
    - 통합 다국어 프로모션 문구 **`promoTextI18n`** (`ko` / `en` / `ja` / `zh`, 예: `🧀 Free Grilling Cheese on BBQ meat orders`)
    - 텔레그램 지점 채널 ID(`telegramChatId`, **`ADMIN`에게만 노출·편집 가능** — `MANAGER`/`VIEWER`에게는 필드를 렌더링하지 않으며 `GET /admin/branches` 응답에도 포함되지 않음. 예약 알림 시 `통합 예약알림` 채널과 2곳 동시 발송 · 미설정(`NULL`) 시 `통합 예약알림` 채널만 발송. 초기값은 서버 시드 파일에서 적재되며, 지점 채널 ID는 이 칸에서만 수정한다 — `텔레그램 채널` 탭은 `HQ`·`ALERT` 만 다룬다)
  - **요일별(일~토) 영업시간 & 브레이크타임 설정 UI (`branch_operating_hours` / `operatingHours`, `PUT /admin/branches/:id/operating-hours`):**
    - 지점별 **7개 요일 고정 행(`dayOfWeek`: `0=일` ~ `6=토`)** 으로 구성되며, 각 행마다 **정기 휴무 토글(`isClosed`)**, **영업 시작·종료 시간 피커(`openTime`, `closeTime`)**, **브레이크타임 시작·종료 시간 피커(`breakStartTime`, `breakEndTime`, 미운영 시 `null`)** 를 제공한다. (`isClosed = true`인 요일은 시간 피커를 비활성화하고 해당 요일 전체 슬롯을 미노출한다.)
    - **입력 방식:** 요일마다 직접 입력한다(v0.26.0 — 복사 개념이 직관적이지 않아 `[전요일 동일 적용]`·`[평일·주말 분리]` 프리셋 삭제). 저장은 지점 상세 상단 `[저장]` 하나로 지점 정보와 함께 한다.
    - **클라이언트 유효성 검증 (`validateHours`, `operatingHours.ts`):** 영업일(`isClosed = false`)은 `openTime < closeTime` 필수이며, 브레이크타임은 `breakStartTime`·`breakEndTime`이 **모두 `null`** 이거나 **`openTime < breakStartTime < breakEndTime <= closeTime`** 조건을 충족해야 저장된다.
    - 영업시간 외 슬롯은 자동 미노출되고 브레이크타임 구간 슬롯은 `BREAK_TIME`으로 비활성화된다. 편집기에 `"공휴일은 일요일 영업시간을 따릅니다. 다르게 운영하려면 슬롯 관리 탭의 임시 지정으로 설정하세요."` 안내를 표시한다(v0.24.0 — 지점별 `공휴일 일요일 영업시간 적용` 체크박스 삭제).

#### 탭 3. 메일 템플릿 관리 (`/settings/mail`, `ModalMailTemplate` 계승 · 자동 발송 메일 + 직원 수동 템플릿)
**연동 API:** `GET /admin/system-mail-templates`, `PUT /admin/system-mail-templates/:code`, `GET /admin/mail-template-presets`, `GET/POST/PATCH/DELETE /admin/mail-templates`, `POST /admin/mail-templates/preview` (구현: `src/features/settings/MailTemplatesTab.tsx`, 에디터 `src/components/ui/RichHtmlEditor.tsx`)
- **관리 범위:** 템플릿 드롭다운은 **자동 발송 메일** (`자동` 뱃지)과 **수동 메일 템플릿** (`수동` 뱃지)을 함께 보여 준다. 탭 상단 안내: 자동 발송 메일은 시스템이 자동으로 보내는 메일로 삭제할 수 없고 제목·본문만 수정할 수 있으며(관리자), 수동 템플릿은 직원이 예약 상세에서 골라 직접 보내는 메일이다.
  - **자동 발송 메일:** `BOOKING_CONFIRMED`, `BOOKING_MODIFIED`, `BOOKING_CANCELLED`, `BOOKING_TRANSFERRED`, `VISIT_REMINDER`, `MANAGE_LINK_RESEND`, `DEPOSIT_VOIDED`, `DEPOSIT_CAPTURED`, `DEPOSIT_REFUNDED`, `PAYMENT_EXPIRED_VOIDED`, `DEPOSIT_AUTH_FAILED`(예약금 가승인 실패), `DEPOSIT_HOLD_PLACED`(예약금 가승인 완료) (API 반환 순서 — 화면은 API 목록을 그대로 그리므로 새 코드가 생겨도 콘솔 변경은 없다). 문구(영문, 언어 개념 없음)는 DB(`mail_templates` 의 `system_code` 행) 한 곳에만 있고 코드 기본값·수정본 구분이 없다. 콘솔은 `GET /admin/system-mail-templates` 의 `code`·`id`·`name`·`description`(한글)·`subject`·`bodyHtml`·`updatedAt`·`variables` 를 쓴다. 수동 템플릿 목록(`GET /admin/mail-templates`)에는 자동 메일 행이 섞이지 않는다(API가 거름).
- **권한:** 템플릿 생성·수정·삭제와 자동 발송 메일의 `활성` 전환은 **`ADMIN` 전용** 이다(API 1.10.0, 2026.12.24). `MANAGER` 는 읽기 전용(`읽기 전용` 배지, `[변수 삽입]`·저장 숨김, 툴바 비활성, 미리보기는 사용 가능)이고, 예약 상세의 메일 발송은 그대로 할 수 있다. `VIEWER` 에게는 이 탭이 없다.
- **화면 구성 (현재 구현):** 상단 템플릿 드롭다운(`자동`/`수동` 뱃지 + 이름, 비활성은 흐리게 + `비활성` 뱃지) + `비활성 포함` 체크박스 + `[새 수동 템플릿]`(`MANAGER+`), 그 아래 편집기·미리보기(1400px 이상 좌우, 그보다 좁으면 위아래).
  - **자동 발송 메일 편집기:** 이름(읽기 전용)·설명, 메일 제목(≤200자), 본문 리치 에디터, 해당 메일의 `variables` 로 제한된 `[변수 삽입]` 선택 창, `활성` 체크박스(끄면 그 메일은 자동 발송되지 않음), 변경이 있을 때 `[저장]`(`PUT /admin/system-mail-templates/:code`, `{ subject, bodyHtml, isActive }`)·`[되돌리기]`. 삭제 없음.
  - **수동 템플릿 편집기:** 템플릿명(≤100자), 메일 제목(≤200자, 변수 지원), 본문 리치 에디터, 새 템플릿을 포함한 모든 템플릿에 `활성`(`isActive`, 끄면 드로어 수동 발송 목록에서 숨김) 체크박스. 새 템플릿은 `[등록]`, 기존 템플릿은 변경이 있을 때만 `[저장]`·`[되돌리기]`. `[삭제]`는 확인 `Dialog`(되돌릴 수 없음, 잠시 안 쓸 템플릿은 `활성` 해제 권장)를 거친다. 제목 또는 본문이 비어 있으면 `[등록]`·`[저장]` 비활성.
  - **메일 제목 입력:** 본문과 같이 `[[key]]` 를 영문 키 배지로 보여 주는 한 줄 입력(`TokenInput`, 가벼운 `contentEditable`). 서식·툴바 없음, `Enter` 무시, 붙여넣기는 평문만(줄바꿈은 공백), 끌어 놓기 막음, 최대 200자(넘는 입력은 받지 않음), 읽기 전용 지원. 저장 값은 순수 텍스트 + `[[key]]`(HTML 태그·엔티티 없음, `&`·`<` 는 문자 그대로). 변수 패널은 마지막 포커스가 제목이면 제목 커서 위치에 배지를 넣는다.
  - **편집기 배치:** 위에서부터 [템플릿 이름(수동만)] → [메일 제목] → [본문 에디터] → [`활성` 체크박스] 순서이며, 변수는 편집기 상단 `[변수 삽입]` 버튼의 선택 창으로 넣는다(본문 오른쪽 변수 패널은 2026.12.08 개편으로 제거). 편집기·미리보기는 1400px 이상 화면에서만 좌우로 놓고 그보다 좁으면 세로로 쌓는다.
  - **본문 리치 에디터 (`RichHtmlEditor`, **Jodit** (`jodit`, MIT) 기반, 레거시 Summernote 대응, 메일 탭에서만 지연 로드):** 툴바는 문단 스타일(본문/제목 1/제목 2), 굵게·기울임·밑줄·취소선, 글자 색·배경 색, 왼쪽/가운데/오른쪽 정렬, 글머리/번호 목록, 링크, 표, 이미지(URL만), 구분선, `블록 ▾`, 서식 지우기, 실행 취소/다시 실행, 소스 보기(일반 `textarea`), 전체 화면. 한국어 번역(`language: 'ko'`). 파일 업로드·파일 브라우저·외부 CDN(Ace·js-beautify)은 끈다. 표·인라인 스타일·`data-if` 등 메일 HTML은 그대로 두며 `<b>`→`<strong>` 같은 태그 교체도 끈다. 본문 영역은 실제 메일 본문 칸처럼 보이게 꾸민다(최대 너비 560px 흰 카드, `-apple-system`/`Segoe UI` 14px, 줄 간격 1.6, 글자색 `#292524`). 표는 셀을 누르면 Jodit 셀 팝업(배경·정렬·셀 병합/분할·열 추가(이전/다음)·행 추가(위/아래)·머리글 행·행/열/표 삭제)이 뜬다. Jodit 기본 플러그인에 없는 `select`·`select-cells`(셀 팝업)·`resize-cells`·`table-keyboard-navigation` 을 따로 불러온다(이전에는 이 둘이 빠져 표 편집이 안 됐음). 새 열의 셀은 같은 행 옆 셀의 인라인 `style` 을 이어받고, 새 행은 기준 행을 복제하되 `data-if`(와 편집기용 툴팁)는 지워 빈 새 행이 메일에서 숨겨지지 않게 한다. 저장할 때는 Jodit 의 지연 동기화를 기다리지 않고 편집기에서 현재 값을 바로 읽는다(입력 직후 저장해도 마지막 글자가 빠지지 않음).
  - **`블록 ▾` 프리셋:** `GET /admin/mail-template-presets`(`VIEWER+`, `{ key, name, html }[]`)로 받은 HTML을 커서 위치에 **편집 가능한 실제 HTML** 로 넣는다. 메뉴는 영문 `key`(`reservation_details`, `manage_button`)를 보여 주고 한글 `name` 은 보조 문구·툴팁으로 둔다. 예약 상세 표는 일반 `<table>`(라벨 + `[[reservation_code]]` 같은 인라인 변수)이라 Jodit 표 편집(행·열 추가·삭제)으로 고친다. `data-if="notes"` 같은 속성이 있는 행은 값이 비면 발송 시 서버가 뺀다 — 편집기에서는 행 첫 칸 글자 뒤에 작은 회색 `숨김` 태그(편집기 CSS, 저장 안 됨)와 행 툴팁 `notes 값이 없으면 메일에서 숨김` 으로 알린다. 표 셀 메뉴의 **`값 없으면 숨김`** 은 행 단위 켜기/끄기 토글로, 켜면 그 행에 든 변수(배지 + `href` 속의 토큰)를 자동으로 조건에 넣는다(여러 개면 `data-if="a,b"` — 모두 비었을 때만 숨김). 변수가 없는 행에서는 비활성이고, 저장 값에는 `data-if` 만 남는다(툴팁 속성은 저장 전에 제거). 관리 버튼은 `<p><a href="[[manage_url]]" style=…>Manage / Modify Reservation</a></p>` 이며 버튼 글자는 편집기에서 바로 고친다.
  - **변수 표시:** 텍스트 속 `[[key]]` 는 영문 키가 적힌 편집 불가 배지(`<span data-var>`)로 보인다(예전 템플릿의 `[[reservation_details]]`·`[[manage_button]]` 도 일반 배지). Jodit 값 경계(`beforeSetNativeEditorValue`/`afterGetValueFromEditor`)에서 바꾸므로 저장 값·소스 보기·실행 취소 기록에는 항상 `[[key]]` 만 남고 배지 마크업은 남지 않는다. 태그 속성 안의 변수(`href="[[manage_url]]"` 등)는 배지로 바꾸지 않는다.
  - **변수 선택 창 (`[변수 삽입]`):** 편집기 상단 버튼으로 여는 떠 있는 창이다. 커서가 메일 제목이나 본문에 있을 때만 버튼이 활성화되고(그 외 툴팁 `메일 제목이나 본문에 커서를 둔 뒤 누르세요`), 항목을 누르면 그 커서 위치에 들어가고 창이 닫힌다. 상단 검색칸(영문 키·한글 설명으로 목록 필터, 자동완성 아님 — `[[` 자동완성은 만들지 않음), 그룹(고객·예약 / 지점 / 예약금 / 대체 지점 / 발송 시 입력 / 계산 문단 / 기타)은 접기·펼치기, 항목은 영문 키 한 줄(고정폭, 넘치면 말줄임), 한글 설명은 마우스 오버로만 보여 준다. 누르면 커서가 있던 칸(제목 또는 본문)의 커서 위치에 들어간다. 계산 문단 `deposit_notice`(예약금 안내 문단)와 `cancel_reason`(자동 취소 사유 문장 — `BOOKING_CANCELLED` 전용, 예약금 가승인 실패 후 기한 내 재결제가 없어 시스템이 취소했을 때만 서버가 영문 사유 문장으로 채우고 그 밖에는 빈 값이라 `<p data-if="cancel_reason">` 행이 빠짐, 고객·직원이 입력한 취소 사유는 내부 기록이라 넣지 않음, 2026.12.15 v0.11.0), `change_summary`(변경 내역 표 — `BOOKING_MODIFIED` 전용, 바뀐 항목만 이전 값 취소선 → 새 값으로 서버가 계산한 HTML 표, 2026.12.15 v0.11.1)는 해당 자동 발송 메일의 `variables` 에 있을 때만 보이며, 제목에서는 빈 값이 되므로 항상 본문에 들어간다(툴팁 `본문 전용`). `reservation_details`·`manage_button` 은 선택 창에 보이지 않는다(`블록 ▾` 프리셋으로 대체, 서버는 기존 템플릿 호환으로 계속 렌더링). 자동 발송 메일은 API `variables` 에 있는 것만, 수동 템플릿은 계산 문단을 뺀 전체를 보여 준다. 변수 목록은 API `renderVariables`와 같다(아래 4.3절 정본: notification-and-template-policy).
  - **`requiresAltBranch` 자동 산출 (수동 템플릿):** 체크박스는 없다. 제목·본문에 `[[alt_` 변수가 하나라도 있으면 저장 시 `true`, 없으면 `false` 로 보낸다(직원이 직접 켜고 끌 수 없음). 저장 값은 명시적 불리언 필드다.
  - **미리보기:** 입력 후 0.4초 뒤 `POST /admin/mail-templates/preview`(자동 발송 메일이면 `systemCode` 포함)로 서버 렌더링(샘플 고객 Jane Doe·4명·7일 뒤 18:30, 첫 번째 지점·대체 지점은 두 번째 지점 실제 정보, 실제 발송과 같은 이스케이프·브랜드 헤더/로고/푸터). 렌더링된 제목과 HTML을 **빈 `sandbox` iframe** 에 표시한다(스크립트·폼·동일 출처 접근 차단).
  - **미저장 경고:** 편집 중 다른 템플릿 선택·설정 탭 전환·경로 이동은 확인을 거친다(5.3절 공용 가드).
- **HTML 보안:** 서버는 저장·미리보기 시 `<script>`·인라인 이벤트 핸들러·`javascript:` URI를 제거한다. 화이트리스트 기반 sanitize는 아직 도입하지 않았다(새 의존성 필요 — 보류, api dev-checklist S-14). Jodit 링크 대화상자는 주소 형식을 제한하지 않으므로 이 서버 제거 규칙에 의존한다.
- **수동 메일 발송 모달 연동:** 예약 상세 드로어의 수동 메일 발송 `Dialog`에서 이 탭의 활성 템플릿과 `확정 메일 재발송` 옵션을 선택할 수 있다(4.2절).

#### 탭 3-1. 서명 관리 (`/settings/signature`, `SignatureTab`, v1.2.0 · API 1.4.0)

- **목적 (2026.12.18 사장님 결정):** 메일 맨 아래 서명을 템플릿마다 복사해 두지 않고 한 곳에서 관리한다. 모든 메일 템플릿(수동·자동)은 본문에 `[[signature]]` 변수를 넣으면 발송·미리보기 때 이 서명으로 바뀐다(본문 전용 — 제목에서는 빈 값).
- **보기·권한:** `시스템 설정` 하위 메뉴 `메일 템플릿 관리` 바로 다음. v1.11.0 부터 메뉴는 `ADMIN` 에게만 보인다(지점관리자·열람전용은 탭 숨김, 주소로 들어오면 슬롯 관리로). 수정도 `ADMIN` 만 한다(서명은 자동 발송 메일에도 들어가므로 API `PUT` 이 `ADMIN` 전용).
- **화면:** 왼쪽 편집 카드(메일 템플릿과 같은 `RichHtmlEditor`, 서버가 저장 시 템플릿과 같은 허용 목록으로 정리) + 오른쪽 실시간 미리보기(편집 중인 HTML 을 빈 `sandbox` `iframe` 에 그대로 표시). 변수 삽입 칩은 두지 않는다(v1.2.1, 2026.12.18 사장님 결정 — 서명에는 변수를 쓰지 않음, 기본 서명에도 `[[…]]` 변수가 없음). `[저장]`(와인, 이 화면의 핵심 액션)은 바뀐 것이 있을 때만 켜지고 `되돌리기` 가 함께 보인다. 미저장 변경은 `signature` 키로 미저장 배너·이탈 확인에 잡힌다.
- **안내 문구 (v1.11.0):** 위 설명은 변수를 코드(`[[signature]]`)가 아니라 편집기와 같은 변수 배지(`signature`)로 보여 주고, 이미지 안내는 `로고 등 이미지는 서버에 저장되어 있습니다. 변경 또는 추가를 원하시면 관리자에게 문의하세요.` 로 쓴다. `<script> 등은 저장 시 제거됩니다` 안내는 직원에게 필요 없어 서명·메일 템플릿 화면 모두에서 뺐다(서버 정리는 그대로). 변수 배지는 회색 배경·읽기 전용 칸에서도 보이도록 얇은 테두리(`ring-slate-300`)를 둔다.
- **연동 API:** `GET /admin/mail-signature`(`VIEWER+`, `{ bodyHtml, updatedAt }`, 없으면 `bodyHtml: ""`), `PUT /admin/mail-signature`(`ADMIN`, `{ bodyHtml }` 0~100,000자, 정리된 HTML 을 같은 모양으로 반환).
- **로고 이미지 주소:** 저장된 서명의 API 에셋 이미지는 상대 주소(`src="/api/v1/assets/brand/wangbijib-signature-logo.jpg"`)다. 콘솔은 API 와 다른 출처라 그대로 두면 콘솔 주소로 풀려 깨지므로, 편집기·미리보기에서만 API 출처(`VITE_API_BASE_URL` 의 origin)를 붙여 보여 주고 저장할 때 다시 상대 주소로 되돌린다(API 가 발송 시 환경별 절대 주소로 바꾼다).
- **엑박 원인 (2026.12.18 확인):** 예전 `지점 변경 문의` 템플릿 서명 로고는 Gmail 서명 이미지 주소(`ci3.googleusercontent.com/mail-sig/…`)였고, 콘솔 CSP `img-src` 가 API 호스트만 허용해 미리보기(같은 CSP 를 따르는 `srcDoc` `iframe`)와 편집기에서 막혔다. 실제 메일 클라이언트에는 CSP 가 없어 보였다. 로고를 API 에셋으로 옮겨 해결했으며 CSP 는 바꾸지 않았다(`img-src` 에 `api`·`dev-api` 호스트가 이미 있음, 로컬 vite 서버는 CSP 헤더가 없어 `localhost:3000` 도 보임).

#### 탭 4. 사용자 관리 · 가입 승인 및 지점 권한 (`/settings/users`, `ADMIN` 전용)
**연동 API:** `GET/POST/PATCH /admin/users`, `POST /admin/users/:id/approve`, `POST /admin/users/:id/reject`, `POST /admin/users/:id/reopen`
- **상단 상태 필터 탭:** `전체` / `승인 대기(PENDING)`(미처리 건수 빨강 배지) / `승인됨(APPROVED)` / `거절(REJECTED)` / `비활성(DISABLED)` + 우측 `[사전 계정 등록]` 버튼.
- **목록 (표, v1.2.0 — 2026.12.18 사장님 결정, 전에는 카드형 행):** 한 사용자 = 한 줄(행 높이 44px) 표 `users-table`, 열 머리글 `이름`·`이메일`·`상태`·`역할`·`지점`·`가입 신청`·`⋮`(화면 읽기용 `작업`). 긴 값은 말줄임(…)하고 마우스를 올리면 전체(`title`). 이름 옆 `(나)`. 이메일(`email === null`인 Kakao 계정은 `Kakao · 이메일 미제공` 표시), 승인 상태 배지(`PENDING` 주황 / `APPROVED` 초록 / `REJECTED` 회색 / `DISABLED` 빨강 — 문구는 상태 코드 그대로, 상태 필터 `승인 대기` 의 빨간 개수 배지도 그대로), 역할 배지(한국어 라벨 `슈퍼관리자`·`관리자`·`매니저`·`뷰어`, 코드(`SUPER ADMIN`·`ADMIN`…)는 툴팁·화면 읽기용, `PENDING` 행은 숨김 — 색은 샌드·와인을 쓰지 않는 중립 계층: 슈퍼관리자 slate-200/700(대비 8.4:1), 관리자 stone-100/700, 매니저·뷰어 흰 바탕 회색 테두리), 마지막 활성 관리자는 역할 옆 `마지막 ADMIN`(툴팁 `최소 1명의 활성 ADMIN 계정이 유지되어야 합니다`), `지점` 열은 담당 지점(`REJECTED` 행은 거절 사유·거절일·90일 자동 삭제 안내), 가입 신청일. 휴대폰에서는 표를 옆으로 밀어 보며 `⋮` 열은 오른쪽에 고정된다. **행 작업 (`⋮` 메뉴)** — 모든 행 작업은 맨 끝 `⋮` 버튼(`user-actions-<id>`, `aria-label` `사용자 작업`, `aria-haspopup="menu"`·`aria-expanded`) 메뉴 안에 있다. 열면 첫 항목에 포커스, `↑`/`↓` 이동, `Esc`(포커스는 `⋮` 로)·바깥 클릭·항목 선택으로 닫힘. `거절`·`비활성화` 는 빨간 글씨. 막힌 항목(슈퍼 관리자 전용·마지막 관리자)은 흐리게 비활성화하고 사유는 툴팁. 항목을 고르면 아래 확인·입력 창은 예전과 같다. OAuth 제공자 배지는 없다(목록 API에 제공자 정보 없음). `REJECTED` 행은 거절 사유(`rejectedReason`, 내부 전용)·거절일(`rejectedAt`)과 "거절 후 90일 경과 시 자동 삭제" 안내를 함께 표시한다.
- **가입 승인 `Dialog` (`PENDING` 행의 `[승인]` 클릭):**
  - 신청자 이름·이메일 확인 → 역할(`VIEWER`/`MANAGER`/`ADMIN` 라디오, **기본 `VIEWER`** ) 선택 → `ADMIN`이 아닐 때 **지점 접근 권한** 지정: `전체 지점` 체크(→ `allBranches: true`, 승인 시점에 존재하는 모든 지점, 이후 신설 지점은 자동 포함되지 않음) 또는 검색 가능한 지점 멀티셀렉트 드롭다운(선택 지점은 아래 칩으로 표시·개별 제거, → `branchIds`). `MANAGER`/`VIEWER`는 둘 중 하나가 필수이며 비어 있으면 요청 없이 인라인 오류를 표시한다. `ADMIN`을 고르면 지점 선택을 숨기고 `ADMIN은 항상 전 지점에 접근합니다` 안내만 표시한다(요청 본문은 `{ role: "ADMIN" }`). → `[승인 확정]` 호출(`POST /admin/users/:id/approve`). ESC·X로 닫히며(요청 중 제외), 지점 드롭다운이 열려 있으면 ESC는 드롭다운만 닫는다.
  - 승인 후 `[역할·지점 수정]` `Dialog`는 같은 역할·지점 선택 UI를 재사용해 현재 값(보유 지점이 전 지점이면 `전체 지점` 체크)으로 열고 `PATCH /admin/users/:id`(`role` + `branchIds` 또는 `allBranches`)로 저장하며, 저장 시 해당 사용자가 전 기기에서 즉시 로그아웃됨을 안내한다.
  - `[거절]` 클릭 시 거절 사유 입력 `Dialog`(필수, 5자 이상 — 미달 시 확정 버튼 비활성, "신청자에게는 공개되지 않는 내부 기록" 안내) 후 `POST /admin/users/:id/reject`(`{ reason }`) 호출.
- **확인 `Dialog` (현재 구현):** `[거절]`(사유 5자 이상, 미달 시 확정 비활성)·`[재심사]`·`[재활성화]`(사유 필수)·`[비활성화]`(전 기기 즉시 로그아웃 안내) 모두 ESC로 닫히는 확인 `Dialog`를 거치며, API 오류(예: `409 LAST_ADMIN_PROTECTED`, `409 CONFLICT` `details.reason = INVALID_ACCOUNT_STATE`, `400 VALIDATION_ERROR` `details.unknownBranchIds`)는 `Dialog` 안에 한국어로 표시하고, `409`이면 다른 관리자가 먼저 바꾼 경우이므로 목록을 재조회한다. `REJECTED` 행의 `[직접 승인]` 은 가입 승인 `Dialog` + 사유 입력 필수.
- **`[사전 계정 등록]` `Dialog` (현재 구현):** 이메일(앞뒤 공백 제거·소문자 변환, 형식 검증)·이름(필수) 입력 + 가입 승인 `Dialog`와 같은 역할·지점 선택(기본 `VIEWER`) → `POST /admin/users`(`{ email, name, role, branchIds | allBranches }`, `ADMIN`은 `{ email, name, role }`). 등록 즉시 `APPROVED`이며 해당 이메일로 첫 OAuth 로그인 시 연결됨을 안내한다. 이미 등록된 이메일은 `409 CONFLICT`(`EMAIL_ALREADY_REGISTERED`) → `"이미 등록된 이메일입니다. 목록에서 해당 계정을 확인하세요."`
- **상태별 행 액션 (허용 전이만 노출, 서버는 그 외 전이를 `409 CONFLICT`로 거부):**
  - `PENDING`: `[승인]` / `[거절]`
  - `APPROVED`: `[역할·지점 수정]`(역할·지점) / `[비활성화]`(확인 `Dialog` → `DISABLED`)
  - `DISABLED`: `[재활성화]`(사유 필수 → `APPROVED`, `PATCH /admin/users/:id`)
  - `REJECTED`: `[재심사]`(사유 필수 → `PENDING`, `POST /admin/users/:id/reopen`) / `[직접 승인]`(가입 승인 `Dialog` + 사유 필수 → `APPROVED`, `POST /admin/users/:id/approve`)
- **사용자 수정 / 사전 등록 `Dialog`:**
  - `[역할·지점 수정]` `Dialog` 는 역할·할당 지점만 수정한다(이름은 본인이 `/account` 에서 바꾸고, 비활성화는 행의 `[비활성화]`). 이름 입력은 사전 계정 등록에만 있다.
  - **`DISABLED` 전환 또는 역할(`role`)·지점 권한(`branchIds`) 변경 시** 해당 사용자의 모든 활성 `admin_sessions`가 즉시 무효화되어 전 기기·탭에서 강제 로그아웃(재로그인 필요)됨을 저장 확인 `Dialog`에 안내한다.
  - **슈퍼 관리자 (현재 구현):** 역할 선택에 `SUPER ADMIN · 슈퍼관리자` 항목은 로그인한 사용자가 슈퍼 관리자일 때만 보이며, 고르면 `{ role: 'ADMIN', isSuperAdmin: true }`를 보낸다. 슈퍼 관리자 행의 `[수정]`·`[비활성화]`는 슈퍼 관리자가 아니면 비활성화한다(서버 `403 FORBIDDEN_SUPER_ADMIN_ONLY`, 마지막 슈퍼 관리자 `409 LAST_SUPER_ADMIN_PROTECTED`).
  - **마지막 활성 `ADMIN` 보호:** 현재 `APPROVED` 상태의 `ADMIN`이 1명뿐인 경우, 해당 계정의 역할 변경(`MANAGER`/`VIEWER`) 및 상태 `DISABLED` 전환 컨트롤을 비활성화하고 `"최소 1명의 활성 ADMIN 계정이 유지되어야 합니다"` 툴팁을 표시한다(백엔드 검증과 이중 방어).

#### 탭 5. 공휴일 관리 (`/settings/holidays`, `SettingsPage` 내 — `ADMIN` 전용)
**연동 API:** `GET /admin/holidays?year=` (`VIEWER+`), `POST /admin/holidays`, `PATCH /admin/holidays/:date`, `DELETE /admin/holidays/:date` (`MANUAL`만), `POST /admin/holidays/sync` (본문 `{ year }`, 변경·동기화는 모두 `ADMIN`)
- **상단 바 (현재 구현):** 연도 숫자 입력(기본 올해), `ADMIN`에게만 `[공휴일 API 동기화]` 버튼과 수동 추가 줄(날짜 + `수동 공휴일명` + `[추가]`, `Dialog` 없음, 두 칸 모두 `aria-label`). 안내 문구는 없다. *(자동 동기화 주기: 매년 12월 1일(다음 해)과 매월 1일(올해·다음 해) 05:00 KST, 공공데이터포털 특일정보.)*
- **목록 (`public_holidays`):** 날짜(`date`), 이름(`name`), 출처 배지(`API` 자동 / `MANUAL` 수동), `adminOverride = true`인 행의 `관리자 지정` 배지(관리자가 활성 여부를 바꿔 자동 동기화가 그 상태를 유지함), 오른쪽에 상태 버튼(`활성` 초록 / `비활성` 회색). 요일·최종 수정일 표시와 비활성 행 흐림 처리는 없다. 비활성 `API` 행은 원천에서 사라졌거나 `ADMIN`이 끈 공휴일이며 슬롯 평가에서 무시된다.
- **행 액션 (`ADMIN`):**
  - 모든 행: 상태 버튼(`활성`/`비활성`)을 누르면 `PATCH /admin/holidays/:date`(`isActive` 반전) — 전 역할에 보이지만 `ADMIN`이 아니면 비활성화(disabled)된다.
  - `MANUAL` 행: `ADMIN`에게 `[이름 수정]`·`[삭제]`(확인 없이 즉시 `DELETE /admin/holidays/:date`)가 추가된다. `[이름 수정]` 은 그 행의 이름을 입력 칸(포커스, 100자, 필수)과 `[저장]`·`[취소]` 로 바꾸며, `Enter` 로 저장(`PATCH /admin/holidays/:date` `{ name }`), `Esc` 로 취소한다. 이름이 그대로거나 비어 있으면 요청 없이 닫는다(2026.12.15 v0.11.0).
  - `API` 행: 상태 버튼만 제공한다. 이름 수정·삭제 버튼은 렌더링하지 않는다(다음 동기화가 `API` 행을 다시 갱신하므로 바꾸려면 비활성화 후 `MANUAL`로 관리).
- **수동 추가 (`POST /admin/holidays`, 상단 인라인 입력 + `[추가]`):** 날짜 + 이름 입력, `source = MANUAL`로 저장. 자동 동기화는 `MANUAL` 행을 덮어쓰거나 삭제하지 않는다.
- **`[공휴일 API 동기화]` (`POST /admin/holidays/sync`, 본문 `{ year }`):** 선택 연도를 즉시 재동기화하고 결과(`{연도}년 공휴일 동기화 완료 — 추가·갱신 N건, 비활성화 M건`)를 표시한다. 실패(`502 HOLIDAY_SYNC_FAILED`) 시 다음 정기 실행에서 재시도됨을 안내한다(DEV 채널 `[배치]` 실패 알림은 서버가 발송).
- 모든 변경은 감사 로그(대상 `HOLIDAY`, 작업 `HOLIDAY_UPSERT` / `HOLIDAY_DELETE` / `HOLIDAY_SYNC`)에 기록되며 서버가 SSE `SLOT_CHANGED`를 발행해 캘린더·슬롯 화면이 갱신된다.

#### 탭 6-1. 결제 연동 관리 (`/settings/payments`, `PaymentProvidersTab` — `ADMIN` 전용, 2026.12.14)

**연동 API:** `GET /admin/payment-providers`, `PATCH /admin/payment-providers/:code` (`{ enabled: boolean }`)

- 예약금 대상 예약(설정, 기본 5인 이상 — 2026.12.26 결정 전 9인 이상)의 카드 예약금을 받을 결제사(PayPal·Stripe)를 한 줄씩 보여 준다: 이름, 상태 배지(`사용 중` / `꺼짐`), 마지막 연동 확인 시각(KST) 또는 `서버에 API 키가 없습니다…` 안내, 버튼(`연동 확인 후 켜기` / `끄기`).
- API 키는 서버 환경변수로만 관리하며 이 화면에서 보거나 입력하지 않는다.
- **켜기:** 서버가 결제사를 실제로 호출해 확인하고(`확인 중…`), 통과해야 켜진다. 실패하면 꺼진 상태로 두고 `연동 확인에 실패해 켜지 않았습니다. 서버의 API 키를 확인해 주세요. (결제사가 준 사유)` 를 표시한다. PayPal 안전장치: 전 지점 공통 예약 가능 기간(`maxAdvanceDays`)이 21일을 넘으면 API 가 PayPal 켜기를 `409 CONFLICT`(`details.reason = PAYPAL_MAX_ADVANCE_DAYS_EXCEEDED`, `details.maxAdvanceDays = 21`)로 거절하고 `PayPal 은 사전예약 최대일(전 지점 공통)이 21일 이하일 때만 켤 수 있습니다. 지점 목록 화면의 예약 정책에서 먼저 21일 이하로 낮춰 주세요.` 를 표시한다. 서버에 키가 없는 결제사는 버튼이 비활성이다.
- **끄기:** 켜진 결제사가 하나뿐이면 `끄기` 버튼이 비활성이다(최소 1곳 유지).
- 둘 다 켜면 고객이 예약 단계에서 하나를 고른다. 이미 받은 예약금은 설정과 관계없이 결제한 결제사에서 처리된다.

#### 탭 6. 텔레그램 채널 관리 (`/settings/telegram`, `SettingsPage` 내 — `ADMIN` 전용)

**연동 API:** `GET /admin/telegram-channels`, `PATCH /admin/telegram-channels/:code` (`{ chatId: string | null }`)

- **공통 채널 (현재 구현, 이름 2026.12.18 변경):** `통합 예약알림`(`HQ`, 전 지점 예약 알림)·`시스템알림`(`ALERT`, 관리자용 운영 알림 — 3절 텔레그램 직원 알림 참고) 두 줄, 각각 Chat ID 입력 칸 + `[저장]`(`PATCH /admin/telegram-channels/:code`). 화면에는 `(HQ)`·`(ALERT)` 코드를 표시하지 않으며, 저장 토스트도 `통합 예약알림 텔레그램 채널을 저장했습니다.` 처럼 이름으로 표시한다. 빈 값으로 저장하면 `null`(미설정). 최종 수정 시각·안내 문구·저장 확인 `Dialog` 는 없다. 기술 알림용 DEV 채널은 서버 환경변수 `TELEGRAM_CHAT_ID_TEST` 로만 관리하며 이 탭에 없다. *(동작: `시스템알림` 이 비어 있으면 그 알림은 `통합 예약알림` 으로 보내지고, `통합 예약알림` 이 비어 있으면 통합 발송(및 그 폴백)이 생략된다.)*
- **지점 채널:** 이 탭에는 지점 채널 테이블이 없다. 지점 채널 ID는 `지점 · 영업시간` 탭의 `지점 텔레그램 Chat ID` 칸에서만 수정한다.
- **초기값 안내:** 최초 값은 서버 운영자가 작성한 시드 파일(`seed/telegram-channels.local.json`)에서 적재되며, 시드는 비어 있는 값만 채우므로 이 탭에서 수정한 값은 재시드로 덮어써지지 않는다.
- **호스트 스크립트 사본 안내:** 백업·디스크·컨테이너 등 호스트 스크립트 경보(`[서버]`·`[배치]`)는 서버 `<배포 경로>/.env` 의 `TELEGRAM_CHAT_ID_TEST`(DEV 채널)를 먼저 쓰고, 비어 있을 때만 `TELEGRAM_CHAT_ID_ALERT`(DB `ALERT` 사본)를 쓴다. 그래서 `TELEGRAM_CHAT_ID_TEST` 가 비어 있는 서버에서 `ALERT` 를 바꾸면 운영자가 `TELEGRAM_CHAT_ID_ALERT` 도 맞춰야 한다(화면 경고 없음).
- 변경은 감사 로그(대상 `TELEGRAM`, 작업 `TELEGRAM_CHANNEL_UPDATE`; 지점 채널은 `BRANCH_UPDATE`)에 기록된다.

#### 탭 7. 마이그레이션 (`/settings/migration`, `MigrationTab` — 슈퍼 관리자 전용)

**연동 API:** `POST /admin/migration/reservations` (`{ mode: "preview" | "apply", csv, krwPerUsd?, paxOverrides? }` — api reservation-api.md 8.6절)

- **노출:** `me.isSuperAdmin = true`일 때만 탭을 렌더링한다(다른 `ADMIN`·`MANAGER`·`VIEWER`는 탭 없음, `/settings/migration` 직접 진입 시 `/settings/slots`로 대체). 서버도 `403 FORBIDDEN_SUPER_ADMIN_ONLY`로 막는다.
- **화면 문구:** 원본 파일명·시트 이름은 표시하지 않고 `예약 데이터 CSV 업로드` 로만 안내한다. 접이식 `필수 컬럼` 도움말: `id`, `branch_id`, `reservation_date`, `customer_name`, `pax`, `status`, `booking_request_date` 또는 `created_at` (첫 행 컬럼명, 순서 무관, 기타 컬럼 무시, 최대 10 MB).
- **흐름:** 파일 선택(10 MB 초과면 전송 전에 안내) → `[미리보기]` (`mode: "preview"`, 서버 롤백) → 요약 카드(전체 행·신규(적재 예정)·이미 있음(건너뜀)·제외·시각 보정·예약금 이력 생성·전화번호 미인식·원화 의심 금액) + 상태별 건수 + `제외된 행`(행 번호·ID·사유)·`시각 보정`(행·ID·`from → to`) 표 → `[가져오기]` (미리보기 후에만 활성) → 확인 `Dialog`(신규·건너뜀·제외 건수, 고객 메일·텔레그램 미발송 안내) → `mode: "apply"` → `가져오기 결과` 와 완료 문구. 같은 파일을 다시 올리면 `신규 0`·`이미 있음 N` 으로 보인다.
- **원화 의심 금액 (`krwSuspects`, `deposit_amount >= 1000`):** 미리보기에 있으면 결과에 `원화 의심 금액 (N건)` 표(행·ID·원화 금액 `₩150,000`·변환 USD — 환율 전에는 `환율 입력 필요`)를 보이고, 업로드 카드에 필수 숫자 입력 `적용 환율 (실행일 기준, 원/USD)`(0보다 큰 수, 아니면 `0보다 큰 숫자를 입력하세요.`)를 띄운다. 환율 1개를 모든 원화 건에 적용하며 외부 환율 API는 쓰지 않는다. 환율을 넣고 `[미리보기]` 를 다시 실행하면 `krwPerUsd`가 전송되어 변환 USD(`$107.14`)가 표에 나온다. 확인 `Dialog`는 `원화 의심 금액 N건을 실행일 기준 환율 ₩1,400/USD로 USD 변환하고, 원화 금액은 관리자 메모에 남깁니다.` 를 함께 표시한다(메모 줄의 날짜는 서버 실행일).
- **인원 입력 필요 (`paxNeedsInput`, `pax` 칸에 전화번호 형식 값):** `인원 입력 필요 (N건)` 표(행·ID·원본 값·인원 입력 1~100 정수)를 업로드 카드에 보인다. 입력값은 다음 미리보기·가져오기에 `paxOverrides`(`{ [legacyId]: number }`)로 전송되며, 입력 후 재미리보기에서 서버가 더는 목록에 넣지 않아도 표와 입력값은 유지된다(새 파일 선택·가져오기 성공 시 초기화). 범위 밖이면 `인원은 1~100 사이의 정수로 입력해 주세요.` 확인 `Dialog`에 해당 건수와 메모 보존 안내를 표시한다.
- **승인 보정 (전환기 임시, 레거시 환불 완료 후 삭제):** 미리보기 응답에 이미 가져온 예약 중 예약금을 `CAPTURED`(환불 필요)로 보정할 행이 있으면 `예약금 승인 보정 — 환불 필요 (N건)` 표(지점·예약·방문일·금액)를, 방문일이 지난 확정(`confirm`) 행 수가 있으면 `방문일이 지난 확정(confirm) 행 N건은 변경하지 않습니다.` 를 보이고, 확인 `Dialog` 에도 보정 건수를 표시한다. (응답 필드 `depositCorrections[]`(`id`·`reservationCode`·`branch` 지점 슬러그·`visitDate`·`amount` USD, 방문일 순)·`pastVisitDepositConfirm` — openapi 응답 스키마 없음, `MigrationTab` 로컬 타입.)
- **결제 대기 (v0.18.0, API 0.16.0 — v1.1.0 에서 `레거시 대기` → `결제 대기`):** 응답 `legacyDepositPending`(`{ id, reservationCode, branch, visitDate, amount, existing }[]`)이 있으면 `결제 대기 — 결제 링크 메일 발송 예정(적용 후: 발송) (N건)` 표(지점·예약·방문일·예약금·구분 `신규`/`기존 예약 보정`), `legacyDepositManual`(`reason`: `PAST_VISIT`·`DEADLINE_PASSED`·`NO_EMAIL`)이 있으면 `결제 대기 — 메일 없음, 직원 연락 필요 (N건)` 표(사유 `방문일 지남`·`결제 기한 지남`·`이메일 없음`)를 보인다. 확인 `Dialog` 는 각각 1건 이상일 때 결제 링크 메일 발송·자동 취소 안내와 메일 없이 표시만 한다는 안내를 덧붙이고, 업로드 안내 문구는 고객 메일이 이 결제 요청만 예약당 1회 발송된다고 적는다.
- **이관 표시 (v0.15.0, API 0.13.0):** API 는 모든 이관 예약의 비공개 메모 첫 줄에 `[이관] 레거시 예약` 을 넣고, 같은 CSV 재업로드 때 표시가 없는 기존 예약에만 한 번 추가한다. 결과 화면은 `privateNoteMarkers`(`{ id, reservationCode }[]`) 건수로 `이관 표시(비공개 메모 첫 줄 [이관] 레거시 예약)를 추가할(적용 후: 추가한) 기존 예약 N건` 을, 확인 `Dialog` 는 1건 이상일 때 `이미 가져온 예약 N건의 비공개 메모 첫 줄에 [이관] 레거시 예약을 추가합니다.` 를 보인다(필드가 없는 이전 API 응답이면 숨김).
- **`[가져오기]` 활성 조건:** 마지막 미리보기 응답에 `krwRateRequired = false`이고 `paxNeedsInput`이 비어 있으며, 그 미리보기를 보낸 뒤 환율·인원 입력값이 바뀌지 않았을 때만 활성화한다(미리보기한 값 그대로 적용). 그 전에는 `적용 환율·인원을 입력한 뒤 미리보기를 다시 실행하세요.` 또는 `입력값을 반영하려면 미리보기를 다시 실행하세요.` 안내를 보인다.
- **오류:** `400 LEGACY_CSV_MISSING_COLUMNS` → `필수 컬럼이 없습니다: pax, booking_request_date 또는 created_at` 처럼 누락 컬럼 이름을 나열, `400 LEGACY_CSV_EMPTY` → 빈 파일 안내, `413` → 10 MB 안내, `422 LEGACY_IMPORT_FAILED` → 전체 취소(저장 없음)·DB 오류 코드 안내, `400 LEGACY_KRW_RATE_REQUIRED` → `원화 의심 금액 N건이 있어 적용 환율을 입력해야 합니다.`, `400 LEGACY_PAX_INPUT_REQUIRED` → 인원 입력 후 재미리보기 안내.
- **데이터 취급:** CSV 원문은 컴포넌트 상태에만 두고(로그·URL·`localStorage` 미사용) 가져오기 성공 시 비운다. 처리 중에는 파일 선택·버튼을 비활성화해 중복 전송을 막는다.
- **완료 후:** 예약 목록·상세·캘린더·통계·슬롯 쿼리를 무효화해 다시 조회한다.

---

### 4.5 활동 로그 뷰 (`/activity-logs`, `ViewActivityLog` 계승, `ADMIN` 전용)

**연동 API:** `GET /admin/activity-logs`

- **현재 구현 (콘솔):** 기간(`dateFrom`~`dateTo`, URL에 없으면 최근 7일, `[전체 기간]` = `period=all`)·수행 주체(`actorType`)·대상 유형(`targetType`)·결과(`status`)·검색어(`search`)·작업 코드(`action`, 정확히 일치)·페이지(`page`)를 URL Search Params로 동기화한다(새로고침·공유 시 유지, 텍스트 필터는 Enter로 적용). 목록 `상세` 칸은 2줄 미리보기이며, 행 클릭 시 상세 `Dialog`(ESC 닫힘)가 발생 일시·주체·담당자·IP·작업·대상(예약이면 `[예약 상세 열기]` — 로그 화면을 배경으로 `/reservations/:id` 드로어)·결과·전체 `details`(줄바꿈 유지, 잘림 없음)·`changesJson` `구분 | 변경 전 | 변경 후` 표(민감 키 제외)·원본 JSON(스크롤, 복사)을 보여 준다. 대상 칸의 예약 링크도 같은 방식으로 드로어를 연다.

- **필터 바 (URL Search Params 동기화):**
  - 기간 선택 (`dateFrom` ~ `dateTo`, 기본 최근 7일)
  - 수행 주체 유형(`actorType`): 전체 / `ADMIN` / `GUEST` / `SYSTEM` / `WEBHOOK`
  - 대상 유형(`targetType`): 전체 / `RESERVATION` / `PAYMENT` / `BRANCH` / `SLOT_DEFAULT` / `SLOT_OVERRIDE` / `HOLIDAY` / `MAIL_TEMPLATE` / `ADMIN_USER` / `EMAIL` / `TELEGRAM` / `SYSTEM_BATCH`
  - 결과(`status`): 전체 / `SUCCESS` / `FAILURE`
  - 검색어(`search`): 담당자(이름·이메일), 대상 ID/요약, 상세(`details`) 부분 일치 — Enter로 적용 (IP·작업 코드는 검색 대상이 아님)
  - 작업 코드(`action`): 별도 입력칸, 정확히 일치(대문자로 변환해 전송)
- **로그 테이블 (서버 페이지네이션):**
  - 컬럼: 시각(KST 초 단위), 주체(`actorType` + 담당자 이름, 없으면 이메일 — Kakao `email = null` 대체 문구 없음), 작업(`action`), 대상(`targetSummary`, 없으면 대상 ID — 예약이면 클릭 시 `/reservations/:id` 드로어), 상세(`details` 2줄 미리보기), 결과 배지(`SUCCESS` 초록 / `FAILURE` 빨강). IP와 변경 내용(Diff)은 행 클릭 시 상세 `Dialog`에서만 보인다. 필터 바 우측에 `새로고침` 아이콘 버튼이 있다.
  - **`changesJson` 경량 필드 Diff 표시 및 민감 키 제외:** 서버가 변경된 필드만 추려 기록한 **`changesJson`** (`{ [field]: { before, after } }`)을 상세 `Dialog` 안의 `구분 | 변경 전 | 변경 후` 표로 렌더링한다. 보안상 민감 키(`manageToken`, `token_hash`, `raw_payload`, `turnstileToken`, `authorization`, `cookie`, `access_token`, `refresh_token`, `state` — API [security-rbac-and-privacy-policy.md](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/docs/policies/security-rbac-and-privacy-policy.md) 목록과 동일)는 서버가 기록 시점에 제외(`[REDACTED]`)하며 클라이언트도 렌더링에서 제외한다. 필드 변경이 없는 이벤트(메일 발송, Webhook 수신 등)는 `details` 요약 표시.
- **이관 레거시 로그:** 이관된 `activity_logs`는 원래의 작업(`action`)·대상 이름을 그대로 유지하므로, 신규 서비스 오픈일 이전 로그는 레거시이며 표준 목록에 없는 이름이 표시될 수 있다(별도 변환·필터 없이 문자열 그대로 표시).

---

### 4.6 예약 통계 뷰 (`/analytics`, 신규 · 코드 스플리팅)

**구성:** GNB `통계` 는 하위 메뉴 없이 `예약현황 통계`(`/stats/reservations`, v1.2.0 전 `예약금` 탭)로 바로 가는 링크다(`VIEWER` 는 메뉴 없음). 정산은 별도 메뉴다(4.6.1절). `/stats` 와 그 밖의 하위 경로는 `예약현황 통계` 로 넘긴다. 머리글은 `통계 · 예약현황 통계`. 옛 `/analytics…` 주소는 3.2절대로 넘긴다. *(v1.2.0~v1.15.0 은 `통계` 아래 하위 메뉴 `예약현황 통계`·`해외 카드 결제` 2단계 메뉴였다.)*

**`해외 카드 결제`:** 2026.12.26 삭제, 추후 네이티브 기능으로 재추가 예정(임시 Apps Script `iframe` 화면, `GET /admin/analytics/card-payments` 호출, CSP `frame-src` 모두 제거).

**연동 API:** `GET /admin/analytics/overview`

- **필터 바 (URL Search Params 동기화, `?preset=7d|30d|month|custom&dateFrom=&dateTo=&groupBy=day|week|month&branchIds=`):**
  - 기간 프리셋(`최근 7일` = 오늘 포함 7일 / `최근 30일`(기본) / `이번 달` = 1일~오늘 / `직접 지정`) + 집계 단위(`일별`(기본) / `주별` / `월별`). 날짜 입력을 바꾸면 `직접 지정`으로 전환된다. 시작일 > 종료일 또는 366일 초과면 요청 없이 인라인 오류를 표시한다(API `400 VALIDATION_ERROR`와 동일 기준).
  - 지점 필터: 지점 멀티셀렉트(권한 지점만 노출). 비우면 `branchIds`를 보내지 않으며 서버가 `MANAGER`·`VIEWER`를 할당 지점으로 자동 한정한다. `403 FORBIDDEN_BRANCH`는 `"접근 권한이 없는 지점입니다."`로 표시한다.
- **비율 표기:** API 비율(소수 셋째 자리)을 `%` 소수 첫째 자리로 표시하고, 분모가 0인 `null`은 `—`로 표시한다.
- **숫자 표기:** 건수·인원·금액은 천 단위 쉼표(`1,242팀`, `$1,234.50`), 차트 축·툴팁 포함.
- **상단 KPI 카드 (4개):**
  1. **유효 예약** (`CONFIRMED` + `NO_SHOW` 기준 `bookedTeams`팀, 보조 줄 `전체 {totalReservations}건 · {totalPax}명`)
  *(슬롯 예약율 카드 없음 — 슬롯 정원이 운영 중 바뀌고 과거 정원 이력을 보관하지 않으므로 예약율(정원 대비)은 제공하지 않는다(2026.12.06 제거))*
  3. **노쇼율 (`noShowRate`):** **방문 예정 일시가 이미 도래(경과)한 과거 예약** 기준 `NO_SHOW` ÷ (`CONFIRMED` + `NO_SHOW`) × 100 (%) *(별도 `VISITED` 마킹 없음 — 과거 도래 `CONFIRMED`를 정상 방문으로 집계)*
  4. **취소율 (`cancelRate`):** `CANCELLED` ÷ (`CONFIRMED` + `NO_SHOW` + `CANCELLED`) × 100 (%) *(`EXPIRED`, `PENDING_PAYMENT` 및 지점 이동 원래 예약(`cancel_reason = 'BRANCH_TRANSFER'`) 제외 — 이동된 새 예약은 정상 집계)*
  5. **예약금 순승인액 (`depositCapturedUsd`) & 수수료 차감 순정산액 (`depositNetSettlementUsd`):** 기간 내 노쇼 + 늦은 취소 위약금 승인 건(`NO_SHOW` + `LATE_CANCEL_50` + `LATE_CANCEL_100` + `ADMIN_MANUAL`)의 **순승인액 (`depositCapturedUsd` = `SUM(capturedAmountUsd − COALESCE(refundedAmountUsd, 0))`)** 과 지점 정산 기준 **수수료 차감 순정산액 (`depositNetSettlementUsd` = `SUM(netAmountUsd − COALESCE(refundedAmountUsd, 0))`, `netAmountUsd = capturedAmountUsd − providerFeeUsd`)** 을 병기 표시 (USD, 수수료 지점 부담). 전액 환불(`REFUNDED`) 건도 포함되어 `−providerFeeUsd`(지점 부담 수수료 손실)로 반영되며, `CAPTURE_DECLINED` 건과 이관 레거시 결제(`legacy_squarespace`) 건은 제외
- **차트 및 분석 패널 (`Recharts` 동적 청크 로드):** *(현재 구현: `AnalyticsPage`를 `React.lazy`로 분리해 Recharts는 통계 청크에만 포함된다. 각 패널은 차트 + 상세 표 — 추이(확정/노쇼/취소 누적 막대), 지점별(노쇼율 막대, 표: 유효 예약·노쇼율·순승인·순정산), 시간대별(유효 예약 막대, 표: 유효 예약), 국가별(예약 점유율 도넛 — 상위 5개국 + 나머지 `기타`, 고정 색 순서·범례·툴팁 — 와 같은 상위 5개국 예약 건수 가로 막대, 표: 이모지 국기(국가 코드의 지역 표시 문자, 이미지·추가 의존성 없음, `UNKNOWN`은 🌐)·`Intl.DisplayNames` 한국어 국가명·코드, 예약·유효 예약(방문 완료 = 시각이 지난 `CONFIRMED`)·인원·점유율·취소율·유효 예약율 — 점유율 = 이 나라 기준 건수 / 전체 기준 건수, 취소율 = 취소 / 이 나라 예약, 유효 예약율 = 방문 완료 / 이 나라 예약, 앞으로 올 확정 예약은 두 비율 어디에도 안 들어감, 표 아래 한 줄 설명. 좁은 화면은 표만 가로 스크롤. 제목 옆 세그먼트로 점유율·순위 기준을 고른다: `예약 건수`(기본, API `share`·예약 많은 순) / `유효 예약 건수`(`visitedCount` 많은 순, 같으면 예약 많은 순, 점유율은 콘솔에서 `visitedCount` / 전체 `visitedCount` 합, 합이 0이면 `—`). 도넛·범례·상위 5개국 막대·표 순서·더보기가 모두 그 기준을 따르고, 유효 예약 0건 나라는 도넛에서 빠진다. URL `?countryBasis=visited`). 분모 0(`null`) 비율은 차트에서 빈칸, 표에서 `—`)*
  - **시계열 추이 차트:** 일/주/월별 확정·노쇼·취소 건수 추이(예약 없는 구간도 0으로 표시)
  - **지점별·시간대별 바 차트:** 지점별 노쇼율 비교, 시간대별 유효 예약 팀 수
  - **전화번호 기준 국가별 예약 분포:** `guestCountryCode`(ISO 3166-1 alpha-2) 기준 상위 5개국 + `기타` 도넛과 같은 상위 5개국 가로 막대(도넛·막대·범례 색상 동일, 범례는 예약 많은 순 왼쪽부터·`기타` 맨 오른쪽) + 상세 테이블(상위 5개국만 표시하고 나머지는 `더보기`로 펼침/`접기`, 국가명·국기, 예약 건수, 총 인원, 점유율 `%`, 파싱 불가 번호는 `미식별`로 별도 표기, 국가 코드 글자는 표에 표시하지 않음 — 2026.12.23 사장님 요청)

#### 4.6.1 정산 (`/settlements`, v1.18.0)

레거시와 신규 단체 예약금의 수수료와 지점이 받을 금액·낼 금액을 확인하고, `ADMIN` 은 레거시 결제를 예약·지점에 연결하는 화면이다. 계산 규칙·확인 결과·결정 사항은 API 저장소 [payment-and-deposit-policy.md](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/dev/docs/policies/payment-and-deposit-policy.md) 7.1절·7.2절이 정본이다.

- **메뉴:** `통계` 와 `로그` 사이의 별도 메뉴 `정산`(`MANAGER+`). 휴대폰은 메뉴 드로어에만 두고 하단 탭에는 넣지 않는다. 아이콘은 `정산` 지폐, `로그` 시계로 `통계` 막대그래프와 구분한다.
- **연동 API:** `GET /admin/settlements` (`from`·`to`·`branchIds`), `PATCH /charges/:id`, `POST /confirm`, `GET /statements`, `POST /statements/{pay,unpay,cancel}`(`ids` 여러 건)
- **기간:** 월 단위로 정산하므로 `월`·`6개월`(상반기 1~6월·하반기 7~12월)·`연`·`월 지정`(시작 월 ~ 종료 월, 해를 넘겨도 됨)만 고른다(날짜 지정 없음). 이전·다음 버튼과 기간 선택 상자 하나(`2026년 10월`·`2026년 하반기`·`2026년`, 최신순, 2025년~올해, 미래 기간 없음). `월 지정` 은 같은 너비의 자리에 시작 월·종료 월 선택 상자 둘을 보여 주고 화살표는 없다(시작이 종료보다 늦으면 종료를 시작에 맞춘다). 단위나 기간을 바꿔도 뒤의 버튼·지점 필터 위치는 그대로이고 글자와 선택 상태만 바뀐다(쓸 수 없는 화살표는 숨기지 않고 비활성). 기본은 지난달(KST) — 월말 방문 건의 매입이 다음 달로 넘어가므로 끝난 달을 정산한다. 단위를 키우면 보던 기간이 든 기간으로, 줄이면 그 안에서 미래가 아닌 마지막 월·반기로 간다. URL `?unit=month|half|year|range&period=2026-12|2026-H2|2026|2025-11~2026-11`(지난달이면 없음), 잘못된 값·미래 값은 지난달. API 에는 그 기간의 첫날·마지막 날을 `from`·`to` 로 보낸다. 기간은 방문일 기준(예약의 방문일, 없으면 직접 입력한 방문일)이고 방문일을 모르는 결제는 매입일로 넣는다(API `settlementDate`). 이를 필터 아래 한 줄로 알리고, 보는 기간에 오늘이 들어 있으면 `마감 전 기간이므로 금액이 변동될 수 있습니다.` 를 덧붙인다.
- **지점 필터:** `예약현황 통계` 와 같은 지점 선택(`?branchIds=`). 기간을 바꿔도 다른 필터는 그대로 남는다.
- **용어 (2026.12.31 사장님 결정):** 직원·지점이 보는 화면과 정산서에는 `본사` 라는 말을 쓰지 않는다. 지점 기준으로 `지점이 받을 정산액`·`지점이 낼 수수료액`, 사람은 `관리자` 로 쓴다.
- **지점별 합계 표:** 지점, 통화, 건수, `결제 통화` 묶음(결제금액, 환불금액, 수수료, `지점이 받을 정산액`, `지점이 낼 수수료액`), `원화(KRW)` 묶음(`지점이 받을 정산액`, `지점이 낼 수수료액`), 상태, 버튼. 금액은 기호 없이 숫자만 쓰고 통화는 `통화` 칸에 코드(`USD`·`JPY`)로 적는다(`$` 만으로는 어느 나라 달러인지 알 수 없음). 건별 표도 같다. 표 밖(확정 창·연결 창)의 외화는 `USD 4.70`, 원화는 `₩4,495` 로 쓴다. 지점·통화별 1행(지점 이름은 한 번만)이며 레거시와 신규를 합친다. 수수료는 환불 때 돌려받은 금액을 뺀 최종 수수료(지점 부담분)이고, 지점이 부담하지 않는 수수료가 있으면 그 아래에 `지점 부담 아님 102.35 별도` 처럼 작게 붙인다. 이미 지점에 지급한 결제는 지점이 낼 수수료액만 계산하며 지급한 뒤 고객에게 환불한 금액도 여기에 들어간다(제목 아래 한 줄로 안내). 두 금액의 0 은 `—`. 지점을 모르는 결제는 `지점 미연결` 행(`ADMIN` 만).
- **건별 표:** 방문일, 매입일·환불일(한 칸에 위아래 두 줄, 환불이 없으면 아랫줄 `—`. 매입일은 결제사에서 실제 매입된 날이며 가승인만 된 건은 이 화면에 없다), 지점(짧은 이름, 지점을 모르면 `—`), 예약번호(누르면 예약 상세, 연결된 결제가 여러 건이면 아래에 `정산 N건`), 사유, 통화, 결제금액, 환불금액, 최종 수수료, `지점 부담`(수수료를 지점이 부담하는지 `Y`·`N`, 최종 수수료가 0 이어도 표시하고 `정산 제외` 면 `—`), `지점이 받을 정산액`(이미 지급한 건은 `지급 완료` 표시), `지점이 낼 수수료액`, 결제사(PayPal·Stripe·EXIMBAY), 고객명(길면 줄임), 연결 상태(뒤 세 칸은 `ADMIN` 만). `정산 제외` 행은 두 정산 금액이 `—`.
  - 사유: `선결제`(이 시스템 전에 예약금을 미리 받은 레거시 결제), `노쇼`, `취소(50%)`, `취소(100%)`, `취소(관리자 지정)`(직원이 규정과 다른 비율로 청구).
  - 연결 상태(`미연결`·`예약 연결`·`직접 입력`·`정산 제외`)는 그 자체가 버튼이고 누르면 `선결제 연결` 창이 열린다. `미연결` 만 빨간색. 신규 결제는 `—`.
- **표 정렬:** 합계·건별 표 모두 금액·건수와 그 제목은 오른쪽, 나머지 값과 제목은 가운데. 값이 없는 칸은 `—`. 화면 폭 1280px 에서 가로 스크롤 없이 모두 보여야 한다.
- **환불 예정:** 고객에게 환불할 예약금으로 표시했고 환불할 돈이 남은 건은 환불금액 아래에 `환불 예정` 을 붙이고, 수수료 칸에 환불 후 남을 예상 수수료를 보여 준다. 수수료 칸은 부담 주체와 상관없이 합계에 들어가는 값(API `finalFee`)이고, `정산 제외` 건만 실제 뗀 수수료를 보여 준다.
- **표 머리글 고정:** 지점별 합계·건별 내역 표는 아래로 스크롤해도 그 표가 화면에 있는 동안 열 이름이 상단바 바로 아래에 남는다. 표가 카드보다 넓어 가로로 스크롤하면 열 이름도 같이 움직인다. `예약현황 통계` 표에는 적용하지 않는다.
- **건별 표 지점 필터:** 표 머리글의 지점 다중 선택(`전체 지점` 포함, `ADMIN` 은 `지점 미연결` 도)은 건별 표만 거른다(`?listBranchIds=`, 전체면 없음, `지점 미연결` = `unassigned`). `미연결만 보기`(`?unmapped=1`)와 함께 적용되고 제목의 건수도 따라간다. 화면 위 지점 필터는 합계와 건별 표 모두에 적용된다.
- **레거시 결제 연결(`ADMIN`):** 건별 표에 고객명과 연결 상태(`예약 연결`·`직접 입력`·`미연결`·`정산 제외`)를 보여 주고, `미연결만 보기` 로 거른다. 레거시 행의 연결 상태를 누르면 공용 `ModalFrame` 창이 열린다. `MANAGER` 에게는 버튼·고객명이 보이지 않는다.
  - 창 위쪽: 매입일·환불일·결제금액·수수료(`결제 수수료 − 환급 수수료 = 최종 수수료`)·결제사·고객명·이메일(읽기 전용).
  - `예약 연결`: 예약번호·이름·이메일·방문일로 검색(기존 예약 목록 검색)해 1건을 고른다. 결과에 예약번호·지점·방문일·인원·예약금과, 이미 연결된 결제가 있으면 그 건수·결제사·금액·매입일을 보여 준다. 그런 예약으로 저장하면 `추가 연결` 여부를 확인 창으로 묻는다(저장 직전에 다시 조회하며, 조회에 실패하면 저장하지 않는다). 한 예약에 결제가 여러 건일 수 있어 막지는 않는다. 이미 연결된 건을 열면 같은 예약의 다른 결제를 `이 예약에 연결된 다른 정산 N건` 으로 보여 준다.
  - `직접 입력`: 지점 드롭다운(필수), 고객명(결제자 이름이 미리 채워짐)·방문일(환불일, 환불이 없으면 매입일이 미리 채워짐)·인원·메모(선택). 예약은 만들지 않는다.
  - `정산 제외`: 메모(필수).
  - 공통: `수수료를 지점이 부담`(`Y` 기본·`N`, API 값은 `BRANCH`·`HQ` 그대로), `지점에 이미 지급함`(수수료를 빼기 전 금액을 먼저 지급한 건. 그 뒤 고객에게 환불한 금액은 지점이 돌려줄 금액이라 `지점이 낼 수수료액` 에 들어간다), `환불 예정`(환불할 돈이 남은 건만 표시, `이미 지급함` 과 함께 켤 수 없음. 두 체크박스는 글자를 눌러서는 바뀌지 않고 네모 칸을 눌러야만 바뀐다), EXIMBAY만 `수수료` 직접 입력(비우면 `미확인`), `별도 환불 금액`·`환불일`(송금으로 돌려준 건). 이미 연결된 건은 `[연결 해제]` 가 함께 나온다.
  - 저장: `PATCH /admin/settlements/charges/:chargeId` → 성공하면 정산 조회를 새로 불러온다. 자동 재시도 없음, 실패하면 창을 그대로 두고 오류를 보여 준다. 창은 저장된 값(방문일·인원·메모·별도 환불 금액)으로 채워지고, 비우고 저장하면 `null` 로 보내 지운다.
- **수수료를 모르는 건:** `$0` 이 아니라 `미확인` 으로 표시하고, 합계 옆에 `미확인 n건 제외` 를 붙인다. 합계에 아는 금액이 하나도 없으면 합계도 `미확인`.
- **PC 전용 (2026.12.31 사장님 결정):** 화면 폭이 `md`(768px) 미만이면 `정산은 PC에서만 볼 수 있습니다. PC로 접속해 주세요.` 안내와 예약 목록 링크만 보여 주고 정산 API 를 부르지 않는다(`useIsPc`). 창을 넓히면 화면이 나온다. PC 에서 창을 열어 둔 채 폭을 줄이면 뒤의 화면만 안내로 바뀌고 열린 창과 입력값은 그대로 남는다.
- **달별 현황판 (`MonthBoard`):** 맨 위 `정산` 카드. `GET /admin/settlements/months` 를 따로 조회하며 지점 필터와 무관하다(`전체 지점 기준`, `MANAGER` 는 `담당 지점 기준` 표시). 달을 누르면 그 달, 여러 달을 드래그하면 `월 지정` 으로 그 기간을 연다(방향·연도 무관, 아직 오지 않은 달은 제외). 각 달은 상태 아래에 `결제 N건`(실제 결제된 예약금, 정산 제외 건은 뺌)을 보여 준다. 결제가 있어도 정산할 금액이 0 이면 상태는 `없음` 이다. 연결·확정·완료·취소 뒤에는 정산 조회와 함께 새로 불러온다.
  - 한 해가 한 줄 12칸(좁은 PC 화면에서는 6칸·4칸씩 줄바꿈), 최근 해가 위. 최근 두 해와 `완료` 되지 않은 달(미연결·미확정·확정)이 있는 해는 항상 보이고, 그 전의 모두 끝난 해만 `이전 연도 보기` 버튼에 접는다(접을 해가 없으면 버튼 없음). 조회 전이나 조회 실패 시에는 모든 해를 보여 준다.
  - 상태는 글자와 색으로. 미연결 결제가 있으면 빨간 칸에 두 줄: `미연결 n건` 과 `미확정`(이번 달이면 `진행 중`). 미연결 결제가 있는 달은 확정된 달로 볼 수 없으므로 모든 지점이 확정·완료여도 `미확정` 이다(2026.12.31 사장님 결정). 미연결이 없으면 한 줄: 이번 달 `진행 중`(회색, 설명 `당월 정산은 월 마감 후 확정할 수 있습니다`), 미확정 지점이 하나라도 있으면 `미확정`(노랑), 다음은 `확정`(파랑), `완료`(초록), 정산할 것이 없는 지난 달은 `없음`(회색). 앞으로 올 달은 달 이름만. 지점 수는 쓰지 않는다. 같은 단어는 어느 칸에서나 글자색·굵기·크기가 같다(빨간 칸 위에서도 대비 4.5:1 이상).
  - 칸을 누르면 다른 필터를 유지한 채 그 달의 월 단위로 간다. 앞으로 올 달은 미연결 결제가 있을 때만 링크다. 보는 달에 테두리와 `aria-current`, 6개월·연 단위에서는 그 기간의 모든 달.
  - 제목 줄: 미연결 결제가 있으면 빨간 배지 `미연결 32건`(0 이면 없음), 오른쪽 `[접기]`/`[펼치기]`(접으면 제목 줄만, 브라우저에 기억 `console-settlement-board-folded`, 저절로 바뀌지 않음).
  - `MANAGER` 에게는 미연결 배지와 빨간 칸이 없고, 상태는 자기 지점만으로 판단한다(API 가 할당 지점만 센다). 불러오는 중이거나 실패해도 칸 자리는 그대로여서 아래 화면이 밀리지 않고, 실패하면 제목 줄에 안내와 `[다시 시도]`.
- **미연결 행(`ADMIN`):** 건별 내역의 `미연결` 행은 줄 전체가 옅은 빨간 배경(rose-50)이고 상태 배지도 빨강(rose)이다. 색만으로 알리지 않도록 배지 글자 `미연결` 은 그대로 둔다.
- **정산 상태와 버튼 (지점별 합계):** 계약은 reservation-api 8.5.2절, 규칙은 payment-and-deposit-policy 7.2절. 원화·상태·버튼은 지점마다 한 칸이다(통화가 여럿이면 묶음).
  - **규칙 (사용자 결정 2026.12.31):** 보는 기간이 한 달이든 여러 달이든 한 묶음으로 보고, 상태는 가장 덜 끝난 달을 따른다. 버튼은 그 상태로만 정해지며 화면에 보이는 해당 달 전체에 적용된다. 아직 끝나지 않은 달은 판단에서 뺀다(`branchState`).

    | 상태 | 조건 | 버튼 |
    |---|---|---|
    | `미확정` | 확정하지 않은 달이 하나라도 있음 | `[확정]` |
    | `확정` | 모두 확정했고 완료하지 않은 달이 있음 | `[정산서 발급]`·`[완료]`·`[확정 취소]`(완료·취소는 완료 전인 달만) |
    | `완료` (한 달이면 아래에 완료일 `2026-12-05`) | 모두 완료 | `[정산서 발급]`·`[완료 취소]` |
    | `진행 중`·`정산 없음` | 끝나지 않은 달뿐이거나 정산할 금액도 이전 달 조정도 없음 | 없음 |

  - 여러 달의 상태가 섞이면 상태 아래에 `3개월 중 1개월 미확정`·`2개월 중 1개월 완료` 를 붙인다. `[정산서 발급]` 외의 버튼은 `ADMIN` 만. 색은 달별 현황판과 같다(`STATUS_STYLE`). 원화는 묶음이 모두 확정된 뒤에만 나온다. 한 달 보기에서 확정한 달의 정산액·수수료액은 고정된 금액이고, 건수·결제·환불·수수료는 지금 값이다. 확정 후 바뀐 건이 있으면 `다음 정산 조정 n건`, 이전 달 조정(`pendingAdjustments`)이 있으면 `이전 달 조정 n건` 을 붙이고 그 달 결제가 없는 지점도 한 줄로 나온다.
  - `지점별 합계` 오른쪽 위 `[11월 모두 확정]`(여러 달이면 `[모두 확정]`, 지점 필터를 쓰면 `[선택한 지점 11월 확정]`·`[선택한 지점 확정]`)은 보이는 기간의 미확정 지점·달을 한 번에 확정한다. 남은 것이 없으면 없다.
  - **미연결이 있으면 확정 불가 (사용자 결정 2026.12.31):** 보는 기간의 끝난 달에 지점 미연결 결제가 있으면(현황판 `unmapped`, 지점 필터와 무관) `[확정]`·`[모두 확정]` 을 비활성으로 두고 옆에 `미연결 n건을 처리해야 확정할 수 있습니다`를 적는다. 누르면 지점 필터를 풀고 건별 내역을 `미연결만 보기` 로 바꿔 그 표로 이동한다. 서버도 `409 SETTLEMENT_UNMAPPED` 로 거부한다. 이번 달의 미연결은 막지 않는다.
  - **확정 창 (`ConfirmSettlementDialog`):** `POST /confirm` 을 `dryRun: true` 로 불러 금액·막힌 건(`수수료 미확인`·`환불 예정`)·이전 달 조정·지점 미연결 건수를 보여 준다. 여러 달이면 달마다 환율·기준일 칸이 따로 나오고 한 번에 저장한다(하나라도 실패하면 모두 저장하지 않음). 통화별 환율(소수 4자리까지)과 기준일(기본값은 그 달 마지막 평일, 공휴일은 보지 않음. 같은 달을 확정한 지점이 있으면 그 값)을 입력하면 원화를 서버가 다시 계산하고, 화면의 환율로 계산이 끝나야 `[확정]` 이 켜진다. 막힌 건이 하나라도 있으면 확정할 수 없다. 확정할 때 화면에 보인 원화를 `expected` 로 함께 보내고, 그사이 금액이 바뀌었으면(`409 SETTLEMENT_CHANGED`) 창을 그대로 두고 새 금액을 불러와 다시 확인하게 한다.
  - **완료 처리·완료 취소·확정 취소 (`StatementActionDialog`):** 완료는 정산 완료일(필수, 기본 오늘)·메모, 취소 2종은 사유(필수). 포함된 예약이 삭제된 정산은 확정을 취소할 수 없다(`409 SETTLEMENT_PAYMENT_DELETED`). 이 화면의 모든 저장은 자동 재시도 없이, 빠르게 두 번 눌러도 한 번만 보내고 성공하면 정산 조회를 새로 불러온다.
- **환율 단위:** 은행 고시와 같게 `JPY`·`VND`·`IDR` 은 100단위, 나머지 통화는 모두 1단위로 입력하고 정산서에도 그렇게 적는다(`환율 (100 JPY)`, `100 JPY = 835.27원`, `statements.ts` 의 `PER_100`). API 에는 항상 1단위 환율(소수 4자리)로 보내므로 100단위 통화는 소수 2자리까지 받는다.
- **정산서 (엑셀):** `GET /statements` 로 받아 브라우저에서 만든다. 파일 이름 `예약금 정산서_<지점>_2026-11.xlsx`(기간이면 `2026-07~2026-12`). 시트는 항상 1개다. 6개월·연·월 지정으로 받으면 화면에 보이는 기간의 확정한 달을 오래된 순으로 이어 쓰고, 달마다 환율·확정일·완료일 줄과 `소계`, 맨 아래 `총 합계` 를 둔다. 달과 달 사이, `총 합계` 앞은 한 줄 띄운다. 위쪽 두 금액은 큰 글자, `총 합계`(한 달이면 `합계`) 줄은 머리글과 같은 베이지 배경에 조금 큰 굵은 글자로 강조한다(위쪽 금액도 전체 합계, `정산 대상` 에는 실제로 담긴 달만). 위에 지점·정산 대상·적용 환율·확정일·완료일과 `지점이 받을 정산액`·`지점이 낼 수수료액`(원), 아래에 건별 내역(`통화` 칸 포함, 표는 통화와 상관없이 하나)과 `합계`. 통화가 여럿이면 통화마다 `통화별 합계`(달마다는 `통화별 소계`)를 먼저 적고, `합계`·`소계` 줄에는 원화만 적는다. 이전 달 조정은 차액만 적고 `비고` 에 원래 달과 환율을 쓴다. 숫자·날짜는 실제 숫자·날짜 칸이고 고객 이름·이메일·결제사는 없다. `MANAGER` 는 할당 지점만 받는다. `write-excel-file` 은 버튼을 누를 때만 불러오며, CSP(`script-src 'self'`)가 막는 blob 워커를 쓰지 않는 `universal-single-thread` 빌드를 쓴다.

---

## 5. 프론트엔드 기술 스택, 아키텍처, 상태 관리 및 품질 전략

### 5.1 기술 스택

| 영역 | 기술 | 선정 사유 |
|---|---|---|
| 프레임워크 | **React 19 + TypeScript + Vite** | `wangbijib-rms-booking`과 스택 통일, 빠른 빌드 및 Cloudflare Pages 정적 배포 |
| 스타일링 | **Tailwind CSS v4** | 기존 GAS 어드민 Tailwind 디자인 토큰(브랜드 Primary 버건디/코퍼 톤, Amber 포인트) 자연 계승 및 모바일 반응형 UI 구현 |
| UI 프리미티브 & 알림 | **자체 공용 컴포넌트 (`ModalFrame` · `DetailDialog` · `Select` · `useDialogLayer`)** | 외부 UI 라이브러리 없이 드로어·모달·드롭다운(포커스 트랩·계층형 ESC 닫힘)을 직접 구현, 결과 안내는 화면 내 인라인 메시지·자체 토스트 |
| 아이콘 | **lucide-react** | 트리 셰이킹되는 단일 아이콘셋 |
| 라우팅 | **React Router v7** | 선언적 라우트, `useSearchParams` 필터 단일 원천, `useBlocker` 미저장 이탈 경고, RBAC Route Guard |
| 서버 상태 & 실시간 푸시 | **TanStack Query (React Query) v5 + Fastify SSE** | Query Key Factory 기반 정밀 캐시 무효화, `useAdminEvents()` SSE(`< 1초`) 실시간 푸시 + `refetchOnWindowFocus: true`, Mutation `retry: false` 기본화 |
| 폼 / 검증 | **React 상태 + `FormData` + 순수 검증 함수** | 별도 폼 라이브러리 없이 Dirty 추적(`useUnsavedChangesGuard`)과 검증 함수(`guestName.ts`, `operatingHours.ts`, `slots.ts`) 사용 |
| 리치 에디터 | **Jodit** (`jodit`, MIT, `React.lazy` 분할) | 기존 jQuery 기반 Summernote Lite 대체, 임의 메일 HTML 보존·소스 보기, `[[key]]` 변수 배지·`블록` 프리셋 |
| 차트 | **Recharts** (`React.lazy` 분할) | `/stats` 전용 동적 분할 로드로 초기 번들 영향 차단 |
| 엑셀 | **write-excel-file** (`import()` 분할) | 정산서 다운로드 때만 로드(MIT, 약 73 kB · gzip 20 kB) |
| 날짜/시간 | **자체 KST 유틸 (`src/utils/kst.ts`)** | `Asia/Seoul (KST)` 고정 포맷팅 및 날짜 계산. 가승인 만료일(`depositExpiresAt`) 대비 날짜 연기 재승인 필요 여부(새 방문일 + 2일)는 `deposit.ts` 에서 계산 |
| API 타입 생성 | **`openapi-typescript` + `openapi-fetch`** | `wangbijib-rms-api` OpenAPI 3.1 스펙 기반 타입 안전 HTTP 클라이언트 자동 생성(`pnpm api:gen`). CI 가 `pnpm api:check` 로 드리프트를 막는다(5.4절) |
| 테스트 | **Vitest(jsdom) + Playwright** | 순수 함수·소수 컴포넌트 단위 테스트(`tests/unit`), API 응답을 Playwright 라우트로 모킹한 E2E(`tests/e2e`), 실스택 E2E(`tests/e2e-live`) |

### 5.2 폴더 구조 (`wangbijib-rms-console`)

```text
wangbijib-rms-console/
├── public/                       # _redirects(SPA 폴백), _headers(보안 헤더), favicon.png, apple-touch-icon.png, brand/wangbijib-logo.png
├── docs/
│   ├── console-spec.md           # 본 설계서
│   ├── policies/console-operations-policy.md  # 매장·본사 운영 정책 및 SOP
│   └── checklists/dev-checklist.md            # 개발 진행 체크리스트
├── src/
│   ├── api/                      # client.ts(openapi-fetch, 에러 문구), queries.ts(queryKeys + Query/Mutation 훅), idempotency.ts, schema.d.ts(openapi-typescript 자동 생성, 수동 편집 금지)
│   ├── config/env.ts             # VITE_* 읽기
│   ├── components/
│   │   ├── layout/AppShell.tsx   # 상단 바(My 메뉴)·왼쪽 메뉴(레일·호버 펼침)·모바일 메뉴 드로어·시스템 설정 하위 메뉴·시스템 알림·예약 알림 피드·배너
│   │   └── ui/                   # Select, BranchMultiSelect, StatusBadge, ModalFrame, DetailDialog, useDialogLayer, useUnsavedChangesGuard, RichHtmlEditor, TokenInput, mailTokens, CopyButton, StatusPage, ErrorPage
│   ├── features/
│   │   ├── auth/                 # LoginPage, OAuthCallbackPage, AuthStatusPage(/pending·/denied), useCan(<Can>), roles, logoutSync, returnTo
│   │   ├── account/              # AccountPage
│   │   ├── reservations/         # ReservationsPage, ReservationDrawer, ReservationRouteDrawer, DepositPanel, DepositStatusDialog, ConfirmStatusDialog, CreateReservationModal, SendTemplateDialog, NotificationLogTimeline, DuplicateGroups, SlotSelect, deposit.ts, guestName.ts
│   │   ├── calendar/             # CalendarPage
│   │   ├── analytics/            # AnalyticsTabs(`/stats/*` 경로·옛 주소 리다이렉트), statsTabs.ts(하위 메뉴), StatsFilters(공용 기간·지점 필터·표), AnalyticsPage (lazy), analytics.ts, SettlementsPage (lazy), SettlementPeriodPicker, settlementPeriod.ts, SettlementMappingDialog, settlements.ts
│   │   ├── settings/             # SettingsPage(`SettingsRoute` 주소 처리, 지점·공휴일·텔레그램 탭 포함), tabs.ts(설정 하위 메뉴 목록·역할별 노출), BranchForms(다국어 칸·지점 추가 창), SlotsTab, MailTemplatesTab, UsersTab, PaymentProvidersTab, MigrationTab, OperatingHoursEditor, api.ts, branches.ts, slots.ts, operatingHours.ts, users.ts
│   │   ├── logs/                 # ActivityLogsPage, changes.ts
│   │   └── notifications/        # useAdminEvents (SSE), rowHighlight
│   ├── utils/kst.ts              # KST 날짜·시각 유틸, 상태 라벨
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── tests/
│   ├── unit/                     # Vitest(jsdom)
│   ├── e2e/                      # Playwright, mock-api.ts 로 API 응답 모킹
│   └── e2e-live/                 # 실스택 Playwright (pnpm test:e2e:live)
├── .github/workflows/            # ci.yml, deploy.yml
├── .env.example                  # Vite 빌드타임 환경변수 템플릿 (로컬 .env 복사, 배포는 GitHub Actions Environments)
├── package.json
├── playwright.config.ts, playwright.live.config.ts, vitest.config.ts
└── vite.config.ts
```

#### UI 컴포넌트 규칙 (현재 구현)

- **네이티브 `<select>` 사용 금지.** 단일 선택은 공용 `Select`(`src/components/ui/Select.tsx`), 다중 지점 선택은 `BranchMultiSelect`를 쓴다. 두 목록 모두 트리거 위치 기준 `position: fixed` 로 띄워 모달·드로어 스크롤 영역에 잘리거나 모달에 세로 스크롤을 만들지 않는다(`BranchMultiSelect` 는 v1.14.3, 가입 승인 창의 지점 목록이 모달보다 길어 스크롤이 생기던 문제 — 아래 공간이 모자라면 위로 펼침). 호출부는 `options`(`{ value, label, disabled? }`)와 `onChange(value)`를 넘기고, 트리거 크기·테두리는 `className`으로 지정한다(기본 `h-10 w-full rounded-xl`).
  - **접근성:** 버튼 트리거(`aria-haspopup="listbox"`, `aria-expanded`) + `role="listbox"`/`role="option"`(`aria-selected`, 비활성 옵션 `aria-disabled`), 감싼 `<label>`·`aria-label`로 이름 지정. 키보드 ↓/↑/Enter/Space로 열기, ↑↓·Home/End 이동(비활성 옵션 건너뜀), Enter/Space 선택, ESC 닫기 후 트리거로 포커스 복귀, Tab 닫기, 글자 입력 type-ahead.
  - **폼:** `placeholder`(값이 옵션에 없을 때 흐리게 표시), `disabled`(`<fieldset disabled>` 포함), `required`·`name`(숨은 입력으로 브라우저 필수 검증과 `FormData` 유지), 비제어 `defaultValue`. 네이티브 `change` 이벤트가 없으므로 Dirty 표시는 `onChange`에서 처리한다.
  - **팝업 위치:** 트리거 기준 `position: fixed`로 그려 모달·드로어의 `overflow`에 잘리지 않는다. 아래 공간이 부족하고 위가 더 넓으면 위로 펼치고, 좌우는 화면 안(8px 여백)으로 맞추며, 최대 높이 256px(공간이 더 작으면 그만큼)에서 내부 스크롤한다. 페이지·모달 스크롤과 화면 크기 변경 시 위치를 다시 계산한다. ESC는 `useDialogLayer` 스택 최상위로 동작해 드롭다운만 닫힌다.
  - **커스텀 렌더:** `renderOption`으로 옵션과 트리거(선택 값)를 함께 바꾼다(예: 예약 상태 필터의 `StatusBadge`).
- **예약 상태 배지:** 공용 `StatusBadge` + `utils/kst`의 `STATUS_LABELS`·`STATUS_BADGE_CLASSES`가 단일 소스다. `확정` 초록(emerald-50/800), `방문완료` 회색(slate-100/700, 중립색 — 브랜드색 `#8B2635` 은 액션 버튼 전용), `노쇼` 호박(amber-50/800), `취소` 장미(rose-50/800 — 활동 피드 `취소` 배지와 같은 계열). 글자 대비는 모두 4.5:1 이상. 목록 표·모바일 카드·드로어 헤더·중복 의심 그룹·목록 상태 필터·캘린더 예약 칩에 같은 색을 쓴다. 표시 값은 API 의 `displayStatus`(없으면 `status`)이고, 상태로 동작을 고르는 곳(Danger Zone 버튼·예약금 버튼)은 계속 `status` 를 본다.

### 5.3 상태 관리·캐시 무효화·권한 가드·실시간 동기화 설계

#### 1) URL Search Params 단일 원천
- `/reservations`, `/calendar`, `/stats`, `/activity-logs`, `/settings`의 모든 필터·정렬·페이지·탭 상태는 **URL Search Params** 를 단일 진실 원천으로 사용한다.
- 각 화면이 `useSearchParams`로 쿼리 파라미터를 직접 읽어 허용 값만 받아들이고 기본값을 정규화하며(별도 Zod 파싱 훅 없음), 뒤로가기·새로고침·알림 딥링크·팀원 간 필터 URL 공유 시 상태 불일치가 발생하지 않도록 보장한다.
- 체크박스 선택 ID 등 일시적인 화면 상태는 해당 피처 컴포넌트의 로컬 React 상태로 유지하고, 오버레이(드로어/`Dialog`)는 자체 `ModalFrame`·`useDialogLayer` 로 관리하고 결과는 화면 내 메시지·자체 토스트로 안내한다(외부 UI 라이브러리 없음).

#### 2) TanStack Query Key Factory & 교차 무효화 매트릭스

```ts
// src/api/queries.ts — 팩토리에 있는 키
export const queryKeys = {
  me: ['admin', 'me'] as const,
  branches: ['public', 'branches'] as const,
  reservations: (q: ListReservationsQuery) => ['admin', 'reservations', q] as const,
  reservation: (id: string) => ['admin', 'reservation', id] as const,
  calendar: (q: CalendarQuery) => ['admin', 'calendar', q] as const,
};
// 그 밖의 키는 각 훅·화면에 리터럴로 둔다(접두어 무효화용):
// ['admin','notifications','counts' | 'items' | 'activity']
// ['admin','slots','effective', ...]
// ['admin','ops','branches' | 'holidays' | 'telegram-channels' | 'users' | 'templates' | 'system-templates' | 'mail-presets' | 'slot-defaults' | 'slot-overrides']
// ['admin','analytics','overview', ...], ['admin','settlements', from, to, branchIds], ['admin','activity-logs', filters, page]
```

| Mutation 액션 | 무효화 대상 Query Keys (접두어) |
|---|---|
| 예약 수정 / 상태 변경 / 수동 예약 추가 / 지점 이동 | `['admin','reservations']`, `['admin','calendar']` (수정·상태 변경은 응답으로 `['admin','reservation',id]` 캐시 갱신. 알림 배지·피드는 SSE `RESERVATION_CHANGED` 로 갱신) |
| 개인 읽음 표시 (`POST /reservations/:id/read`) | `['admin','reservations']`·`['admin','notifications','activity']`(진행 중 조회 취소 후 리페치, v0.22.1), `['admin','reservation',id]`(`isRead` 패치) |
| 전체 읽음 (`POST /reservations/read-all`) | `['admin','reservations']`, `['admin','reservation']` |
| 예약금 `Void` / `Refund` / `Retry` | `['admin','reservation',id]`, `['admin','reservations']` |
| 이메일 오타 교정 재발송 | `['admin','reservation',id]`, `['admin','reservations']`, `['admin','notifications']` |
| 템플릿 메일 발송 | `['admin','reservation',id]` |
| 기본 슬롯 저장 / 선택 지점 일괄 적용 | `['admin','ops','slot-defaults',지점]`, `['admin','ops','slot-overrides',지점]`, `['admin','slots']` |
| 다중 날짜 지정 오버라이드 저장 | `['admin','ops','slot-overrides',지점]`, `['admin','slots']`, `['admin','calendar']` |
| 지점 수정 / 영업시간(`operatingHours`) 저장 | `['admin','ops','branches']` |
| 공휴일 수동 추가 / 활성 전환 / 삭제 / `[공휴일 API 동기화]` (`/admin/holidays*`) | `['admin','ops','holidays']` |
| 공통 텔레그램 채널(`통합 예약알림`·`시스템알림`) 수정 (`PATCH /admin/telegram-channels/:code`) | `['admin','ops','telegram-channels']` |
| 결제사 켜기·끄기 (`PATCH /admin/payment-providers/:code`) | `['admin','ops','payment-providers']` |
| 메일 템플릿 저장·삭제 / 자동 발송 메일 저장 | `['admin','ops','templates']` / `['admin','ops','system-templates']` |
| 예약 읽음·전체 읽음 (`POST /admin/reservations/:id/read`, `POST /admin/reservations/read-all`) | `['admin','reservations']`·예약 상세 + `['admin','notifications','activity']` (예약 알림 읽음 표시·배지, v0.20.0) |
| 서명 조회·저장 (`GET`/`PUT /admin/mail-signature`) | `['admin', 'ops', 'mail-signature']` — 저장 응답으로 캐시 교체 |
| 헤더 알림 지우기·전체 비우기 (`DELETE /admin/notifications/{items,activity}/:id`, `POST .../{items,activity}/clear`) | `['admin','notifications']` (counts·items·activity 전체) |
| 사용자 승인 / 거절 / 권한·상태 수정 | `['admin','ops','users']` |

*(지점·공휴일 변경 뒤 캘린더·슬롯 화면은 서버 SSE `SLOT_CHANGED` 로 갱신된다.)*

#### 3) Mutation `retry: false` 및 금전 액션 안전 원칙
- `QueryClient` 전역 기본 설정에 **`mutations: { retry: false }`** 를 고정한다(네트워크 지연·타임아웃 시 자동 재시도로 인한 중복 결제·중복 메일 발송 원천 차단).
- 조회(Query)는 네트워크 오류·`5xx`·`429`에 한해 **1회만** 재시도하며, `429`는 `details.retryAfter`(또는 노출 시 `Retry-After` 헤더) 초만큼 기다린다(최대 30초). 재시도 후에도 `429`이면 `"요청이 너무 많습니다. N초 후 다시 시도해 주세요."`를 표시한다(관리자 API 세션당 300회/분 제한).
- **Optimistic UI:** 현재 구현에는 낙관적 갱신이 없다. 개인 읽음 표시(`isRead`, `POST /admin/reservations/:id/read`)도 서버 응답 후 목록·상세를 리페치한다(멱등·비파괴 액션에 한한 낙관적 갱신은 구현 예정).
- **Optimistic UI 절대 금지:** **PayPal `Void` / `Capture` / `Refund`**, 이메일 오타 교정(토큰 회전), 슬롯 임시 마감 저장은 반드시 서버 확정 응답 후 UI를 갱신하며, 타임아웃·5xx 발생 시 전체 재시도 대신 **상태 재조회(Reconciliation)** 를 안내하고, 결제 처리 실패(`depositProcessing: "RETRYING"`)는 서버 자동 재시도에 맡기며 `DEAD` 건만 원래 금전 버튼을 다시 눌러 처리한다(별도 재시도 버튼 없음).

#### 4) 액션·지점·필드 단위 권한 가드 (`<Can>` / `useCan`)
- 라우트 가드(`App.tsx` 의 `ProtectedConsole` 세션 확인과 `/activity-logs` 의 `ADMIN` 검사) 외에 컴포넌트 내부에서 일관되게 권한을 평가하는 `useCan()` 훅과 `<Can>` 래퍼를 제공한다.
- 구현: `src/features/auth/useCan.tsx`의 순수 함수 `canDo(me, action, { branchId?, targetBranchId? })`가 아래 매트릭스를 판정하고, `useCan(me).can(action, ctx)`과 `<Can me action branchId fallback>`이 이를 감싼다. 기존 화면별 헬퍼(`canEditReservation` 등)도 `canDo`에 위임한다. 단위 테스트(`tests/unit/can-matrix.test.ts`)가 역할×액션 매트릭스를 고정한다.
- 판정 입력: `user.role`, `user.branchIds`, `action`(예: `reservation.create`, `reservation.edit`, `reservation.transfer`, `reservation.restoreNoShow`, `reservation.readMark`, `deposit.void`, `deposit.refund`, `email.sendTemplate`, `slot.edit`, `branch.edit`, `branch.create`, `mailTemplate.create`, `mailTemplate.edit`, `mailTemplate.delete`, `holiday.manage`, `telegramChannel.manage`, `user.manage`, `activityLog.view`), 리소스 컨텍스트(`branchId?: string`). *(`deposit.retry`·`telegram.resend` 액션은 v1.0.1 에서 `useCan.tsx`·권한 단위 테스트에서도 삭제 — 별도 `[재시도]` 버튼(v0.13.0, DEAD 건은 원래 버튼으로 다시 처리)과 텔레그램 수동 재발송(v0.12.0)이 먼저 제거됨.)*
  - `role === 'VIEWER'` → **`reservation.readMark`는 `true`** (본인 개인 읽음 상태 `POST .../read` 허용), `privateNotes` 열람 `true`, 그 외 모든 공유 데이터 쓰기·발송·예약금 액션 `false`
  - `action === 'reservation.transfer'` → `role === 'ADMIN'`, 또는 `role === 'MANAGER'`이면서 **원래 예약 `branchId`와 대상 `targetBranchId`가 모두** `user.branchIds`에 포함될 때만 `true` (리소스 컨텍스트에 `targetBranchId` 추가, 버튼 노출은 원래 지점 + 대상 후보 1개 이상 권한 기준)
  - `action === 'deposit.refund'` → `role === 'ADMIN'` 또는 `role === 'MANAGER'`(해당 예약의 `branchId`가 `user.branchIds`에 포함된 할당 지점)일 때 `true`
  - `role === 'MANAGER'` → 예약·메모·예약금(`void`/`refund`)·메일 발송·슬롯·지점 정보 쓰기 액션은 리소스 `branchId`가 `user.branchIds`에 포함된 할당 지점일 때만 `true`
  - `mailTemplate.create`/`edit`/`delete` → `ADMIN` 전용(v1.12.0 정리 — 화면은 v1.11.0 부터 `ADMIN` 만, API 1.10.0), `email.sendTemplate`(수동 템플릿 또는 `확정 메일 재발송`) → `MANAGER+`에서 `true`(`MANAGER`는 할당 지점 예약만)
  - `reservation.restoreNoShow`(`NO_SHOW` → `CONFIRMED` 정정, `CANCELLED` → `CONFIRMED` 취소 복구 버튼도 같은 판정), `branch.create`, `user.manage`, `activityLog.view` → `role === 'ADMIN'`일 때만 `true`
  - `branch.telegramChatId` (지점 텔레그램 채널 ID 조회·수정 필드) → `role === 'ADMIN'`일 때만 `true`
  - `telegramChannel.manage` (설정 `텔레그램` 탭·본사 `HQ`/`ALERT` 채널 조회·수정·미설정 배너) → `role === 'ADMIN'`일 때만 `true`
  - `holiday.manage` (공휴일 추가·수정·삭제·활성 전환·`[공휴일 API 동기화]`) → `role === 'ADMIN'`일 때만 `true` (공휴일 목록 조회는 전 역할 허용)

#### 5) Fastify SSE 실시간 푸시 (`useAdminEvents`), 변경 하이라이트 및 로그아웃 탭 전파
- **SSE 실시간 푸시 (`useAdminEvents()`):**
  - 인증된 세션에서 `GET /api/v1/admin/events` SSE 스트림을 구독한다.
  - 서버로부터 `RESERVATION_CHANGED`(예약 생성·수정·상태 변경·취소·만료, `changeType: CREATED | UPDATED | CANCELLED` 포함), `PAYMENT_CHANGED`(예약금 상태 변경), `NOTIFICATION_CHANGED`(이메일 바운스·교정, 텔레그램 발송 결과), `SLOT_CHANGED`(슬롯·영업시간·공휴일 변경 — `['admin','calendar']`·`['admin','slots']` 만 무효화, 설정 화면의 공휴일·슬롯·지점 목록은 무효화하지 않음), `USER_APPROVAL_CHANGED`(가입 승인 대기·처리, `ADMIN` 전용) 이벤트가 도착하면 **1초 이내** 관련 TanStack Query 키(`RESERVATION_CHANGED`·`PAYMENT_CHANGED` → `['admin','reservations']`·`['admin','reservation']`·`['admin','slots']`·`['admin','calendar']`·`['admin','notifications']`, `NOTIFICATION_CHANGED`·`USER_APPROVAL_CHANGED` → `['admin','reservations']`·`['admin','notifications']`)를 리페치한다.
  - `notifications.items`는 드롭다운이 열려 있을 때만 즉시 리페치하고, 닫혀 있을 때는 캐시만 무효화해 다음 클릭 시 최신 목록을 로드한다.
  - 서버는 30초마다 `: keep-alive` 주석 프레임을 보내며, 네트워크 단절 시 브라우저 `EventSource` 가 자동 재연결하고, HTTP 오류(`401`·`429`)로 스트림이 닫히면 세션을 재확인한 뒤 60초 후 다시 연결한다(지수 백오프 없음). 안전망은 `refetchOnWindowFocus: true`이며(수동 새로고침 버튼 없음), 주기 폴링 리페치는 두지 않는다.
- **변경 하이라이트 (`rowHighlight.ts` — `useRowHighlights`):** `RESERVATION_CHANGED`·`PAYMENT_CHANGED` 이벤트의 `reservationId`를 3초간 기억해 리페치된 목록 행·모바일 카드·캘린더 칩에 3초 배경 플래시를 적용한다(`changeType` 기준 생성 초록 / 변경 주황 / 취소 빨강, `PAYMENT_CHANGED`는 변경). 기기의 동작 줄이기 설정과 상관없이 같다.
- **탭 간 SSE 스트림 공유:** api는 세션당 SSE 5개를 넘으면 `429`로 거절하므로, 같은 브라우저의 콘솔 탭들은 스트림 1개를 공유한다. Web Locks(`navigator.locks`, 잠금 `wbj-console-sse-leader`)를 잡은 탭이 리더가 되어 스트림을 열고 받은 이벤트와 연결 상태를 `BroadcastChannel('wbj-console-sse')`로 다른 탭에 전달한다. 다른 탭은 스트림을 열지 않고 전달받은 이벤트로 같은 캐시 무효화·하이라이트를 수행하며, 새로 연 탭은 `hello` 메시지로 현재 연결 상태를 받는다. 리더 탭을 닫거나 로그아웃하면 잠금이 풀려 대기 중인 다음 탭이 리더가 된다. 연결 제한(`limited`) 상태를 받은 탭도 세션을 재확인한다. Web Locks 또는 `BroadcastChannel`이 없는 브라우저는 탭마다 스트림을 연다.
- **웹 푸시·앱 아이콘 배지 (v1.4.0, API 1.5.0 — API reservation-api.md 6.14절):** 콘솔을 휴대폰 홈 화면에 추가해 앱처럼 쓸 때 헤더 알림이 새로 생기면 기기 알림을 받는다.
  - **구성:** `public/manifest.webmanifest`(`display: standalone`, 아이콘 192·512px — iOS 웹 푸시는 매니페스트가 있는 홈 화면 앱에서만 됨), `public/sw.js`(캐시·`fetch` 처리 없음, `push` → `showNotification`(제목·요약) + `setAppBadge(count)`, 알림 탭 → 열린 콘솔 창으로 이동·포커스 또는 새 창으로 `url`(예약 상세 `/reservations/<id>`)), `main.tsx` 에서 서비스 워커 등록.
  - **켜기 (`usePush`):** My 메뉴 `푸시 알림` 스위치를 켜면(iOS 는 사용자 탭 안에서만 권한 요청 가능) 알림 권한 요청 → `pushManager.subscribe`(서버 `GET /admin/push/config` 의 VAPID 공개키) → `PUT /admin/push/subscription`. `끄기` 는 `DELETE` 후 브라우저 구독 해제. 권한 거부·실패는 메뉴 안에 안내. 서버는 구독을 로그인 세션에 묶으므로 로그아웃하면 푸시가 멈추고, 다시 로그인해 앱을 열면 기존 구독을 자동으로 다시 저장한다. 기기에 남은 구독이 서버의 지금 VAPID 공개키와 다른 키로 만들어졌으면(서버 키를 바꾼 경우 — 푸시 서비스가 그 구독으로 오는 푸시를 모두 `403` 으로 거절) 앱을 열 때와 `켜기` 때 그 구독을 해제하고 지금 키로 다시 구독해 저장한다(v1.6.1, 권한이 이미 허용된 기기만. iOS 가 탭 없이 다시 구독을 막으면 메뉴가 `켜기` 로 돌아오니 한 번 누르면 됨).
  - **알림 모양 (v1.6.3, API 1.6.2):** 서버가 텔레그램 예약 알림과 같은 글을 보낸다 — 제목 `🟢 [중앙점] 신규 예약`, 본문 `- 예약번호`·`- 방문일`·`- 이름`·`- 인원` 줄(서비스 워커는 받은 `title`·`body` 를 그대로 표시). iOS 는 홈 화면 앱 알림에 `from {앱 이름}` 줄을 직접 붙이고 없앨 방법이 없다. 앱 이름은 처음 그대로 둔다(v1.7.0, 2026.12.19 사장님 결정 "그냥 그대로 유지하는게 낫겠어. 아이폰이랑 안드로이드 둘 다" — v1.6.3·v1.6.4 의 `apple-mobile-web-app-title` 메타와 manifest 이름 변경을 되돌림): iOS 는 `<title>`(`Wangbijib RMS — 관리자 콘솔`)이 홈 화면에 추가할 때 이름 칸의 기본값, 안드로이드는 manifest `name` `왕비집 관리자 콘솔`·`short_name` `왕비집 RMS`. `<title>` 앞에 `(N)`·`[DEV]` 가 붙어 있을 때 추가하면 그 글자도 기본값에 들어가니 추가 창에서 지우면 된다. 앱 이름은 홈 화면에 추가할 때 정해지므로 이미 추가한 앱은 지우고 다시 추가해야 바뀐다.
  - **지원:** iOS·iPadOS 16.4 이상 홈 화면 앱(Safari 탭에서는 메뉴 숨김), Android Chrome(탭·설치 앱 모두 푸시, 아이콘 배지는 설치 앱에서 런처가 지원할 때 — 대개 점), 데스크톱 Chrome·Edge·Safari. 서버에 VAPID 키가 없으면 메뉴 숨김.
- **`BroadcastChannel('wbj-console-sync')` 로그아웃 전파 (`logoutSync.ts`):** 한 탭에서 로그아웃하거나, 로그인 상태(`['admin','me']` 캐시 존재)에서 조회·변경이 `401 UNAUTHORIZED`를 받으면 즉시 전 탭에 브로드캐스트하여 SSE 연결을 닫고 캐시를 비운 뒤 `/login`으로 이동한다. 데이터 캐시는 탭 간에 브로드캐스트하지 않으며, 각 탭이 공유 SSE 스트림(위)의 이벤트로 자체 캐시를 갱신한다.

#### 6) 코드 스플리팅 및 미저장 이탈 경고
- **라우트·탭 코드 스플리팅:** `AnalyticsPage`(Recharts 포함)와 `MailTemplatesTab` 의 `RichHtmlEditor`(Jodit)는 `React.lazy` + `Suspense`로 분리하여 기본 예약 관리 화면(`/reservations`)의 초기 번들 크기를 최소화한다.
- **미저장 이탈 경고:** 라우터는 Data Router(`createBrowserRouter` + `RouterProvider`)를 사용해 `useBlocker`를 쓴다. React Router는 활성 blocker를 하나만 허용하고 예약 드로어는 모든 경로에 마운트되므로, Dirty 폼은 `useUnsavedChangesGuard(dirty)`로 공용 레지스트리에 등록하고 `App`의 단일 `UnsavedChangesBlocker`가 경로가 바뀌는 이동(뒤로 가기·메뉴·링크, 같은 경로의 쿼리 변경은 앱이 직접 바꿀 때 제외 — 브라우저 뒤로·앞으로는 확인)을 공용 확인 창(`ConfirmDialog`)으로, 새로고침·탭 닫기를 `beforeunload`로 확인한다(브라우저 자체 창이라 문구·모양을 바꿀 수 없음). 같은 경로에서 쿼리만 바뀌는 뒤로·앞으로를 확인하면 레지스트리를 비우지 않는다(지점이 그대로면 초안과 이탈 확인이 남고, 바뀌면 그 화면이 스스로 미저장 표시를 지움). 적용 대상: 예약 드로어 편집·지점 이동 폼(닫기 X/ESC도 확인, 이동을 확인하면 편집을 버리고 닫힘), 설정 `slots` 탭 기본 슬롯 편집 초안·날짜 지정 오버라이드 `Dialog`(필드를 바꾼 뒤 X/ESC 닫기도 확인, 지점 선택 변경 시 초안 폐기 확인), `branches` 탭 지점 설정 폼(필드 변경 후 저장 전)·저장 전 지점 노출 순서(목록 → 상세 이동, `[지점 목록]` 복귀도 확인), `mail` 탭 템플릿 편집기(새 템플릿 입력·기존 템플릿 수정, 다른 템플릿 선택 시에도 확인). 설정 탭 전환(GNB `시스템 설정` 하위 메뉴, `/settings/<탭>` 경로 변경)도 Dirty면 같은 확인 창으로 묻고, 확인하면 입력을 버린다.
- **공용 확인 창 (`ConfirmDialog`, v0.26.0):** 콘솔은 브라우저 기본 `window.confirm`/`window.alert` 를 쓰지 않는다(새로고침·탭 닫기의 `beforeunload` 창만 예외). `src/components/ui/ConfirmDialog.tsx` 의 `confirmDialog({ title?, message, confirmLabel?, cancelLabel?, tone? })`(확인 = `true`, 취소·ESC = `false` 인 `Promise<boolean>`)를 어디서나 부르고, `App` 최상단의 `ConfirmDialogHost` 하나가 요청을 차례로 띄운다. 같은 문구의 요청이 이미 떠 있거나 대기 중이면 새 창을 띄우지 않고 그 응답을 함께 받는다(예: 미저장 `Dialog` 에서 ESC 후 뒤로 가기). 화면 이동(브라우저 뒤로 가기 등)이 일어나면 떠 있거나 대기 중인 요청은 모두 취소(`false`)로 닫힌다(예: 이메일 교정 확인 중 뒤로 가기 → 재발송하지 않음). 창은 `role="alertdialog"`(`aria-labelledby`·`aria-describedby`), `useDialogLayer` 최상위 레이어(Tab 포커스 가두기, ESC = 취소, 닫히면 연 요소로 포커스 복귀, 뒤 스크롤 잠금), 열릴 때 확인 버튼에 포커스(Enter = 확인), 단 위험 동작(`tone: 'danger'` — `무시하고 나가기`·`삭제하고 저장`·`임시 마감` 등)은 취소 버튼에 포커스(WAI-ARIA alertdialog 권장, Enter 를 누르고 있어도 파괴적 동작이 실행되지 않음), 모바일은 화면 아래쪽에 붙고 버튼이 넓어진다. 미저장 확인은 제목 `나가기`, 버튼 `무시하고 나가기`(위험 색)·`계속 편집`. 적용: 미저장 이탈(메뉴·뒤로 가기·같은 경로 `POP`), 설정 탭 전환·`[지점 목록]`·지점 선택·`[지점 추가]`, 예약 드로어 닫기·이메일 교정, 기본 슬롯 시간대 삭제·다른 지점 일괄 교체, 오버라이드 임시 마감, 메일 템플릿 전환. e2e 는 `confirm-dialog`·`confirm-dialog-ok`·`confirm-dialog-cancel` testid 로 응답한다(`tests/e2e/confirm.ts` 의 `answerConfirm`).
- *(원 설계)* `ReservationDrawer`, 슬롯 설정 창, 지점 설정 `Dialog`, 메일 템플릿 편집 `Dialog`에서 폼이 Dirty 상태일 때 닫기(X/ESC/오버레이 클릭), React Router 이동(`useBlocker`), 브라우저 새로고침·탭 닫기(`beforeunload`) 시 확인 경고를 표시한다.

### 5.4 OpenAPI CI 드리프트 검증 및 테스트 전략

1. **OpenAPI 타입 생성 및 CI 드리프트 차단:**
   ```bash
   # 타입 생성 스크립트 (package.json `api:gen`) — wangbijib-rms-api 에 커밋된 openapi.json 스냅샷 기준
   pnpm api:gen     # = openapi-typescript ${OPENAPI_SPEC_URL:-../wangbijib-rms-api/openapi.json} -o src/api/schema.d.ts
   pnpm api:check   # = pnpm api:gen && git diff --exit-code src/api/schema.d.ts (다르면 실패)
   ```
   - 원본은 기본값이 형제 저장소(`../wangbijib-rms-api`)의 `openapi.json` 이고, `OPENAPI_SPEC_URL` 로 다른 파일·주소를 줄 수 있다(booking 의 `generate:api`·`api:check` 와 같은 방식).
   - 운영 서버는 `/openapi.json`을 비활성화하므로 **prod 서버에서 타입을 생성하지 않는다.**
   - `openapi-fetch` 클라이언트가 `schema.d.ts`의 경로·쿼리·요청·응답 타입을 컴파일 타임에 검증한다.
   - CI(`.github/workflows/ci.yml`)는 `check` 잡에서 `pnpm typecheck` · `pnpm test` · `pnpm build` · `pnpm api:check`, `e2e` 잡에서 `pnpm test:e2e` 를 실행한다(2026.12.15 v0.11.0). CI 에는 형제 저장소가 없으므로 `api:check` 는 `OPENAPI_SPEC_URL` 을 공개 저장소 `DongWon-Sehr/wangbijib-rms-api` 의 `dev` 브랜치 `openapi.json`(GitHub raw 주소)으로 준다 — 콘솔 PR 은 `dev` 로만 가고 `dev` 콘솔은 `dev` API 를 쓰기 때문이다. API 계약이 바뀌면 콘솔에서 `pnpm api:gen` 으로 갱신해 커밋해야 CI 가 통과한다(API `dev` 에 먼저 머지된 계약 변경은 그 뒤 열리는 콘솔 PR 에서 드러난다).
   - 표준 에러 코드(`409 VERSION_CONFLICT`, **`409 IDEMPOTENCY_MISMATCH`** (`Idempotency-Key` 재사용 파라미터 불일치), **`409 IDEMPOTENCY_IN_PROGRESS`** (동일 키 요청 처리 중), `409 SLOT_FULL`, `400 MAX_PAX_EXCEEDED` (`정원 초과 허용` 안내), `409 BRANCH_CLOSED` (휴무·마감·영업 외 시간대), `403 FORBIDDEN_BRANCH`, **`409 REAUTHORIZATION_REQUIRED`** (예약 수정·지점 이동 — 고객 관리 링크 재승인 안내), **`409 CONFLICT`** (이미 취소·만료된 예약의 변경·지점 이동, 예약금 액션의 `details.reason` `ALREADY_PROCESSED`(이미 처리됨) / `INVALID_DEPOSIT_STATE`(현재 예약금 상태에서 불가) → 재조회 안내, 사용자 상태 전이 `INVALID_ACCOUNT_STATE`), `409 NO_SHOW_WINDOW_INVALID`, **`409 LAST_ADMIN_PROTECTED`** (마지막 활성 `ADMIN` 보호), **`502 HOLIDAY_SYNC_FAILED`** (공휴일 수동 동기화 실패 — 다음 정기 실행 재시도 안내), `403 ACCOUNT_PENDING_APPROVAL` / `ACCOUNT_REJECTED` / `ACCOUNT_DISABLED` (`/pending`·`/denied` 라우팅), `502 PAYMENT_PROVIDER_ERROR`, `429 RATE_LIMITED` 등; 고객 결제 전용 코드는 관리자 경로에서 발생하지 않으므로 매핑하지 않는다)를 한국어 안내 문구(`formatApiError`, `src/api/client.ts`)/인라인 메시지로 매핑한다.
2. **테스트 전략 (Vitest + Playwright):**
   - **단위 테스트 (Vitest + jsdom, `tests/unit/`):** 순수 로직과 소수 컴포넌트 — 권한 매트릭스(`can-matrix`, `rbac-and-kst`), 예약금 계산·다이얼로그(`deposit`, `deposit-status-dialog`), 통계 포맷(`analytics`), 메일 토큰(`mail-tokens`), 고객명 검증(`guest-name`), 슬롯·영업시간·지점 다국어 칸 유틸(`settings-utils`), 사용자(`users`), 다이얼로그 계층(`dialog-layer`, `detail-dialog`), 로그인 복귀 경로(`return-to`), QA 회귀(`live-qa-regressions`). React Testing Library·MSW는 쓰지 않는다. 아래는 원 설계의 검증 대상 시나리오이며, 화면 동작(SSE 리페치·알림 패널·설정 탭·예약금 흐름 등)은 단위 테스트가 아니라 Playwright E2E(`tests/e2e/`)가 맡는다(컴포넌트 단위 테스트 확대는 구현 예정):
     - `useCan` / `<Can>` 매트릭스(`VIEWER` 행 클릭 시 개인 읽음 `POST .../read` 호출 및 공유 변경 액션 전면 차단, `MANAGER` 할당 지점 환불(`deposit.refund`) 허용 및 미할당 지점 차단·수동 메일 템플릿 `ADMIN` 전용 CRUD(v1.11.0 부터, 지점관리자는 읽기 전용), 수동 메일 발송 모달의 템플릿/`확정 메일 재발송` 택일 요청 본문 검증, 마지막 `ADMIN` 보호)
     - `useAdminEvents()` SSE 이벤트 수신 시 1초 이내 TanStack Query 리페치, `changeType`별 하이라이트 색상, `GET /admin/notifications/counts` 갱신 및 시스템 알림 클릭 시 `GET /admin/notifications/items` 지연 로딩, 예약 알림 피드(`GET /admin/notifications/activity` 커서 페이지네이션·예약 읽음 기준 안 읽음 배지·`20+`) 검증
     - `PATCH /reservations/:id` `409 VERSION_CONFLICT` 충돌 복구 및 `409 IDEMPOTENCY_MISMATCH` / `409 IDEMPOTENCY_IN_PROGRESS` 에러 처리 흐름
     - PayPal 단일 활성 가승인 `DepositPanel`(`totalAuthorizedAmountUsd`, `depositExpiresAt`, 승인 완료·환불 건 `capturedAmountUsd`·`refundedAmountUsd`·`providerFeeUsd`·`netAmountUsd`, `PARTIALLY_REFUNDED` 배지, 미해제 방문 완료 건 `"방문일+1 밤 12시에 해제 예정 (방문일+1 까지 노쇼 처리 가능)"` 안내 문구, 결제 상세 구분 `최초/증원 재가승인`·금액·상태·만료일·`captureReason`·`penaltyRate`, 교체되어 해제된 이전 가승인 이력) 렌더링 및 예약금 대상 인원 미만으로 인원 축소 후에도 `depositStatus === 'AUTHORIZED'`이면 예약금 패널·`[예약금 환불]` 동일 노출 검증
     - PayPal `Void`(상태 `CONFIRMED` 유지, 활성 가승인 해제), 관리자 취소 시 KST D-Day 4단계 정책 기본값 자동 선택(`totalAuthorizedAmountUsd` 단일 기준) + `MANAGER+`의 0~2일 전 예외 사유 입력 후 `VOID`(전액 해제, 청구 없음)/`CAPTURE_50`(50% 승인, 나머지 해제)/`CAPTURE_100`(100% 승인) 명시 선택 검증, 노쇼 `CAPTURE_100`(`PATCH .../status`, `totalAuthorizedAmountUsd` 100% 승인 + 10분 유예 + 사유 필수 + `retry: false` + Optimistic UI 미적용), `Refund`(`MANAGER+` 허용, 이중 확인 `Dialog`에서 전체 100%/부분 50% 명시 선택 + 사유 필수 + `retry: false` + Optimistic UI 미적용 + `PARTIALLY_REFUNDED`/`REFUNDED` 배지 및 `refundedAmountUsd` 갱신), 결제 처리 실패(`depositProcessing: "RETRYING"`) 시 `재시도 중` 표시 및 `DEAD` 건 원래 금전 버튼 재실행, `/analytics`의 `depositCapturedUsd`(순승인액) 및 `depositNetSettlementUsd`(수수료 차감 순정산액) 계산·렌더링(전체·부분 환불 반영) 검증
     - `ReservationDrawer` 채널별 `telegramLogs[]`(`BRANCH`/`HQ`) 렌더링, API 제공 `suggestedEmail` 추천 배너 표시
     - 슬롯 탭(`SlotsTab`) 기본 슬롯(지점별 시간대 추가·삭제, `capacity >= 0`, 기본 `1`, `선택 지점에 일괄 적용` 지점별 `PUT`) vs 다중 날짜(`dates: string[]`) 오버라이드(`capacity >= 0`, `0` = 임시 마감 / `capacity: null` 행 삭제 해제 + `[임시 마감(0)]` 프리셋 + 기존 확정 예약 경고)
     - 텔레그램 채널 탭·미설정 배너 `ADMIN` 전용 렌더링(비 `ADMIN` 탭·배너 숨김), `HQ`/`ALERT` `null` 저장
     - 공휴일 탭 연도별 목록, `ADMIN` 전용 변경 컨트롤(`MANUAL` 추가·수정·삭제, `API` 행 비활성화/재활성화만, `[공휴일 API 동기화]`), 비 `ADMIN` 조회 전용 렌더링
     - 지점 탭 `nameI18n`/`descriptionI18n`/`promoTextI18n`, `telegramChatId` 필드 `ADMIN` 전용 노출, 3단계 `bookingMode`(`ONLINE`/`WALK_IN_ONLY`/`HIDDEN`), 요일별 영업시간(`operatingHours`) 요일별 직접 입력 및 클라이언트 시간 검증(`validateHours`, `openTime < closeTime`, 브레이크타임 양쪽 `null` 또는 `openTime < breakStartTime < breakEndTime <= closeTime`)
     - `ActivityLogsPage` `changesJson` 경량 필드 Diff 테이블 렌더링, URL Search Params 필터 동기화(`actorType`·`targetType`·`status`·`action`·`search`·`dateFrom`·`dateTo`·`period`·`page`) 포맷
   - **핵심 E2E 테스트 (Playwright):**
     - OAuth 로그인 → `PENDING`/`DENIED`/`APPROVED` 라우팅 및 `ADMIN` 가입 승인 흐름
     - 예약 필터·`ReservationDrawer` 수정·API 제공 `suggestedEmail` 교정(토큰 회전 안내)·텔레그램 채널별 발송 상태 확인
     - 단일 활성 가승인(`INITIAL` 또는 증원 재가승인 `INCREMENTAL`) 4단계 위약금 처리(`VOID` / `CAPTURE_50` / `CAPTURE_100` / 사후 `Refund` 100%·50% 및 `PARTIALLY_REFUNDED` 전환), 결제 실패 자동 재시도·`DEAD` 건 원래 버튼으로 다시 처리(`[노쇼 위약금 승인]` 포함), 예약금 대상 인원 미만 축소 후 예약금 유지 해제 흐름, 9인 미만 구간(기본 5~8인 $50 등 설정 구간) 예약금 흐름(2026.12.26 결정, v1.16.0)
     - 모바일 뷰포트(`< md`) 카드 목록 → `ReservationDrawer` 진입 및 반응형 조작 흐름

### 5.5 환경변수 및 정적 배포 구성 (`.env.example` · Cloudflare Pages)

`wangbijib-rms-console`은 Vite로 빌드되어 Cloudflare Pages에 정적 배포되는 SPA이므로, 모든 `VITE_*` 환경변수는 런타임 `.env` 파일 배포 방식이 아니라 **빌드 시점(Build Time)** 에 JavaScript 번들로 정적 인라인(Inlining)된다.

| 변수명 | 로컬 기본값 (`.env.example`) | `dev` (Preview) 예시 | `prod` (Production) 예시 | 용도 |
|---|---|---|---|---|
| `VITE_APP_ENV` | `local` | `dev` | `prod` | 실행 환경 식별자. `local`·`dev` 이면 모든 화면(로그인 포함) 상단 가운데에 클릭을 가리지 않는 작은 주황 배지(`LOCAL 환경`·`DEV 환경`, 테마색 아님)를 띄우고 탭 제목 앞에 `[DEV] ` 를 붙인다(알림 수가 있으면 `(3) [DEV] …`). `prod` 는 표시 없음 (v0.15.0) |
| `VITE_API_BASE_URL` | `http://localhost:3000/api/v1` | `https://dev-api.wangbijib-restaurant.com/api/v1` | `https://api.wangbijib-restaurant.com/api/v1` | `wangbijib-rms-api` 베이스 URL |
| `VITE_BOOKING_URL` | `http://localhost:5174` | `https://dev-booking.wangbijib-restaurant.com` | `https://booking.wangbijib-restaurant.com` | 고객 예약 앱(`wangbijib-rms-booking`) 주소 (현재 코드는 읽기만 하고 사용하지 않음 — 참조·미리보기 링크는 구현 예정) |

- **환경별 설정 방법:**
  - **로컬 개발(`local`):** 루트의 [`.env.example`](../.env.example)을 `.env`(gitignored)로 복사하여 사용한다.
  - **코드에 기본값 없음 (2026.12.14):** 설정값은 `.env`(배포는 GitHub Actions 환경 변수)에서만 온다. `.env.example` 에 예시 값이 적힌 항목은 필수, 비어 있는 항목은 선택(기능 꺼짐)이며, 필수 값이 없으면 개발 서버·빌드·단위 테스트가 `Missing env: …` 로 바로 멈춘다(`vite.config.ts` 의 `checkEnv` — 필수 목록을 코드에 따로 두지 않고 `.env.example` 을 읽는다). CI 는 `.env.example` 을 `.env` 로 복사해 쓴다.
  - **`dev` / `prod` 배포:** GitHub Actions(`.github/workflows/deploy.yml`)가 `dev`·`main` 브랜치 push 시 빌드해 Cloudflare Pages에 올린다(`wrangler pages deploy`). `VITE_*` 값과 `CF_PAGES_PROJECT` 는 **GitHub Actions Environments** (`dev` / `prod`)의 Variables에, `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID` 는 Secrets에 등록한다.
  - **테스트는 PR 에서만, 문서 전용 변경은 생략 (2026.12.18):** `dev` 로 가는 PR 에서만 `ci.yml`(`check`·`e2e`)이 돌고, `dev` 머지 후에는 CI 를 다시 돌리지 않고 바로 빌드·배포한다(`main` 도 `dev` 에 있던 커밋만 받으므로 CI 없음). `dev` 룰셋이 이 필수 체크 통과와 **최신 브랜치(base 최신 반영)** 를 요구하므로, 머지되는 커밋이 곧 테스트를 통과한 커밋이다. `ci.yml` 은 PR 마다 항상 시작하고 `changes` 잡이 바뀐 파일을 보며, 모두 `.md`·`docs/` 이면 `check`·`e2e` 를 건너뛴다(skip 은 필수 체크 통과로 간주). `deploy.yml`(push)은 `paths-ignore: ['**/*.md', 'docs/**']` 로 문서만 머지되면 빌드·배포·텔레그램 알림을 하지 않는다(빌드·테스트가 읽는 `.md` 없음 확인). 필요하면 `workflow_dispatch` 로 수동 배포한다.
- **보안 및 OAuth 시크릿 배제 원칙:**
  - `VITE_*` 접두사가 붙은 모든 값은 클라이언트 번들에 평문으로 포함되므로 **API 시크릿 키·비공개 토큰·자격증명을 절대 등록하지 않는다.**
  - Google / Kakao OAuth의 `Client ID`, `Client Secret`, `Redirect URI`는 백엔드(`wangbijib-rms-api`)의 `GET /api/v1/admin/auth/oauth/:provider/start`에서 전담 관리하므로, Console 프론트엔드에는 OAuth 관련 시크릿이나 클라이언트 키가 필요하지 않다.
- **보안 응답 헤더 (`public/_headers`):** CSP(`default-src 'self'`, 통계 `해외 카드 결제` 임시 `iframe` 전용이던 `frame-src`(Apps Script 출처)는 그 메뉴와 함께 뺐다(2026.12.26), 카카오톡 공유용 Kakao 출처(`t1.kakaocdn.net`·`*.kakao.com`·`kapi.kakao.com`)는 `[카톡 전송]` 삭제와 함께 뺐다(2026.12.24), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `Strict-Transport-Security`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`(카메라·마이크·위치 차단), `X-Robots-Tag: noindex, nofollow` 를 모든 경로에 적용한다. 외부 스크립트·연결 도메인을 추가할 때는 CSP를 함께 갱신한다.

---

## 6. 레거시 GAS 화면 → 신규 Console 화면 매핑표

| 레거시 GAS 파일 (`wangbijib-rms-admin/src/`) | 신규 Console 위치 (`wangbijib-rms-console`) | 전환 방식 및 주요 변경점 |
|---|---|---|
| `LayoutHeader.html` | `components/layout/AppShell.tsx` | 계승 + 확장 (Fastify SSE 실시간 푸시·`notifications/counts`·지연 로딩 `items` 분리, `예약 알림` 피드(`Bell`)와 `시스템 알림`(`TriangleAlert` — 텔레그램 실패·가입 승인 대기 등) 패널 분리, `통계` 탭 추가) |
| `ViewLogin.html` | `features/auth/LoginPage.tsx` (`/login`) | 계승 + 확장 (Google / Kakao OAuth → `POST /admin/auth/google`, `POST /admin/auth/kakao` 세션 쿠키) |
| `ViewDenied.html` | `features/auth/AuthStatusPage.tsx` (`/denied` = `mode="denied"`, `/pending` = `mode="pending"`) | 계승 + 확장 (승인 대기 `/pending` 분리, 거절/비활성 `/denied` 안내) |
| `ViewList.html` | `features/reservations/ReservationsPage.tsx` (`/reservations`) | 계승 + 확장 (URL Search Params 필터, `createdAt` 기준, 4종 상태 필터(`확정`·`방문완료`(`VISITED`, 저장 상태가 아닌 표시 상태)·`노쇼`·`취소`), 사용자별 개인 읽음 `POST .../read`, PayPal 예약금 필터, 모바일 반응형 카드 뷰) |
| `ModalReservation.html` | `features/reservations/ReservationDrawer.tsx` + `DepositPanel.tsx` (`/reservations/:id`) | 계승 + 대폭 확장 (자체 드로어 + `ModalFrame` `Dialog`, **PayPal 예약당 단일 활성 가승인(`INITIAL`/증원 재가승인 `INCREMENTAL`)·결제 실패 서버 자동 재시도·`totalAuthorizedAmountUsd` 단일 기준 4단계 위약금 및 `MANAGER+` 수동 취소 예외 선택·사후 100%/50% 수동 환불(`PARTIALLY_REFUNDED`/`refundedAmountUsd`)·`D+2` 자동 `Void` 안내·승인 수수료/지점 정산액 표시 `DepositPanel`**, `version` 낙관적 락, API 제공 `suggestedEmail` 교정·토큰 회전, 채널별 `telegramLogs[]` 발송 상태 표시(수동 재발송은 v0.12.0 제거), Gmail 스레드/Squarespace 환불 링크 제거) |
| `ViewCalendar.html` | `features/calendar/CalendarPage.tsx` (`/calendar`) | **전면 재구축** (Google Calendar iFrame 제거 → 전용 `GET /admin/calendar` 기반 일/주/월 예약·잔여 슬롯 캘린더) |
| `ViewSettings.html` | `features/settings/SettingsPage.tsx` (`/settings/:tab`) | 계승 + 확장 (슬롯·지점·메일·공휴일·텔레그램·결제 연동·사용자·마이그레이션 8탭 구조 — `결제 연동 관리` 포함, 지점별 슬롯 목록(`slot_defaults`)·다중 날짜 `PATCH /admin/slots/overrides`, 한국 공휴일 목록(`public_holidays`) 관리) |
| `ModalSystemSettings.html` | `features/settings/SettingsPage.tsx`(지점 탭 인라인 폼) + `OperatingHoursEditor.tsx` | 계승 + 확장 (지점 `calendar_id` 제거 → `nameI18n`/`descriptionI18n`/`promoTextI18n`, 3단계 `bookingMode`, 요일별 영업시간·브레이크타임(`operatingHours`) 설정 UI 추가 — 마감 정책은 지점 폼에 없고 지점 목록 화면의 전 지점 공통 예약 정책(`ADMIN`)으로 분리, v0.26.0) |
| `ModalMailTemplate.html` | `features/settings/MailTemplatesTab.tsx` + `components/ui/RichHtmlEditor.tsx` | 계승 + 교체 (Summernote → Jodit 기반 `RichHtmlEditor`(변수 배지·`블록` 프리셋·소스 보기), 자동 발송 메일 제목·본문 수정(`ADMIN`) + 직원 수동 템플릿, `requiresAltBranch` 토글, 속성 안 `[[manage_url]]` 등은 배지화하지 않음) |
| `ViewActivityLog.html` | `features/logs/ActivityLogsPage.tsx` (`/activity-logs`) | 계승 + 확장 (`GUEST`/`ADMIN`/`SYSTEM`/`WEBHOOK` 주체 필터, 서버 페이지네이션, `changesJson` 민감 키 제외 경량 Diff 표) |
