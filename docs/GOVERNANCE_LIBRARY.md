# 운영규정·운영위원회 자료함

평가 카테고리의 `/operating-regulations.html`과 `/operating-committee.html`에서 지점·연도·검색어로 원본을 관리한다. 공통 서버 로그인 이후에만 페이지, 메타데이터, 문서 파일에 접근한다.

## 원본과 검토 내용

- 운영위원회는 회의록을 등록한다. 기존 회의자료·심의자료는 지점별 보관 목록에서 열람한다. 문서상 회의/개정일은 수정일과 구분하며, 연월까지만 확인된 자료도 등록할 수 있다.
- `recordKey`별 수정본은 새 revision으로 추가한다. 기존 파일을 덮어쓰거나 삭제하지 않는다. 같은 원본 재전송은 같은 버전을 반환한다.
- 문서 등록은 개최·의결·승인 확인을 뜻하지 않는다. 미확보 회의록을 만들거나 원본에 과거 안건을 삽입하지 않는다.
- 대조 결과는 별도 `reviews` 이력으로 저장한다. 원본의 내용과 담당자 확인이 필요한 사항을 구분하며 확인 기준일을 표시한다.
- 사업계획·평가 문서는 기존 별도 자료함에 등록한다. 지점별 이관·작성 내용과 원본 경로는 PC 작업 이력에 보관하고 Git에는 넣지 않는다.

## 저장과 API

- `GET /api/governance-library`: 원본 메타데이터와 지점별 최신 검토 내용.
- `POST /api/governance-library`: HWP/HWPX/DOCX/PDF 원본 등록. 파일 최대 64 MiB, base64 JSON, 동일 Origin 검사, 형식 검증, SHA-256, revision 충돌 검증.
- `GET|HEAD /api/governance-library/files/{id}`: 인증 후 attachment 내려받기. 무결성 확인 및 `no-store, private`.
- `POST /api/governance-library/reviews`: 지점별 검토 결과 새 버전 저장. `expectedRevision` 필요.
- 차입금 잔액·상환이력 원본은 차입금 현황의 지점별 자료 목록에서 등록·갱신한다. 전용 인증을 거친 `GET|POST /api/governance-library/borrowing`을 사용한다. 종전 운영위원회 자료 중 지정된 상환표 기록만 같은 파일 주소와 버전으로 이어진다. 기존 파일 주소에도 전용 인증을 적용한다.
- 저장: `GOVERNANCE_LIBRARY_DB_PATH`, 기본 `/data/governance-library.db`. 로컬은 `.local/governance-library.db`. 기존 영구 볼륨 안에 별도 SQLite로 저장한다.
- SQLite BLOB 원본은 직렬 등록을 권장한다. 대용량 원본과 검토 내용은 Git·공개 정적 파일에 넣지 않는다.
- `scripts/publish_governance_library.py`는 기존 Railway 관리자 연결로 발급한 단기 세션을 메모리에서만 사용한다. 로컬 manifest와 선택 reviews JSON을 지정하고 `--publish`로 등록·다운로드 해시 대조한다. 출력 결과 파일은 manifest 옆에 저장하므로 manifest는 Git 밖에 둔다.

## 검증

`python -m unittest test_governance_library.py test_business_plan_library.py test_ui_consistency.py test_facility_access.py test_facility_assets.py test_operating_report.py test_static_pages.py`

브라우저 검증은 320px/데스크톱, 지점·연도·검색, 빈 결과, 오류 시 입력 보존, 등록창 Esc·포커스 복귀, 합성 문서의 등록·이력 보관을 확인한다. 실제 업무 파일은 게시 후 다운로드 해시를 별도로 대조한다.
