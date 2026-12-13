/* 사이트 설정 — 이 파일만 고치면 됩니다
 * backend: 'local'    → 서버 없이 브라우저에 저장 (계정은 data/users.json)
 *          'firebase' → 무료 Firebase 서버 사용 (기기 상관없이 기록·성적 공유, 진짜 로그인)
 */
window.GQ_CONFIG = {
  backend: 'local',
  firebase: {
    apiKey: '',        // Firebase 콘솔 > 프로젝트 설정 > 웹 앱의 apiKey
    projectId: ''      // 예: enpeak-grammar
  },
  // 로그인 아이디 enpeak001 → 내부적으로 enpeak001@enpeak.example.com 으로 처리 (메일은 보내지 않음)
  loginDomain: 'enpeak.example.com',
  idleLogoutMinutes: 30,   // 이 시간 동안 아무 조작이 없으면 자동 로그아웃 (0이면 끔)
  emulator: null           // 개발용: { auth: 'http://127.0.0.1:9099', firestore: 'http://127.0.0.1:8080' }
};
