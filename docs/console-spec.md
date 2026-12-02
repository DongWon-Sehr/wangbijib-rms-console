# Wangbijib RMS Console — 관리자 대시보드 설계서

**프로젝트명:** wangbijib-rms-console  
**문서 유형:** 관리자 프론트엔드 화면·기능 상세설계  
**버전:** Draft 0.21  
**최근작성일:** 2026.12.02 22:42:00  
**상위 문서:** [wangbijib-rms-api/README.md](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/README.md)  
**운영 정책:** [매장·본사 운영 정책 및 SOP (console-operations-policy.md)](policies/console-operations-policy.md)

---

## 1. 서비스 개요 및 레거시 계승·전환 범위

`wangbijib-rms-console`은 왕비집 전 지점의 예약·보증금·슬롯·중복예약·이메일·텔레그램 직원 알림·감사 로그를 통합 관리하는 관리자 전용 SPA(Single Page Application)이다. Cloudflare Pages(`admin.wangbijib-restaurant.com`)에 배포되며, `wangbijib-rms-api`(`https://api.wangbijib-restaurant.com/api/v1`)와 PostgreSQL을 단일 데이터 원천(Source of Truth)으로 사용한다. 매장 직원이 텔레그램 자동 알림을 수신한 뒤 모바일·태블릿에서 즉시 예약을 확인·응대할 수 있도록 **모바일 반응형 UI** (모바일 카드 뷰, 터치 친화적 컨트롤, 반응형 `Sheet` 드로어)를 전 화면에 기본 적용한다.

기존 Google Apps Script 기반 어드민(`wangbijib-rms-admin` v2.3.6)의 검증된 현장 운영 UX를 계승하되, Google Workspace 종속 기능(Google Sheets, Google Calendar, Gmail 스레드/라벨)을 제거하고 PayPal 단체 보증금 관리·자체 캘린더·Fastify SSE 실시간 푸시·트랜잭션 이메일 바운스 추적·지점 운영 정책 관리 기능을 통합한다. 전역 공휴일 기능은 두지 않으며, 공휴일·명절·특수일 휴무 및 단축 영업은 지점별 **다중 날짜 지정 오버라이드(`slot_overrides`)** 로 개별 관리한다.

### 레거시(`wangbijib-rms-admin` v2.3.6) 계승·제거·신규 범위

| 구분 | 항목 | 상세 내용 |
|---|---|---|
| **계승** | 예약 통합 리스트 및 다중 필터 | 검색, 지점 멀티셀렉트, 날짜(`방문일` / `생성일(createdAt)`), 상태(5종), 보증금, 이슈(중복 의심·이메일 오류·텔레그램 실패) 필터, 인라인 상태 변경, 사용자별 개인 미열람(`N`) 배지(`reservation_reads`), 모바일 반응형 카드 뷰 |
| **계승** | GNB 실시간 알림(Bell) & 실시간 푸시 | Fastify SSE(`GET /api/v1/admin/events`) 기반 1초 이내 자동 캐시 무효화(+ 수동 새로고침 · 5분 폴백), 경량 배지(`GET /admin/notifications/counts`) 및 클릭 시 지연 로딩(`GET /admin/notifications/items`) — 6종 이슈(중복 의심·이메일 오류·텔레그램 실패·만료임박·방문임박·가입승인대기) |
| **계승** | 예약 상세·수정 및 3종 메모 | Radix UI / shadcn `Sheet`(데스크톱 우측 드로어 / 모바일 풀·바텀 시트) + `Dialog`, 고객 요청(`notes`, 읽기 전용), 매장 공유(`internalNotes`, 텔레그램 알림 포함), 비공개 메모(`privateNotes`, 콘솔 전용·텔레그램 비공개) 구분 |
| **계승** | 중복 예약 그룹 관리 | 이벤트 기반 즉시 자동 감지(`AUTO`, `DUP-{groupNo}`, 이름 단독 매칭 `±2일` 범위) + 체크박스 수동 묶기(`MANUAL`), 그룹 해제(`CLEARED`), 개별 제외, 중복 확인 메일 발송 |
| **계승** | 이메일 오타 교정 및 템플릿 메일 | API 제공 오타 도메인 추천(`suggestedEmail`)·주소 변경 시 **관리 토큰 재발급(회전)** + 확정메일 재발송, `SYSTEM`/`CUSTOM` 2트랙 및 명시적 `requiresAltBranch` 토글 기반 템플릿 메일 발송(수동 발송 시 `SYSTEM`·`CUSTOM` 모두 선택 가능) |
| **계승** | 슬롯 마스터·기본·날짜 지정 오버라이드 | `slotTime` 자연키 기반 시간대×지점 피벗 테이블, 기본 슬롯(`capacity >= 0`), 단일· **다중 날짜(`dates: string[]`)** 오버라이드(`capacity >= 0`, `0` = 임시 마감, `capacity: null`로 해제 시 행 삭제 후 기본값 복귀) |
| **계승** | 활동 감사 로그 | 기간·검색·대상 유형·결과 필터, `changesJson` 경량 변경 필드 Diff 테이블 표시(민감 키 자동 제외) |
| **제거** | Google Sheets 상시 동기화 | PostgreSQL 단일 저장소로 전환. 초기 이관된 과거 데이터는 별도 플래그나 읽기 전용 잠금 없이 방문·생성 일자로 자연스럽게 구분 조회 |
| **제거** | Google Calendar iFrame 및 이벤트 동기화 | 지점별 `calendar_id` 입력 및 Google Calendar iFrame 임베드 제거 → 전용 집계 API 기반 자체 캘린더 뷰로 대체 |
| **제거** | Gmail 스레드 ID / 라벨 동기화 | `email_thread_id`, `신규 스레드 생성`, 중복 메일 발송 시 스레드 선택 제약, Gmail 라벨 동기화 제거 → 트랜잭션 이메일 API(`From: noreply@`, `Reply-To: wangbijib@gmail.com`) 직접 발송 |
| **제거** | Squarespace 외부 환불 링크 | 수동 예약금 환불 UI(`legacy_squarespace`) 미구현 — 전환 전 GAS 유입 예약은 기존 `wangbijib-rms-admin`에서 환불까지 완결 관리, 신규 예약은 PayPal API 직접 제어 |
| **신규** | PayPal 단체 보증금 관리 | 9인 이상 다중(`1:N`) 활성 가승인(`INITIAL` + 증원 차액 `INCREMENTAL`), 인원 축소 시(8인 이하 포함) 원래 보증금 유지, 가장 빠른 만료일(`earliestExpiresAt = MIN(expiresAt)`) 기준 29일 D-3 모니터링, **`totalAuthorizedAmountUsd` 단일 기준 4단계 취소·노쇼 위약금 정책** (D-3+ `0%` Void / D-2 `50%` Partial Capture + `final_capture: true` / D-1·당일·노쇼 `100%` Full Capture), 가승인 상태 관리자 수동 취소 시 `MANAGER` 이상(`ADMIN` 및 할당 지점 `MANAGER`)의 0~2일 전 예외 사유 기반 `VOID`(전체 해제, 100% 환불)/`CAPTURE_50`(50% 환불)/`CAPTURE_100`(환불 불가) 선택 지원, 매입 완료(`CAPTURED`) 건의 `MANAGER` 이상 사후 수동 환불(전체 100% / 부분 50%, `PARTIALLY_REFUNDED` 배지 및 `refundedAmountUsd` 표시), 정상 방문 시 현장 즉시 `[보증금 해제(Void)]` 및 **방문일 + 3일(`D+3` 매일 `04:00 KST` 배치) 노쇼 미처리 건 자동 `Void`(수수료 `$0`, `CONFIRMED` 유지, 8인 이하 축소 유지 건 포함)**, 매입 완료 건 본사 PayPal 입금 후 수수료(`paypalFeeUsd`) 차감 순수령액(`netAmountUsd`) 지점 정산 표시, 활성 결제 건 전체 일괄 순회 실행 및 다중 건 부분 실패(`502 PAYMENT_PROVIDER_ERROR`) 개별 재시도(Reconciliation) |
| **신규** | 트랜잭션 이메일 발송·바운스 로그 | `email_logs` 기반 도달(`DELIVERED`)/반송(`BOUNCED`) 이력 조회 및 `/admin/emails/bounced` 전용 연동 |
| **신규** | 지점 운영 규칙 · 영업시간 관리 | 통합 다국어 필드(`nameI18n`, `descriptionI18n`, `promoTextI18n`), 3단계 예약 모드(`bookingMode`: `ONLINE` / `WALK_IN_ONLY` / `HIDDEN`), `maxPax`, `bookingCutoffHours`(신규 6시간 전), `modifyCutoffMinutes`(변경 30분 전), `cancelCutoffMinutes`(취소 1분 전), `maxAdvanceDays` 및 정규화된 **요일별 영업시간·브레이크타임(`branch_operating_hours` / `operatingHours`)** CRUD |
| **신규** | 자체 예약 현황 캘린더 & 중복 전용 메뉴 | 전용 집계 API(`GET /admin/calendar`) 기반 일/주/월 예약·잔여 슬롯 시각화 캘린더 및 `/duplicates` 독립 라우트 제공 |
| **신규** | 예약 통계 대시보드 (`/analytics`) | 기간·지점별 예약율(슬롯 점유율), 과거 도래 기준 노쇼율, `EXPIRED` 제외 취소율, **보증금 순매입액(`depositCapturedUsd`) 및 수수료 차감 순정산액(`depositNetSettlementUsd`) 병기** (노쇼 + 늦은 취소 위약금, 전체·부분 환불 차감), 전화번호 국가코드 기준 국가별 예약 분포 및 시계열 추이 차트 |

---

## 2. 인증 및 권한(RBAC) 구조

### 2.1 Google · Kakao 간편가입 및 승인 로그인 흐름

1. 비로그인 사용자는 `/login`으로 리다이렉트된다.
2. **`Google로 계속하기`** 또는 **`카카오로 계속하기`** 클릭 시 백엔드 `GET /api/v1/admin/auth/oauth/:provider/start`를 호출해 서버가 발급한 CSRF `state`와 인가 URL(`authorizeUrl`)로 OAuth 2.0 인증을 수행하고, 콜백에서 발급된 `code`·`state`를 `POST /api/v1/admin/auth/google` 또는 `POST /api/v1/admin/auth/kakao`로 전송한다. *(OAuth Client ID/Secret 및 Redirect URI 화이트리스트는 백엔드가 전담 관리하므로 프론트엔드에는 OAuth 시크릿이 필요하지 않다.)*
3. 백엔드는 OAuth 토큰을 검증해 `admin_users`를 조회하며, 미등록 신규 사용자는 `approval_status = 'PENDING'`(승인 대기)으로 자동 가입 신청된다.
   - `APPROVED`: `admin_sessions` 생성 후 `HttpOnly; Secure; SameSite=Lax` 쿠키 발급 → `/reservations` 진입
   - `PENDING` (`403 ACCOUNT_PENDING_APPROVAL`): 승인 대기 안내 화면(`/pending`, 가입 신청 정보 표시 + 본사 관리자 승인 안내)으로 이동
   - `REJECTED` / `DISABLED` (`403 ACCOUNT_REJECTED` / `ACCOUNT_DISABLED`): 접근 거부 화면(`/denied`, 기존 `ViewDenied` 계승 — 다른 계정으로 재로그인 버튼) 표시
4. `ADMIN`은 상단 알림(Bell)의 **`가입 승인 대기`** 배지 또는 `/settings?tab=users`에서 대기 계정에 역할(`ADMIN`/`MANAGER`/`VIEWER`)과 허용 지점을 지정해 `승인`(`POST /admin/users/:id/approve`) 또는 `거절`(`POST /admin/users/:id/reject`) 처리한다.
5. 앱 초기 진입 시 `GET /api/v1/admin/auth/me`로 현재 사용자(`id`, `email`, `name`, `provider`, `role`, `approvalStatus`, `branchIds`)를 로드하고, 명시적 로그아웃 시 `POST /api/v1/admin/auth/logout` 호출 후 캐시를 초기화하고 `BroadcastChannel`로 동일 브라우저의 모든 탭에 로그아웃을 전파한다.
6. **Kakao `email = NULL` 계정 표시 규칙:** 카카오 OAuth에서 이메일을 미제공한 계정은 `email`이 `null`일 수 있다. 프로필 드롭다운, 사용자 관리 테이블, 활동 로그 등 모든 UI에서 빈칸 대신 **`이름 (Kakao · 이메일 미제공)`** 형태로 일관 표시하며, 내부 식별은 `id`를 사용한다.

### 2.2 역할별(RBAC) 메뉴 및 액션 매트릭스

역할은 `ADMIN`, `MANAGER`, `VIEWER` 3단계로 구분하며, `MANAGER`와 `VIEWER`는 `user_branch_permissions`에 할당된 지점(`branchIds`) 데이터에만 접근할 수 있다. 권한 없는 지점 요청 시 백엔드가 `403 FORBIDDEN_BRANCH`를 반환하며, UI에서도 허용된 지점만 필터·선택지에 노출하고 `<Can>` / `useCan` 훅으로 액션·지점·필드 단위 제어를 강제한다.

| 메뉴 / 기능 | `ADMIN` (전 지점) | `MANAGER` (할당 지점) | `VIEWER` (할당 지점) |
|---|---|---|---|
| **예약 목록 (`/reservations`)** 조회·검색·필터 | O | O | O |
| 예약 수정·상태 변경(`CONFIRMED`/`NO_SHOW`/`CANCELLED`) | O | O | X (비활성/숨김) |
| **개인 읽음 표시 (`POST /admin/reservations/:id/read`, `reservation_reads`)** | O | O | **O (본인 개인 읽음 상태만 갱신)** |
| 메모 열람 (`notes` / `internalNotes` / `privateNotes`) | O (`notes` 읽기전용) | O (`notes` 읽기전용) | O (3종 모두 읽기 전용; `privateNotes` 열람 분기 없음) |
| 메모 편집 (`internalNotes` / `privateNotes`) | O | O | X |
| PayPal 보증금 `Void` / `Capture` (수동 취소 예외 선택 포함) | O | O (할당 지점) | X |
| PayPal 보증금 `Refund` (사후 수동 환불: 전체 100% / 부분 50%) | O | **O (할당 지점)** | X |
| 이메일 오타 수정 재발송 / 수동 템플릿 메일 발송 (`SYSTEM` · `CUSTOM` 모두 가능) | O | O | X |
| 텔레그램 발송 상태·채널 이력(`telegramLogs[]`) 확인 / 수동 재발송 (60초 쿨다운) | O / O | **O (할당 지점)** / O | O (조회만) / X |
| **캘린더 (`/calendar`)** 조회 (`GET /admin/calendar`) | O | O | O |
| **통계 (`/analytics`)** 조회 (예약율·노쇼율·취소율·국가별) | O (전 지점) | O (할당 지점) | O (할당 지점) |
| **중복 예약 (`/duplicates`)** 목록 조회 | O | O | O |
| 수동 묶기 / 그룹 해제(`CLEARED`) / 개별 제외 / 확인메일 발송 | O | O (할당 지점 범위) | X |
| **설정 (`/settings`)** — 슬롯 기본·다중 날짜 지정 오버라이드 조회 | O | O | O (읽기 전용) |
| 설정 — 슬롯 기본·다중 날짜 지정 오버라이드 수정 | O | O | X |
| 설정 — 시간대 마스터(`slot_masters`) 추가/수정 | O | X | X |
| 설정 — 지점 조회 / 정보·정책·예약 모드 수정 | O | O (할당 지점 수정) | O (조회만) |
| 설정 — 신규 지점 등록 | O | X | X |
| 설정 — **직원 수동 메일 템플릿 (`CUSTOM`)** CRUD | O | **O (생성·수정·삭제 자유)** | O (조회만) |
| 설정 — **자동 발송 시스템 템플릿 (`SYSTEM`)** 수정 | **O (조회·수정만 가능, 생성·삭제·비활성화 불가)** | O (조회만) | O (조회만) |
| 설정 — 사용자·가입 승인 및 지점 권한 관리 (마지막 `ADMIN` 보호) | O | X (탭 숨김) | X (탭 숨김) |
| **활동 로그 (`/activity-logs`)** 조회 | O | X (메뉴 숨김) | X (메뉴 숨김) |

---

## 3. 레이아웃 및 라우팅 구조

### 3.1 전역 레이아웃 (`AppShell`, `LayoutHeader` 계승)

- **상단 고정 헤더 (`sticky top-0 z-40`):**
  - **좌측:** 왕비집 로고·타이틀(클릭 시 `/reservations` 이동) 및 앱 버전 표기.
  - **중앙 (데스크톱 `md+`):** 탭 네비게이션 (`예약 목록`, `캘린더`, `중복 예약`, `통계`, `설정`, `활동 로그` — 권한에 따라 노출 제어).
  - **우측 유틸리티:**
    1. **실시간 연결 상태(SSE) & 수동 새로고침 버튼:** `useAdminEvents()` SSE 훅(`GET /api/v1/admin/events`) 연결 상태를 표시하며(연결됨 초록 점 / 재연결 중 주황 점), 서버 이벤트 수신 시 **1초 이내** 관련 TanStack Query 키를 자동 무효화한다. 버튼 클릭 시 즉시 수동 새로고침을 실행하며(로딩 시 회전 애니메이션), `refetchOnWindowFocus: true` 및 **5분 폴백 리페치** 를 보조 안전망으로 병행한다.
    2. **실시간 알림(Bell) 드롭다운 (`GET /admin/notifications/counts` + 지연 로딩 `GET /admin/notifications/items`):**
       - 헤더 배지 숫자는 경량 엔드포인트 `GET /admin/notifications/counts`로 유지하며 SSE 이벤트 수신 시 실시간 갱신된다.
       - 사용자가 Bell 아이콘을 클릭할 때만 `GET /admin/notifications/items`를 지연 호출(Lazy Fetch)하여 권한 범위(할당 지점 및 역할) 내 6종 미결 이슈 요약 리스트를 표시한다. *(`PENDING_PAYMENT`는 15분 TTL 임시 상태이므로 Bell 배지·드롭다운에서 제외하며 예약 목록 상태 필터로만 조회한다.)*
       ```ts
       interface NotificationCountsResponse {
         totalBadgeCount: number;
         counts: {
           activeDuplicateGroups: number;   // 활성 중복 의심 그룹 건수
           bouncedEmails: number;           // 이메일 반송(BOUNCED) 미조치 건수
           failedTelegram: number;          // 텔레그램 발송 실패(FAILED/PARTIAL_FAILED) 건수 (ADMIN·MANAGER 노출)
           expiringDeposits: number;        // 29일 만료 D-3 이내(earliestExpiresAt = MIN(expiresAt) 기준) AUTHORIZED 건수
           upcomingVisits: number;          // 오늘 6시간 이내 본인 미열람 확정 예약 건수
           pendingApprovalUsers: number;    // ADMIN 전용 — PENDING 간편가입 신청 건수 (비 ADMIN은 0)
         };
       }

       interface NotificationItemsResponse {
         items: Array<{
           category: 'DUPLICATE' | 'EMAIL_BOUNCED' | 'FAILED_TELEGRAM' | 'DEPOSIT_EXPIRING' | 'UPCOMING_VISIT' | 'USER_PENDING';
           targetId: string;
           branchId?: string;
           title: string;
           subtitle: string;
           occurredAt: string;
         }>;
       }
       ```
       - 항목 클릭 시 해당 예약 상세 드로어(`/reservations/:id`), `/duplicates`, `/settings?tab=users`, 또는 이슈 필터가 적용된 `/reservations`로 이동한다.
    3. **사용자 프로필 드롭다운:** 이름, 이메일(Kakao `email = null` 시 `Kakao · 이메일 미제공` 표기), 역할 배지(`ADMIN`/`MANAGER`/`VIEWER`), 할당 지점 수 요약, `로그아웃` 버튼.
  - **모바일 (`< md`):** 우측 햄버거 버튼 → shadcn `Sheet` 기반 슬라이드오버 네비게이션 드로어. 매장 직원이 텔레그램 알림 수신 후 스마트폰·태블릿에서 바로 조작할 수 있도록 최소 `44px` 터치 타깃과 반응형 간격을 적용한다.

### 3.2 라우팅 테이블 (React Router v7)

| 경로 | 화면 컴포넌트 | 접근 권한 | 비고 |
|---|---|---|---|
| `/login` | `LoginPage` | 비로그인 | Google / Kakao 간편가입·로그인 (로그인 상태면 `/reservations` 리다이렉트) |
| `/pending` | `PendingApprovalPage` | 가입 대기 | 간편가입 신청 완료 및 본사 관리자 승인 대기 안내 |
| `/denied` | `DeniedPage` | 거절/비활성 | 가입 거절(`REJECTED`) 또는 비활성(`DISABLED`) 계정 안내 |
| `/` | Redirect | 로그인 필수 | `/reservations`로 리다이렉트 |
| `/reservations` | `ReservationsPage` | `VIEWER+` | **URL Search Params 단일 원천** (`?branchIds=&status=&deposit=&issue=&q=&dateType=&dateFrom=&dateTo=&sortBy=&unreadOnly=&page=&pageSize=`) |
| `/reservations/:id` | `ReservationsPage` + `ReservationSheet` | `VIEWER+` | 예약 상세 드로어 딥링크 지원 (텔레그램·알림·캘린더·로그에서 직접 진입) |
| `/calendar` | `CalendarPage` | `VIEWER+` | 일/주/월 캘린더 및 슬롯 잔여 현황 (`GET /admin/calendar`) |
| `/duplicates` | `DuplicatesPage` | `VIEWER+` | 중복 의심 그룹 전용 관리 뷰 |
| `/analytics` | `AnalyticsPage` | `VIEWER+` | 예약율·노쇼율·취소율·국가별 예약 분포 통계 대시보드 ( **코드 스플리팅** ) |
| `/settings` | `SettingsPage` | `VIEWER+` | 탭 쿼리 `?tab=slots|branches|mail|users` (`mail` 탭 에디터 **코드 스플리팅** ) |
| `/activity-logs` | `ActivityLogsPage` | `ADMIN` | 비 `ADMIN` 접근 시 `/reservations` 리다이렉트 |

---

## 4. 화면별 상세 설계

### 4.1 예약 목록 뷰 (`/reservations`, `ViewList` 계승)

**연동 API:** `GET /admin/reservations`, `PATCH /admin/reservations/:id/status`, `POST /admin/reservations/:id/read`, `POST /admin/reservations/:id/notify/telegram`, `POST /admin/duplicates/manual`, `GET /admin/emails/bounced`

#### 필터 및 검색 바 (URL Search Params 동기화 · 데스크톱 1행 flex-wrap / 모바일 아코디언)
1. **통합 검색:** 예약번호(`WBJ-...`), 고객명, 이메일, 전화번호, 메모 부분 일치 (디바운스 300ms 후 URL 쿼리 반영).
2. **날짜 범위 및 정렬:** 기준 선택(`방문일` 기본 `dateType=visit` / `생성일` `dateType=created`) + `dateFrom ~ dateTo`, 정렬(`sortBy=reservationDate` / `createdAt`).
3. **상태 필터 (5종, 다중/단일):** 전체 / `PENDING_PAYMENT`(결제대기) / `CONFIRMED`(확정) / `NO_SHOW`(노쇼) / `CANCELLED`(취소) / `EXPIRED`(결제만료). *(방문 완료 `VISITED` 상태 없음 — 정상 방문은 `CONFIRMED` 유지. `PENDING_PAYMENT`는 Bell 알림 대신 목록 상태 필터로 조회한다.)*
4. **보증금 필터:** 전체 / `NA` / `PENDING` / `AUTHORIZED`(가승인) / `CAPTURED`(매입) / `VOIDED`(해제) / `EXPIRED`(만료) / `PARTIALLY_REFUNDED`(부분 환불) / `REFUNDED`(전액 환불).
5. **지점 멀티셀렉트 드롭다운:** `지점 선택 (N/M)`, `전체 선택` / `전체 선택 해제` 토글. 권한 내 지점만 노출.
6. **빠른 이슈·상태 토글 칩:**
   - `미열람만 보기` (`unreadOnly=true`, 현재 로그인 사용자의 개인 읽음 상태 `reservation_reads` 기준)
   - `중복 의심 (N)` (클릭 시 `/duplicates` 이동 또는 인라인 중복 그룹 필터)
   - `이메일 오류 (N)` (`BOUNCED` 건 필터, `지난 건 포함` 체크박스 제공 — 이슈 필터 시 상단 날짜 범위 무시)
   - `텔레그램 실패 (N)` (`telegramStatus=FAILED,PARTIAL_FAILED` 필터 — `ADMIN`/`MANAGER` 모두 노출)
7. **총 건수 표시** 및 서버 페이지네이션(`pageSize`: 50 기본, 100/200 선택).

#### 데스크톱 테이블 & 모바일 카드 컬럼 구성
| 컬럼 | 표시 및 인터랙션 |
|---|---|
| 체크박스 | 2건 이상 선택 시 하단 플로팅 액션 바(`N건 선택됨` + `중복 그룹으로 묶기` + `취소`) 표시 (`MANAGER+` 활성) |
| 방문 일시 (좌측 sticky) | `YYYY-MM-DD` (KST) + `HH:mm`. 취소·만료 건은 흐린 텍스트 처리 |
| 지점 | 지점 한글명 (`branches.nameI18n.ko`) |
| 고객명 | 이름 + 본인 미열람(`reservation_reads`) 시 빨간 `N` 배지 + 중복 그룹 소속 시 보라 `중복` 배지 |
| 이메일 | 말줄임 + 원클릭 복사 버튼. `emailBounceStatus === 'BOUNCED'` 시 빨간 밑줄 + 경고 아이콘 툴팁, `CORRECTED` 시 교정 완료 표시 |
| 인원 | 숫자(9인 이상 단체 예약은 강조 칩 표시) |
| 예약 상태 | 인라인 `<select>`(`CONFIRMED` / `NO_SHOW` / `CANCELLED` 선택 가능; `PENDING_PAYMENT`·`EXPIRED`는 시스템 상태 표시 전용). **`MANAGER+`일 때만 활성.** `AUTHORIZED` 보증금이 있는 예약(인원이 8인 이하로 축소되어 보증금이 유지된 건 포함)을 `NO_SHOW` 또는 `CANCELLED`로 변경할 때는 보증금 처리 이중 확인 `Dialog`로 전환한다(`NO_SHOW`: `totalAuthorizedAmountUsd` 단일 기준 100% 일괄 Capture 확인, `CANCELLED`: KST D-Day 4단계 정책 기본값 자동 선택 + `MANAGER+`(`ADMIN` 및 할당 지점 `MANAGER`)가 0~2일 전에도 예외 사유 입력 후 `VOID`(전체 해제, 100% 환불)/`CAPTURE_50`(50% 환불)/`CAPTURE_100`(환불 불가) 명시 선택 가능, Optimistic UI 금지). 요청 시 `version` 포함. |
| 보증금 | 상태 배지(`AUTHORIZED` 파랑, `CAPTURED` 보라, `VOIDED` 회색, `EXPIRED` 주황, `PARTIALLY_REFUNDED` 하늘/인디고, `REFUNDED` 청록 등) + 총 가승인액(`totalAuthorizedAmountUsd`, 다중 가승인 시 건수 요약 예: `$150 (2건)`, 매입 완료 시 `capturedAmountUsd` 및 `penaltyRate`, 환불 시 `refundedAmountUsd` 요약 표기). 인원이 8인 이하로 축소되었더라도 `depositStatus === 'AUTHORIZED'`이면 동일 표시 |
| 메모 3종 | 고객 메모(`notes`), 관리자 메모(`internalNotes`), 비공개 메모(`privateNotes`) 각 말줄임 + hover 툴팁 (`VIEWER` 포함 전 역할 열람 가능) |
| 생성일 (`createdAt`) | `YYYY-MM-DD` (KST 변환) |
| 텔레그램 알림 | `telegramStatus` (`PENDING` / `SENT` / `PARTIAL_FAILED` / `FAILED` / `SKIPPED`) + 최근 발송 시각(`telegramLastSentAt`) 표시. **`FAILED` / `PARTIAL_FAILED` 시 빨간·주황 배지 + 오류 툴팁(`MANAGER+` 노출)** + 수동 재발송 버튼(`targets: ["BRANCH", "HQ"]`, 60초 쿨다운 타이머) |

- **행 클릭 및 개인 읽음 처리 (`reservation_reads`):** 행(또는 모바일 카드) 클릭 시 예약 상세 드로어(`ReservationSheet`)를 연다. 현재 로그인 사용자 기준 미열람(`isRead === false`) 상태이면 **`ADMIN`, `MANAGER`, `VIEWER` 모든 역할에서** `POST /admin/reservations/:id/read`를 호출해 해당 직원의 개인 읽음 상태만 갱신한다. 각 직원은 자신만의 독립된 읽음 상태를 가지므로 다른 직원의 미열람 배지에 영향을 주지 않으며, `VIEWER`는 개인 읽음 표시 외의 모든 공유 데이터 수정·발송 액션이 여전히 차단된다.
- **모바일 반응형 카드 뷰:** 매장 직원이 텔레그램 자동 알림 수신 후 모바일·태블릿에서 바로 예약을 점검·응대할 수 있도록 `< md` 화면에서는 카드 레이아웃으로 전환해 방문일시·지점·고객명·인원·상태·보증금·이슈 배지를 한눈에 표시한다. 최신 데이터 동기화는 SSE 실시간 푸시와 헤더 수동 새로고침 버튼으로 처리한다.

---

### 4.2 예약 상세·수정 드로어 (`ReservationSheet`, Radix UI / shadcn `Sheet` + `Dialog`)

**연동 API:** `GET /admin/reservations/:id`, `PATCH /admin/reservations/:id`, `PATCH /admin/reservations/:id/status`, `POST /admin/reservations/:id/notify/telegram`, `POST /admin/reservations/:id/deposit/void`, `POST /admin/reservations/:id/deposit/capture`, `POST /admin/reservations/:id/deposit/refund`, `POST /admin/reservations/:id/email/correct-and-resend`, `POST /admin/reservations/:id/email/send-template`

- **반응형 오버레이 구조:** 데스크톱(`md+`)에서는 우측 슬라이드오버 드로어(`Sheet`, 목록 컨텍스트 유지), 모바일(`< md`)에서는 전체 화면/바텀 시트로 표시된다. 보증금 처리 이중 확인, 수동 메일 발송, 미저장 이탈 확인 등 하위 상호작용은 Radix `Dialog`로 계층 렌더링하여 포커스 트랩과 계층형 ESC 닫힘을 네이티브로 보장한다.

#### 헤더 영역 및 가드 배너
- 고객명 + 예약번호(`WBJ-...`, 복사 버튼) + **상태 변경 드롭다운 배지** (`CONFIRMED` / `NO_SHOW` / `CANCELLED`, 시스템 상태 `PENDING_PAYMENT`·`EXPIRED`는 읽기 전용 배지).
- 메타 정보: 예약 ID, `version` 표시(디버그/충돌 참조), 예약 생성일시(`createdAt`, KST), 고객 언어(`locale`).
- 우측 액션: `저장` 버튼(Dirty & Valid & `MANAGER+` 시 활성), `닫기(X)` 버튼(Dirty 상태에서 닫기 시도 시 미저장 이탈 확인 `Dialog`).
- **중복 의심 배너 (소속 그룹 존재 시 상단 노출):** 그룹 번호(`DUP-{groupNo}`), 그룹 유형(`AUTO`/`MANUAL`), 중복 건수, 메일 발송 여부(`mailSentAt`), `[확인메일 발송]`, `[중복 목록 보기]`, `[개별 중복 제외]` 버튼.
- **낙관적 락 충돌 배너 (`409 VERSION_CONFLICT` 응답 시):** `"다른 담당자 또는 고객이 예약을 먼저 수정했습니다."` 경고와 함께 **`[최신 데이터 불러오기]`** 버튼을 제공하여 덮어쓰기를 방지하고 재조회·재적용을 유도한다.

#### 기본 정보 및 메모 섹션 (`PATCH /admin/reservations/:id`)
- **수정 가능 필드 (`version` 낙관적 락 필수 전송):** `branchId`(할당 지점 UUID), `reservationDate`, `reservationTime`, `pax`, `guestName`, `guestPhone`, `internalNotes`, `privateNotes`.
- **지점 / 방문 날짜 / 방문 시간 / 인원:**
  - 방문 시간 드롭다운은 해당 지점·날짜의 잔여 슬롯을 표시하며 마감 슬롯은 `(마감)` 표기.
  - 인원(`1..maxPax`) 유효성 검증.
  - **보증금 가승인 만료 24시간 제한 및 D-2 이후 예외 조정 안내:**
    - `depositStatus === 'AUTHORIZED'`인 예약의 방문 일시를 가장 빠른 만료일 기준 **`earliestExpiresAt - 24h`** 이후로 연기하려 할 때 클라이언트 검증 경고 및 저장 차단(`DEPOSIT_EXPIRY_EXCEEDED`: `"보증금 만료 24시간 전까지만 일정 연기가 가능합니다. 이후 날짜는 취소(Void) 후 재예약하세요."`).
    - 보증금이 걸린 예약은 **D-2 이후(`daysUntilVisit <= 2`) 위약금 구간에서 고객 셀프 날짜 변경(연기)이 제한** 된다. *(인원 축소는 원래 보증금이 유지되므로 제한 대상이 아니다.)* 고객이 D-2 이후 날짜 연기를 문의하면 매장 관리자가 상황을 확인해 콘솔에서 예외 조정(`earliestExpiresAt - 24h` 이내)하거나 `DepositPanel`/상태 변경 `Dialog`에서 취소(`VOID`/`CAPTURE_50`/`CAPTURE_100`) 처리한다.
- **고객명 / 연락처 (`guestName`, `guestPhone`):** 편집 + 복사 버튼 (`MANAGER+`).
- **고객 이메일 (API 오타 추천·바운스 대응 및 토큰 회전):**
  - 입력 필드 + 복사 버튼.
  - **API 제공 오타 추천(`suggestedEmail`):** 서버 응답에 `suggestedEmail` 값이 존재하면 노란 추천 배너(예: `gmial.com` → `gmail.com`)와 `[적용하기]` 버튼을 표시한다.
  - `emailBounceStatus === 'BOUNCED'` 시 빨간 반송 경고 배너 및 최신 `emailLogs` 실패 사유 표시.
  - **`[주소 변경 및 확정메일 재발송]`** 버튼 → `POST .../email/correct-and-resend` 호출:
    - 이메일 주소 갱신 + `emailBounceStatus = 'CORRECTED'` 전환
    - **기존 예약 관리 토큰 폐기 및 새 관리 토큰 재발급(회전)**
    - 새 관리 링크가 포함된 확정 메일 즉시 재발송 (확인 `Dialog`에 `"기존 예약 관리 링크는 보안상 즉시 무효화되며 새 링크가 발송됩니다"` 안내 명시)
- **메모 3종 구분:**
  - `고객 메모 (notes)`: **읽기 전용** (회색 배경, 고객 입력 원문 보존).
  - `관리자 메모 (internalNotes)`: `ADMIN`/`MANAGER` 편집 가능(`VIEWER` 읽기 전용) — `"매장·본사 텔레그램 알림에 포함됨"` 안내 라벨.
  - `비공개 메모 (privateNotes)`: `ADMIN`/`MANAGER` 편집 가능(`VIEWER` 읽기 전용, 관리자 간 열람 권한 분기 없음) — `"콘솔 내부 전용 · 고객 및 텔레그램 비공개"` 안내 라벨.

#### 보증금(PayPal) · 이메일 · 텔레그램 알림 섹션

1. **단체 예약 보증금 카드 (`DepositPanel` — 다중 `1:N` PayPal Authorize / Void / Partial·Full Capture / Refund):**
   - **노출 조건 (인원 축소 시 보증금 유지):**
     - `depositStatus === 'NA'`이고 결제 이력(`payments[]`)이 없는 일반 예약(1~8인)은 `"보증금 대상 아님 (1~8인)"` 간략 표시.
     - **인원이 8인 이하로 축소된 예약이라도 `depositStatus === 'AUTHORIZED'`(또는 결제 이력 `payments[]` 존재)이면 `DepositPanel`과 정상 방문 시 `[보증금 해제(Void)]` 버튼을 9인+ 단체 예약과 동일하게 노출** 한다. *(9인+ 구간 내 축소 및 8인 이하 축소 모두 보증금 감액·자동 `Void` 없이 원래 보증금을 그대로 유지한다.)*
   - **4단계 취소·노쇼 위약금 정책 (`totalAuthorizedAmountUsd` 단일 기준 · 활성 가승인 전체 일괄 순회):**
     - **D-3 이전 (`>= 3일`):** 위약금 `0%` → `Void` (`$0`, 수수료 `$0`, 활성 가승인 건 전체 해제)
     - **D-2 (`2일 전`):** 위약금 `50%` → `Partial Capture` (각 활성 가승인 건 `50%` 매입 + `final_capture: true`, 합계 `totalAuthorizedAmountUsd × 50%`, 잔여 50% 자동 해제)
     - **D-1 (`1일 전`) / 당일 취소 (`<= 0일`) / 노쇼 (`NO_SHOW`):** 위약금 `100%` → `Full Capture` (활성 가승인 건 전체 `100%` 일괄 매입, 합계 `totalAuthorizedAmountUsd`; 노쇼 수동 마킹은 **방문일 기준 3일 이내(D+0 ~ D+2)** 에만 처리)
     - **정상 방문:** 현장 즉시 수동 `Void` 또는 **방문예정일 + 3일 경과 시(`D+3` 매일 `04:00 KST` 배치) 노쇼 미처리 건 자동 `Void`** (`CONFIRMED` 유지, 수수료 `$0`, 활성 가승인 건 전체 해제)
     - **본사 PayPal 매입 및 지점 정산 (수수료 지점 부담):** 노쇼 `100%` `Capture` 및 늦은 취소 `50%`/`100%` `Capture` 금액은 모두 **본사 PayPal 계정으로 입금** 되며, 본사는 **PayPal 결제 수수료(`paypalFeeUsd`)를 제외한 순수령액(`netAmountUsd`)을 지점에 정산** 한다.
   - **`DepositPanel` 표시 항목 (1:N 다중 가승인 구조):**
     - **요약 헤더:**
       - **대표 상태 배지:** `PENDING` / `AUTHORIZED` / `CAPTURED` / `VOIDED` / `EXPIRED` / `PARTIALLY_REFUNDED` / `REFUNDED` (다중 결제 건 중 일부 실패 건 존재 시 부분 실패 주의 배지 병기)
       - **총 가승인액 (`totalAuthorizedAmountUsd`):** 해당 예약의 활성 `INITIAL` + `INCREMENTAL` 가승인 합계 (위약금 50%/100% 산정의 단일 기준 금액)
       - **매입·환불·정산 금액 (매입 완료·환불 건):** **실매입액 (`capturedAmountUsd`)**, **환불액 (`refundedAmountUsd`)**, **PayPal 결제 수수료 (`paypalFeeUsd`)**, **지점 정산액 (`netAmountUsd`)** 을 나란히 표시하여 본사 매입·전액/부분 환불 및 수수료 차감 순수령액(수수료 지점 부담)을 투명하게 확인한다.
       - **가장 빠른 만료일 (`earliestExpiresAt = MIN(expiresAt)`):** KST 표기 + 잔여 일수(`D-12`). 만료 3일 이내(D-3)면 주황 경고, 만료 시 빨간 `만료됨(EXPIRED)` 배지(액션 비활성 + 재예약 안내).
       - **미해제 방문 완료 건 자동 해제 안내:** 방문 예정일이 경과했으나 아직 `CONFIRMED` + `AUTHORIZED` 상태인 미해제 건에는 **`"D+3 자동 해제 예정(노쇼 시 3일 이내 마킹)"`** 안내 문구를 표시한다(자동 해제 전까지 현장 즉시 `[보증금 해제(Void)]` 실행 가능).
     - **개별 가승인 내역 리스트 (`payments[]`):**
       - 1건의 예약에 `INITIAL`(최초 가승인) + 0개 이상의 `INCREMENTAL`(고객 셀프 인원 증가 차액 추가 가승인) 결제 건을 테이블/카드로 나열한다.
       - 각 항목 표시 정보: **구분(`초기(INITIAL)` / `추가(INCREMENTAL)`)**, **금액(`amountUsd`)**, **상태(`status`)**, **만료일(`expiresAt`, KST)**, **`captureReason`** (`NO_SHOW` / `LATE_CANCEL_50` / `LATE_CANCEL_100` / `ADMIN_MANUAL`), **`penaltyRate`** (`0%` / `50%` / `100%`), 매입·환불 완료 시 **실매입액(`capturedAmountUsd`) · 환불액(`refundedAmountUsd`) · 수수료(`paypalFeeUsd`) · 지점 정산액(`netAmountUsd`)**, 식별자(`orderId` / `authorizationId` / `captureId` / `refundId` 복사 가능), 처리 시각(`authorizedAt` / `voidedAt` / `capturedAt` / `refundedAt`).
     - **금전 액션 버튼 (활성 결제 건 전체 일괄 순회 실행 · Optimistic UI 절대 금지 · `retry: false` · `Idempotency-Key` 포함):**
       - **`[보증금 해제 (Void)]`** (`depositStatus === 'AUTHORIZED'` & `MANAGER+`, **인원이 8인 이하로 축소된 예약도 동일 노출** ):
         - 정상 방문 고객 확인 시 현장에서 즉시 실행하는 단독 버튼 (`POST /admin/reservations/:id/deposit/void` — 활성 `INITIAL` + `INCREMENTAL` 전체 일괄 순회 해제).
         - **예약 상태는 `CONFIRMED`를 그대로 유지** 하며, 확인 `Dialog`에 총 가승인액(`totalAuthorizedAmountUsd`), 대상 활성 결제 건수, `"실제 매입이 일어나지 않아 수수료는 $0입니다. 예약 상태는 CONFIRMED로 유지됩니다"` 문구 표시.
         - 직원이 현장에서 즉시 해제하지 않더라도 방문예정일 + 3일(`D+3` 매일 `04:00 KST` 배치)까지 노쇼 처리가 없으면 시스템이 정상 방문으로 판단해 자동 `Void`(수수료 `$0`) 처리하며, 그전까지는 미해제 방문 완료 건에 `"D+3 자동 해제 예정(노쇼 시 3일 이내 마킹)"` 안내 문구와 함께 수동 `[보증금 해제(Void)]` 버튼을 유지한다.
       - **`[예약 취소 + 보증금 처리]` (또는 상태 드롭다운에서 `CANCELLED` 선택 시 연동 이중 확인 `Dialog`)** (`depositStatus === 'AUTHORIZED'` & `MANAGER+`):
         - 기본은 4단계 위약금 정책 그대로 적용되어 현재 **KST D-Day (`daysUntilVisit`) 기준 정책 기본값** (`D-3+`: `VOID` 100% 해제, `D-2`: `CAPTURE_50` 50% 환불, `D-1/당일`: `CAPTURE_100` 환불 불가)을 자동 선택·제안하며, **항상 총 가승인액(`totalAuthorizedAmountUsd`) 단일 기준** 으로 각 옵션별 예상 매입액(`$0` / `totalAuthorizedAmountUsd × 50%` + `final_capture: true` 잔여 자동 해제 / `totalAuthorizedAmountUsd × 100%`) 및 대상 활성 결제 건수를 실시간 표시한다.
         - **`MANAGER` 이상 (`ADMIN` 및 할당 지점 `MANAGER`)** 은 0~2일 전에도 예외 사유를 입력한 뒤 선택사항(라디오 그룹)에 따라 **전체 해제 (`VOID`, 100% 환불)** / **50% 환불 (`CAPTURE_50`)** / **환불 불가 (`CAPTURE_100`)** 중 하나를 **명시 선택** 하고 **사유(`reason`)를 필수 입력** 하여 활성 가승인 건 전체 일괄 순회 실행할 수 있다(`PATCH .../status` `{ status: "CANCELLED", depositAction: "VOID" | "CAPTURE_50" | "CAPTURE_100", reason, version }`).
         - 정책 기본값과 다른 예외 옵션 선택 시(예: 0~2일 전 `VOID` 또는 `CAPTURE_50` 선택) `"정책 기본값과 다른 예외 처리입니다. 예외 사유를 명확히 기록하세요"` 경고 배너 노출.
       - **`[노쇼 확정 + 보증금 매입 (Capture)]`** (`depositStatus === 'AUTHORIZED'` & `MANAGER+`):
         - 매장 직원은 **방문일 기준 3일 이내(D+0 ~ D+2)** 에만 수동 노쇼 마킹을 수행하면 되며(`D+3` `04:00 KST` 배치 자동 `Void` 실행 후에는 매입 불가), 10분 지각 유예 확인 체크박스 + 이중 확인 `Dialog`(예약자명·방문일시·대상 활성 결제 건수· **총 가승인액 `totalAuthorizedAmountUsd` 100% 전액 매입** 확인) + **노쇼 사유 필수 입력** 후 활성 가승인 건 전체 일괄 순회 실행 (`PATCH .../status` `status: "NO_SHOW", depositAction: "CAPTURE_100", reason, version` 또는 `POST .../deposit/capture`).
       - **`[환불 (Refund)]`** (`depositStatus === 'CAPTURED'` & **`MANAGER+` (`ADMIN` 및 할당 지점 `MANAGER`)** ):
         - 매입 완료(`CAPTURED`) 건의 오조작 정정 또는 사후 위약금 감면·면제용 사후 수동 환불 버튼 (`POST /admin/reservations/:id/deposit/refund` — 매입 완료된 결제 건 전체 일괄 순회 환불, Optimistic UI 금지, `retry: false`).
         - 클릭 시 이중 확인 `Dialog`에서 **전체 환불 (`100%`)** 또는 **부분 환불 (`50%`)** 을 라디오 옵션으로 명시 선택하고, 선택 비율에 따른 예상 환불액·대상 결제 건수 확인 및 **환불 사유(`reason`) 필수 입력** 후 실행한다.
         - 처리 완료 시 전체 환불(`100%`)은 `REFUNDED`, 부분 환불(`50%`)은 **`PARTIALLY_REFUNDED`** 배지로 전환되며 `DepositPanel`에 누적 환불액(`refundedAmountUsd`)을 표시한다. `VIEWER` 및 미할당 지점 `MANAGER`에게는 숨김 처리.
     - **다중 결제 건 부분 실패 (`502 PAYMENT_PROVIDER_ERROR`) 및 타임아웃 복구 (Reconciliation):**
       - 일괄 순회 실행 중 다중 건 중 일부만 실패(`502 PAYMENT_PROVIDER_ERROR`)한 경우, `payments[]` 개별 내역 리스트에 **성공 건과 실패 건(오류 사유 포함)을 명확히 구분 표시** 한다.
       - 실패한 개별 결제 건 행에만 **`[개별 재시도]`(Reconciliation)** 버튼을 제공하여, 이미 성공한 결제 건을 건드리지 않고 **실패한 개별 결제 건만 재실행** 한다(단건 재시도도 `retry: false` · Optimistic UI 금지).
       - 네트워크 타임아웃 등으로 응답을 수신하지 못한 경우 `"결제 처리 결과를 확인할 수 없습니다. 중복 클릭하지 말고 상태를 새로고침하세요"` 안내 + `[상태 재조회]` 버튼 제공.

2. **고객 응대 이메일 카드 (`emailLogs` 통합):**
   - **수동 템플릿 메일 발송 `Dialog` (`POST .../email/send-template`):**
     - **수동 발송 모달에서는 `SYSTEM`(자동 발송 템플릿)과 `CUSTOM`(직원 수동 템플릿)을 모두 선택하여 발송할 수 있다** (드롭다운 내 `자동 발송(SYSTEM)` / `직원 수동(CUSTOM)` 그룹 구분 표시).
     - 선택 템플릿의 **`requiresAltBranch === true`** 인 경우 **대체 지점 선택 드롭다운** 을 자동 노출(필수)한다.
     - 선택 템플릿에 중복 관련 치환 변수가 포함된 경우 소속 중복 예약 목록 미리보기를 표시한다.
     - 스레드 ID 제약 없이 트랜잭션 이메일 API로 직접 발송한다.
   - **발송·바운스 이력 타임라인:** 해당 예약의 `emailLogs` 목록(발송 시각, 유형/템플릿명, 수신자, 상태 배지 `SENT`/`DELIVERED`/`BOUNCED`/`FAILED`, 에러 사유) 표시.

3. **텔레그램 직원 알림 카드 (`telegram_logs` 채널별 추적 + 60초 쿨다운):**
   - 신규 예약 확정·변경·취소·보증금 상태 변경 시 백엔드가 해당 지점 채널(`BRANCH`, `branches.telegramChatId`) + 본사 통합 채널(`HQ`, `TELEGRAM_CHAT_ID_HQ`) 2곳으로 동시 자동 발송한다. (`privateNotes`는 페이로드에서 제외)
   - **요약 상태 및 최근 시각:** 예약의 요약 **`telegramStatus`** (`PENDING` / `SENT` / `PARTIAL_FAILED` / `FAILED` / `SKIPPED`) 배지와 **`telegramLastSentAt`** (KST)을 표시한다.
   - **채널별 발송 이력 (`telegramLogs[]`):** `BRANCH`(지점 채널)와 `HQ`(본사 채널) 각각의 발송 상태, 발송 시각, 실패 시 오류 메시지를 분리 표시하여 부분 실패(`PARTIAL_FAILED`) 시 어느 채널이 실패했는지 즉시 식별할 수 있다(`ADMIN`과 해당 지점 `MANAGER` 모두 노출).
   - **`[텔레그램 재발송]` 버튼 (`POST /admin/reservations/:id/notify/telegram`, `MANAGER+`):** 요청 본문에 **`targets: ["BRANCH", "HQ"]`** (필요 시 실패 채널만 체크박스로 선택 가능)를 전달하며, 클릭 후 **60초 쿨다운 타이머** (`재발송 대기 59s...`)를 표시하고 서버 `429` 응답 시 잔여 대기 시간을 동기화한다.

---

### 4.3 캘린더 뷰 (`/calendar`, `ViewCalendar` 계승·재구축)

페이지네이션 한계 없이 월·주·일 전체 예약과 슬롯 정원을 조회할 수 있도록 **전용 집계 API(`GET /admin/calendar`)** 로 자체 캘린더 뷰를 구현한다.

**연동 API:** `GET /admin/calendar` (`view=month|week|day`, `date`, `branchId`, `includeCancelled`), `GET /admin/branches`, `PATCH /admin/slots/overrides`

- **전용 API(`GET /admin/calendar`) 응답 구조:**
  - **월간(`view=month`):** 페이지네이션 없이 해당 월 전체의 일자별 집계(`confirmedTeams`, `confirmedPax`, `depositAuthorizedCount`, `hasOverride`, `isClosedAllDay`)를 경량 반환.
  - **주간/일간(`view=week|day`):** `slot_masters` (`slotTime`) × 지점/날짜별 유효 정원(`effectiveCapacity`), 오버라이드 적용 여부(`isOverridden`), `branch_operating_hours` 기반 영업 상태(정기 휴무 / 영업시간 외 미노출 / 브레이크타임 `BREAK_TIME`), 해당 슬롯의 예약 요약 칩 목록(`id`, `guestName`, `pax`, `status`, `depositStatus`)을 한 번에 반환.
- **상단 컨트롤 바:**
  - 뷰 모드 전환: **월간(Month)** / **주간(Week)** / **일간(Day)** (URL Search Params 유지)
  - 지점 선택: `전체 지점(허용 범위)` 또는 개별 지점 선택
  - 날짜 이동 (`◀`, `오늘`, `▶`) 및 상태 필터(취소·만료 건 표시/숨김 토글)
- **월간 뷰:**
  - 각 날짜 셀에 총 확정 예약 건수·총 인원수(`12팀 / 48명`), 단체 보증금 건수, **날짜 지정 오버라이드/임시 휴무 배지** 표시.
  - 날짜 클릭 시 해당 일자의 **일간 뷰** 로 드릴다운.
- **주간 / 일간 뷰 (슬롯 잔여 시각화):**
  - 세로축: `slot_masters` 시간대(`slotTime`: `"11:30"`, `"12:00"`, ...), 가로축: 날짜(주간) 또는 지점(일간).
  - 각 시간대 셀에 **점유/정원 현황** 표시: 예) `2 / 3팀` (여유 초록, 마감 빨강, 브레이크타임/휴무 회색, 날짜 지정 오버라이드 적용 시 주황 점 표시).
  - 셀 내부 예약 칩 클릭 시 `ReservationSheet` 오픈 (`/reservations/:id` 딥링크 연동).
  - 일간 뷰에서 슬롯 헤더/빈 영역 클릭 시 해당 지점·날짜·시간대의 **날짜 지정 오버라이드 빠른 수정 `Dialog`** 연동(`MANAGER+`, `PATCH /admin/slots/overrides`).

---

### 4.4 중복 예약 관리 (`/duplicates`, `ViewList` 중복모드 & `ModalDuplicateMailSelect` 계승)

**연동 API:** `GET /admin/duplicates`, `POST /admin/duplicates/manual`, `POST /admin/duplicates/:groupId/clear`, `DELETE /admin/duplicates/:groupId/members/:reservationId`, `POST /admin/duplicates/:groupId/send-mail`

- **이벤트 기반 즉시 감지 및 매칭 범위:** 예약 생성·수정 시 백엔드가 이벤트 기반으로 중복을 즉시 감지하며(배치 지연 없음), 동일 이메일·전화번호 외 **고객명 단독 매칭은 방문일 기준 `±2일` 범위** 로 제한해 오탐을 방지한다.
- **상단 필터 바 (URL Search Params 동기화):**
  - 상태 필터: `활성(ACTIVE)` 기본 / `해제됨(CLEARED)` / `전체`
  - 지점 멀티셀렉트, 검색어(멤버 중 1건이라도 일치 시 그룹 전체 표시), `지난 건 포함` 토글, `[모든 그룹 펼치기/접기]` 버튼.
  - 그룹 정렬: 멤버 중 가장 최근 예약 생성일(`createdAt`) 내림차순, 그룹 내 예약도 최신 생성순(`sortBy=createdAt`) 정렬.
- **그룹 카드/아코디언 구조:**
  - **헤더:** 그룹 식별자 **`DUP-{groupNo}`** (예: `DUP-1`, `DUP-42`), 유형 배지(`AUTO` 자동 감지 / `MANUAL` 수동 묶음), 소속 건수, 교차 지점 포함 시 `타 지점 포함` 안내 배지, 안내메일 발송 상태 배지(`mailSentAt`).
  - **헤더 액션 (`MANAGER+`):**
    - `[확인메일 발송 / 재발송]` → 중복 확인 메일 발송 `Dialog` 오픈
    - `[전체 중복 제외]` → 확인 후 `POST /admin/duplicates/:groupId/clear` (`CLEARED` 처리)
  - **소속 예약 테이블/리스트:** 방문일시, 지점, 고객명, 이메일, 인원, 상태, 보증금, 생성일(`createdAt`) + 개별 `[개별 중복 제외]` 버튼(`DELETE .../members/:reservationId`, 잔여 1건 이하 시 그룹 자동 정리). 권한 외 타 지점 멤버는 요약만 표시하고 클릭·수정 비활성화.
- **중복 확인 메일 발송 `Dialog` (`DuplicateMailDialog`):**
  - 그룹 내 **수신 이메일 선택** (기본값: 최신 생성 예약의 이메일) + 발송될 영문 정형 메시지 미리보기(소속 예약 목록 자동 삽입) 제공.
  - 발송 클릭 시 `POST /admin/duplicates/:groupId/send-mail` 호출(`retry: false`, 완료 후 쿼리 무효화).
- **수동 묶기 진입점:** `/reservations` 목록에서 2건 이상 체크박스 선택 → 하단 플로팅 바 `[중복 그룹으로 묶기]` (`POST /admin/duplicates/manual`).

---

### 4.5 시스템 설정 (`/settings`, `ViewSettings` & `ModalSystemSettings` 계승 + 확장)

탭 기반 레이아웃(`?tab=slots|branches|mail|users`). `users` 탭은 `ADMIN`에게만 노출한다. *(전역 공휴일 탭 없음 — 특수일·공휴일 휴무/단축은 `slots` 탭의 다중 날짜 지정 오버라이드 사용)*

#### 탭 1. 슬롯 관리 (`tab=slots`)
**연동 API:** `GET/POST/PATCH /admin/slots/masters`, `GET/PUT /admin/slots/defaults`, `GET/PATCH /admin/slots/overrides`
- **상단 바:** 날짜 네비게이션(`◀ [date] ▶`), 지점 선택 드롭다운(`전체 지점` / 개별 지점), `[날짜 지정 오버라이드 일괄 설정]`, `[기본 슬롯 일괄 설정]`, `[시간대 마스터 관리]`(`ADMIN` 전용).
- **시간대 × 지점 피벗 테이블:**
  - 행: `slot_masters` 시간대(`slotTime`, 예: `"11:30"` 자연키), 열: 선택 지점.
  - 셀 표시: 유효 정원 숫자(`capacity >= 0`) + `날짜 지정` 배지(오버라이드 행 존재 시 주황 강조) + `임시 마감(0)` 또는 `마감(0)` 회색 표기.
  - 셀 클릭 시 **단일 날짜 지정 오버라이드 수정 `Dialog`** 오픈 (`PATCH /admin/slots/overrides`, `dates: [selectedDate]`):
    - `slot_overrides`에는 별도 `enabled` 컬럼이 없으며, **오버라이드 적용 시 `capacity >= 0` (`0` = 임시 마감)** 을 저장하고 **기본값 복귀(`기본값 사용(해제)`) 시 `capacity: null`** 을 전송해 오버라이드 행을 삭제한다.
    - 원클릭 **`[임시 마감(0)]`** 버튼(`capacity: 0` 즉시 세팅) 및 **`[기본값 복귀(해제)]`** 버튼(`capacity: null`).
    - 사유(`reason`) 입력 및 안내 문구: `"기본값 복귀(해제)를 선택하면 오버라이드 행이 삭제되어 평소 기본 슬롯 정원으로 돌아갑니다. 특정 날짜만 마감하려면 정원을 0으로 저장하세요."`
- **일괄 설정 `Dialog` (`SlotBatchDialog` — 기본 슬롯 vs 다중 날짜 지정 오버라이드):**
  - **기본 슬롯 모드 (`slot_defaults`, `PUT /admin/slots/defaults`):**
    - 별도 `enabled` 토글 없이 시간대(`slotTime`)별 **`capacity >= 0`** 숫자 입력으로 평소 운영 정원을 관리한다(`0` = 상시 마감, `>= 1` = 운영 정원).
  - **다중 날짜 지정 오버라이드 모드 (`slot_overrides`, `PATCH /admin/slots/overrides`):**
    - **다중 날짜 선택 (`dates: string[]`):** 멀티 날짜 피커 또는 날짜 범위(Date Range) 선택 UI를 제공하여 연휴·공휴일 등 여러 날짜에 동일한 정원·임시 마감 오버라이드를 한 번의 액션으로 일괄 적용·해제할 수 있다.
    - 시간대별 입력: **`capacity >= 0`** 입력(오버라이드 적용, `0` = 임시 마감) 또는 **`기본값 복귀(해제)` (`capacity: null`)** 선택(해당 날짜·시간대 오버라이드 행 삭제).
    - 상단 일괄 입력 + 원클릭 임시 마감 프리셋:
      - **`[점심 임시 마감(0)]`** (17:00 이전 → `capacity: 0`)
      - **`[오후 임시 마감(0)]`** (17:00 이후 → `capacity: 0`)
      - **`[종일 임시 마감(0)]`** (전 시간대 → `capacity: 0`)
      - **`[전체 기본값 복귀(해제)]`** (전 시간대 `capacity: null`로 오버라이드 행 삭제)
    - 저장 시 기본 슬롯과 정원이 동일한 오버라이드 항목은 백엔드에서 자동 정리됨을 안내.
  - **기존 확정 예약 보호 경고:** 정원을 현재 확정(`CONFIRMED`) 예약 팀 수 미만으로 축소하거나 `정원 0`으로 임시 마감할 때, 영향받는 날짜·시간대와 기존 확정 예약 건수를 표시하는 확인 `Dialog`를 띄운다(기존 예약은 자동 취소되지 않으며 신규 예약만 차단됨을 명시).
- **시간대 마스터 관리 `Dialog` (`ADMIN`):** `slotTime`(`"HH:mm"` 자연키) 추가, 전역 `defaultCapacity` 및 `enabled` 토글.
- **슬롯 평가 우선순위:** `branches.bookingMode` (`ONLINE`인 지점만 온라인 예약 가능) → `slot_masters.enabled` (`slotTime` 기준) → `branch_operating_hours` (정기 휴무 / 영업시간 외 미노출 / 브레이크타임 `BREAK_TIME`) → `slot_overrides` (행 존재 시 `capacity >= 0` 우선, `capacity: null` 해제 시 행 삭제 후 기본값 복귀) → `slot_defaults` (`capacity >= 0`, `0` = 마감).

#### 탭 2. 지점 관리 (`tab=branches`, `BranchTab`)
**연동 API:** `GET /admin/branches`, `POST /admin/branches`, `PATCH /admin/branches/:id`, `PUT /admin/branches/:id/operating-hours`
- **목록 테이블:** 지점명(`nameI18n.ko` / `nameI18n.en`), `slug`, **예약 모드(`bookingMode`: `ONLINE` 온라인 예약 / `WALK_IN_ONLY` 현장 방문 전용 / `HIDDEN` 숨김)**, `maxPax`, 마감 정책(`bookingCutoffHours` / `modifyCutoffMinutes` / `cancelCutoffMinutes`), 프로모션 배너 여부(`promoTextI18n`). 우측 상단 `[지점 추가]`(`ADMIN` 전용).
- **지점 등록/수정 `Dialog`:**
  - 기본 정보:
    - 통합 다국어 지점명 **`nameI18n`** (`ko` / `en` / `ja` / `zh`)
    - URL 슬러그(`slug`), 노출 순서(`displayOrder`), 신규 오픈 배지(`isNew`)
    - 통합 다국어 소개 **`descriptionI18n`** (`ko` / `en` / `ja` / `zh`)
    - 주소(`address`), 구글맵 링크(`googleMapLink`)
    - **3단계 예약 모드 `bookingMode`:** `ONLINE`(온라인 예약 정상 오픈) / `WALK_IN_ONLY`(온라인 예약 비활성 · 현장 방문 안내 표시) / `HIDDEN`(고객 예약 화면 미노출)
  - 예약 정책:
    - 최대 인원(`maxPax`, 0~79)
    - **신규 예약 마감(`bookingCutoffHours`, 기본 `6` = 방문 6시간 전):** 신규 예약 및 고객이 기존 예약을 다른 일시로 변경할 때 새 대상 슬롯에 동일 적용
    - **고객 셀프 변경 마감(`modifyCutoffMinutes`, 기본 `30` = 기존 방문 예정 시각 30분 전)** *(보증금이 걸린 예약은 D-2 이후 위약금 구간에서 고객 셀프 **날짜 변경(연기)** 만 제한; 인원 축소는 원래 보증금 유지)*
    - **고객 셀프 취소 마감(`cancelCutoffMinutes`, 기본 `1` = 기존 방문 예정 시각 1분 전)** *(보증금이 걸린 예약은 KST D-Day `totalAuthorizedAmountUsd` 단일 기준 4단계 위약금 정책 자동 적용)*
    - 최대 사전 예약 일수(`maxAdvanceDays`, 기본 21=3주)
    - 통합 다국어 프로모션 문구 **`promoTextI18n`** (`ko` / `en` / `ja` / `zh`, 예: `🧀 Free Grilling Cheese on BBQ meat orders`)
    - 텔레그램 지점 채널 ID(`telegramChatId`, 예약 알림 시 본사 통합 채널과 2곳 동시 발송 · 미설정 시 본사 채널만 발송)
  - **요일별(일~토) 영업시간 & 브레이크타임 설정 UI (`branch_operating_hours` / `operatingHours`, `PUT /admin/branches/:id/operating-hours`):**
    - 지점별 **7개 요일 고정 행(`dayOfWeek`: `0=일` ~ `6=토`)** 으로 구성되며, 각 행마다 **정기 휴무 토글(`isClosed`)**, **영업 시작·종료 시간 피커(`openTime`, `closeTime`)**, **브레이크타임 시작·종료 시간 피커(`breakStartTime`, `breakEndTime`, 미운영 시 `null`)** 를 제공한다. (`isClosed = true`인 요일은 시간 피커를 비활성화하고 해당 요일 전체 슬롯을 미노출한다.)
    - **빠른 프리셋:** **`[전요일 동일 적용]`** (기준 요일 영업시간·브레이크타임을 일~토 7요일 전체 일괄 복사), **`[평일·주말 분리]`** (월~금 / 토·일 그룹별 일괄 적용).
    - **Zod 클라이언트 유효성 검증:** 영업일(`isClosed = false`)은 `openTime < closeTime` 필수이며, 브레이크타임은 `breakStartTime`·`breakEndTime`이 **모두 `null`** 이거나 **`openTime < breakStartTime < breakEndTime <= closeTime`** 조건을 충족해야 저장된다.
    - 영업시간 외 슬롯은 자동 미노출되고 브레이크타임 구간 슬롯은 `BREAK_TIME`으로 비활성화된다. 상단에 `"공휴일·명절·특수일 휴무 및 단축 영업은 슬롯 관리 탭의 다중 날짜 지정 오버라이드로 설정하세요"` 안내를 표시한다.

#### 탭 3. 메일 템플릿 관리 (`tab=mail`, `ModalMailTemplate` 계승 · 2트랙 구조)
**연동 API:** `GET/POST/PATCH/DELETE /admin/mail-templates`
- **2트랙 분류 (`templateType`) 및 명시적 대체 지점 토글 (`requiresAltBranch`):**
  - 템플릿은 **`SYSTEM` (자동 발송 템플릿)** 과 **`CUSTOM` (직원 수동 템플릿)** 2트랙으로 명확히 분리한다.
  - 대체 지점 선택이 필요한 템플릿 여부는 본문 문자열(`[[alt_`) 탐지 대신 명시적 불리언 필드 **`requiresAltBranch`** 토글로 관리한다.
- **목록 테이블:** 템플릿명(`templateName`), 유형 배지(`SYSTEM` 자동 발송 / `CUSTOM` 직원 수동), 시스템 코드(`code`, `SYSTEM`일 때 표시), 언어(`locale`: `en`/`ko`/`ja`/`zh`), 대체 지점 필수(`requiresAltBranch`), 최종 수정일, 상태(`enabled`), 삭제 버튼(`CUSTOM` & `MANAGER+`만 노출). 상단 `[수동 템플릿 추가]` 버튼(`MANAGER+`, `CUSTOM` 생성 전용).
- **2트랙 권한 및 보호 규칙:**
  - **`SYSTEM` (자동 발송 템플릿):** **`ADMIN`은 조회·수정만 가능** 하며 생성·삭제·비활성화 버튼을 노출하지 않는다(자동 발송 장애 원천 차단). `MANAGER`와 `VIEWER`는 조회만 가능하다.
  - **`CUSTOM` (직원 수동 템플릿):** **`MANAGER` 이상(`ADMIN`·`MANAGER`)이 생성·수정·삭제를 자유롭게 수행** 할 수 있다. `VIEWER`는 조회만 가능하다.
  - **수동 메일 발송 모달 연동:** 예약 상세 드로어의 수동 메일 발송 `Dialog`에서는 **`SYSTEM` 템플릿과 `CUSTOM` 템플릿을 모두 선택하여 발송** 할 수 있다.
- **템플릿 편집 `Dialog` (TipTap 에디터 동적 로딩):**
  - 필드: 템플릿명, 언어(`locale`), 이메일 제목(`subject`, 치환 변수 지원), **대체 지점 필수 여부(`requiresAltBranch` 토글)**, 활성 여부(`CUSTOM`일 때만 편집 가능).
  - 치환 변수 빠른 삽입 버튼: `[[customer_name]]`, `[[pax]]`, `[[reservation_date]]`, `[[reservation_time]]`, `[[branch_name_en]]`, `[[branch_address]]`, `[[branch_google_link]]`, `[[deposit_amount]]`, `[[reservation_code]]`, `[[manage_url]]`, `[[alt_branch_name_en]]`, `[[alt_branch_address]]`, `[[alt_branch_google_link]]`, `[[duplicate_reservation_list]]`, `[[duplicate_count]]`.
  - **TipTap HTML 보안 및 `href="[[manage_url]]"` 보호:**
    - 붙여넣기 및 저장 시 허용 태그/속성 화이트리스트 기반 HTML Sanitization 적용(위험 태그·이벤트 핸들러·`javascript:` URI 제거).
    - 링크 삽입·편집 시 `[[manage_url]]` 같은 치환 변수가 `https://[[manage_url]]`로 변조되거나 이스케이프되지 않도록 커스텀 Link 확장을 구성하고, 저장 전 샘플 데이터 적용 **[미리보기(Preview)]** 탭에서 실제 링크·치환 결과를 검증할 수 있게 한다.

#### 탭 4. 사용자 · 가입 승인 및 지점 권한 관리 (`tab=users`, `ADMIN` 전용)
**연동 API:** `GET/POST/PATCH /admin/users`, `POST /admin/users/:id/approve`, `POST /admin/users/:id/reject`
- **상단 상태 필터 탭:** `전체` / `승인 대기(PENDING)`(미처리 건수 빨강 배지) / `승인됨(APPROVED)` / `거절(REJECTED)` / `비활성(DISABLED)` + 우측 `[사전 계정 등록]` 버튼.
- **목록 테이블:** OAuth 배지(`Google`/`Kakao`), 이름, 이메일(`email === null`인 Kakao 계정은 `Kakao · 이메일 미제공` 표시), 승인 상태 배지(`PENDING` 주황 / `APPROVED` 초록 / `REJECTED` 회색 / `DISABLED` 빨강), 역할 배지(`ADMIN`/`MANAGER`/`VIEWER`), 할당 지점 수/목록, 가입 신청일.
- **가입 승인 `Dialog` (`PENDING` 행의 `[승인]` 클릭):**
  - 신청자 이름·이메일·OAuth 제공자 확인 → 역할(`ADMIN`/`MANAGER`/`VIEWER`) 선택 → `ADMIN`이 아닐 때 **지점 접근 권한(`user_branch_permissions`) 체크박스 목록** 지정(`MANAGER`는 최소 1개 이상 필수) → `[승인 확정]` 호출(`POST /admin/users/:id/approve`).
  - `[거절]` 클릭 시 확인 `Dialog` 후 `POST /admin/users/:id/reject` 호출.
- **사용자 수정 / 사전 등록 `Dialog`:**
  - 이름, 역할, 할당 지점, 상태(`APPROVED`/`DISABLED`) 수정.
  - **`DISABLED` 전환 시** 해당 사용자의 모든 활성 `admin_sessions`가 즉시 무효화되어 전 기기·탭에서 강제 로그아웃됨을 안내한다.
  - **마지막 활성 `ADMIN` 보호:** 현재 `APPROVED` 상태의 `ADMIN`이 1명뿐인 경우, 해당 계정의 역할 변경(`MANAGER`/`VIEWER`) 및 상태 `DISABLED` 전환 컨트롤을 비활성화하고 `"최소 1명의 활성 ADMIN 계정이 유지되어야 합니다"` 툴팁을 표시한다(백엔드 검증과 이중 방어).

---

### 4.6 활동 로그 뷰 (`/activity-logs`, `ViewActivityLog` 계승, `ADMIN` 전용)

**연동 API:** `GET /admin/activity-logs`

- **필터 바 (URL Search Params 동기화):**
  - 기간 선택 (`dateFrom` ~ `dateTo`, 기본 최근 7일)
  - 수행 주체 유형(`actorType`): 전체 / `ADMIN` / `GUEST` / `SYSTEM` / `WEBHOOK`
  - 대상 유형(`targetType`): 전체 / `RESERVATION` / `PAYMENT` / `SLOT_OVERRIDE` / `SLOT_DEFAULT` / `BRANCH` / `DUPLICATE_GROUP` / `MAIL_TEMPLATE` / `USER`
  - 결과(`status`): 전체 / `SUCCESS` / `FAILURE`
  - 검색어: 담당자(이름·이메일), IP, 작업 코드(`action`), 대상 ID/요약
- **로그 테이블 (서버 페이지네이션):**
  - 컬럼: 발생 일시(KST 초 단위), 주체 배지(`ADMIN`/`GUEST`/`SYSTEM`/`WEBHOOK`) + 담당자명/이메일(Kakao `email = null` 시 `Kakao · 이메일 미제공`), IP, 작업(`action`), 대상 ID + 요약(`targetSummary`, 예약인 경우 클릭 시 `/reservations/:id` 이동), **변경 내용(Diff)**, 결과 배지(`SUCCESS` 초록 / `FAILURE` 빨강).
  - **`changesJson` 경량 필드 Diff 표시 및 민감 키 제외:** 서버가 변경된 필드만 추려 기록한 **`changesJson`** (`{ [field]: { before, after } }`)을 `구분 | 변경 전 | 변경 후` 인라인 테이블로 렌더링한다. 보안상 `manageTokenHash`, `sessionToken`, `oauthAccessToken` 등 민감 키는 서버·클라이언트 양측에서 제외한다. 필드 변경이 없는 이벤트(메일 발송, Webhook 수신 등)는 `details` 요약 표시.

---

### 4.7 예약 통계 뷰 (`/analytics`, 신규 · 코드 스플리팅)

**연동 API:** `GET /admin/analytics/overview`

- **필터 바 (URL Search Params 동기화):**
  - 기간 프리셋(`최근 7일` / `최근 30일` / `이번 달` / `직접 지정`) + 집계 단위(`일별` / `주별` / `월별`)
  - 지점 필터 (`ADMIN`: 전체 또는 특정 지점 / `MANAGER`·`VIEWER`: 권한 지점 범위)
- **상단 KPI 카드 (5개):**
  1. **총 유효 예약 / 총 인원** (`CONFIRMED` + `NO_SHOW` 기준 `totalReservations`팀 / `totalPax`명)
  2. **슬롯 예약율 (`bookingRate`):** 유효 예약 팀 수(`CONFIRMED` + `NO_SHOW`) ÷ 기간 내 가용 슬롯 정원 총합 × 100 (%)
  3. **노쇼율 (`noShowRate`):** **방문 예정 일시가 이미 도래(경과)한 과거 예약** 기준 `NO_SHOW` ÷ (`CONFIRMED` + `NO_SHOW`) × 100 (%) *(별도 `VISITED` 마킹 없음 — 과거 도래 `CONFIRMED`를 정상 방문으로 집계)*
  4. **취소율 (`cancelRate`):** `CANCELLED` ÷ (`CONFIRMED` + `NO_SHOW` + `CANCELLED`) × 100 (%) *(`EXPIRED`, `PENDING_PAYMENT` 제외)*
  5. **보증금 순매입액 (`depositCapturedUsd`) & 수수료 차감 순정산액 (`depositNetSettlementUsd`):** 기간 내 노쇼 + 늦은 취소 위약금 `CAPTURED` 합계(`NO_SHOW` + `LATE_CANCEL_50` + `LATE_CANCEL_100` + `ADMIN_MANUAL`)에서 전체 환불(`REFUNDED`) 및 부분 환불(`PARTIALLY_REFUNDED`)의 환불액(`refundedAmountUsd`)을 차감한 **순매입액 (`depositCapturedUsd`)** 과, 본사 PayPal 입금 후 결제 수수료(`paypalFeeUsd`)를 차감한 지점 정산 기준 **수수료 차감 순정산액 (`depositNetSettlementUsd`)** 을 병기 표시 (USD, 수수료 지점 부담)
- **차트 및 분석 패널 (`Recharts` 동적 청크 로드):**
  - **시계열 추이 차트:** 일/주/월별 확정·노쇼·취소 건수 및 예약율 추이
  - **지점별·시간대별 예약율 바 차트:** 지점별 예약율/노쇼율 비교 및 피크 시간대(`11:30`~`21:00`) 슬롯 점유율 시각화
  - **전화번호 기준 국가별 예약 분포:** `guestCountryCode`(ISO 3166-1 alpha-2) 기준 상위 국가 도넛/가로 바 차트 + 상세 테이블(국가명·국기, 예약 건수, 총 인원, 점유율 `%`, 파싱 불가 번호는 `미식별(UNKNOWN)`으로 별도 표기)

---

## 5. 프론트엔드 기술 스택, 아키텍처, 상태 관리 및 품질 전략

### 5.1 기술 스택

| 영역 | 기술 | 선정 사유 |
|---|---|---|
| 프레임워크 | **React 19 + TypeScript + Vite** | `wangbijib-rms-booking`과 스택 통일, 빠른 빌드 및 Cloudflare Pages 정적 배포 |
| 스타일링 | **Tailwind CSS v4** | 기존 GAS 어드민 Tailwind 디자인 토큰(브랜드 Primary 버건디/코퍼 톤, Amber 포인트) 자연 계승 및 모바일 반응형 UI 구현 |
| UI 프리미티브 & 알림 | **Radix UI / shadcn (`Sheet` · `Dialog`) + Sonner** | 데스크톱 우측 슬라이드오버 드로어·모바일 풀/바텀 시트(`Sheet`), 확인·폼 모달(`Dialog`, 내장 포커스 트랩·계층형 ESC 닫힘), 토스트(`Sonner`) — 별도 전역 UI 스토어 없이 네이티브 오버레이 관리 |
| 아이콘 | **Phosphor Icons (`@phosphor-icons/react`)** | 기존 어드민과 동일한 아이콘셋 유지로 현장 직원 학습 비용 최소화 |
| 라우팅 | **React Router v7** | 선언적 라우트, `useSearchParams` 필터 단일 원천, `useBlocker` 미저장 이탈 경고, RBAC Route Guard |
| 서버 상태 & 실시간 푸시 | **TanStack Query (React Query) v5 + Fastify SSE** | Query Key Factory 기반 정밀 캐시 무효화, `useAdminEvents()` SSE(`< 1초`) 실시간 푸시 + `refetchOnWindowFocus: true` + 5분 폴백, Mutation `retry: false` 기본화 |
| 폼 / 검증 | **React Hook Form + Zod** | 예약 수정, 지점 다국어·요일별 영업시간(`operatingHours`), 다중 날짜 슬롯 일괄 입력 등 복잡한 폼의 Dirty 추적 및 유효성 검증 |
| 리치 에디터 | **TipTap** (`React.lazy` 분할) | 기존 jQuery 기반 Summernote Lite 대체, HTML Sanitization 및 `[[manage_url]]` 치환 변수 보호 |
| 차트 | **Recharts** (`React.lazy` 분할) | `/analytics` 전용 동적 분할 로드로 초기 번들 영향 차단 |
| 날짜/시간 | **date-fns + `@date-fns/tz`** | `Asia/Seoul (KST)` 고정 포맷팅 및 29일 만료일(`earliestExpiresAt - 24h`) 계산 |
| API 타입 생성 | **`openapi-typescript` + `openapi-fetch`** | `wangbijib-rms-api` OpenAPI 3.1 스펙 기반 타입 안전 HTTP 클라이언트 자동 생성 및 CI 드리프트 차단 |
| 테스트 | **Vitest + RTL + MSW + Playwright** | 권한 가드·SSE 무효화·낙관적 락·금전 액션·슬롯 오버라이드 단위/통합 테스트 및 핵심 E2E 회귀 검증 |

### 5.2 폴더 구조 (`wangbijib-rms-console`)

```text
wangbijib-rms-console/
├── public/
│   └── _redirects                # Cloudflare Pages SPA 폴백: /* /index.html 200
├── docs/
│   ├── console-spec.md           # 본 설계서
│   └── policies/
│       └── console-operations-policy.md  # 매장·본사 운영 정책 및 SOP
├── src/
│   ├── api/
│   │   ├── generated/schema.d.ts # openapi-typescript 자동 생성 타입 (수동 편집 금지, CI 드리프트 검증)
│   │   ├── client.ts             # openapi-fetch 인스턴스 (credentials: 'include', 401 인터셉터)
│   │   ├── queryKeys.ts          # 도메인별 TanStack Query Key Factory
│   │   └── queries/              # 도메인별 Query/Mutation 훅 (reservations, calendar, slots, duplicates, ...)
│   ├── components/
│   │   ├── ui/                   # Radix UI / shadcn 프리미티브 (Sheet, Dialog, Sonner 등)
│   │   ├── layout/               # AppShell, Header, NotificationBell, MobileDrawer
│   │   ├── common/               # StatusBadge, DepositBadge, BranchMultiSelect, ConfirmDialog
│   │   └── auth/                 # RequireAuth, RequireRole, Can (액션·지점·필드 권한 가드)
│   ├── features/
│   │   ├── auth/                 # LoginPage, PendingApprovalPage, DeniedPage
│   │   ├── reservations/         # ReservationsPage, ReservationTable, ReservationCard, ReservationSheet, DepositPanel
│   │   ├── calendar/             # CalendarPage, MonthView, WeekDaySlotGrid
│   │   ├── duplicates/           # DuplicatesPage, DuplicateGroupCard, DuplicateMailDialog
│   │   ├── analytics/            # AnalyticsPage (lazy), KpiCards, TrendChart, CountryBreakdown
│   │   ├── settings/             # SettingsPage, SlotTab, SlotBatchDialog, BranchTab, MailTemplateTab (lazy), UserTab
│   │   └── activity-logs/        # ActivityLogsPage, DiffTable
│   ├── hooks/                    # useAdminEvents (SSE), useCan, useReservationFilters (URL Search Params), useUnsavedChangesGuard, useTabSync
│   ├── utils/                    # kstDate, depositFormat, htmlSanitizer, formatUserDisplay
│   ├── App.tsx
│   └── main.tsx
├── tests/
│   ├── msw/                      # OpenAPI 기반 핸들러 및 시나리오 픽스처
│   ├── unit/                     # Vitest + React Testing Library 테스트
│   └── e2e/                      # Playwright 핵심 시나리오 테스트
├── .env.example                  # Vite 빌드타임 환경변수 템플릿 (로컬 .env.local 복사, 배포는 Cloudflare Pages 설정)
├── package.json
└── vite.config.ts
```

### 5.3 상태 관리·캐시 무효화·권한 가드·실시간 동기화 설계

#### 1) URL Search Params 단일 원천
- `/reservations`, `/calendar`, `/duplicates`, `/analytics`, `/activity-logs`, `/settings`의 모든 필터·정렬·페이지·탭 상태는 **URL Search Params** 를 단일 진실 원천으로 사용한다.
- `useReservationFilters()` 같은 Zod 파싱 기반 커스텀 훅이 쿼리 파라미터를 읽고 기본값을 정규화하며, 뒤로가기·새로고침·알림 딥링크·팀원 간 필터 URL 공유 시 상태 불일치가 발생하지 않도록 보장한다.
- 체크박스 선택 ID 등 일시적인 화면 상태는 해당 피처 컴포넌트의 로컬 React 상태로 유지하고, 오버레이(`Sheet`/`Dialog`)와 토스트(`Sonner`)는 Radix UI·Sonner 프리미티브로 직접 관리한다.

#### 2) TanStack Query Key Factory & 교차 무효화 매트릭스

```ts
export const queryKeys = {
  auth: { me: ['auth', 'me'] as const },
  notifications: {
    counts: ['notifications', 'counts'] as const,
    items: ['notifications', 'items'] as const,
  },
  reservations: {
    all: ['reservations'] as const,
    list: (filters: ReservationFilters) => ['reservations', 'list', filters] as const,
    detail: (id: string) => ['reservations', 'detail', id] as const,
  },
  calendar: {
    all: ['calendar'] as const,
    view: (params: CalendarParams) => ['calendar', params] as const,
  },
  duplicates: {
    all: ['duplicates'] as const,
    list: (filters: DuplicateFilters) => ['duplicates', 'list', filters] as const,
  },
  slots: {
    masters: ['slots', 'masters'] as const,
    defaults: (branchId?: string) => ['slots', 'defaults', branchId] as const,
    overrides: (dates: string | string[], branchId?: string) => ['slots', 'overrides', dates, branchId] as const,
  },
  branches: { all: ['branches'] as const },
  mailTemplates: { all: ['mailTemplates'] as const },
  users: { all: ['users'] as const },
  analytics: { overview: (params: AnalyticsParams) => ['analytics', 'overview', params] as const },
  activityLogs: { list: (params: ActivityLogParams) => ['activityLogs', params] as const },
};
```

| Mutation 액션 | 무효화 대상 Query Keys |
|---|---|
| 예약 수정 / 상태 변경 (`PATCH /reservations/:id*`) | `reservations.all`, `calendar.all`, `notifications.counts`, `notifications.items`, `duplicates.all` |
| 개인 읽음 표시 (`POST /reservations/:id/read`) | `reservations.all`, `notifications.counts`, `notifications.items` |
| 보증금 `Void` / `Capture` / `Refund` | `reservations.detail(id)`, `reservations.all`, `calendar.all`, `notifications.counts`, `notifications.items` |
| 이메일 오타 교정 재발송 / 템플릿 발송 | `reservations.detail(id)`, `reservations.all`, `notifications.counts`, `notifications.items` |
| 텔레그램 수동 재발송 (`targets: ["BRANCH", "HQ"]`) | `reservations.detail(id)`, `reservations.all`, `notifications.counts`, `notifications.items` |
| 중복 수동 묶기 / 해제 / 개별 제외 / 안내메일 | `duplicates.all`, `reservations.all`, `notifications.counts`, `notifications.items` |
| 슬롯 마스터 / 기본 / 다중 날짜 지정 오버라이드 저장 | `slots.*`, `calendar.all` |
| 지점 추가 / 수정 / 영업시간(`operatingHours`) 저장 | `branches.all`, `slots.*`, `calendar.all` |
| 사용자 승인 / 거절 / 권한·상태 수정 | `users.all`, `notifications.counts`, `notifications.items` |

#### 3) Mutation `retry: false` 및 금전 액션 안전 원칙
- `QueryClient` 전역 기본 설정에 **`mutations: { retry: false }`** 를 고정한다(네트워크 지연·타임아웃 시 자동 재시도로 인한 중복 결제·중복 메일 발송 원천 차단).
- **Optimistic UI 허용 범위:** 개인 예약 읽음 표시(`isRead`, `POST /admin/reservations/:id/read`)처럼 멱등하고 비파괴적인 액션에만 제한적으로 적용(실패 시 롤백).
- **Optimistic UI 절대 금지:** **PayPal `Void` / `Capture` / `Refund`**, 이메일 오타 교정(토큰 회전), 중복 메일 발송, 슬롯 정원 축소 저장은 반드시 서버 확정 응답 후 UI를 갱신하며, 타임아웃·5xx 발생 시 전체 재시도 대신 **상태 재조회(Reconciliation)** 를 안내하고 다중(`1:N`) 결제 건 부분 실패(`502 PAYMENT_PROVIDER_ERROR`) 시에는 성공/실패 건을 구분 표시해 **실패한 개별 결제 건만 재시도** 하도록 제한한다.

#### 4) 액션·지점·필드 단위 권한 가드 (`<Can>` / `useCan`)
- 라우트 가드(`RequireAuth`, `RequireRole`) 외에 컴포넌트 내부에서 일관되게 권한을 평가하는 `useCan()` 훅과 `<Can>` 래퍼를 제공한다.
- 판정 입력: `user.role`, `user.branchIds`, `action`(예: `reservation.edit`, `reservation.readMark`, `deposit.void`, `deposit.capture`, `deposit.refund`, `email.sendTemplate`, `mailTemplate.create`, `mailTemplate.edit`, `mailTemplate.delete`, `user.manage`), 리소스 컨텍스트(`branchId?: string`, `templateType?: 'SYSTEM' | 'CUSTOM'`).
  - `role === 'VIEWER'` → **`reservation.readMark`는 `true`** (본인 개인 읽음 상태 `POST .../read` 허용), `privateNotes` 열람 `true`, 그 외 모든 공유 데이터 쓰기·발송·보증금 액션 `false`
  - `action === 'deposit.refund'` → `role === 'ADMIN'` 또는 `role === 'MANAGER'`(해당 예약의 `branchId`가 `user.branchIds`에 포함된 할당 지점)일 때 `true`
  - `templateType === 'SYSTEM'` → `mailTemplate.edit`은 `ADMIN`만 `true`, `create`/`delete`/`disable`은 모든 역할 `false` *(단, 수동 발송 `email.sendTemplate`은 `MANAGER+`에서 `SYSTEM`·`CUSTOM` 모두 `true`)*
  - `templateType === 'CUSTOM'` → `create`/`edit`/`delete` 모두 `MANAGER+`에서 `true`

#### 5) Fastify SSE 실시간 푸시 (`useAdminEvents`) 및 `BroadcastChannel` 다중 탭 동기화
- **SSE 실시간 푸시 (`useAdminEvents()`):**
  - 인증된 세션에서 `GET /api/v1/admin/events` SSE 스트림을 구독한다.
  - 서버로부터 예약 생성·수정·취소, 보증금 상태 변경, 이메일 바운스, 텔레그램 발송 결과, 중복 그룹 감지, 슬롯 변경, 가입 승인 대기 이벤트가 도착하면 **1초 이내** 관련 TanStack Query 키(`reservations.all`, `calendar.all`, `notifications.counts`, `duplicates.all` 등)를 선택적으로 무효화한다.
  - `notifications.items`는 드롭다운이 열려 있을 때만 즉시 리페치하고, 닫혀 있을 때는 캐시만 무효화해 다음 클릭 시 최신 목록을 로드한다.
  - 네트워크 단절 시 지수 백오프로 자동 재연결하며, `refetchOnWindowFocus: true`, **5분 폴백 리페치**, 헤더의 수동 새로고침 버튼을 안전망으로 병행한다.
- **`BroadcastChannel('wbj-console-sync')` 다중 탭 동기화:**
  - **세션/로그아웃 동기화:** 한 탭에서 로그아웃하거나 `401 UNAUTHORIZED`를 수신하면 즉시 전 탭에 브로드캐스트하여 SSE 연결을 닫고 캐시를 비운 뒤 `/login`으로 이동한다.
  - **탭 간 캐시 동기화:** 한 탭에서 예약 수정·보증금 처리·슬롯 변경 성공 시 무효화 키 이벤트를 브로드캐스트해 동일 브라우저 내 다른 탭의 데이터를 즉시 일치시킨다.

#### 6) 코드 스플리팅 및 미저장 이탈 경고
- **라우트·탭 코드 스플리팅:** `AnalyticsPage`(Recharts 포함)와 `MailTemplateTab`/`MailTemplateDialog`(TipTap 포함)은 `React.lazy` + `Suspense`로 분리하여 기본 예약 관리 화면(`/reservations`)의 초기 번들 크기를 최소화한다.
- **미저장 이탈 경고 (`useUnsavedChangesGuard`):** `ReservationSheet`, `SlotBatchDialog`, 지점 설정 `Dialog`, 메일 템플릿 편집 `Dialog`에서 폼이 Dirty 상태일 때 닫기(X/ESC/오버레이 클릭), React Router 이동(`useBlocker`), 브라우저 새로고침·탭 닫기(`beforeunload`) 시 확인 경고를 표시한다.

### 5.4 OpenAPI CI 드리프트 검증 및 테스트 전략

1. **OpenAPI 타입 생성 및 CI 드리프트 차단:**
   ```bash
   # 타입 생성 스크립트 (package.json)
   npx openapi-typescript https://api.wangbijib-restaurant.com/openapi.json -o src/api/generated/schema.d.ts
   ```
   - `openapi-fetch` 클라이언트가 `schema.d.ts`의 경로·쿼리·요청·응답 타입을 컴파일 타임에 검증한다.
   - CI 파이프라인에서 OpenAPI 스펙으로부터 임시 타입을 재생성해 커밋된 `src/api/generated/schema.d.ts`와 `git diff` 비교를 수행하고, 불일치(드리프트) 발생 시 빌드를 실패시켜 API 계약 불일치를 사전에 차단한다.
   - 표준 에러 코드(`409 VERSION_CONFLICT`, **`409 IDEMPOTENCY_MISMATCH`** (`Idempotency-Key` 재사용 파라미터 불일치), `SLOT_FULL`, `FORBIDDEN_BRANCH`, **`DEPOSIT_EXPIRY_EXCEEDED`**, `PAYMENT_AUTHORIZATION_FAILED`, `PAYMENT_PROVIDER_ERROR`, `RATE_LIMITED` 등)를 한국어 토스트(`Sonner`)/인라인 메시지로 매핑한다.
2. **테스트 전략 (Vitest + MSW + Playwright):**
   - **단위·통합 테스트 (Vitest + React Testing Library + MSW):**
     - `useCan` / `<Can>` 매트릭스(`VIEWER` 행 클릭 시 개인 읽음 `POST .../read` 호출 및 공유 변경 액션 전면 차단, `MANAGER` 할당 지점 환불(`deposit.refund`) 허용 및 미할당 지점 차단·`SYSTEM` 템플릿 수정 잠금·`CUSTOM` 자유 CRUD, 수동 메일 발송 모달에서 `SYSTEM`·`CUSTOM` 모두 발송 허용, 마지막 `ADMIN` 보호)
     - `useAdminEvents()` SSE 이벤트 수신 시 1초 이내 TanStack Query 무효화, `GET /admin/notifications/counts` 갱신 및 Bell 클릭 시 `GET /admin/notifications/items` 지연 로딩 검증
     - `PATCH /reservations/:id` `409 VERSION_CONFLICT` 충돌 복구 및 `409 IDEMPOTENCY_MISMATCH` 에러 처리 흐름
     - PayPal 다중(`1:N`) 가승인 `DepositPanel`(`totalAuthorizedAmountUsd`, `earliestExpiresAt`, 매입 완료·환불 건 `capturedAmountUsd`·`refundedAmountUsd`·`paypalFeeUsd`·`netAmountUsd`, `PARTIALLY_REFUNDED` 배지, 미해제 방문 완료 건 `"D+3 자동 해제 예정(노쇼 시 3일 이내 마킹)"` 안내 문구, `payments[]` 구분 `초기/추가`·금액·상태·만료일·`captureReason`·`penaltyRate`) 렌더링 및 8인 이하 인원 축소 후에도 `depositStatus === 'AUTHORIZED'`이면 보증금 패널·`[보증금 해제(Void)]` 동일 노출 검증
     - PayPal `Void`(상태 `CONFIRMED` 유지, 활성 건 전체 일괄 해제), 관리자 취소 시 KST D-Day 4단계 정책 기본값 자동 선택(`totalAuthorizedAmountUsd` 단일 기준) + `MANAGER+`의 0~2일 전 예외 사유 입력 후 `VOID`(전체 해제, 100% 환불)/`CAPTURE_50`(50% 환불)/`CAPTURE_100`(환불 불가) 명시 선택 검증, `Capture`(`totalAuthorizedAmountUsd` 100% 일괄 매입 + 10분 유예 + 사유 필수 + `retry: false` + Optimistic UI 미적용), `Refund`(`MANAGER+` 허용, 이중 확인 `Dialog`에서 전체 100%/부분 50% 명시 선택 + 사유 필수 + `retry: false` + Optimistic UI 미적용 + `PARTIALLY_REFUNDED`/`REFUNDED` 배지 및 `refundedAmountUsd` 갱신), 다중 건 부분 실패(`502 PAYMENT_PROVIDER_ERROR`) 시 성공/실패 구분 표시 및 실패한 개별 결제 건만 재시도(Reconciliation) 동작, `/analytics`의 `depositCapturedUsd`(순매입액) 및 `depositNetSettlementUsd`(수수료 차감 순정산액) 계산·렌더링(전체·부분 환불 반영) 검증
     - `ReservationSheet` 채널별 `telegramLogs[]`(`BRANCH`/`HQ`) 렌더링, `targets: ["BRANCH", "HQ"]` 60초 쿨다운, API 제공 `suggestedEmail` 추천 배너 표시
     - `SlotBatchDialog` 기본 슬롯(`capacity >= 0`) vs 다중 날짜(`dates: string[]`) 오버라이드(`capacity >= 0` / `capacity: null` 행 삭제 해제 + `[임시 마감(0)]` 프리셋 + 기존 확정 예약 경고)
     - `BranchTab` `nameI18n`/`descriptionI18n`/`promoTextI18n`, 3단계 `bookingMode`(`ONLINE`/`WALK_IN_ONLY`/`HIDDEN`), 요일별 영업시간(`operatingHours`) 프리셋(`[전요일 동일 적용]` / `[평일·주말 분리]`) 및 Zod 시간 검증(`openTime < closeTime`, 브레이크타임 양쪽 `null` 또는 `openTime < breakStartTime < breakEndTime <= closeTime`)
     - `ActivityLogsPage` `changesJson` 경량 필드 Diff 테이블 렌더링, URL Search Params 필터 동기화(`dateType=visit|created`, `sortBy=createdAt`) 및 Kakao `email = null` 표시 포맷
   - **핵심 E2E 테스트 (Playwright):**
     - OAuth 로그인 → `PENDING`/`DENIED`/`APPROVED` 라우팅 및 `ADMIN` 가입 승인 흐름
     - 예약 필터·`ReservationSheet` 수정·API 제공 `suggestedEmail` 교정(토큰 회전 안내)·텔레그램 채널별 상태 확인 및 60초 쿨다운 재발송
     - 다중(`1:N`) 가승인(`INITIAL` + `INCREMENTAL`) 4단계 위약금 일괄 처리(`VOID` / `CAPTURE_50` / `CAPTURE_100` / 사후 `Refund` 100%·50% 및 `PARTIALLY_REFUNDED` 전환), 부분 실패(`502`) 개별 재시도, 8인 이하 인원 축소 후 보증금 유지 해제 흐름
     - 모바일 뷰포트(`< md`) 카드 목록 → `ReservationSheet` 진입 및 반응형 조작 흐름

### 5.5 환경변수 및 정적 배포 구성 (`.env.example` · Cloudflare Pages)

`wangbijib-rms-console`은 Vite로 빌드되어 Cloudflare Pages에 정적 배포되는 SPA이므로, 모든 `VITE_*` 환경변수는 런타임 `.env` 파일 배포 방식이 아니라 **빌드 시점(Build Time)** 에 JavaScript 번들로 정적 인라인(Inlining)된다.

| 변수명 | 로컬 기본값 (`.env.example`) | `dev` (Preview) 예시 | `prod` (Production) 예시 | 용도 |
|---|---|---|---|---|
| `VITE_APP_ENV` | `local` | `dev` | `prod` | 실행 환경 구분 배지·로깅 분기 |
| `VITE_API_BASE_URL` | `http://localhost:3000/api/v1` | `https://dev-api.wangbijib-restaurant.com/api/v1` | `https://api.wangbijib-restaurant.com/api/v1` | `wangbijib-rms-api` 베이스 URL |
| `VITE_BOOKING_URL` | `http://localhost:5174` | `https://dev-booking.wangbijib-restaurant.com` | `https://booking.wangbijib-restaurant.com` | 고객 예약 앱(`wangbijib-rms-booking`) 참조·미리보기 링크 |

- **환경별 설정 방법:**
  - **로컬 개발(`local`):** 루트의 [`.env.example`](../.env.example)을 `.env.local`(gitignored)로 복사하여 사용한다.
  - **`dev` / `prod` 배포:** **Cloudflare Pages → Settings → Environment variables** (`Preview` / `Production`)에 `VITE_*` 값을 등록한다(GitHub Actions 워크플로로 직접 빌드·배포하는 경우 **GitHub Actions Environments** 에 등록).
- **보안 및 OAuth 시크릿 배제 원칙:**
  - `VITE_*` 접두사가 붙은 모든 값은 클라이언트 번들에 평문으로 포함되므로 **API 시크릿 키·비공개 토큰·자격증명을 절대 등록하지 않는다.**
  - Google / Kakao OAuth의 `Client ID`, `Client Secret`, `Redirect URI`는 백엔드(`wangbijib-rms-api`)의 `GET /api/v1/admin/auth/oauth/:provider/start`에서 전담 관리하므로, Console 프론트엔드에는 OAuth 관련 시크릿이나 클라이언트 키가 필요하지 않다.

---

## 6. 레거시 GAS 화면 → 신규 Console 화면 매핑표

| 레거시 GAS 파일 (`wangbijib-rms-admin/src/`) | 신규 Console 위치 (`wangbijib-rms-console`) | 전환 방식 및 주요 변경점 |
|---|---|---|
| `LayoutHeader.html` | `components/layout/Header.tsx`, `NotificationBell.tsx`, `MobileDrawer.tsx` | 계승 + 확장 (Fastify SSE 실시간 푸시·`notifications/counts`·지연 로딩 `items` 분리, `중복 예약`·`통계` 탭, PayPal 만료 임박·텔레그램 실패·가입 승인 대기 알림 추가) |
| `ViewLogin.html` | `features/auth/LoginPage.tsx` (`/login`) | 계승 + 확장 (Google / Kakao OAuth → `POST /admin/auth/google`, `POST /admin/auth/kakao` 세션 쿠키) |
| `ViewDenied.html` | `features/auth/DeniedPage.tsx` (`/denied`), `PendingApprovalPage.tsx` (`/pending`) | 계승 + 확장 (승인 대기 `/pending` 분리, 거절/비활성 `/denied` 안내) |
| `ViewList.html` | `features/reservations/ReservationsPage.tsx` (`/reservations`) | 계승 + 확장 (URL Search Params 필터, `createdAt` 기준, 5종 상태·`VISITED` 제거, 사용자별 개인 읽음 `POST .../read`, PayPal 보증금·텔레그램 실패 필터, 모바일 반응형 카드 뷰) |
| `ModalReservation.html` | `features/reservations/ReservationSheet.tsx` (`/reservations/:id`) | 계승 + 대폭 확장 (Radix `Sheet` + `Dialog`, **PayPal 다중 `1:N` 가승인(`INITIAL`/`INCREMENTAL`) 일괄 처리·부분 실패 개별 재시도·`totalAuthorizedAmountUsd` 단일 기준 4단계 위약금 및 `MANAGER+` 수동 취소 예외 선택·사후 100%/50% 수동 환불(`PARTIALLY_REFUNDED`/`refundedAmountUsd`)·`D+3` 자동 `Void` 안내·매입 수수료/지점 정산액 표시 `DepositPanel`**, `version` 낙관적 락, API 제공 `suggestedEmail` 교정·토큰 회전, 채널별 `telegramLogs[]`·60초 쿨다운 재발송, Gmail 스레드/Squarespace 환불 링크 제거) |
| `ViewCalendar.html` | `features/calendar/CalendarPage.tsx` (`/calendar`) | **전면 재구축** (Google Calendar iFrame 제거 → 전용 `GET /admin/calendar` 기반 일/주/월 예약·잔여 슬롯 캘린더) |
| `ViewList.html` (중복 필터 모드) | `features/duplicates/DuplicatesPage.tsx` (`/duplicates`) | 독립 라우트 승격 (`DUP-{groupNo}`, 이벤트 기반 즉시 감지·이름 단독 `±2일` 범위, 자동/수동 그룹 아코디언, 교차 지점 경계 표시) |
| `ModalDuplicateMailSelect.html` | `features/duplicates/DuplicateMailDialog.tsx` | 계승 + 단순화 (Gmail 스레드 필수 조건 제거, 수신 이메일 선택·미리보기 후 API 직접 발송) |
| `ViewSettings.html` | `features/settings/SettingsPage.tsx` (`/settings`) | 계승 + 확장 (슬롯·지점·메일·사용자 4탭 구조, `slotTime` 마스터·다중 날짜 `PATCH /admin/slots/overrides`, 전역 공휴일 미도입) |
| `ModalSystemSettings.html` | `features/settings/*Dialog.tsx` (도메인별 `Dialog` 분리) | 계승 + 확장 (지점 `calendar_id` 제거 → `nameI18n`/`descriptionI18n`/`promoTextI18n`, 3단계 `bookingMode`, 마감 정책 및 요일별 영업시간·브레이크타임(`operatingHours`) 설정 UI 추가) |
| `ModalMailTemplate.html` | `features/settings/MailTemplateDialog.tsx` | 계승 + 교체 (Summernote → TipTap 지연 로드, `SYSTEM`/`CUSTOM` 2트랙 권한, `requiresAltBranch` 토글, HTML Sanitization·`[[manage_url]]` 보호) |
| `ViewActivityLog.html` | `features/activity-logs/ActivityLogsPage.tsx` (`/activity-logs`) | 계승 + 확장 (`GUEST`/`ADMIN`/`SYSTEM`/`WEBHOOK` 주체 필터, 서버 페이지네이션, `changesJson` 민감 키 제외 경량 Diff 표) |
