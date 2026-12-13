import assert from "node:assert/strict";
import test from "node:test";
import { ZodError } from "zod";
import { destination } from "../helpers/checkout-shipping.js";
import { deliverySettings, deliveryEnvironment as env, deliveryRateIdentity } from "../helpers/bosta-delivery.js";
const order = { id: 7, orderCode: "ABCD-007", fullName: "Buyer Name", phone: "01012345678", email: "buyer@example.com",
  addressLine: "Street 1", buildingApartment: "Building 2 apartment 3", notes: "Leave at reception", paymentMethod: "cod",
  totalAmount: "132.29", shippingAmountCents: 9729, shippingSize: "small", shippingQuoteId: "quote_fixture",
  shippingSnapshot: JSON.stringify({ quoteId: "quote_fixture", shippingAmountCents: 9729, size: "small", rateIdentity: deliveryRateIdentity(13229),
    quotedAt: "2026-09-26T00:00:00.000Z", productsTotalCents: 3500, amountCents: 13229, codAmountCents: 13229,
    paymentMethod: "cod", address: destination }) };
const items = [{ qty: 1, snapshotNameEn: "Serum", snapshotSizeLabel: "100ml", snapshotComponents: null,
  buyingPrice: "secret-buying-cost", lineTotal: "35.00" }];

async function adapter(environment = env, fetchImpl: typeof fetch = async () => { throw new Error("Unexpected network call"); }) {
  const module = await import("../../src/modules/shipping/bosta/bosta-delivery.service.js").catch(() => null);
  assert.ok(module?.bostaDeliveryProviderFromEnvironment, "Bosta delivery adapter is required");
  return module.bostaDeliveryProviderFromEnvironment(environment, fetchImpl);
}

test("delivery payload uses locked shipping-inclusive COD and English contents, preserving complete address and notes", async () => {
  const provider = await adapter();
  assert.ok(provider);
  const request = provider.buildRequest(order as any, items as any, "bosta_create_7");
  assert.equal(request.payload.cod, 132.29);
  assert.equal(request.payload.type, 10);
  assert.equal(request.payload.allowToOpenPackage, false);
  assert.equal(request.payload.dropOffAddress.districtId, destination.districtId);
  assert.equal(request.payload.dropOffAddress.firstLine, "Street 1, Building 2 apartment 3");
  assert.equal(request.payload.notes, "Leave at reception");
  assert.equal(request.payload.specs.size, "SMALL");
  assert.equal(request.payload.specs.packageType, "Parcel");
  assert.deepEqual(request.payload.specs.packageDetails, { itemsCount: 1, description: "Serum (100ml) x1" });
  assert.equal(request.payload.businessReference, "bosta_create_7");
  assert.equal(request.payload.receiver.phone, "+201012345678");
  assert.equal(JSON.stringify(request).includes("secret-buying-cost"), false);
  assert.equal(Object.hasOwn(request.payload, "goodsInfo"), false);
  assert.equal(Object.hasOwn(request.payload, "pickupAddress"), false);
  assert.equal(Object.hasOwn(request.payload, "webhookCustomHeaders"), false);
});

test("sending stays off by default and unverified account/default/insurance/lookup settings block provider calls", async () => {
  assert.equal(await adapter({ ...env, BOSTA_SHIPMENT_SENDING_ENABLED: "false" }), null);
  assert.equal(await adapter({ ...env, BOSTA_ENABLED: "false" }), null);
  const invalidSettings: Array<[Record<string, unknown>, string]> = [
    [{ accountVerified: false }, "accountVerified"],
    [{ pickupDefaultsVerified: false }, "pickupDefaultsVerified"],
    [{ noInsuranceVerified: false }, "noInsuranceVerified"],
    [{ lookupContract: { ...deliverySettings.lookupContract, verified: false } }, "lookupContract.verified"],
    [{ codUnit: "minor" }, "codUnit"]
  ];
  for (const [change, expectedPath] of invalidSettings) {
    await assert.rejects(adapter({ ...env, BOSTA_DELIVERY_SETTINGS_JSON: JSON.stringify({ ...deliverySettings, ...change }) }),
      (error: unknown) => error instanceof ZodError && error.issues.some(issue => issue.path.join(".") === expectedPath),
      `${expectedPath} must be the setting that blocks the provider`);
  }
});

test("create stores initial tracking/state/response and a malformed success remains uncertain", async () => {
  let body: any;
  const provider = await adapter(env, async (input, init) => {
    assert.equal(String(input), `${env.BOSTA_BASE_URL}/deliveries?apiVersion=1`);
    body = JSON.parse(String(init?.body));
    return Response.json({ success: true, data: { trackingNumber: "5108002", state: { code: 10, value: "Pickup requested" },
      echoed: "fixture-secret-key" } });
  });
  const request = provider!.buildRequest(order as any, items as any, "bosta_create_7");
  const created = await provider!.create(request);
  assert.equal(body.cod, 132.29);
  assert.equal(created.trackingNumber, "5108002");
  assert.equal(created.rawProviderCode, 10);
  assert.equal(created.rawProviderState, "Pickup requested");
  assert.equal(JSON.stringify(created.rawResponse).includes("fixture-secret-key"), false);
  const malformed = await adapter(env, async () => Response.json({ success: true, data: {} }));
  await assert.rejects(malformed!.create(request), (error: any) => error.kind === "ambiguous");
});

test("a numeric tracking number normalizes to the same identifier the business read produces", async () => {
  // Bosta documents trackingNumber as a string but returns a number in some responses; before this, `parseResult` demanded a string, so a create that genuinely succeeded came back "uncertain" and the shipment was later recovered under a different identity.
  const provider = await adapter(env, async () => Response.json({ success: true,
    data: { trackingNumber: 5108002, state: { code: 10, value: "Pickup requested" } } }));
  const request = provider!.buildRequest(order as any, items as any, "bosta_create_7");
  assert.equal((await provider!.create(request)).trackingNumber, "5108002");
});

test("a tracking number the normalizer rejects stays an uncertain outcome, never a proven failure", async () => {
  const request = (await adapter())!.buildRequest(order as any, items as any, "bosta_create_7");
  for (const trackingNumber of ["", "   ", 0, -1, 1.5, "x".repeat(65)]) {
    const provider = await adapter(env, async () => Response.json({ success: true,
      data: { trackingNumber, state: { code: 10, value: "Pickup requested" } } }));
    await assert.rejects(provider!.create(request), (error: any) => error.kind === "ambiguous",
      `tracking ${JSON.stringify(trackingNumber)} must not be treated as a definite outcome`);
  }
});

test("uncertain creates correlate a unique search result to its complete delivery, never trusting reference uniqueness alone", async () => {
  let matches = 1;
  let cod = 132.29;
  const provider = await adapter(env, async (input, init) => {
    if (String(input).endsWith("/deliveries/search")) {
      assert.equal(JSON.parse(String(init?.body)).businessReference, "bosta_create_7");
      return Response.json({ success: true, data: { total: matches,
        deliveries: Array.from({ length: matches }, () => ({ businessReference: "bosta_create_7", trackingNumber: "5108002" })) } });
    }
    return Response.json({ success: true, data: { type: 10, businessReference: "bosta_create_7", trackingNumber: "5108002",
      cod, specs: { size: "SMALL" }, receiver: { phone: "+201012345678" },
      dropOffAddress: { districtId: destination.districtId, firstLine: "Street 1, Building 2 apartment 3" },
      state: { code: 10, value: "Pickup requested" } } });
  });
  const request = provider!.buildRequest(order as any, items as any, "bosta_create_7");
  assert.equal((await provider!.reconcile(request))?.trackingNumber, "5108002");
  cod = 35;
  await assert.rejects(provider!.reconcile(request), /correlation/i);
  matches = 2;
  await assert.rejects(provider!.reconcile(request), /unique/i);
  matches = 0;
  assert.equal(await provider!.reconcile(request), null);
});

test("creation recovery correlates the documented object delivery type, not only the bare numeric form", async () => {
  for (const type of [{ code: 10, value: "Send" }, 10]) {
    const provider = await adapter(env, async (input) => {
      if (String(input).endsWith("/deliveries/search")) {
        return Response.json({ success: true, data: { total: 1,
          deliveries: [{ businessReference: "bosta_create_7", trackingNumber: "5108002" }] } });
      }
      return Response.json({ success: true, data: { type, businessReference: "bosta_create_7", trackingNumber: "5108002",
        cod: 132.29, specs: { size: "SMALL" }, receiver: { phone: "+201012345678" },
        dropOffAddress: { districtId: destination.districtId, firstLine: "Street 1, Building 2 apartment 3" },
        state: { code: 10, value: "Pickup requested" } } });
    });
    const request = provider!.buildRequest(order as any, items as any, "bosta_create_7");
    assert.equal((await provider!.reconcile(request))?.trackingNumber, "5108002",
      "both documented type forms must correlate");
  }
});

test("creation recovery rejects a delivery whose type is a different code, even when everything else matches", async () => {
  const provider = await adapter(env, async (input) => {
    if (String(input).endsWith("/deliveries/search")) {
      return Response.json({ success: true, data: { total: 1,
        deliveries: [{ businessReference: "bosta_create_7", trackingNumber: "5108002" }] } });
    }
    return Response.json({ success: true, data: { type: { code: 30, value: "Exchange" },
      businessReference: "bosta_create_7", trackingNumber: "5108002",
      cod: 132.29, specs: { size: "SMALL" }, receiver: { phone: "+201012345678" },
      dropOffAddress: { districtId: destination.districtId, firstLine: "Street 1, Building 2 apartment 3" },
      state: { code: 10, value: "Pickup requested" } } });
  });
  await assert.rejects(provider!.reconcile(provider!.buildRequest(order as any, items as any, "bosta_create_7")),
    /correlation|type/i);
});

test("creation recovery resolves a documented district-name address through authoritative zoning proof", async () => {
  const districts = { success: true, data: [{ cityId: destination.cityId, cityName: "Cairo", cityOtherName: "القاهرة",
    districts: [{ districtId: destination.districtId, zoneId: destination.zoneId, zoneName: "Nasr City",
      districtName: "District 1", dropOffAvailability: true }] }] };
  // The provider returns a NAME and no district id; unique zoning proof must resolve it.
  const provider = await adapter(env, async (input) => {
    if (String(input).includes("/cities/getAllDistricts")) return Response.json(districts);
    if (String(input).endsWith("/deliveries/search")) {
      return Response.json({ success: true, data: { total: 1,
        deliveries: [{ businessReference: "bosta_create_7", trackingNumber: "5108002" }] } });
    }
    return Response.json({ success: true, data: { type: { code: 10, value: "Send" },
      businessReference: "bosta_create_7", trackingNumber: "5108002",
      cod: 132.29, specs: { size: "SMALL" }, receiver: { phone: "+201012345678" },
      dropOffAddress: { city: "Cairo", cityId: destination.cityId, districtName: "District 1",
        firstLine: "Street 1, Building 2 apartment 3" }, state: { code: 10, value: "Pickup requested" } } });
  });
  const request = provider!.buildRequest(order as any, items as any, "bosta_create_7");
  assert.equal((await provider!.reconcile(request))?.trackingNumber, "5108002",
    "a documented name-only district address must still correlate");
});

test("creation recovery refuses an ambiguous district name rather than picking one arbitrarily", async () => {
  const districts = { success: true, data: [
    { cityId: destination.cityId, cityName: "Cairo", districts: [
      { districtId: "district-a", zoneId: "zone-a", districtName: "Shared Name", dropOffAvailability: true }] },
    { cityId: "city-giza", cityName: "Giza", districts: [
      { districtId: "district-b", zoneId: "zone-b", districtName: "Shared Name", dropOffAvailability: true }] }
  ] };
  const provider = await adapter(env, async (input) => {
    if (String(input).includes("/cities/getAllDistricts")) return Response.json(districts);
    if (String(input).endsWith("/deliveries/search")) {
      return Response.json({ success: true, data: { total: 1,
        deliveries: [{ businessReference: "bosta_create_7", trackingNumber: "5108002" }] } });
    }
    return Response.json({ success: true, data: { type: { code: 10, value: "Send" },
      businessReference: "bosta_create_7", trackingNumber: "5108002",
      cod: 132.29, specs: { size: "SMALL" }, receiver: { phone: "+201012345678" },
      dropOffAddress: { districtName: "Shared Name", firstLine: "Street 1, Building 2 apartment 3" },
      state: { code: 10, value: "Pickup requested" } } });
  });
  await assert.rejects(provider!.reconcile(provider!.buildRequest(order as any, items as any, "bosta_create_7")),
    /correlation|address/i, "an unprovable destination must stay unresolved, never guessed");
});

test("HTTP timeout/conflict during create remain uncertain rather than permitting an unsafe new delivery", async () => {
  for (const status of [408, 409]) {
    const provider = await adapter(env, async () => Response.json({ message: "outcome unknown" }, { status }));
    await assert.rejects(provider!.create(provider!.buildRequest(order as any, items as any, "bosta_create_7")),
      (error: any) => error.kind === "ambiguous");
  }
});

test("an order quoted against another merchant account cannot be sent before its delivery request is frozen", async () => {
  const provider = await adapter({ ...env, BOSTA_DELIVERY_SETTINGS_JSON: JSON.stringify({ ...deliverySettings, accountId: "different-account" }) });
  assert.throws(() => provider!.buildRequest(order as any, items as any, "bosta_create_7"), /account|rate/i);
});

test("the verified default pickup city must match the city used for the locked quote", async () => {
  const provider = await adapter({ ...env, BOSTA_DELIVERY_SETTINGS_JSON: JSON.stringify({ ...deliverySettings, defaultPickupCity: "Alexandria" }) });
  assert.throws(() => provider!.buildRequest(order as any, items as any, "bosta_create_7"), /pickup/i);
});

test("saved provider responses redact secrets with JSON escape characters in nested strings and keys", async () => {
  const apiKey = 'fixture"secret\\key';
  const webhookSecret = 'webhook"secret\\key';
  const provider = await adapter({ ...env, BOSTA_API_KEY: apiKey, BOSTA_WEBHOOK_SECRET: webhookSecret }, async () =>
    Response.json({ success: true, data: { trackingNumber: "5108002", state: { code: 10, value: "Pickup requested" },
      echo: { api: apiKey, webhook: [webhookSecret], [apiKey]: webhookSecret } } }));
  const result = await provider!.create(provider!.buildRequest(order as any, items as any, "bosta_create_7"));
  assert.deepEqual((result.rawResponse as any).data.echo,
    { api: "[redacted]", webhook: ["[redacted]"], "[redacted]": "[redacted]" });
});

test("prepaid delivery collects zero and bundle counts use sold component quantities without buying costs", async () => {
  const quote = JSON.parse(order.shippingSnapshot);
  const prepaid = { ...order, paymentMethod: "paymob", shippingSnapshot: JSON.stringify({ ...quote, paymentMethod: "paymob",
    codAmountCents: 0, rateIdentity: deliveryRateIdentity(0, "prepaid") }) };
  const provider = await adapter();
  const request = provider!.buildRequest(prepaid as any, [{ ...items[0], qty: 1, snapshotNameEn: "Bundle",
    snapshotComponents: JSON.stringify([{ variantId: 1, qty: 2, unitPrice: 35, sizeLabel: "100ml" }, { variantId: 2, qty: 1 }]) }] as any, "bosta_create_7");
  assert.equal(request.payload.cod, 0);
  assert.equal(request.payload.specs.packageDetails.itemsCount, 3);
});

test("a free-delivery order sends Bosta the products total as the cash to collect, not the carrier fee the store pays", async () => {
  const provider = await adapter();
  const freeOrder = { ...order, totalAmount: "35.00", shippingAmountCents: 0,
    shippingSnapshot: JSON.stringify({ quoteId: "quote_fixture", shippingAmountCents: 0, carrierShippingAmountCents: 9729, size: "small",
      rateIdentity: deliveryRateIdentity(3500), quotedAt: "2026-09-26T00:00:00.000Z", productsTotalCents: 3500, amountCents: 3500,
      codAmountCents: 3500, paymentMethod: "cod", address: destination }) };
  const request = provider!.buildRequest(freeOrder as any, items as any, "bosta_create_7");
  assert.equal(request.payload.cod, 35);
});

test("a free gift line ships in the parcel and its contents, without changing the cash to collect", async () => {
  const provider = await adapter();
  const withGift = [...items, { qty: 2, snapshotNameEn: "Gift Lotion", snapshotSizeLabel: "50ml", snapshotComponents: null, lineTotal: "0.00", isPromoGift: true }];
  const request = provider!.buildRequest(order as any, withGift as any, "bosta_create_7");
  assert.equal(request.payload.cod, 132.29);
  assert.equal(request.payload.specs.packageDetails.itemsCount, 3);
  assert.match(request.payload.specs.packageDetails.description, /Gift Lotion \(50ml\) x2/);
});
