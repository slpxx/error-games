# Blooder PC Apple 로그인 릴레이

상태: Apple 반환 URL 등록 및 Vercel Production Secret 환경변수 설정 완료. Unity 연결/실계정 검증은 아직 하지 않음. 배포 상태는 Vercel에서 확인한다.

## 배포 설정

프로젝트: error-games, 공식 도메인: errorcoltd.com.
기존 홈페이지 및 Android용 redirect.thebackend.io는 유지한다.
Apple Services ID com.error.blooder.applelogin의 Primary App ID는 기존 Blooder여야 한다.
추가할 도메인은 errorcoltd.com, 반환 URL은 https://errorcoltd.com/api/auth/apple/desktop/callback 이다.

서버 환경변수 (NEXT_PUBLIC_ 접두사 금지, Git에 저장 금지):
- APPLE_TEAM_ID: 기존 Apple 팀 ID
- APPLE_KEY_ID: Blooder 기본 앱에 연결된 Sign in with Apple P8 키의 Key ID
- APPLE_PRIVATE_KEY: 해당 P8 PEM 원문 (줄바꿈 또는 literal \\n)
- APPLE_DESKTOP_RELAY_KEY: 암호학적 난수 32바이트의 64자리 hex, 배포마다 변경하지 말 것

키는 생성/저장 승인 후 Vercel Production 환경변수에 설정한다. Apple 키를 재발급하거나 기존 뒤끝 키를 폐기하지 않는다.

## Unity 클라이언트 계약

1. 127.0.0.1의 임의 비특권 포트에 HTTP listener를 먼저 연다. localhost외 인터페이스에 바인딩하지 않는다.
2. verifier와 client state를 각각 32바이트 암호학적 난수의 base64url로 생성한다.
3. challenge = base64url(SHA256(verifier)). 시스템 브라우저에 /api/auth/apple/desktop/start?port=PORT&challenge=CHALLENGE&state=STATE 를 연다.
4. GET /blooder/apple/callback의 state를 진행 중인 로그인과 상수 시간 비교한다. 다른 경로/state는 거절한다. error는 취소/실패 처리한다.
5. ticket과 verifier를 HTTPS POST /api/auth/apple/desktop/exchange에 JSON으로 제출한다. 반환된 idToken을 기존 BACKND Apple AuthorizeFederation 경로에 전달한다.
6. owner/environment/generation이 바뀌었거나 로그인 취소/씬 종료 시 응답을 버리고 listener를 닫는다. 최대 5분 후 종료한다. 포커스 복귀만으로 실패 처리하지 않는다.
7. Apple code는 일회용이다. 교환 응답 유실 시 자동 재교환하지 않고 사용자가 다시 로그인한다.

URL에는 ID/access token을 싣지 않는다. 콜백에는 1분 만료 암호화 ticket만 포함하며 verifier 없이는 교환할 수 없다.
서버는 ID token의 Apple 서명/issuer/audience/만료/nonce를 검증하고 refresh/access token은 반환하지 않는다.
서버 로그에 요청 본문, code, ticket, verifier, 토큰, 개인 정보를 출력하지 않는다.

## 검증

node --experimental-strip-types --test tests/apple-desktop.test.mjs
npx tsc --noEmit
npm run build

운영 배포 전 기본 방화벽/요청 제한을 검토하고, 임의 redirect/변조/만료/취소 및 PC->모바일 같은 Apple 계정의 BACKND UID 일치를 검증한다.
