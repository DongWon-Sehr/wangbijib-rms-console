# Wangbijib RMS Console — 관리자 대시보드 설계서

**프로젝트명:** wangbijib-rms-console  
**문서 유형:** 관리자 프론트엔드 화면·기능 상세설계  
**버전:** Draft 0.11  
**최근작성일:** 2026.12.02 17:35:00  
**상위 문서:** [wangbijib-rms-api/README.md](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/README.md)

---

## 1. 서비스 개요 및 레거시 계승·전환 범위

`wangbijib-rms-console`은 왕비집 전 지점의 예약·보증금·슬롯·중복예약·이메일·텔레그램 직원 알림·감사 로그를 통합 관리하는 관리자 전용 SPA(Single Page Application)이다. Cloudflare Pages(`admin.wangbijib-restaurant.com`)에 배포되며, `wangbijib-rms-api`(`https://api.wangbijib-restaurant.com/api/v1`)와 PostgreSQL을 단일 데이터 원천(Source of Truth)으로 사용한다.

기존 Google Apps Script 기반 어드민(`wangbijib-rms-admin` v2.3.6)의 검증된 현장 운영 UX를 계승하되, Google Workspace 종속 기능(Google Sheets, Google Calendar, Gmail 스레드/라벨)을 제거하고 PayPal 단체 보증금 관리·자체 캘린더·트랜잭션 이메일 바운스 추적·공휴일/지점 정책 관리 기능을 통합한다.

### 레거시(`wangbijib-rms-admin` v2.3.6) 계승·제거·신규 범위

| 구분 | 항목 | 상세 내용 |
|---|---|---|
| **계승** | 예약 통합 리스트 및 다중 필터 | 검색, 지점 멀티셀렉트, 날짜(방문일/요청일), 상태, 예약금, 이슈(중복 의심·이메일 오류) 필터, 인라인 상태 변경, 미열람(`N`) 배지, 모바일 카드 뷰·Pull-to-Refresh |
| **계승** | GNB 실시간 알림(Bell) & 주기 동기화 | 미결 이슈(중복 의심·이메일 오류·임박·결제대기·만료임박 등) 통합 배지 드롭다운, 60초 자동 갱신 및 수동 새로고침 |
| **계승** | 예약 상세·수정 및 3종 메모 | 고객 요청(`notes` 읽기 전용), 매장 공유(`internalNotes`, 텔레그램 알림 포함), 관리자 전용(`privateNotes`, 텔레그램 미공유) 구분 |
| **계승** | 중복 예약 그룹 관리 | 자동 감지(`AUTO`) + 체크박스 수동 묶기(`MANUAL`), 그룹 해제(`CLEARED`), 개별 제외, 중복 확인 메일 발송 |
| **계승** | 이메일 오타 교정 및 템플릿 메일 | 오타 도메인 추천·주소 변경 후 확정메일 재발송, 치환 변수(`[[...]]`) 기반 템플릿 메일 발송(대체 지점 선택 포함) |
| **계승** | 슬롯 마스터·기본·오버라이드 | 시간대×지점 피벗 테이블, 단일/일괄 오버라이드, 점심(17시 이전)/오후(17시 이후) 마감 프리셋, 기본값 동일 시 오버라이드 자동 삭제 |
| **계승** | 활동 감사 로그 | 기간·검색·대상 유형·결과 필터, `before_json`/`after_json` 변경 전·후 Diff 테이블 표시 |
| **제거** | Google Sheets 상시 동기화 | PostgreSQL 단일 저장소로 전환. 초기 1회 이관 후 시트/GAS 종료 |
| **제거** | Google Calendar iFrame 및 이벤트 동기화 | 지점별 `calendar_id` 입력 및 Google Calendar iFrame 임베드 제거 → 자체 캘린더 뷰로 대체 |
| **제거** | Gmail 스레드 ID / 라벨 동기화 | `email_thread_id`, `신규 스레드 생성`, 중복 메일 발송 시 스레드 선택 제약, Gmail 라벨 동기화 제거 → 트랜잭션 이메일 API(`From: noreply@`, `Reply-To: wangbijib@gmail.com`) 직접 발송 |
| **제거** | Squarespace 외부 환불 링크 | 수동 예약금 환불 링크(`refundOrderUrl`) 제거 → PayPal API 직접 제어로 전환 |
| **신규** | PayPal 단체 보증금 관리 | 9인 이상 가승인(`AUTHORIZED`) 상태, 29일 만료일 카운트다운, 방문 완료 시 `Void`(수수료 0원)·노쇼 시 `Capture` 원클릭 처리 |
| **신규** | 트랜잭션 이메일 발송·바운스 로그 | `email_logs` 기반 도달(`DELIVERED`)/반송(`BOUNCED`) 이력 조회 및 `/admin/emails/bounced` 전용 연동 |
| **신규** | 지점 운영 규칙·공휴일 관리 | 기존 Elfsight `CustomJs.js`에 하드코딩되었던 `maxPax`, `cutoffHours`, `promoText`, `timeRules`(브레이크타임/미노출) 및 `public_holidays` CRUD 추가 |
| **신규** | 자체 예약 현황 캘린더 & 중복 전용 메뉴 | 일/주/월 예약·잔여 슬롯 시각화 캘린더 및 `/duplicates` 독립 라우트 제공 |
| **신규** | 예약 통계 대시보드 (`/analytics`) | 기간·지점별 예약율(슬롯 점유율), 노쇼율·취소율, 전화번호 국가코드 기준 국가별 예약 분포 및 시계열 추이 차트 |

---

## 2. 인증 및 권한(RBAC) 구조

### 2.1 Google · Kakao 간편가입 및 승인 로그인 흐름

1. 비로그인 사용자는 `/login`으로 리다이렉트된다.
2. **`Google로 계속하기`** 또는 **`카카오로 계속하기`** 클릭 시 각 OAuth 2.0 인증을 수행하고, 발급된 `code`를 `POST /api/v1/admin/auth/google` 또는 `POST /api/v1/admin/auth/kakao`로 전송한다.
3. 백엔드는 OAuth 토큰을 검증해 `admin_users`를 조회하며, 미등록 신규 사용자는 `approval_status = 'PENDING'`(승인 대기)으로 자동 가입 신청된다.
   - `APPROVED`: `admin_sessions` 생성 후 `HttpOnly; Secure; SameSite=Lax` 쿠키 발급 → `/reservations` 진입
   - `PENDING` (`403 ACCOUNT_PENDING_APPROVAL`): 승인 대기 안내 화면(`/pending`, 가입 신청 정보 표시 + 본사 관리자 승인 안내)으로 이동
   - `REJECTED` / `DISABLED` (`403 ACCOUNT_REJECTED` / `ACCOUNT_DISABLED`): 접근 거부 화면(`/denied`, 기존 `ViewDenied` 계승 — 다른 계정으로 재로그인 버튼) 표시
4. `ADMIN`은 상단 알림(Bell)의 **`가입 승인 대기`** 배지 또는 `/settings?tab=users`에서 대기 계정에 역할(`ADMIN`/`MANAGER`/`VIEWER`)과 허용 지점을 지정해 `승인`(`POST /admin/users/:id/approve`) 또는 `거절`(`POST /admin/users/:id/reject`) 처리한다.
5. 앱 초기 진입 시 `GET /api/v1/admin/auth/me`로 현재 사용자(`id`, `email`, `name`, `role`, `approvalStatus`, `branchIds`)를 로드하고, 명시적 로그아웃 시 `POST /api/v1/admin/auth/logout` 호출 후 캐시를 초기화한다.

### 2.2 역할별(RBAC) 메뉴 및 액션 매트릭스

역할은 `ADMIN`, `MANAGER`, `VIEWER` 3단계로 구분하며, `MANAGER`와 `VIEWER`는 `user_branch_permissions`에 할당된 지점(`branchIds`) 데이터에만 접근할 수 있다. 권한 없는 지점 요청 시 백엔드가 `403 FORBIDDEN_BRANCH`를 반환하며, UI에서도 허용된 지점만 필터·선택지에 노출한다.

| 메뉴 / 기능 | `ADMIN` (전 지점) | `MANAGER` (할당 지점) | `VIEWER` (할당 지점) |
|---|---|---|---|
| **예약 목록 (`/reservations`)** 조회·검색·필터 | O | O | O |
| 예약 수정·상태 변경·읽음 처리 | O | O | X (비활성/숨김) |
| PayPal 보증금 `Void` / `Capture` | O | O | X |
| 이메일 오타 수정 재발송 / 템플릿 메일 발송 | O | O | X |
| 텔레그램 직원 알림 수동 재발송 | O | O | X |
| **캘린더 (`/calendar`)** 조회 | O | O | O |
| **통계 (`/analytics`)** 조회 (예약율·노쇼율·국가별) | O (전 지점) | O (할당 지점) | O (할당 지점) |
| **중복 예약 (`/duplicates`)** 목록 조회 | O | O | O |
| 수동 묶기 / 그룹 해제(`CLEARED`) / 개별 제외 / 확인메일 발송 | O | O | X |
| **설정 (`/settings`)** — 슬롯 기본·오버라이드 조회 | O | O | O (읽기 전용) |
| 설정 — 슬롯 기본·오버라이드 수정 | O | O | X |
| 설정 — 시간대 마스터(`slot_masters`) 추가/수정 | O | X | X |
| 설정 — 지점 조회 / 정보·정책 수정 | O | O (할당 지점 수정) | O (조회만) |
| 설정 — 신규 지점 등록 | O | X | X |
| 설정 — 공휴일(`public_holidays`) 관리 | O | O | O (조회만) |
| 설정 — 메일 템플릿 CRUD | O | O | O (조회만) |
| 설정 — 사용자 및 지점 권한 관리 | O | X (탭 숨김) | X (탭 숨김) |
| **활동 로그 (`/activity-logs`)** 조회 | O | X (메뉴 숨김) | X (메뉴 숨김) |

---

## 3. 레이아웃 및 라우팅 구조

### 3.1 전역 레이아웃 (`AppShell`, `LayoutHeader` 계승)

- **상단 고정 헤더 (`sticky top-0 z-40`):**
  - **좌측:** 왕비집 로고·타이틀(클릭 시 `/reservations` 이동) 및 앱 버전 표기.
  - **중앙 (데스크톱 `md+`):** 탭 네비게이션 (`예약 목록`, `캘린더`, `중복 예약`, `통계`, `설정`, `활동 로그` — 권한에 따라 노출 제어).
  - **우측 유틸리티:**
    1. **동기화 카운트다운 버튼:** 60초 자동 갱신 타이머(`60s` → `0s`), 클릭 시 즉시 전체 활성 쿼리 리페치(로딩 시 회전 애니메이션). 편집 모달이 열려 있거나 변경 요청 진행 중에는 자동 갱신을 일시 정지해 입력 유실을 방지한다.
    2. **실시간 알림(Bell) 드롭다운 (`GET /admin/notifications/summary` 연동):** 미결 이슈 건수 배지 표시. 항목 구성:
       - `중복 의심` (활성 중복 그룹 건수)
       - `이메일 오류` (바운스 `BOUNCED` 또는 형식 오류 예약)
       - `결제 대기` (`PENDING_PAYMENT`, 15분 TTL 진행 중)
       - `보증금 만료 임박` (`AUTHORIZED` 상태 중 29일 만료 3일 이내 도래)
       - `방문 임박` (오늘 6시간 이내 미확인/대기 예약)
       - `가입 승인 대기` (`ADMIN` 전용 — `PENDING` 상태 간편가입 신청 건수, 클릭 시 `/settings?tab=users`로 이동)
       - 클릭 시 해당 예약 상세 모달 오픈 또는 `/duplicates`·필터된 `/reservations`로 이동.
    3. **사용자 프로필 드롭다운:** 이름, 이메일, 역할 배지(`ADMIN`/`MANAGER`/`VIEWER`), 할당 지점 수 요약, `로그아웃` 버튼.
  - **모바일 (`< md`):** 우측 햄버거 버튼 → 슬라이드오버 네비게이션 드로어.

### 3.2 라우팅 테이블 (React Router v7 / v6)

| 경로 | 화면 컴포넌트 | 접근 권한 | 비고 |
|---|---|---|---|
| `/login` | `LoginPage` | 비로그인 | Google / Kakao 간편가입·로그인 (로그인 상태면 `/reservations` 리다이렉트) |
| `/pending` | `PendingApprovalPage` | 가입 대기 | 간편가입 신청 완료 및 본사 관리자 승인 대기 안내 |
| `/denied` | `DeniedPage` | 거절/비활성 | 가입 거절(`REJECTED`) 또는 비활성(`DISABLED`) 계정 안내 |
| `/` | Redirect | 로그인 필수 | `/reservations`로 리다이렉트 |
| `/reservations` | `ReservationsPage` | `VIEWER+` | 쿼리 파라미터로 필터·페이지 상태 유지 (`?branchIds=&status=&issue=`) |
| `/reservations/:id` | `ReservationsPage` + Modal | `VIEWER+` | 예약 상세 모달 딥링크 지원 (알림·로그에서 직접 진입) |
| `/calendar` | `CalendarPage` | `VIEWER+` | 일/주/월 캘린더 및 슬롯 잔여 현황 |
| `/duplicates` | `DuplicatesPage` | `VIEWER+` | 중복 의심 그룹 전용 관리 뷰 |
| `/analytics` | `AnalyticsPage` | `VIEWER+` | 예약율·노쇼율·국가별 예약 분포 통계 대시보드 |
| `/settings` | `SettingsPage` | `VIEWER+` | 탭 쿼리 `?tab=slots|branches|holidays|mail|users` |
| `/activity-logs` | `ActivityLogsPage` | `ADMIN` | 비 `ADMIN` 접근 시 `/reservations` 리다이렉트 |

---

## 4. 화면별 상세 설계

### 4.1 예약 목록 뷰 (`/reservations`, `ViewList` 계승)

**연동 API:** `GET /admin/reservations`, `PATCH /admin/reservations/:id/status`, `PATCH /admin/reservations/:id/read`, `POST /admin/reservations/:id/notify/telegram`, `POST /admin/duplicates/manual`, `GET /admin/emails/bounced`

#### 필터 및 검색 바 (데스크톱 1행 flex-wrap / 모바일 아코디언)
1. **통합 검색:** 예약번호(`WBJ-...`), 고객명, 이메일, 전화번호, 메모 부분 일치 (디바운스 300ms).
2. **날짜 범위:** 기준 선택(`방문일` 기본 / `예약요청일`) + `dateFrom ~ dateTo`.
3. **상태 필터 (다중 또는 단일):** 전체 / `PENDING_PAYMENT`(결제대기) / `CONFIRMED`(확정) / `VISITED`(방문완료) / `CANCELLED`(취소) / `NO_SHOW`(노쇼).
4. **보증금 필터:** 전체 / `NA` / `PENDING` / `AUTHORIZED`(가승인) / `CAPTURED`(매입) / `VOIDED`(해제) / `EXPIRED`(만료) / `REFUNDED`(환불).
5. **지점 멀티셀렉트 드롭다운:** `지점 선택 (N/M)`, `전체 선택` / `전체 선택 해제` 토글. 권한 내 지점만 노출.
6. **빠른 이슈·상태 토글 칩:**
   - `미열람만 보기` (`unreadOnly=true`)
   - `중복 의심 (N)` (클릭 시 `/duplicates` 이동 또는 인라인 중복 그룹 필터)
   - `이메일 오류 (N)` (`BOUNCED` 건 필터, `지난 건 포함` 체크박스 제공 — 이슈 필터 시 상단 날짜 범위 무시)
7. **총 건수 표시** 및 서버 페이지네이션(`pageSize`: 50 기본, 100/200 선택).

#### 데스크톱 테이블 & 모바일 카드 컬럼 구성
| 컬럼 | 표시 및 인터랙션 |
|---|---|
| 체크박스 | 2건 이상 선택 시 하단 플로팅 액션 바(`N건 선택됨` + `중복 그룹으로 묶기` + `취소`) 표시 (`MANAGER+`) |
| 방문 일시 (좌측 sticky) | `YYYY-MM-DD` (KST) + `HH:mm`. 취소 건은 흐린 텍스트 처리 |
| 지점 | 지점 한글명 (`branches.nameKo`) |
| 고객명 | 이름 + 미열람 시 빨간 `N` 배지 + 중복 그룹 소속 시 보라 `중복` 배지 |
| 이메일 | 말줄임 + 원클릭 복사 버튼. `emailBounceStatus === 'BOUNCED'` 시 빨간 밑줄 + 경고 아이콘 툴팁 |
| 인원 | 숫자(9인 이상 단체 예약은 강조 칩 표시) |
| 예약 상태 | 인라인 `<select>`로 빠른 변경 (`MANAGER+`). 클릭 시 자동 `PATCH .../read` 호출. 단, `AUTHORIZED` 보증금이 있는 예약을 `VISITED`·`CANCELLED`·`NO_SHOW`로 바꿀 때는 보증금 처리(`Void`/`Capture`) 확인 다이얼로그를 띄운다. |
| 보증금 | 상태 배지(`AUTHORIZED` 파랑, `CAPTURED` 보라, `VOIDED` 회색, `EXPIRED` 주황 등) + 금액(`$100`) 표시 |
| 메모 3종 | 고객 메모(`notes`), 관리자 메모(`internalNotes`), 비공개 메모(`privateNotes`) 각 말줄임 + hover 툴팁 |
| 예약요청일 | `YYYY-MM-DD` (KST 변환) |
| 텔레그램 알림 | 자동 발송 시각(`messageSentAt`) 표시 + 수동 재발송 버튼 |

- 행(또는 모바일 카드) 클릭 시 예약 상세 모달을 열고, 미열람(`isRead === false`) 상태면 즉시 읽음 처리(Optimistic UI)한다.
- 모바일 뷰에서는 터치 기반 Pull-to-Refresh를 제공한다.

---

### 4.2 예약 상세·수정 모달 (`ReservationModal`, `ModalReservation` 계승 + 확장)

**연동 API:** `GET /admin/reservations/:id`, `PATCH /admin/reservations/:id`, `PATCH /admin/reservations/:id/status`, `POST /admin/reservations/:id/notify/telegram`, `POST /admin/reservations/:id/deposit/void`, `POST /admin/reservations/:id/deposit/capture`, `POST /admin/reservations/:id/email/correct-and-resend`, `POST /admin/reservations/:id/email/send-template`

#### 헤더 영역
- 고객명 + 예약번호(`WBJ-...`, 복사 버튼) + **상태 변경 드롭다운 배지**(`CONFIRMED`/`VISITED`/`CANCELLED`/`NO_SHOW`).
- 메타 정보: 예약 ID, 예약요청일시(KST), 고객 언어(`locale`).
- 우측 액션: `저장` 버튼(Dirty & Valid 시 활성), `닫기(X)` 버튼.
- **중복 의심 배너 (소속 그룹 존재 시 상단 노출):** 그룹 유형(`AUTO`/`MANUAL`), 중복 건수, 메일 발송 여부(`mailSentAt`), `[확인메일 발송]`, `[중복 목록 보기]`, `[개별 중복 제외]` 버튼.

#### 좌측 컬럼 — 기본 정보 및 메모
- **지점 / 방문 날짜 / 방문 시간 / 인원:**
  - 방문 시간 드롭다운은 해당 지점·날짜의 잔여 슬롯을 표시하며 마감 슬롯은 `(마감)` 표기.
  - 인원(`1..maxPax`) 유효성 검증.
- **고객 이메일 (오타 교정·바운스 대응):**
  - 입력 필드 + 복사 버튼.
  - 도메인 오타 감지 시(예: `gmial.com` → `gmail.com`) 노란 추천 배너 및 `[적용하기]` 버튼 제공.
  - `emailBounceStatus === 'BOUNCED'` 시 빨간 반송 경고 배너 및 최신 `emailLogs` 실패 사유 표시.
  - `[주소 변경 및 확정메일 재발송]` 버튼 → `POST .../email/correct-and-resend` 호출(확인 메일 및 기존 관리 링크 재발송, `emailBounceStatus` 초기화).
- **고객 연락처:** 편집 + 복사 버튼.
- **메모 3종 구분:**
  - `고객 메모 (notes)`: 읽기 전용(회색 배경).
  - `관리자 메모 (internalNotes)`: 편집 가능 — `"텔레그램 매장 알림에 포함됨"` 안내 라벨.
  - `비공개 메모 (privateNotes)`: 편집 가능 — `"어드민 전용, 텔레그램 미공유"` 안내 라벨.

#### 우측 컬럼 — 보증금(PayPal) · 이메일 · 텔레그램 알림

1. **단체 예약 보증금 카드 (PayPal Authorize / Void / Capture — 신규 핵심 영역):**
   - `depositStatus === 'NA'`인 일반 예약(1~8인)은 `"보증금 대상 아님 (1~8인)"` 간략 표시.
   - 9인 이상 또는 결제 이력(`payments`) 존재 시 아래 정보 표시:
     - **현재 상태 배지:** `PENDING` / `AUTHORIZED` / `CAPTURED` / `VOIDED` / `EXPIRED` / `REFUNDED`
     - **금액 및 제공사:** 예) `$100.00 USD (PayPal)`
     - **가승인 정보:** `orderId`, `authorizationId`(복사 가능), `authorizedAt`.
     - **29일 홀드 만료일 표시:** `expiresAt` (KST) + 잔여 일수(`D-12`). 만료 3일 이내면 주황 경고, 만료 시 빨간 `만료됨(EXPIRED)` 배지.
     - **원클릭 액션 버튼 (`depositStatus === 'AUTHORIZED'` 및 `MANAGER+`일 때 활성):**
       - **`[방문 완료 · 홀드 해제 (Void)]`**: 확인 모달 후 `PATCH .../status` (`status: "VISITED", depositAction: "VOID"`) 또는 단독 `[홀드 해제 (Void)]` (`POST .../deposit/void`) 호출. `"실제 매입이 일어나지 않아 수수료는 0원입니다"` 안내 문구 표시.
       - **`[노쇼 확정 · 보증금 매입 (Capture)]`**: 이중 확인 모달(금액·예약자 재확인) 후 `PATCH .../status` (`status: "NO_SHOW", depositAction: "CAPTURE"`) 또는 단독 `[보증금 매입 (Capture)]` (`POST .../deposit/capture`) 호출.
     - 처리 완료 시각(`voidedAt` / `capturedAt`) 및 `captureId` 표시.

2. **고객 응대 이메일 카드 (`emailLogs` 통합):**
   - **템플릿 발송:** 활성 메일 템플릿 선택 + `[발송]` 버튼 (`POST .../email/send-template`).
     - 선택 템플릿에 `[[alt_...]]` 변수가 있으면 **대체 지점 선택 드롭다운** 자동 노출(필수).
     - 선택 템플릿에 `[[duplicate_...]]` 변수가 있으면 소속 중복 예약 목록 미리보기 표시.
     - 기존 GAS의 `email_thread_id` 제약 및 `신규 스레드 생성` 버튼은 제거하고 언제든 즉시 발송 가능하게 단순화.
   - **발송·바운스 이력 타임라인 (신규):** 해당 예약의 `emailLogs` 목록(발송 시각, 유형/템플릿명, 수신자, 상태 배지 `SENT`/`DELIVERED`/`BOUNCED`/`FAILED`, 에러 사유) 표시.

3. **텔레그램 직원 알림 카드 (자동화 전환):**
   - 신규 예약 확정·변경·취소·보증금 상태 변경 시 백엔드가 해당 지점 채널(`branches.telegramChatId`) + 본사 통합 채널(`TELEGRAM_CHAT_ID_HQ`) 2곳으로 동시 자동 발송한다.
   - 카드에는 최근 자동/수동 발송 시각(`messageSentAt`) 표시 및 필요 시 `[텔레그램 재발송]` 버튼(`POST /admin/reservations/:id/notify/telegram`) 제공. (기존 GAS의 반자동 카카오톡 팝업 공유 제거)

---

### 4.3 캘린더 뷰 (`/calendar`, `ViewCalendar` 계승·재구축)

기존 Google Calendar `<iframe>` 임베드를 제거하고, PostgreSQL 예약·슬롯 데이터를 직접 시각화하는 자체 캘린더 뷰로 구현한다.

**연동 API:** `GET /admin/reservations`, `GET /admin/branches`, `GET /admin/slots/masters`, `GET /admin/slots/defaults`, `GET /admin/slots/overrides`, `GET /admin/holidays`

- **상단 컨트롤 바:**
  - 뷰 모드 전환: **월간(Month)** / **주간(Week)** / **일간(Day)**
  - 지점 선택: `전체 지점(허용 범위)` 또는 개별 지점 선택
  - 날짜 이동 (`◀`, `오늘`, `▶`) 및 상태 필터(취소 건 표시/숨김 토글)
- **월간 뷰:**
  - 각 날짜 셀에 공휴일 배지, 총 확정 예약 건수·총 인원수(`12팀 / 48명`), 단체 보증금 건수 요약 표시.
  - 날짜 클릭 시 해당 일자의 **일간 뷰**로 드릴다운.
- **주간 / 일간 뷰 (슬롯 잔여 시각화):**
  - 세로축: `slot_masters` 시간대(`11:30`, `12:00`, ...), 가로축: 날짜(주간) 또는 지점(일간).
  - 각 시간대 셀에 **점유/정원 현황** 표시: 예) `2 / 3팀` (색상 구분: 여유 초록, 마감 빨강, 브레이크타임/휴무 회색, 오버라이드 적용 주황 점 표시).
  - 셀 내부에 해당 슬롯의 예약 칩(고객명, 인원, 상태/보증금 아이콘)을 나열하고 클릭 시 `ReservationModal` 오픈.
  - 일간 뷰에서 빈 슬롯 설정 영역 클릭 시 해당 지점·날짜·시간대의 슬롯 오버라이드 빠른 수정 모달 연동(`MANAGER+`).

---

### 4.4 중복 예약 관리 (`/duplicates`, `ViewList` 중복모드 & `ModalDuplicateMailSelect` 계승)

**연동 API:** `GET /admin/duplicates`, `POST /admin/duplicates/manual`, `POST /admin/duplicates/:groupId/clear`, `DELETE /admin/duplicates/:groupId/members/:reservationId`, `POST /admin/duplicates/:groupId/send-mail`

- **상단 필터 바:**
  - 상태 필터: `활성(ACTIVE)` 기본 / `해제됨(CLEARED)` / `전체`
  - 지점 멀티셀렉트, 검색어(멤버 중 1건이라도 일치 시 그룹 전체 표시), `지난 건 포함` 토글, `[모든 그룹 펼치기/접기]` 버튼.
  - 그룹 정렬: 멤버 중 가장 최근 예약요청일(`bookingRequestedAt`) 내림차순, 그룹 내 예약도 최신 요청순 정렬(v2.3.4~v2.3.5 UX 계승).
- **그룹 카드/아코디언 구조:**
  - **헤더:** 그룹 코드(`groupCode`, 예: `20261201_01`), 유형 배지(`AUTO` 자동 감지 / `MANUAL` 수동 묶음), 소속 건수, 안내메일 발송 상태 배지(`mailSentAt` 또는 `발송 중...`).
  - **헤더 액션 (`MANAGER+`):**
    - `[확인메일 발송 / 재발송]` → 중복 확인 메일 발송 모달 오픈
    - `[전체 중복 제외]` → 확인 후 `POST /admin/duplicates/:groupId/clear` (`CLEARED` 처리)
  - **소속 예약 테이블/리스트:** 방문일시, 지점, 고객명, 이메일, 인원, 상태, 보증금, 요청일 + 개별 `[개별 중복 제외]` 버튼(`DELETE .../members/:reservationId`, 잔여 1건 이하 시 그룹 자동 정리). 행 클릭 시 `ReservationModal` 오픈.
- **중복 확인 메일 발송 모달 (`DuplicateMailModal`, `ModalDuplicateMailSelect` 계승·단순화):**
  - 기존 Gmail 스레드 유무 제한을 제거하고, 그룹 내 **수신 이메일 선택**(기본값: 최신 요청 예약의 이메일) + 발송될 영문 정형 메시지 미리보기(소속 예약 목록 자동 삽입) 제공.
  - 발송 클릭 시 `POST /admin/duplicates/:groupId/send-mail` 호출 및 Optimistic UI로 `mailSentAt` 즉시 반영.
- **수동 묶기 진입점:** `/reservations` 목록에서 2건 이상 체크박스 선택 → 하단 플로팅 바 `[중복 그룹으로 묶기]` (`POST /admin/duplicates/manual`).

---

### 4.5 시스템 설정 (`/settings`, `ViewSettings` & `ModalSystemSettings` 계승 + 확장)

탭 기반 레이아웃(`?tab=slots|branches|holidays|mail|users`). `users` 탭은 `ADMIN`에게만 노출한다.

#### 탭 1. 슬롯 관리 (`tab=slots`)
**연동 API:** `GET/POST/PATCH /admin/slots/masters`, `GET/PUT /admin/slots/defaults`, `GET/PUT /admin/slots/overrides`
- **상단 바:** 날짜 네비게이션(`◀ [date] ▶`), 지점 선택 드롭다운(`전체 지점` / 개별 지점), `[커스텀 슬롯 일괄 설정]`, `[기본 슬롯 일괄 설정]`, `[시간대 마스터 관리]`(`ADMIN` 전용).
- **시간대 × 지점 피벗 테이블:**
  - 행: `slot_masters` 시간대, 열: 선택 지점.
  - 셀 표시: 유효 정원 숫자(`capacity`) + `Override` 배지(오버라이드 활성 시 주황 강조) + 비활성(`OFF`/마감) 회색 표기.
  - 셀 클릭 시 단일 오버라이드 수정 모달(슬롯 수, 사유 `reason`, 활성 여부 ON/OFF).
- **일괄 설정 모달 (`SlotBatchModal`):**
  - `기본 슬롯(slot_defaults)` / `일자별 커스텀(slot_overrides)` 공통 테이블.
  - 상단 일괄 입력(슬롯 수 + ON/OFF → 전체 행 적용) 및 **시간대 마감 프리셋 버튼**(`점심 시간대 마감: 17시 이전 0/ON`, `오후 시간대 마감: 17시 이후 0/ON`) 계승.
  - 저장 시 백엔드 규칙에 따라 기본 슬롯과 동일한 오버라이드 항목은 자동 삭제됨을 안내.
- **시간대 마스터 관리 모달 (`ADMIN`):** 신규 시간대(`HH:mm`) 추가, 전역 `defaultCapacity` 및 `enabled` 토글.

#### 탭 2. 지점 관리 (`tab=branches`)
**연동 API:** `GET /admin/branches`, `POST /admin/branches`, `PATCH /admin/branches/:id`
- **목록 테이블:** 한글명, 영문명, `slug`, `maxPax`, `cutoffHours`, 프로모션 배너 여부, 상태(`활성`/`비활성`). 우측 상단 `[지점 추가]`(`ADMIN` 전용).
- **지점 등록/수정 모달 (기존 `calendar_id` 제거, 운영 정책 확장):**
  - 기본 정보: 한글명(`nameKo`), 영문명(`nameEn`), URL 슬러그(`slug`), 노출 순서(`displayOrder`), 신규 오픈 배지(`isNew`), 다국어명(`nameI18n`: `ja`/`zh`), 다국어 소개(`descriptionI18n`), 주소(`address`), 구글맵 링크(`googleMapLink`), 활성 여부(`enabled`).
  - 예약 정책: 최대 인원(`maxPax`, 0~79), 마감 시간(`cutoffHours`, 기본 6=방문 6시간 전), 최대 사전 예약 일수(`maxAdvanceDays`, 기본 21=3주), 프로모션 문구(`promoText`, 예: `🧀 Free Grilling Cheese on BBQ meat orders`), 텔레그램 지점 채널 ID(`telegramChatId`, 예약 알림 시 본사 통합 채널과 2곳 동시 발송 · 미설정 시 본사 채널만 발송).
  - **시간 규칙 빌더 (`timeRules` JSONB 편집 UI):** 규칙 행 추가/삭제 — 적용 요일 멀티체크(`일~토`, 공휴일은 일요일 규칙 자동 적용 안내), 시작~종료 시간(`HH:mm ~ HH:mm`), 동작(`disable` 브레이크타임 비활성 / `hide` 슬롯 미노출), 라벨(`(Break Time)` 등).

#### 탭 3. 공휴일 관리 (`tab=holidays`, 신규)
**연동 API:** `GET /admin/holidays`, `POST /admin/holidays`, `DELETE /admin/holidays/:date`
- 연도 선택 필터(`2026`, `2027` 등) + 공휴일 목록 테이블(`holidayDate`, 요일, 공휴일명 `name`, 삭제 버튼).
- 상단 인라인/모달 폼으로 날짜 + 공휴일명(예: `설날`, `대체공휴일`) 즉시 등록.
- 등록된 공휴일은 지점별 `timeRules` 평가 시 일요일(`0`) 규칙으로 적용됨을 상단 안내 배너로 명시.

#### 탭 4. 메일 템플릿 관리 (`tab=mail`, `ModalMailTemplate` 계승)
**연동 API:** `GET/POST/PATCH/DELETE /admin/mail-templates`
- 목록 테이블: 템플릿명(`templateName`), 시스템 코드(`code`, 자동 발송용인 경우 배지 표시), 언어(`locale`: `en`/`ko`/`ja`/`zh`), 최종 수정일, 상태(`enabled`), 삭제 버튼.
- **템플릿 편집 모달:**
  - 필드: 템플릿명, 언어(`locale`), 이메일 제목(`subject`, 치환 변수 지원), 활성 여부.
  - 치환 변수 빠른 삽입 버튼(레거시 이관 템플릿 100% 호환): `[[customer_name]]`, `[[pax]]`, `[[reservation_date]]`, `[[reservation_time]]`, `[[branch_name_en]]`, `[[branch_address]]`, `[[branch_google_link]]`, `[[deposit_amount]]`, `[[reservation_code]]`, `[[manage_url]]`, `[[alt_branch_name_en]]`, `[[alt_branch_address]]`, `[[alt_branch_google_link]]`, `[[duplicate_reservation_list]]`, `[[duplicate_count]]`.
  - 리치 텍스트(WYSIWYG) HTML 에디터(TipTap 등) ↔ 샘플 데이터 적용 **미리보기(Preview)** 토글.

#### 탭 5. 사용자 · 가입 승인 및 지점 권한 관리 (`tab=users`, `ADMIN` 전용)
**연동 API:** `GET/POST/PATCH /admin/users`, `POST /admin/users/:id/approve`, `POST /admin/users/:id/reject`
- **상단 상태 필터 탭:** `전체` / `승인 대기(PENDING)`(미처리 건수 빨강 배지) / `승인됨(APPROVED)` / `거절(REJECTED)` / `비활성(DISABLED)` + 우측 `[사전 계정 등록]` 버튼.
- **목록 테이블:** OAuth 배지(`Google`/`Kakao`), 이름, 이메일, 승인 상태 배지(`PENDING` 주황 / `APPROVED` 초록 / `REJECTED` 회색 / `DISABLED` 빨강), 역할 배지(`ADMIN`/`MANAGER`/`VIEWER`), 할당 지점 수/목록, 가입 신청일.
- **가입 승인 모달 (`PENDING` 행의 `[승인]` 클릭):**
  - 신청자 이름·이메일·OAuth 제공자 확인 → 역할(`ADMIN`/`MANAGER`/`VIEWER`) 선택 → `ADMIN`이 아닐 때 **지점 접근 권한(`user_branch_permissions`) 체크박스 목록** 지정(`MANAGER`는 최소 1개 이상 필수) → `[승인 확정]` 호출(`POST /admin/users/:id/approve`).
  - `[거절]` 클릭 시 확인 다이얼로그 후 `POST /admin/users/:id/reject` 호출.
- **사용자 수정 / 사전 등록 모달:**
  - 이름, 역할, 할당 지점, 상태(`APPROVED`/`DISABLED`) 수정.
  - **`DISABLED` 전환 시** 해당 사용자의 모든 활성 `admin_sessions`가 즉시 무효화되어 로그아웃됨을 안내한다.

---

### 4.6 활동 로그 뷰 (`/activity-logs`, `ViewActivityLog` 계승, `ADMIN` 전용)

**연동 API:** `GET /admin/activity-logs`

- **필터 바:**
  - 기간 선택 (`dateFrom` ~ `dateTo`, 기본 최근 7일)
  - 수행 주체 유형(`actorType`): 전체 / `ADMIN` / `GUEST` / `SYSTEM` / `WEBHOOK`
  - 대상 유형(`targetType`): 전체 / `RESERVATION` / `PAYMENT` / `SLOT_OVERRIDE` / `SLOT_DEFAULT` / `BRANCH` / `HOLIDAY` / `DUPLICATE_GROUP` / `MAIL_TEMPLATE` / `USER`
  - 결과(`status`): 전체 / `SUCCESS` / `FAILURE`
  - 검색어: 담당자(이름·이메일), IP, 작업 코드(`action`), 대상 ID/요약
- **로그 테이블 (서버 페이지네이션):**
  - 컬럼: 발생 일시(KST 초 단위), 주체 배지(`ADMIN`/`GUEST`/`SYSTEM`/`WEBHOOK`) + 담당자명/이메일, IP, 작업(`action`), 대상 ID + 요약(`targetSummary`, 예약인 경우 클릭 시 `/reservations/:id` 이동), **변경 내용(Diff)**, 결과 배지(`SUCCESS` 초록 / `FAILURE` 빨강).
  - **Before/After Diff 표시:** `beforeJson`과 `afterJson`에서 변경된 필드를 자동 비교하여 `구분 | 변경 전 | 변경 후` 인라인 테이블로 렌더링(값이 비어 있으면 `(비어 있음)` 표기). Diff가 없는 이벤트(메일 발송, Webhook 수신 등)는 `details` 요약 표시.

---

### 4.7 예약 통계 뷰 (`/analytics`, 신규)

**연동 API:** `GET /admin/analytics/overview`

- **필터 바:**
  - 기간 프리셋(`최근 7일` / `최근 30일` / `이번 달` / `직접 지정`) + 집계 단위(`일별` / `주별` / `월별`)
  - 지점 필터 (`ADMIN`: 전체 또는 특정 지점 / `MANAGER`·`VIEWER`: 권한 지점 범위)
- **상단 KPI 카드 (5개):**
  1. **총 예약 / 총 인원** (`totalReservations`팀 / `totalPax`명)
  2. **슬롯 예약율 (`bookingRate`):** 활성 예약 팀 수 ÷ 가용 슬롯 총합 (%)
  3. **노쇼율 (`noShowRate`):** `NO_SHOW` ÷ (`VISITED` + `NO_SHOW`) (%)
  4. **취소율 (`cancelRate`):** `CANCELLED` ÷ 전체 예약 (%)
  5. **노쇼 보증금 매입액:** 기간 내 `CAPTURED` 합계 (USD)
- **차트 및 분석 패널 (경량 차트 라이브러리, 예: Recharts):**
  - **시계열 추이 차트:** 일/주/월별 예약·방문·노쇼·취소 건수 및 예약율 추이
  - **지점별·시간대별 예약율 바 차트:** 지점별 예약율/노쇼율 비교 및 피크 시간대(`11:30`~`21:00`) 슬롯 점유율 시각화
  - **전화번호 기준 국가별 예약 분포:** `guestCountryCode`(ISO 3166-1 alpha-2) 기준 상위 국가 도넛/가로 바 차트 + 상세 테이블(국가명·국기, 예약 건수, 총 인원, 점유율 `%`, 파싱 불가 번호는 `미식별(UNKNOWN)`으로 별도 표기)

---

## 5. 프론트엔드 기술 스택, 폴더 구조, 상태 관리 및 API 연동

### 5.1 기술 스택

| 영역 | 기술 | 선정 사유 |
|---|---|---|
| 프레임워크 | **React 19 + TypeScript + Vite** | `wangbijib-rms-booking`과 스택 통일, 빠른 빌드 및 Cloudflare Pages 정적 배포 |
| 스타일링 | **Tailwind CSS v4** | 기존 GAS 어드민 Tailwind 디자인 토큰(브랜드 Primary 버건디/코퍼 톤, Amber 포인트) 자연 계승 |
| 아이콘 | **Phosphor Icons (`@phosphor-icons/react`)** | 기존 어드민과 동일한 아이콘셋 유지로 현장 직원 학습 비용 최소화 |
| 라우팅 | **React Router v7** | 선언적 라우트 및 RBAC Route Guard 구성 |
| 서버 상태 관리 | **TanStack Query (React Query) v5** | 60초 백그라운드 폴링(`refetchInterval`), Optimistic UI 및 실패 시 롤백, 오프라인/포커스 복귀 재동기화 기본 제공 |
| 클라이언트 상태 | **Zustand** (최소 범위) | 현재 로그인 사용자/세션, 열려 있는 모달 스택(ESC 계층 닫힘), 선택된 체크박스 등 순수 UI 상태만 관리 |
| 폼 / 검증 | **React Hook Form + Zod** | 예약 수정, 지점 `timeRules`, 슬롯 일괄 입력 등 복잡한 폼의 Dirty 추적 및 유효성 검증 |
| 리치 에디터 | **TipTap** | 기존 jQuery 기반 Summernote Lite 대체 (React 친화적, 경량, 커스텀 치환자 삽입 용이) |
| 날짜/시간 | **date-fns + `@date-fns/tz`** | `Asia/Seoul (KST)` 고정 포맷팅 및 29일 만료일 계산 |
| API 타입 생성 | **`openapi-typescript` + `openapi-fetch`** | `wangbijib-rms-api` OpenAPI 3.1 스펙 기반 타입 안전 HTTP 클라이언트 자동 생성 |

### 5.2 폴더 구조 (`wangbijib-rms-console`)

```text
wangbijib-rms-console/
├── public/
│   └── _redirects                # Cloudflare Pages SPA 폴백: /* /index.html 200
├── docs/
│   └── console-spec.md           # 본 설계서
├── src/
│   ├── api/
│   │   ├── generated/schema.d.ts # openapi-typescript 자동 생성 타입 (수동 편집 금지)
│   │   ├── client.ts             # openapi-fetch 인스턴스 (credentials: 'include', 401 인터셉터)
│   │   └── queries/              # 도메인별 TanStack Query 훅 (reservations, slots, duplicates, ...)
│   ├── components/
│   │   ├── layout/               # AppShell, Header, NotificationBell, MobileDrawer
│   │   ├── common/               # StatusBadge, DepositBadge, BranchMultiSelect, ConfirmDialog
│   │   └── auth/                 # RequireAuth, RequireRole
│   ├── features/
│   │   ├── auth/                 # LoginPage, PendingApprovalPage, DeniedPage
│   │   ├── reservations/         # ReservationsPage, ReservationTable, ReservationCard, ReservationModal, DepositPanel
│   │   ├── calendar/             # CalendarPage, MonthView, WeekDaySlotGrid
│   │   ├── duplicates/           # DuplicatesPage, DuplicateGroupCard, DuplicateMailModal
│   │   ├── analytics/            # AnalyticsPage, KpiCards, TrendChart, CountryBreakdown
│   │   ├── settings/             # SettingsPage, SlotTab, BranchTab, HolidayTab, MailTemplateTab, UserTab
│   │   └── activity-logs/        # ActivityLogsPage, DiffTable
│   ├── stores/                   # uiStore (모달 스택, 토스트), filterStore
│   ├── utils/                    # kstDate, emailTypoSuggester, depositFormat
│   ├── App.tsx
│   └── main.tsx
├── package.json
└── vite.config.ts
```

### 5.3 OpenAPI 스펙 기반 타입 동기화 및 API 연동 원칙

1. **타입 자동 생성 스크립트 (`package.json`):**
   ```bash
   # API 서버(로컬 또는 스테이징/운영) 또는 openapi.json 파일에서 타입 생성
   npx openapi-typescript https://api.wangbijib-restaurant.com/openapi.json -o src/api/generated/schema.d.ts
   ```
   - `openapi-fetch` 클라이언트가 `schema.d.ts`의 경로·쿼리·요청·응답 타입을 컴파일 타임에 검증한다.
2. **인증 및 에러 처리:**
   - 모든 요청은 `credentials: 'include'`로 세션 쿠키를 전송한다.
   - `401 UNAUTHORIZED` 응답 시 `/login`으로 전환하되, 네트워크 단절/타임아웃 시에는 세션을 파기하지 않고 토스트 안내 후 복귀 시 자동 재동기화한다(레거시 v2.3.6 네트워크 복원력 계승).
   - 표준 에러 코드(`SLOT_FULL`, `CONFLICT`, `FORBIDDEN_BRANCH`, `PAYMENT_AUTHORIZATION_FAILED` 등)를 한국어 토스트 메시지로 매핑한다.
3. **Optimistic UI 및 폴링 제어:**
   - 예약 읽음 표시, 인라인 상태 변경, 중복 제외 등은 TanStack Query `onMutate`로 즉시 UI 반영 후 서버 실패 시 `onError`에서 스냅샷 롤백한다.
   - 단, **PayPal `Void`/`Capture`**는 금전 트랜잭션이므로 Optimistic UI를 적용하지 않고 명시적 로딩 상태와 서버 확정 응답 후 UI를 갱신한다.
   - 60초 자동 갱신(`refetchInterval: 60_000`)은 `document.visibilityState === 'visible'`이고 편집 모달이 닫혀 있을 때만 실행한다.

---

## 6. 레거시 GAS 화면 → 신규 Console 화면 매핑표

| 레거시 GAS 파일 (`wangbijib-rms-admin/src/`) | 신규 Console 위치 (`wangbijib-rms-console`) | 전환 방식 및 주요 변경점 |
|---|---|---|
| `LayoutHeader.html` | `components/layout/Header.tsx`, `NotificationBell.tsx`, `MobileDrawer.tsx` | 계승 + 확장 (`중복 예약` 독립 탭 추가, PayPal 만료 임박 알림 배지 추가) |
| `ViewLogin.html` | `features/auth/LoginPage.tsx` (`/login`) | 계승 + 확장 (Google / Kakao OAuth → `POST /admin/auth/google`, `POST /admin/auth/kakao` 세션 쿠키) |
| `ViewDenied.html` | `features/auth/DeniedPage.tsx` (`/denied`) | 계승 (미등록/비활성 계정 접근 차단 및 계정 전환 안내) |
| `ViewList.html` | `features/reservations/ReservationsPage.tsx` (`/reservations`) | 계승 + 확장 (서버 페이지네이션, `VISITED`/`NO_SHOW`/`PENDING_PAYMENT` 상태 및 PayPal 보증금 상태 필터 반영) |
| `ModalReservation.html` | `features/reservations/ReservationModal.tsx` (`/reservations/:id`) | 계승 + 대폭 확장 (**PayPal Void/Capture 패널**·**이메일 발송/바운스 이력** 추가, Gmail 스레드/Squarespace 환불 링크 제거) |
| `ViewCalendar.html` | `features/calendar/CalendarPage.tsx` (`/calendar`) | **전면 재구축** (Google Calendar iFrame 제거 → 자체 일/주/월 예약·잔여 슬롯 캘린더) |
| `ViewList.html` (중복 필터 모드) | `features/duplicates/DuplicatesPage.tsx` (`/duplicates`) | 독립 라우트 승격 (자동/수동 그룹 아코디언, 해제/개별 제외 유지) |
| `ModalDuplicateMailSelect.html` | `features/duplicates/DuplicateMailModal.tsx` | 계승 + 단순화 (Gmail 스레드 필수 조건 제거, 수신 이메일 선택·미리보기 후 API 직접 발송) |
| `ViewSettings.html` | `features/settings/SettingsPage.tsx` (`/settings`) | 계승 + 확장 (`공휴일 관리` 탭 신설, `시간대 마스터` 관리 추가) |
| `ModalSystemSettings.html` | `features/settings/*Modal.tsx` (도메인별 모달 분리) | 계승 + 확장 (지점 `calendar_id` 제거 → `maxPax`/`cutoffHours`/`promoText`/`timeRules` 빌더 추가) |
| `ModalMailTemplate.html` | `features/settings/MailTemplateModal.tsx` | 계승 + 교체 (Summernote → TipTap 에디터, `subject`·`locale`·`code` 필드 추가) |
| `ViewActivityLog.html` | `features/activity-logs/ActivityLogsPage.tsx` (`/activity-logs`) | 계승 + 확장 (`GUEST`/`ADMIN`/`SYSTEM`/`WEBHOOK` 주체 필터, 서버 페이지네이션, `before_json`/`after_json` Diff 표) |
