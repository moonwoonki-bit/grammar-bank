# 작업 규칙 (Claude용)

- 운영자는 비개발자다. 수정은 직접 하고 결과만 쉬운 한국어로 보고한다. 버그 수정·기능 추가는 테스트(`node --test`, `node tools/qlint.js`)가 통과하면 묻지 않고 main에 바로 올린다.
- 운영자에게 "원본 JSON" 같은 개발 용어나 파일을 요구하지 않는다. 필요한 자료는 직접 가져온다.
- 비밀번호·관리 계정은 채팅으로 받지 않는다. 서버 작업은 저장소 비밀값(ENPEAK_ID·ENPEAK_PW·MEMBER_PRIVATE_KEY)을 쓰는 Actions로 한다.
- 지문·문항 원문(수특·모고)은 저작권 때문에 저장소·공개 Actions 기록에 남기지 않는다. 번호·출처 이름·오류 종류만.
- "독해 점검 돌려" → `gh workflow run reading-audit.yml` 실행 후 결과(Actions 요약)를 읽고, 고칠 수 있는 건 고쳐서 보고.
