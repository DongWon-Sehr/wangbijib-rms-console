# Wangbijib RMS Console

**버전:** Draft 0.8  
**최근작성일:** 2026.12.02 22:00:00  
**전체 프로젝트 개요:** [wangbijib-rms-api/README.md](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/README.md)

왕비집 본사 관리자 및 매장 직원을 위한 통합 예약 관리 대시보드입니다. 기존 Google Apps Script 어드민(`wangbijib-rms-admin`)을 계승·확장하며, Cloudflare Pages(`https://admin.wangbijib-restaurant.com`)에 배포됩니다. 매장 직원이 텔레그램 자동 알림을 받은 뒤 모바일·태블릿에서도 즉시 예약을 확인하고 응대할 수 있도록 **모바일 반응형 UI** (카드 뷰·반응형 드로어 `Sheet`·터치 친화적 컨트롤)를 기본 제공합니다.

## 주요 기능

- **예약 통합 관리:** URL 쿼리 기반 지점·날짜(`방문일` / `생성일(createdAt)`)·5종 상태(`PENDING_PAYMENT`/`CONFIRMED`/`NO_SHOW`/`CANCELLED`/`EXPIRED`)·보증금·이슈(중복/이메일 오류/텔레그램 실패) 필터, 별도 방문 마킹 없이 정상 방문 `CONFIRMED` 유지·노쇼만 수동 마킹(`NO_SHOW`), `version` 낙관적 락, 사용자별 개인 읽음 상태(`reservation_reads`) 및 3종 메모 관리
- **실시간 푸시 동기화 & 알림:** Fastify SSE(`GET /api/v1/admin/events`) 기반 1초 이내 실시간 캐시 무효화(+ 수동 새로고침 · 5분 폴백) 및 경량 배지(`GET /admin/notifications/counts`)·지연 로딩 알림 목록(`GET /admin/notifications/items`)
- **단체 보증금 제어:** PayPal 가승인 만료일(29일, D-3 알림) 모니터링, `totalAuthorizedAmountUsd` 단일 기준 4단계 위약금 정책, 정상 방문 시 홀드 해제(`Void`, `CONFIRMED` 유지·수수료 $0), 노쇼 시 매입(`Capture`) 및 오조작 시 본사 `ADMIN` 승인 환불(`Refund`)
- **캘린더 & 슬롯 관리:** 전용 집계 API(`GET /admin/calendar`) 기반 일/주/월 예약·잔여 슬롯 캘린더, `slotTime` 자연키 시간대 마스터·지점 기본 슬롯(`capacity >= 0`)· **다중 날짜 지정 오버라이드** (`PATCH /admin/slots/overrides`, 공휴일·연휴 일괄 적용) 및 지점 다국어 정보(`nameI18n`/`descriptionI18n`/`promoTextI18n`)·3단계 예약 모드(`ONLINE`/`WALK_IN_ONLY`/`HIDDEN`)· **요일별 영업시간 & 브레이크타임** 설정(신규 예약 6시간 전·셀프 변경 30분 전·셀프 취소 1분 전 마감)
- **운영 자동화 도구:** 이벤트 기반 즉시 중복 감지(`DUP-{groupNo}`, 이름 단독 매칭 `±2일`)·수동 중복 예약 그룹 관리, 이메일 바운스 확인·API 제공 오타 추천(`suggestedEmail`) 기반 교정 시 관리 토큰 재발급(회전) 및 확정메일 재발송, `SYSTEM`(자동 발송, `ADMIN` 수정 전용)·`CUSTOM`(직원 수동, `MANAGER`+ 자유 CRUD) 2트랙 메일 템플릿(수동 발송 모달에서는 양쪽 모두 발송 가능), **매장·본사 텔레그램 채널 자동 알림** (`telegramLogs[]` 채널별 이력·실패 상태 노출 및 60초 쿨다운 수동 재발송)
- **예약 통계 및 감사 로그:** 기간·지점별 예약율·과거 도래 기준 노쇼율·`EXPIRED` 제외 취소율·전화번호 국가코드 기준 국가별 분포(`/analytics`) 및 민감 키 제외 변경 필드 Diff(`changesJson`) 감사 로그(`/activity-logs`)
- **권한 관리(RBAC):** Google · Kakao 간편가입 신청 및 본사 관리자 승인(마지막 `ADMIN` 보호), `ADMIN` / `MANAGER` / `VIEWER` 역할 및 지점별·액션별 접근 권한 분리(`VIEWER`도 본인 개인 읽음 표시 가능)

## 기술 스택

- **Frontend:** React + TypeScript + Vite + Tailwind CSS + Radix UI / shadcn (`Sheet` · `Dialog`) + Sonner + TanStack Query + Fastify SSE + TipTap + Recharts
- **Hosting:** Cloudflare Pages (`admin.wangbijib-restaurant.com`)
- **API 연동:** `wangbijib-rms-api` (`https://api.wangbijib-restaurant.com/api/v1`, OpenAPI 3.1 기반 타입 생성 및 CI 드리프트 검증)

## 환경변수 설정

- Vite 정적 SPA 특성상 모든 `VITE_*` 변수는 런타임 `.env` 배포가 아닌 **빌드 시점(Build Time)** 에 번들에 주입됩니다.
- **로컬 개발:** [`.env.example`](.env.example)을 `.env.local`(gitignored)로 복사해 `VITE_APP_ENV`, `VITE_API_BASE_URL`, `VITE_BOOKING_URL`을 설정합니다.
- **`dev` / `prod` 배포:** **Cloudflare Pages → Settings → Environment variables** (`Preview` / `Production`) 또는 GitHub Actions Environments에 `VITE_*` 변수를 등록합니다.
- **보안 주의:** `VITE_*`에는 시크릿 키를 절대 넣지 않습니다. Google · Kakao OAuth Client ID/Secret 및 Redirect URI는 백엔드(`GET /api/v1/admin/auth/oauth/:provider/start`)에서 전담 처리하므로 프론트엔드에는 OAuth 시크릿이 필요하지 않습니다.

## 관련 문서

- [환경변수 템플릿 (.env.example)](.env.example)
- [관리자 대시보드 설계서 (console-spec.md)](docs/console-spec.md)
- [매장·본사 운영 정책 및 SOP (console-operations-policy.md)](docs/policies/console-operations-policy.md)
- [전체 프로젝트 개요 (wangbijib-rms-api)](https://github.com/DongWon-Sehr/wangbijib-rms-api)
- [고객용 예약 서비스 (wangbijib-rms-booking)](https://github.com/DongWon-Sehr/wangbijib-rms-booking)
