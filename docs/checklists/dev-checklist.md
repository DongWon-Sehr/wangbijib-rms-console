# Wangbijib RMS Console — 개발 진행 체크리스트

**프로젝트명:** wangbijib-rms-console  
**문서 유형:** 개발 진행 체크리스트  
**버전:** Draft 0.9  
**최근작성일:** 2026.12.05 16:10:18  
**상위 문서:** [전체 개발 체크리스트 (wangbijib-rms-api)](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/docs/checklists/dev-checklist.md)

> 단계 번호는 전체 체크리스트와 같다. 각 단계는 api의 해당 API가 준비된 뒤(`openapi.json` 갱신 후) 시작한다. 이 레포가 쓰지 않는 단계(1)는 생략한다.
>
> **현재 상태 (2026.12.05 16:09):** 0·2·3·5단계 구현 완료(모달 ESC·포커스 규칙, `/reservations/:id` 딥링크·로그인 후 복귀, `/logs` → `/activity-logs` 경로 정리, 영업시간·슬롯·날짜 지정 오버라이드 편집, `VIEWER` 설정 읽기 전용, 활동 로그 기간·대상·결과·검색 URL 필터·상세, 예약 발송 이력 전체 보기·상세, 사용자 승인(기본 `VIEWER`)·역할·지점 권한 편집 포함), 4단계는 api PayPal 매입 구현에 의존하는 항목(50%/100% 환불 검증, `depositAction` 위약금 선택 UI)과 `409 REAUTHORIZATION_REQUIRED` 안내가 남음. 구현분은 `dev` 자동 배포 완료(`wangbijib-rms-console-dev.pages.dev`, PR #10까지 머지). 단, DNS가 `dev-console.`로 연결되어 있어 `dev-admin.` CNAME 전환 후 실서버 OAuth 로그인 검증 필요. 남은 작업: 6단계 운영(`prod`) 배포·직원 브리핑, 아래 블로커/보류 항목. 전체 진행·인수인계는 [api dev-checklist](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/dev/docs/checklists/dev-checklist.md) "현재 상태 및 인수인계" 절.
> 브랜치 규칙: `main`·`dev` 직접 push 금지. `dev`에서 작업 브랜치 → PR(base `dev`) → 머지(`dev` = Cloudflare Pages dev 배포, `main` = 운영).

---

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
- [x] 모달 ESC·포커스 규칙 — 공용 훅 `useDialogLayer`로 최상위 레이어만 ESC 닫힘, 요청 진행 중 ESC 무시, 포커스 트랩·초기 포커스·복귀, Dirty 수정 폼 닫기 확인, 배경 클릭으로 드로어 닫지 않음 (4.2절)
- [x] 예약 상세 딥링크 `/reservations/:id` — 목록·캘린더·Bell·활동 피드에서 push, 닫기 시 복귀, `4xx` 토스트 후 목록, 비로그인 진입 시 로그인 후 원래 경로 복귀 (3.2절)
- [x] 활동 로그 경로 `/activity-logs` (구 `/logs` 리다이렉트) (3.2절)
- [ ] 블로커/보류: 미저장 이탈 경고 중 React Router 이동 차단(`useBlocker`)·`beforeunload`는 미구현 — 앱이 data router가 아닌 `BrowserRouter`라 `useBlocker`를 쓸 수 없음(데이터 라우터 전환 시 함께 처리). 현재는 드로어 닫기(X/ESC)만 확인. 설정 화면의 오버라이드 `Dialog`·상세 `Dialog`도 같은 `useDialogLayer`를 쓴다
- [x] 에러 코드 → 안내 문구 매핑

## 3. 알림 · 실시간

- [x] SSE 구독 `GET /admin/events` — 캐시 무효화 (5.3절)
- [x] 헤더 "예약 알림" 활동 피드 및 이슈 Bell 팝오버
- [x] 텔레그램 발송 상태 표시·수동 재발송·이메일 오타 교정 및 재발송

## 4. 9인 이상 보증금

- [x] 보증금 상세 — 결제 이력(`INITIAL` / `INCREMENTAL`), 상태 배지(`VOID_PENDING` 포함) (4.2절)
- [x] Void · 50%/100% 환불 · 실패 작업 재시도 처리 UI (4.2절) — Void는 검증 완료. 환불은 `CAPTURED` 결제가 있어야 하는데 api가 아직 PayPal 매입(`PAYPAL_CAPTURE` 작업)을 구현하지 않아 현재는 항상 실패함. api 매입 구현 후 재검증 필요(검증 필요)
- [ ] 노쇼·관리자 취소 시 위약금 선택(`depositAction`: VOID / CAPTURE_50 / CAPTURE_100) UI — api 매입 구현 후
- [ ] `409 REAUTHORIZATION_REQUIRED` 전용 안내 보강

## 5. 운영 기능

- [x] 시스템 설정 — 지점·공휴일·메일 템플릿·텔레그램 채널·사용자 관리 (4.4절)
- [x] 설정 — 요일별 영업시간·브레이크타임 편집(프리셋·검증), 슬롯 탭(기본 슬롯 편집, 단일·다중 날짜 지정 오버라이드), `?tab=` URL 동기화 (4.4절)
- [x] 설정 — `VIEWER` 읽기 전용 접근(슬롯·지점·메일·공휴일 탭), 편집은 `MANAGER+` + 지점 권한 확인 (2.2·4.4절)
- [x] 활동 로그 뷰 (`ADMIN`) — `actorType`·`action`·`page` URL 동기화, 행 상세 `Dialog`(전체 `details`·`changesJson` Diff·원본 JSON), 예약 대상 `/reservations/:id` 링크 (4.5절)
- [x] 예약 드로어 이메일·텔레그램 발송 이력 — 최근 5건 + 전체 보기, 항목 상세 `Dialog`(잘림 없음) (4.2절)
- [x] 활동 로그 기간(기본 최근 7일)·대상 유형·결과·검색 필터 — api #35 반영 후 URL 동기화로 추가, 상세 `Dialog`에 `ip`·`changesJson` 표시 (4.5절)
- [x] 사용자 탭 — 상태 탭(대기 건수 배지), 승인 `Dialog`(역할 기본 `VIEWER`, `전체 지점` 또는 검색형 지점 멀티셀렉트·칩, `ADMIN`은 전 지점 안내), 역할·지점 수정 `Dialog`(같은 UI 재사용, 세션 무효화 안내), 거절(사유 5자+)·재심사·직접 승인(사유)·비활성화·재활성화(사유) 확인 `Dialog`, 마지막 활성 `ADMIN` 보호 표시, API 타입 재생성 (4.4절 탭 4)
- [ ] 보류: 사용자 탭 사전 계정 등록(`POST /admin/users`) UI, 통계 화면의 `/admin/analytics/overview` 이전(api 별칭 제거 전 필요)
- [ ] 블로커(api 의존): 예약 상세 `emailLogs[]`에 `providerMessageId`가 빠져 있고, 이메일·텔레그램 `errorMessage`는 api가 기록 시 500자로 잘라 저장함(`outbox.ts`, `notifications/service.ts`) — 전체 응답이 필요하면 api 후속 작업
- [ ] 보류: 슬롯 탭 다지점 피벗 표·기본 슬롯 다지점 일괄 적용·임시 마감 시 기존 확정 예약 건수 경고(현재는 안내 문구만), 예약 드로어 발송 이력이 `VIEWER`에게 숨겨져 있음(스펙은 조회 허용)
- [x] 예약 통계 뷰 (4.6절)

## 6. 전환

- [ ] prod Pages 배포, `admin.` CNAME
- [ ] 직원 가입 승인·역할별 권한 브리핑 (setup-checklist 3절)
- [ ] 레거시 화면 매핑표 확인 (6절)
