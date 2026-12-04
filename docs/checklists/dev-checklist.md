# Wangbijib RMS Console — 개발 진행 체크리스트

**프로젝트명:** wangbijib-rms-console  
**문서 유형:** 개발 진행 체크리스트  
**버전:** Draft 0.3  
**최근작성일:** 2026.12.05 08:42:00  
**상위 문서:** [전체 개발 체크리스트 (wangbijib-rms-api)](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/docs/checklists/dev-checklist.md)

> 단계 번호는 전체 체크리스트와 같다. 각 단계는 api의 해당 API가 준비된 뒤(`openapi.json` 갱신 후) 시작한다. 이 레포가 쓰지 않는 단계(1)는 생략한다.
>
> **현재 상태 (2026.12.04):** 이 레포는 아직 0단계 시작 전. API는 0단계 완료 — dev 서버 `https://dev-api.wangbijib-restaurant.com`(`/health`, `/openapi.json`)가 떠 있다. API 타입 생성은 `main`에 아직 `openapi.json`이 없으므로(첫 릴리스 전) `https://dev-api.wangbijib-restaurant.com/openapi.json` 또는 api 레포 `dev` 브랜치의 `openapi.json`(`https://raw.githubusercontent.com/DongWon-Sehr/wangbijib-rms-api/dev/openapi.json`)을 쓴다. 전체 진행·인수인계는 [api dev-checklist](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/dev/docs/checklists/dev-checklist.md) "현재 상태 및 인수인계" 절.
> 브랜치 규칙: `main`·`dev` 직접 push 금지. `dev`에서 작업 브랜치 → PR(base `dev`) → 머지(`dev` = Cloudflare Pages dev 배포, `main` = 운영).

---

## 0. 뼈대

- [x] Vite + React + TypeScript 프로젝트 생성, 폴더 구조 ([console-spec.md](../console-spec.md) 5.1·5.2절)
- [ ] `.env.example` 기준 로컬 `.env` 설정 (5.5절)
- [x] `openapi.json` 기반 API 타입 생성, CI 드리프트 검증 (5.4절)
- [x] 전역 레이아웃 `AppShell`, 라우팅 (3절)
- [x] TanStack Query 캐시 규칙·권한 가드 `useCan` 골격 (5.3절)
- [ ] Cloudflare Pages 프로젝트 생성·GitHub Actions 배포, `dev-admin.` CNAME (setup-checklist)

## 2. 관리자 로그인 · 예약 관리

- [x] Google · Kakao 가입·승인 대기·로그인 흐름 (2.1절)
- [x] 역할별 메뉴·액션 매트릭스 (2.2절)
- [x] 예약 목록 뷰 — 검색·필터·개인 읽음 상태 (4.1절)
- [x] 예약 상세·수정 드로어 — 관리자 생성·수정(영문 이름 규칙, 정원 초과 허용 + 사유), 상태 변경, 지점 이동 (4.2절)
- [x] 캘린더 뷰 월·주·일 (4.3절)
- [x] 에러 코드 → 안내 문구 매핑

## 3. 알림 · 실시간

- [ ] SSE 구독 `GET /admin/events` — 캐시 무효화·변경 행 하이라이트 (5.3절)
- [ ] 헤더 "예약 알림" 활동 피드
- [ ] 텔레그램 발송 상태 표시·수동 재발송

## 4. 9인 이상 보증금

- [ ] 보증금 상세 — 결제 이력(`INITIAL` / `INCREMENTAL`), 상태 배지(`VOID_PENDING` 포함) (4.2절)
- [ ] Void · 매입 · 환불 처리 `Dialog`, `409 CONFLICT` `details.reason` 안내
- [ ] `409 REAUTHORIZATION_REQUIRED` 안내

## 5. 운영 기능

- [ ] 시스템 설정 — 지점·운영시간·슬롯·공휴일·메일 템플릿·텔레그램 채널·사용자 관리 (4.4절)
- [ ] 활동 로그 뷰 (`ADMIN`) (4.5절)
- [ ] 예약 통계 뷰 (4.6절)

## 6. 전환

- [ ] prod Pages 배포, `admin.` CNAME
- [ ] 직원 가입 승인·역할별 권한 브리핑 (setup-checklist 3절)
- [ ] 레거시 화면 매핑표 확인 (6절)
