package app.scene.event.report;

/**
 * The head counts 결과 보고서 opens with. {@code applied} is people with a live application, {@code
 * attended} is people checked in, on whichever day it was. Both add what 개인정보 삭제 kept (DEC-113), so
 * they still hold after the people are gone; {@code peopleCleared} tells that it ran.
 */
public record EventReport(long applied, long attended, boolean peopleCleared) {}
