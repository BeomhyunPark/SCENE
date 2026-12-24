package app.scene.event.emergency;

/**
 * One 비상 연락 line (DEC-160): a name such as "담당자 김은혜 전도사" or "가까운 병원 포천의료원", and a phone, an address
 * or both. Shown as typed; the server does not look anything up.
 */
public record EmergencyContact(String name, String phone, String address) {}
