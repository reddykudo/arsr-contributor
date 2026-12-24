import { test, expect } from "@playwright/test";

const totals = {
  currency: "INR",
  transactionCount: 1,
  grossAppreciationInPaise: 20000,
  platformCommissionInPaise: 2000,
  netEarningsInPaise: 18000,
};
const order = {
  orderId: "550e8400-e29b-41d4-a716-446655440002",
  appreciation: { name: "Dosa", amountInPaise: 20000 },
  financials: totals,
  appreciator: {
    anonymous: true,
    message: "hidden message",
    name: "hidden name",
  },
  createdAt: "2026-12-23T12:00:00Z",
  completedAt: "2026-12-23T12:00:05Z",
  paymentStatus: "SUCCESSFUL",
};
async function mockApi(page, overrides = {}) {
  const responses = {
    session: { authenticated: true },
    csrf: { headerName: "X-CSRF-TOKEN", token: "fixture" },
    login: { authenticated: true },
    logout: null,
    "me/dashboard": { lifetime: totals, currentMonth: totals },
    "me/transactions": {
      transactions: [order],
      pagination: { hasMore: false, nextCursor: null },
    },
    ["me/transactions/" + order.orderId]: order,
    me: {
      fullName: "Example",
      username: "testuser",
      status: "ACTIVE",
      category: { name: "Technology" },
      socialLinks: [],
      biography: "Sample",
      email: "sample@example.org",
      primaryPhone: "+919876543210",
    },
    ...overrides,
  };
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split(
      "/api/v1/contributors/",
    )[1];
    if (request.method() !== "GET")
      expect(request.headers()["x-csrf-token"]).toBe("fixture");
    const handler = responses[path];
    const data = typeof handler === "function" ? handler(request) : handler;
    const status =
      typeof data === "number" ? data : data === undefined ? 404 : 200;
    await route.fulfill({
      status,
      json: { success: status === 200, data, message: "Request failed" },
    });
  });
}
test("login, earnings, anonymous history and logout", async ({ page }) => {
  await mockApi(page, { session: { authenticated: false } });
  await page.goto("/contributor/dashboard");
  await page.getByLabel("Email address").fill("sample@example.org");
  await page.getByLabel("Password").fill("example password");
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page.locator(".month-stats")).toContainText("₹20.00");
  await expect(page.locator(".month-stats")).toContainText("₹180.00");
  await page.getByText("View transactions", { exact: false }).click();
  await page.getByText("Anonymous").click();
  await expect(page.getByRole("heading", { name: "Dosa" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("hidden");
  await page.getByRole("button", { name: /Sign out/ }).click();
  await expect(page).toHaveURL(/login$/);
});
test("bank numbers must match, preserve leading zeros and clear after submission", async ({
  page,
}) => {
  let submitted;
  await mockApi(page, {
    "me/payment-accounts": (request) => {
      if (request.method() === "POST") {
        submitted = request.postDataJSON();
        return {};
      }
      return {
        paymentEligible: false,
        paymentAccounts: submitted
          ? [
              {
                paymentAccountId: "fixture",
                status: "INACTIVE",
                verificationStatus: "PENDING",
                accountNumberLastFour: "6789",
                ifscCode: "SBIN0001234",
                createdAt: order.createdAt,
              },
            ]
          : [],
      };
    },
  });
  await page.goto("/contributor/bank");
  await page.getByLabel("Account holder name").fill("Example");
  await page.getByLabel("Account number", { exact: true }).fill("000123456789");
  await page.getByLabel("Confirm account number").fill("000123456780");
  await page.getByLabel("IFSC code").fill("sbin0001234");
  await page.getByText("Submit for verification").click();
  await expect(page.getByRole("alert")).toContainText("match");
  expect(submitted).toBeUndefined();
  await page.getByLabel("Confirm account number").fill("000123456789");
  await page.getByText("Submit for verification").click();
  await expect(page.getByText("PENDING · INACTIVE")).toBeVisible();
  expect(submitted).toEqual({
    accountHolderName: "Example",
    accountNumber: "000123456789",
    confirmAccountNumber: "000123456789",
    ifscCode: "SBIN0001234",
  });
  await expect(page.getByLabel("Account number", { exact: true })).toHaveValue(
    "",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
for (const [status, path] of [
  [401, "login"],
  [403, "password"],
  [503, "dashboard"],
]) {
  test("dashboard handles " + status, async ({ page }) => {
    await mockApi(page, { "me/dashboard": status });
    await page.goto("/contributor/dashboard");
    if (status === 503) await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(path + "$"));
  });
}
test("profile public link and multipart update", async ({ page }) => {
  let body;
  await mockApi(page, {
    "me/profile": (request) => {
      body = request.postData();
      return 403;
    },
  });
  await page.goto("/contributor/profile");
  await expect(page.locator(".public-link a")).toHaveAttribute(
    "href",
    new URL("/testuser", page.url()).href,
  );
  await page.locator("textarea").fill("Edited");
  await page.getByText("Save changes").click();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(body).toContain('{"biography":"Edited"}');
  await expect(page).toHaveURL(/profile$/);
});
test("password rotation clears the session", async ({ page }) => {
  let updated;
  await mockApi(page, {
    "me/password": (request) => {
      updated = request.postDataJSON();
      return null;
    },
  });
  await page.goto("/contributor/password");
  await page.getByLabel("Current password").fill("old secret for fixture");
  await page
    .getByLabel("New password", { exact: true })
    .fill("new secret for fixture");
  await page.getByLabel("Confirm new password").fill("new secret for fixture");
  await page.getByText("Update password").click();
  await expect(page).toHaveURL(/login$/);
  expect(Object.keys(updated).sort()).toEqual([
    "currentPassword",
    "newPassword",
  ]);
  await expect(page.getByLabel("Password")).toHaveValue("");
});
test("history preserves loaded rows if a cursor request fails", async ({
  page,
}) => {
  await mockApi(page, {
    "me/transactions": (request) =>
      new URL(request.url()).searchParams.has("cursor")
        ? 503
        : {
            transactions: [order],
            pagination: { hasMore: true, nextCursor: "opaque" },
          },
  });
  await page.goto("/contributor/transactions");
  await page.getByText("Load more").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByText("Anonymous")).toBeVisible();
});
test("incomplete financial summaries never render as zero", async ({
  page,
}) => {
  await mockApi(page, {
    "me/dashboard": { lifetime: totals, currentMonth: {} },
  });
  await page.goto("/contributor/dashboard");
  await expect(page.getByRole("alert")).toContainText("unavailable");
  await expect(page.locator(".metric-card")).toHaveCount(0);
});
test("direct routes fit narrow screens", async ({ page }) => {
  await mockApi(page, {
    "me/payment-accounts": { paymentAccounts: [], paymentEligible: false },
  });
  await page.setViewportSize({ width: 320, height: 650 });
  for (const [route, selector] of [
    ["dashboard", ".month-stats"],
    ["transactions", "tbody"],
    ["profile", ".public-link"],
    ["bank", "form.bank"],
    ["password", ".password-panel"],
  ]) {
    await page.goto("/contributor/" + route);
    await expect(page.locator(selector)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      route,
    ).toBeLessThanOrEqual(320);
  }
});

test("home opens contributor login without fetching a public profile", async ({ page }) => {
  const paths = [];
  page.on("request", request => paths.push(new URL(request.url()).pathname));
  await mockApi(page, { session: { authenticated: false } });
  await page.goto("/");
  await page.getByRole("link", { name: "Contributor sign in" }).click();
  await expect(page.getByRole("button", { name: /Sign in/ })).toBeEnabled();
  expect(paths.some(path => path.includes("/public/contributors/"))).toBe(false);
});
