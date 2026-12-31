# 더비다 지식창고 작업 안내

작업을 시작할 때 저장소의 [AGENTS.md](AGENTS.md)와 [최근 변경 기록](docs/CHANGELOG.md)을 먼저 읽는다. 현재 브랜치와 작업 트리에서 다른 에이전트가 변경한 파일을 확인하고 보존한다.

## 화면을 추가하거나 변경할 때

대시보드·전체 기능·상세를 수정할 때 [내부 업무 화면과 지점 선택](docs/UI_UX_GUIDELINES.md#내부-업무-화면과-지점-선택-2026-12-31)을 먼저 확인한다. 시설 3D 지도를 맨 위에 유지하고 지점 선택은 해당 기능 안에서만 처리한다.

상세 화면과 팝업 작업 전 [유형별 배치와 검증 기준](docs/UI_UX_GUIDELINES.md#상세-화면과-팝업)을 확인한다. 기존 데이터에 없는 판정이나 처리 이력을 시안에서 가져오지 않는다.

1. [공통 UI·UX 규칙](docs/UI_UX_GUIDELINES.md)을 먼저 읽는다. Codex와 Grok은 이 한 문서를 함께 사용한다. 별도의 디자인 규칙을 복사해 관리하지 않는다.
2. 공통 스타일은 [ui-foundation.css](assets/ui-foundation.css), 메뉴와 상태는 [navigation.js](assets/navigation.js), 설명은 [ui-help.js](assets/ui-help.js)를 따른다. 기존 화면의 지점·기간, 경고, 조회 실패, 권한과 인쇄 결과를 보존한다.
3. 가상 자료로 작업한다. 저장소 루트에서 아래 검사를 실행하고 바꾼 기능의 테스트도 실행한다. 의존성 설치와 새 기능의 N 배지 등록은 AGENTS.md를 따른다.

```sh
python -m unittest test_ui_consistency.py
node --test test_navigation.cjs test_news_badge.cjs test_ui_help.cjs scripts/badge-qa/verify.cjs
```

4. 데스크톱과 모바일에서 지점 전환과 오류 상태를 확인하고 변경 이유, 검증 결과, 미검증 범위와 배포 여부를 [변경 기록](docs/CHANGELOG.md)에 적는다. 디자인 기준이 바뀌면 공통 문서와 구현을 함께 갱신한다.
5. 운영 DB 변경, 배포, 외부 발송, 삭제는 요청자의 사전 확인을 받는다.
