# Wangbijib RMS Console — 개발 진행 체크리스트

**프로젝트명:** wangbijib-rms-console  
**문서 유형:** 개발 진행 체크리스트  
**버전:** Draft 0.5  
**최근작성일:** 2026.12.05 15:26:30  
**상위 문서:** [전체 개발 체크리스트 (wangbijib-rms-api)](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/docs/checklists/dev-checklist.md)

> 단계 번호는 전체 체크리스트와 같다. 각 단계는 api의 해당 API가 준비된 뒤(`openapi.json` 갱신 후) 시작한다. 이 레포가 쓰지 않는 단계(1)는 생략한다.
>
> **현재 상태 (2026.12.05 15:26):** 0·2·3·5단계 구현 완료, 4단계는 api PayPal 매입 구현에 의존하는 항목(50%/100% 환불 검증, `depositAction` 위약금 선택 UI)과 `409 REAUTHORIZATION_REQUIRED` 안내가 남음. 구현분은 `dev` 자동 배포 완료(`wangbijib-rms-console-dev.pages.dev`, PR #10까지 머지). 단, DNS가 `dev-console.`로 연결되어 있어 `dev-admin.` CNAME 전환 후 실서버 OAuth 로그인 검증 필요. 남은 작업: 6단계 운영(`prod`) 배포·직원 브리핑 및 영업시간/슬롯 상세 편집 UI 보완(선택, 현재 생성된 타입만 있고 UI 없음). 참고: 관리자 생성·수정·취소·이관 시 고객 이메일·텔레그램 알림이 발송되지 않는 것은 api 측 공백으로, 콘솔 작업이 아닌 api 의존 사항이다. 전체 진행·인수인계는 [api dev-checklist](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/dev/docs/checklists/dev-checklist.md) "현재 상태 및 인수인계" 절.
> 브랜치 규칙: `main`·`dev` 직접 push 금지. `dev`에서 작업 브랜치 → PR(base `dev`) → 머지(`dev` = Cloudflare Pages dev 배포, `main` = 운영).

---

## 0. 뼈대

- [x] Vite + React + TypeScript 프로젝트 생성, 폴더 구조 ([console-spec.md](../console-spec.md) 5.1·5.2절)
- [ ] `.env.example` 기준 로컬 `.env` 설정 (5.5절)
- [x] `openapi.json` 기반 API 타입 생성, CI 드리프트 검증 (5.4절)
- [x] 전역 레이아웃 `AppShell`, 라우팅 (3절)
- [x] TanStack Query 캐시 규칙·권한 가드 `useCan` 골격 (5.3절)
- [x] Cloudflare Pages 프로젝트 생성·GitHub Actions 배포 (`dev-admin.` CNAME 전환 대기)

## 2. 관리자 로그인 · 예약 관리

- [x] Google · Kakao 가입·승인 대기·로그인 흐름 (2.1절)
- [x] 역할별 메뉴·액션 매트릭스 (2.2절)
- [x] 예약 목록 뷰 — 검색·필터·개인 읽음 상태 (4.1절)
- [x] 예약 상세·수정 드로어 — 관리자 생성·수정(영문 이름 규칙, 정원 초과 허용 + 사유), 상태 변경, 지점 이동 (4.2절)
- [x] 캘린더 뷰 월·주·일 (4.3절)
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

- [x] 시스템 설정 — 지점·공휴일·메일 템플릿·텔레그램 채널·사용자 관리 (4.4절, 영업시간·슬롯 상세 UI는 추후 보완)
- [x] 활동 로그 뷰 (`ADMIN`) (4.5절)
- [x] 예약 통계 뷰 (4.6절)

## 6. 전환

- [ ] prod Pages 배포, `admin.` CNAME
- [ ] 직원 가입 승인·역할별 권한 브리핑 (setup-checklist 3절)
- [ ] 레거시 화면 매핑표 확인 (6절)
