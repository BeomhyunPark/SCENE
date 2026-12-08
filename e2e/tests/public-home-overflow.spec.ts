import { expect, test } from "@playwright/test";

/**
 * #779. 로그아웃 상태의 첫 화면(`/`)이 휴대폰에서 화면보다 넓게 그려져 옆으로 밀렸다. 배경 빛(`::before`)이
 * 화면 밖으로 나가는데 `.public-home`이 가로 넘침을 자르지 않았기 때문이다. 가로 넘침은 jsdom으로 잴 수 없어
 * 실제 브라우저에서 휴대폰 폭으로 연다. 서버 데이터가 필요 없는 화면이라 운영 빌드만 있으면 된다.
 */
for (const width of [320, 360, 390, 412]) {
  test(`첫 화면은 ${width}px 휴대폰에서 옆으로 밀리지 않는다`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      await context.close();
    }
  });
}
