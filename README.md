# Wangbijib RMS Console

**문서버전:** Draft 0.35  
**최근작성일:** 2026.12.26 19:02:13
**전체 프로젝트 개요:** [wangbijib-rms-api/README.md](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/README.md)

왕비집 본사 관리자 및 매장 직원을 위한 통합 예약 관리 대시보드입니다. 기존 Google Apps Script 어드민(`wangbijib-rms-admin`)을 계승·확장하며, Cloudflare Pages(`https://admin.wangbijib-restaurant.com`)에 배포됩니다. 매장 직원이 텔레그램 자동 알림을 받은 뒤 모바일·태블릿에서도 즉시 예약을 확인하고 응대할 수 있도록 **모바일 반응형 UI** (카드 뷰·반응형 드로어·터치 친화적 컨트롤)를 기본 제공합니다.

## 주요 기능

- **예약 통합 관리:** URL 쿼리 기반 지점·날짜(`방문일` / `예약요청일(createdAt)`)·4종 상태 필터(`CONFIRMED`/`VISITED`(방문완료 — 저장 상태가 아닌 표시 상태)/`NO_SHOW`/`CANCELLED` — 확정된 적 있는 예약만 노출, 결제 대기 `PENDING_PAYMENT`·결제 미완료 `EXPIRED`는 직원 화면에 표시하지 않음)·예약금·이슈(이메일 오류·중복 의심·안 읽음) 필터, 별도 방문 마킹 없이 정상 방문 `CONFIRMED` 유지·노쇼만 수동 마킹(`NO_SHOW`), `version` 낙관적 락, 사용자별 개인 읽음 상태(`reservation_reads`) 및 3종 메모 관리, 고객 이메일 요청 시 **`[지점 이동]`** (원래 예약 취소 + 대상 지점 새 예약 생성, 예약금 가승인 이전, 원래·대상 지점 모두 권한 필요)
- **관리자 예약 추가:** 전화·현장·80인 이상 대형 단체 예약 직접 입력(`POST /admin/reservations`, 즉시 확정·예약금 대상 인원 미만 예약금 미적용 — 예약금 구간에 해당하는 인원(예약 정책의 `예약금 구간` 표, 기본 5~8인 $50·9~19인 $100·이후 10인마다 +$100, 구간 밖 인원은 예약금 없음, 2026.12.26 결정·구현 예정, 결정 전 9인 이상)은 예약금 `결제 대기` 로 만들어져 고객에게 결제 요청 메일 자동 발송, 1시간 안에 미결제면 자동 취소, 방문 2시간 전까지만 등록(v1.1.0), 정원/인원 초과 허용은 예약 추가·지점 이동·예약 수정에서 사유 필수·최대 100인, 고객 온라인 예약의 고객당 방문 예정 1건 제한 미적용)
- **실시간 푸시 동기화 & 알림:** Fastify SSE(`GET /api/v1/admin/events`) 기반 1초 이내 자동 리페치 및 변경 예약 하이라이트(생성 초록 / 변경 주황 / 취소 빨강, + 창 포커스 리페치, 수동 새로고침 버튼 없음), `시스템 알림`(`TriangleAlert` 아이콘) 경량 배지(`GET /admin/notifications/counts`)·지연 로딩 알림 목록(`GET /admin/notifications/items`), 예약 생성·변경·취소 `예약 알림` 피드(`GET /admin/notifications/activity`, 본인 예약 읽음 기준 안 읽음 배지·항목 표시), 휴대폰 홈 화면 앱 웹 푸시·앱 아이콘 배지(My 메뉴 `푸시 알림 켜기`, 서버 VAPID 키 필요), My 메뉴 `앱 설치`(안드로이드·PC 설치 창, 아이폰 홈 화면 추가 안내)
- **단체 예약금 제어:** PayPal 가승인 만료일(29일) 표시 및 만료 범위를 넘는 날짜 연기 차단(`REAUTHORIZATION_REQUIRED` — 고객 관리 링크 재승인 안내), `totalAuthorizedAmountUsd` 단일 기준 4단계 위약금 정책, 정상 방문 시 홀드 해제(`Void`, `CONFIRMED` 유지·수수료 $0), 예약당 단일 활성 가승인(증원 시 새 전체 금액 재가승인으로 교체), 취소·노쇼 시 상태 변경과 함께 승인(`depositAction`) 및 `MANAGER` 이상(할당 지점)의 사후 환불(`Refund`, 100%/50%)
- **캘린더 & 슬롯 관리:** 전용 집계 API(`GET /admin/calendar`) 기반 일/주/월 예약·잔여 슬롯 캘린더(일간·주간은 같은 시간대 표, 주간 월~일, 휴대폰은 일간으로 열림, 공휴일 빨강), 지점별 슬롯 목록(`slot_defaults`: 10분 단위 시간대 추가·삭제, `capacity >= 0` 숫자 입력·기본 `1`, `0` = 마감, 신규 지점은 영업시간 기준 자동 생성, `선택 지점에 일괄 적용`)· **다중 날짜 지정 오버라이드** (`PATCH /admin/slots/overrides`, 연휴·특수일 일괄 적용)· **한국 공휴일 관리** (설정 `공휴일` 탭: 공공데이터포털 특일정보 자동 동기화·수동 추가/비활성화·`공휴일 API 동기화`, 변경은 `ADMIN` 전용, 공휴일은 전 지점 일요일 영업시간 적용 — 다르게 운영하는 날은 날짜 지정 오버라이드) 및 지점 다국어 정보(`nameI18n`/`promoTextI18n` — 소개 `descriptionI18n` 은 스키마만 유지하고 콘솔 화면에서 숨김)·3단계 예약 모드(`ONLINE`/`WALK_IN_ONLY`/`HIDDEN`)· **요일별 영업시간 & 브레이크타임** 설정(지점별: 노출 상태·최대 인원·영업시간 등)· **전 지점 공통 예약 정책** (지점 목록 화면, `ADMIN` 전용: 예약 마감(기본 6시간 전)·고객 변경 마감(30분 전)·고객 취소 마감(1분 전)·사전예약 최대일 — PayPal 사용 중에는 사전예약 최대일 21일 이하, `예약금 구간` 표(전체 구간 편집: 시작~끝 인원·금액 줄 추가·삭제, 기본 5~8인 $50·9~19인 $100·이후 10인마다 +$100, 0~20줄·1~79명·$1~$10,000·겹침 없음, 구간 밖 인원 예약금 없음, 기존 예약 소급 없음·인원 변경은 변경 시점 구간표 — 2026.12.26 결정·구현 예정; 수정은 `ADMIN`(슈퍼 관리자 포함), `MANAGER` 읽기 전용, `VIEWER` 비노출)
- **운영 자동화 도구:** 이메일 바운스 확인·API 제공 오타 추천(`suggestedEmail`) 기반 교정 시 관리 토큰 재발급(회전) 및 확정메일 재발송(고객도 관리 화면에서 이메일 주소를 직접 수정 가능), 직원 수동 메일 템플릿(`ADMIN` 생성·수정·삭제, `MANAGER` 보기·발송) 및 자동 발송 메일 제목·본문·활성 여부 수정(`ADMIN`, 설정 `메일 템플릿` 탭) 및 수동 발송 모달의 `확정 메일 재발송` 옵션, **매장·본사 텔레그램 채널 자동 알림** (지점·`통합 예약알림` 채널 + 관리자 운영 알림은 `시스템알림` 채널, 기술 알림은 서버 환경변수의 DEV 채널, 제목은 `[PROD] [분류] 대상 - 상태`, `telegramLogs[]` 채널별 이력·실패 상태 노출; 채널 Chat ID는 `ADMIN` 전용 설정 `텔레그램` 탭에서 관리)
- **예약 통계 및 감사 로그:** 기간·지점·시간대별 유효 예약 수·과거 도래 기준 노쇼율·`EXPIRED` 제외 취소율·전화번호 국가코드 기준 국가별 분포(`/stats/reservations`, 통계 › 예약현황 통계 — 해외 카드 결제 통계 메뉴는 2026.12.26 삭제, 추후 네이티브 기능으로 재추가 예정) 및 민감 키 제외 변경 필드 Diff(`changesJson`) 감사 로그(`/activity-logs`)
- **모션:** 버튼 hover·누름, 창·드로어·메뉴 열림/닫힘, 알림 지우기(왼쪽으로 사라짐)·전체 비우기(도미노), 저장이 막히면 폼 흔들림 + 빨간 테두리. 기기의 `동작 줄이기` 설정과 상관없이 모든 기기에서 같다.
- **권한 관리(RBAC):** Google · Kakao 간편가입 신청 및 본사 관리자 승인(마지막 `ADMIN` 보호), `ADMIN` / `MANAGER` / `VIEWER` 역할 및 지점별·액션별 접근 권한 분리(`VIEWER` 는 예약 목록·캘린더만 보이며 본인 개인 읽음 표시 가능, `MANAGER` 는 서명·공휴일 관리 메뉴 없음·메일 템플릿 읽기 전용). 슈퍼 관리자는 My 메뉴 `테스트 모드` 로 본인 계정을 다른 역할(지점 지정)로 바꿔 화면·권한을 확인(로그인 세션 단위, 서버도 같은 권한으로 인가, 모든 화면 상단 안내 + `해제`).

## 기술 스택

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 + 자체 공용 UI(`ModalFrame`·`DetailDialog`·`Select`) + lucide-react + TanStack Query + SSE 구독(`EventSource`, `GET /admin/events`) + Jodit + Recharts
- **Hosting:** Cloudflare Pages (`admin.wangbijib-restaurant.com`)
- **API 연동:** `wangbijib-rms-api` (`https://api.wangbijib-restaurant.com/api/v1`, `wangbijib-rms-api`에 커밋된 `openapi.json` 스냅샷(OpenAPI 3.1) 기반 타입 생성(`pnpm api:gen`), CI 가 `pnpm api:check` 로 드리프트 검증 — 운영 서버 `/openapi.json`은 비활성화)

## 환경변수 설정

- Vite 정적 SPA 특성상 모든 `VITE_*` 변수는 런타임 `.env` 배포가 아닌 **빌드 시점(Build Time)** 에 번들에 주입됩니다.
- **로컬 개발:** [`.env.example`](.env.example)을 `.env`(gitignored)로 복사합니다. 코드에 기본값이 없어 `.env` 가 없으면 `pnpm dev`·`pnpm build`·`pnpm test` 가 `Missing env` 로 멈춥니다.
- **`dev` / `prod` 배포:** GitHub Actions(`.github/workflows/deploy.yml`)가 `dev`·`main` 브랜치 push 시 빌드해 Cloudflare Pages에 올립니다. `VITE_*` 변수는 **GitHub Actions Environments** (`dev` / `prod`)의 Variables에 등록합니다.
- **보안 주의:** `VITE_*`에는 시크릿 키를 절대 넣지 않습니다. Google · Kakao OAuth Client ID/Secret 및 Redirect URI는 백엔드(`GET /api/v1/admin/auth/oauth/:provider/start`)에서 전담 처리하므로 프론트엔드에는 OAuth 시크릿이 필요하지 않습니다.

## 테스트

- `pnpm test` (Vitest 단위), `pnpm test:e2e` (Playwright, API 응답 모킹 — CI 실행)
- `pnpm api:check` — API 타입(`src/api/schema.d.ts`)을 다시 만들어 커밋된 파일과 다르면 실패(CI `check` 잡 실행, 원본은 `OPENAPI_SPEC_URL` 또는 형제 저장소 `../wangbijib-rms-api/openapi.json`)
- **실스택 E2E (`pnpm test:e2e:live`, CI 제외):** `tests/e2e-live/` + `playwright.live.config.ts`. 모킹 없이 실제 로컬 API·Postgres·콘솔 `pnpm dev`(http://localhost:5173)·booking `pnpm dev`(http://localhost:5174)에 붙어 실행한다.
  - api `.env`: `APP_ENV=local`, `DEV_LOGIN_ENABLED=true`(로그인은 `POST /admin/auth/dev-login`), Turnstile·PayPal 키 비움(우회 토큰·`FakePaymentAdapter`), `EMAIL_DRY_RUN=true`, **`TRUST_PROXY=true`**. 공개 API Rate Limit이 IP 기준이라 각 브라우저 컨텍스트는 API 요청에 고유 `x-forwarded-for`를 덧붙이는 통과(pass-through) 라우트를 쓴다(응답은 실제 API, `extraHTTPHeaders`는 CORS 사전 요청에 걸려 사용하지 않음).
  - 선택: `LIVE_PG_CONTAINER=<postgres 컨테이너명>` — DB 검증·시간 이동(노쇼 창 진입), `PENDING` 가입 신청 생성에 사용(없으면 해당 테스트 skip). `LIVE_API_URL`·`LIVE_CONSOLE_URL`·`LIVE_BOOKING_URL`로 주소 변경.
  - 데이터: 실행마다 고유 이메일(`qa+<id>@example.com`)·전화번호, KST 오늘 기준 날짜. 예약은 `hansik-euljiro`·`jongno`·`city-hall`, 설정 변경은 `myeongdong-2nd`·`hansik-myeongdong`에서만 하고 원복한다.

## 관련 문서

- [환경변수 템플릿 (.env.example)](.env.example)
- [관리자 대시보드 설계서 (console-spec.md)](docs/console-spec.md)
- [변경 이력 (CHANGELOG.md)](docs/CHANGELOG.md)
- [매장·본사 운영 정책 및 SOP (console-operations-policy.md)](docs/policies/console-operations-policy.md)
- [직원 역할별 권한 안내 (staff-role-guide.md)](docs/policies/staff-role-guide.md)
- [개발 진행 체크리스트 (dev-checklist.md)](docs/checklists/dev-checklist.md)
- [전체 프로젝트 개요 (wangbijib-rms-api)](https://github.com/DongWon-Sehr/wangbijib-rms-api)
- [고객용 예약 서비스 (wangbijib-rms-booking)](https://github.com/DongWon-Sehr/wangbijib-rms-booking)
