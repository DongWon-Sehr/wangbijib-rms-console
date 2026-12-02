# Wangbijib RMS Console

**버전:** Draft 0.3  
**최근작성일:** 2026.12.02 16:26:30  
**전체 프로젝트 개요:** [wangbijib-rms-api/README.md](https://github.com/DongWon-Sehr/wangbijib-rms-api/blob/main/README.md)

왕비집 본사 관리자 및 매장 직원을 위한 통합 예약 관리 대시보드입니다. 기존 Google Apps Script 어드민(`wangbijib-rms-admin`)을 계승·확장하며, Cloudflare Pages(`https://admin.wangbijib-restaurant.com`)에 배포됩니다.

## 주요 기능

- **예약 통합 관리:** 지점·날짜·상태·보증금·이슈(중복/이메일 오류) 필터, 인라인 상태 변경, 3종 메모 관리
- **단체 보증금 제어:** PayPal 가승인 만료일(29일) 모니터링, 정상 방문 시 홀드 해제(`Void`, 수수료 0원) 및 노쇼 시 매입(`Capture`)
- **캘린더 & 슬롯 관리:** 일/주/월 예약·잔여 슬롯 캘린더, 시간대 마스터·지점 기본·일자별 오버라이드 및 공휴일·지점 정책 설정
- **운영 자동화 도구:** 자동/수동 중복 예약 그룹 관리, 이메일 바운스 확인·오타 교정 재발송, 템플릿 메일, **매장 텔레그램 채널 자동 알림** (신규·변경·취소·보증금 상태 변경 즉시 발송 및 수동 재발송)
- **예약 통계 및 감사 로그:** 기간·지점별 예약율·노쇼율·전화번호 국가코드 기준 국가별 분포(`/analytics`) 및 변경 전·후 Diff 감사 로그(`/activity-logs`)
- **권한 관리(RBAC):** Google · Kakao 간편가입 신청 및 본사 관리자 승인, `ADMIN` / `MANAGER` / `VIEWER` 역할 및 지점별 접근 권한 분리

## 기술 스택

- **Frontend:** React + TypeScript + Vite + Tailwind CSS + TanStack Query + TipTap
- **Hosting:** Cloudflare Pages (`admin.wangbijib-restaurant.com`)
- **API 연동:** `wangbijib-rms-api` (`https://api.wangbijib-restaurant.com/api/v1`, OpenAPI 3.1 기반 타입 생성)

## 관련 문서

- [관리자 대시보드 설계서 (console-spec.md)](docs/console-spec.md)
- [전체 프로젝트 개요 (wangbijib-rms-api)](https://github.com/DongWon-Sehr/wangbijib-rms-api)
- [고객용 예약 서비스 (wangbijib-rms-booking)](https://github.com/DongWon-Sehr/wangbijib-rms-booking)
