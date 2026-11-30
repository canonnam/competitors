# 사업계획서·사업평가서 자료함

## 관리 기준

- 평가 카테고리의 `사업계획서·사업평가서`에서 인천점과 안양점을 선택한다.
- 대상 연도와 사업계획서/사업평가서를 구분한다. 같은 연도의 두 문서를 나란히 확인하며, 미등록 자료와 지점은 등록 대기로 표시한다.
- 자료 등록 창에서 지점·연도·구분·제목·원본 파일·선택 메모를 입력한다. HWP/HWPX/DOCX/PDF 15MB 이하를 받는다.
- 같은 구분에 다른 파일을 등록하면 새 버전으로 보관한다. 원본과 이전 버전은 덮어쓰거나 삭제하지 않는다. 같은 파일을 다시 전송하면 기존 항목을 반환한다.
- 화면의 ‘등록됨’은 파일 보관 상태다. 평가 내용의 승인이나 미확인 수치의 확정을 의미하지 않는다.

## 저장과 등록

- 기존 Railway `/data/business-plan-library.db` SQLite에 파일과 메타데이터를 한 트랜잭션으로 저장한다. 로컬은 `.local/business-plan-library.db` 또는 `BUSINESS_PLAN_LIBRARY_DB_PATH`를 사용한다.
- 원본·사용자 메모·개인정보는 Git, 배포 이미지, Markdown 이력에 넣지 않는다. 문서 내용은 자동 요약하거나 별도 AI 서비스로 전송하지 않는다.
- `GET/HEAD /api/business-plan-library`는 목록, `/api/business-plan-library/files/<id>`는 원본 다운로드다. 사이트 공통 인증과 no-store 정책을 적용한다.
- 동일 출처 POST는 예상 버전과 실제 최신 버전을 대조한다. 충돌 시 409로 안내하고 원본을 보존한다. 내려받을 때 저장된 SHA-256을 확인한다.
- 자료 등록일로 평가 카테고리의 N 표시를 갱신한다.
- 사용자 승인 원본의 초기 등록에는 `scripts/publish_business_plan_library.py <비추적 manifest.json> --publish`를 사용한다. 기존 Railway 관리자 연결이 3분짜리 사이트 세션을 발급하고 메모리에만 보관한다. 서버 비밀 변수나 인증 설정은 변경하지 않는다. 원본은 기존 HTTPS 사이트에만 전송하며 리다이렉트는 거부한다.
- manifest는 `path, branch, year, kind, title, note`를 가진 객체 배열이며 `.local/`에 둔다. `--publish` 없이 파일 형식만 사전 검증할 수 있다.

## 2026-11-30 초기 등록 범위

- 인천점: 2025년 사업계획서 원본, 2025년 연간사업평가서 수정본, 2026년 사업계획서 수정본.
- 2026년 수정본의 분기별 살충·살서·살균과 고충 접수 후 7일 이내 처리 관련 문구를 유지한다. 문서에서 빨간색으로 표시한 확인 필요 항목도 그대로 유지한다.
- 안양점은 자료 미수신 상태다. 인천점 문서를 복제하지 않는다.

## 검증

`python -X utf8 -m unittest test_business_plan_library.py test_ui_consistency.py test_static_pages.py test_facility_access.py`

`node --test test_business_plan_library.cjs test_navigation.cjs`

등록 후 원격 목록을 다시 읽고 각 다운로드의 크기·SHA-256을 로컬 원본과 대조한다. 데스크톱·320px에서 지점과 연도 전환, 미등록 상태, 등록 창, 이전 버전을 확인한다.
