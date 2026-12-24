/**
 * 운영자 패스키와 자리 비움 잠금 (#1406). 개인정보의 안전성 확보조치 기준 제6조 ②(외부에서 접속하는 취급자의 안전한 인증수단)와 ④(일정 시간 업무가 없으면 접속
 * 차단). After Google, an operator confirms with a passkey on the device; 30 minutes without input
 * locks the session until the passkey is used again.
 */
package app.scene.identity.passkey;
