import {test, expect} from "@playwright/test";

const id = "550e8400-e29b-41d4-a716-446655440000";
const item = {id, name:"Coffee", icon:"C", priceInPaise:10000};
const pricing = {priceInPaise:10000, estimatedGatewayFeeInPaise:205, estimatedGatewayTaxInPaise:37,
  totalPayableInPaise:10242, currency:"INR"};
const profile = {username:"dummyuser", fullName:"Test Contributor", biography:"Writer", category:{name:"Books"},
  profilePictureUrl:"", socialLinks:[{platform:"WEBSITE",url:"https://example.org"}]};
const ready = {orderId:id, status:"PAYMENT_PENDING", paymentStatus:"CHECKOUT_READY", pricing,
  expiresAt:new Date(Date.now()+600000).toISOString(),
  checkout:{keyId:"rzp_test_example", providerOrderId:"order_example", amountInPaise:10242, currency:"INR"}};
const receipt = {referenceId:"ref-example", appreciationName:"Coffee", appreciationAmountInPaise:10000,
  ...pricing, totalPaidInPaise:10242, paidAt:new Date().toISOString()};

async function mock(page) {
  const state = {order:ready, creates:[], retries:[], reads:0};
  await page.route("https://checkout.razorpay.com/**", route => route.fulfill({
    contentType:"application/javascript",
    body:`window.Razorpay = class {
      constructor(options) { window.options = options }
      on(event, callback) { window.failed = callback }
      open() { window.opened = true }
    }`
  }));
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice(8);
    const send = data => route.fulfill({json:{success:true, data}});
    if (path === "public/contributors/dummyuser") return send(profile);
    if (path === "appreciation-items") return send({items:[item],currency:"INR"});
    if (path === "orders/price-preview") {
      expect(request.postDataJSON()).toEqual({appreciationItemId:id});
      return send({...item,...pricing, appreciationItemId:id});
    }
    if (path === "orders") {
      state.creates.push(request);
      if (state.ambiguous && state.creates.length === 1) return route.abort();
      return send({orderId:id});
    }
    if (path === "orders/"+id) {
      state.reads++;
      return send(state.order);
    }
    if (path === "orders/"+id+"/retry") {
      state.retries.push(request.headers()["idempotency-key"]);
      state.order = ready;
      return send(ready);
    }
    if (path === "payments/verify") {
      state.verification = request.postDataJSON();
      state.order = {...ready,paymentStatus:"PROCESSING"};
      return send({});
    }
    throw Error("Unexpected route " + path);
  });
  return state;
}

test("invalid and reserved routes never request a profile", async ({page}) => {
  const calls = [];
  await page.route("**/api/**", route => { calls.push(route.request().url()); return route.abort(); });
  for (const path of ["/BAD","/orders","/assets","/orders/bad","/contributor/admin","/contributor/bank/edit"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toHaveText("Contributor not found");
  }
  expect(calls).toEqual([]);
});

test("missing and inactive profiles follow the same backend 404", async ({page}) => {
  await mock(page);
  await page.route("**/public/contributors/*", route => route.fulfill({status:404}));
  for (const name of ["missinguser","inactiveuser"]) {
    await page.goto("/"+name);
    await expect(page.locator("h1")).toHaveText("Contributor not found");
  }
});

test("profile loading, outage and recovery through legacy link", async ({page}) => {
  await mock(page);
  const pending = page.waitForRequest("**/public/contributors/*");
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route("**/public/contributors/*", async route => {
    await wait;
    await route.fulfill({status:503});
  }, {times:1});
  await page.goto("/c/dummyuser");
  await pending;
  await expect(page.getByText("Loading profile…")).toBeVisible();
  release();
  await page.getByText("Try again").click();
  await expect(page.locator("h1")).toHaveText(profile.fullName);
  await expect(page.locator(".public-links a")).toHaveAttribute("href","https://example.org/");
});

for (const [status, code] of [[404, "CONTRIBUTOR_NOT_FOUND"], [409, "CONTRIBUTOR_NOT_AVAILABLE"]]) {
  test(code + " clears the pending request and stops checkout", async ({page}) => {
    await mock(page);
    let attempts = 0;
    await page.route("**/api/v1/orders", route => {
      attempts++;
      return route.fulfill({status, json:{success:false, code, data:null, message:"Unavailable"}});
    });
    await page.goto("/dummyuser/appreciate");
    await page.locator(".public-tile").click();
    const proceed = page.getByText("Proceed to test checkout");
    await proceed.click();
    await expect(page.getByText("This contributor is currently unable to receive appreciation. Please try again later.")).toBeVisible();
    await expect(proceed).toBeDisabled();
    await expect(page.getByText(/same request/)).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem("pending-order-dummyuser"))).toBeNull();
    expect(await page.evaluate(() => window.opened)).toBeFalsy();
    expect(attempts).toBe(1);
  });
}

test("mobile profile, pricing, consent, ambiguous creation and duplicate protection", async ({page}) => {
  const state = await mock(page);
  state.ambiguous = true;
  await page.goto("/dummyuser");
  await expect(page.locator("h1")).toHaveText(profile.fullName);
  await expect(page.locator("header a")).toHaveAttribute("href","https://www.arsr.shop");
  await page.goto("/dummyuser/appreciate");
  await page.reload();
  const proceed = page.getByText("Proceed to test checkout");
  await expect(proceed).toBeDisabled();
  await page.locator(".public-tile").click();
  await expect(page.getByText("₹102.42")).toBeVisible();
  await page.getByLabel(/WhatsApp/).check();
  await expect(proceed).toBeDisabled();
  await page.getByPlaceholder("Your name").fill("Reader");
  await page.locator("input[type=tel]").fill("+919876543210");
  await page.locator("textarea").fill("Thanks");
  await page.getByLabel(/Share my/).check();
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await proceed.click();
  await expect(page.getByText(/same request/)).toBeVisible();
  await proceed.evaluate(button => {button.click();button.click();});
  await expect(page).toHaveURL("/orders/"+id);
  expect(state.creates).toHaveLength(2);
  const [first, second] = state.creates;
  expect(first.headers()["idempotency-key"]).toBeTruthy();
  expect(second.headers()["idempotency-key"]).toBe(first.headers()["idempotency-key"]);
  expect(second.postDataJSON()).toEqual({username:"dummyuser",appreciationItemId:id,confirmedPricing:pricing,
    appreciator:{name:"Reader",phone:"+919876543210",message:"Thanks"},
    consent:{sharingConsent:true,whatsappConsent:true}});
});

test("dismiss, reopen, verify, poll and recover successful receipt", async ({page}) => {
  const state = await mock(page);
  await page.goto("/orders/"+id);
  const pay = page.getByText("Continue to test payment");
  await pay.click();
  await page.waitForFunction(() => window.opened);
  expect(await page.evaluate(() => window.options.amount)).toBe(10242);
  await page.evaluate(() => { window.opened = false; window.options.modal.ondismiss(); });
  await pay.click();
  await page.waitForFunction(() => window.opened);
  await page.evaluate(() => window.options.handler({razorpay_order_id:"order_example",razorpay_payment_id:"pay_example",razorpay_signature:"fixture"}));
  await expect(page.getByText("Checking payment status…")).toBeVisible();
  expect(state.verification).toEqual({orderId:id,providerOrderId:"order_example",providerPaymentId:"pay_example",providerSignature:"fixture"});
  state.order = {...ready,status:"SUCCESSFUL",paymentStatus:"SUCCESSFUL",receipt};
  await expect(page.locator("h1")).toHaveText("Thank you!",{timeout:8000});
  await page.reload();
  await expect(page.getByText("Reference ref-example")).toBeVisible();
});

test("failure requires backend retry permission, expiry stops checkout", async ({page}) => {
  const state = await mock(page);
  await page.goto("/orders/"+id);
  await page.getByText("Continue to test payment").click();
  await page.waitForFunction(() => window.opened);
  state.order = {...ready,status:"CREATED",paymentStatus:"FAILED",retryAllowed:false};
  await page.evaluate(() => window.failed());
  await expect(page.getByText("Payment failed.",{exact:true})).toBeVisible();
  await expect(page.getByText("Retry test payment")).toHaveCount(0);
  state.order = {...state.order,retryAllowed:true};
  await page.reload();
  await page.getByText("Retry test payment").click();
  await page.waitForFunction(() => window.opened);
  expect(state.retries).toHaveLength(1);
  expect(state.retries[0]).toBeTruthy();
  state.order = {...ready,status:"EXPIRED",paymentDeadlineReached:true};
  await page.reload();
  await expect(page.getByText("Order expired.")).toBeVisible();
  await expect(page.locator(".public-next")).toHaveCount(0);
});

test("the contributor username remains public beside dashboard routes", async ({page}) => {
  await mock(page);
  await page.route("**/api/v1/public/contributors/contributor", route =>
    route.fulfill({json:{success:true,data:{...profile,username:"contributor"}}}));
  for (const path of ["/contributor", "/contributor/appreciate"]) {
    await page.goto(path);
    await expect(page.getByText("Test Contributor", {exact:true})).toBeVisible();
  }
});
