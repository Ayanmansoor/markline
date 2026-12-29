#!/usr/bin/env node
// Checks the Magic Checkout shipping URL (/api/magic/shipping-info) before switching Magic on.
//
// It sends test requests (test mode, protected by MAGIC_SHIPPING_TEST_TOKEN) for several cart
// totals and pincodes, and checks:
//   - the answer has the exact format Razorpay expects (amounts in paise)
//   - the delivery charge follows your CMS rule (FIXED: charge below the free-delivery minimum)
//   - deliverable pincodes are serviceable, a fake pincode is not
//   - COD is off when COD is off in the CMS, and uses the CMS COD fee when on
//
// Usage (PowerShell):
//   $env:MAGIC_SHIPPING_TEST_TOKEN = "<same value as in Vercel>"
//   node scripts/check-magic-shipping.mjs https://shopmarkline.in --charge 79 --free-from 1200 --cod off
//   node scripts/check-magic-shipping.mjs http://localhost:3000 --charge 79 --free-from 1200 --cod 70
//
// Options (match them to your CMS store settings):
//   --charge <rupees>      delivery charge below the free-delivery minimum (default 79)
//   --free-from <rupees>   cart total from which delivery is free (default 1200)
//   --slabs "1200:79,2000:70"  use instead of --charge/--free-from when the CMS mode is Slabs
//                          (up to 1200 -> 79, up to 2000 -> 70, above -> free)
//   --cod off | <rupees>   COD off, or the COD fee when COD is on (default off)
//   --pincodes 400008,110001  deliverable pincodes to try (default 400008,400612,110001,560001)
// The token is read from the environment and never printed.

const args = process.argv.slice(2);
const base = (args.find(a => /^https?:\/\//.test(a)) || "").replace(/\/+$/, "");
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};

if (!base) {
  console.error("Give the site address, e.g. node scripts/check-magic-shipping.mjs https://shopmarkline.in");
  process.exit(2);
}
const token = process.env.MAGIC_SHIPPING_TEST_TOKEN || "";
if (token.length < 16) {
  console.error("Set MAGIC_SHIPPING_TEST_TOKEN first (the same value as in Vercel, at least 16 characters).");
  process.exit(2);
}

const charge = Number(opt("charge", "79"));
const freeFrom = Number(opt("free-from", "1200"));
const slabsArg = opt("slabs", "");
const slabs = slabsArg
  ? slabsArg.split(",").map(s => s.split(":").map(Number)).map(([upTo, c]) => ({ upTo, charge: c }))
  : null;
const codArg = opt("cod", "off");
const codFee = codArg === "off" ? null : Number(codArg);
const pincodes = opt("pincodes", "400008,400612,110001,560001").split(",").map(s => s.trim()).filter(Boolean);
const FAKE_PINCODE = "999999";

/** Expected delivery charge in rupees for an item total, from the rule given on the command line. */
function expectedCharge(total) {
  if (slabs) {
    for (const s of slabs) if (total <= s.upTo) return s.charge;
    return 0;
  }
  return total >= freeFrom ? 0 : charge;
}

const totals = slabs
  ? [...new Set([300, ...slabs.flatMap(s => [s.upTo, s.upTo + 1]), 5000])]
  : [300, freeFrom - 1, freeFrom, freeFrom + 1, 5000].filter(t => t >= 0);

let failures = 0;
let warnings = 0;
const fail = msg => { failures++; console.log(`   ✗ ${msg}`); };
const warn = msg => { warnings++; console.log(`   ! ${msg}`); };

function checkFormat(address, sentZip) {
  const problems = [];
  if (typeof address?.id !== "string") problems.push("id is not text");
  if (address?.zipcode !== sentZip) problems.push(`zipcode ${address?.zipcode} != ${sentZip}`);
  if (address?.country !== "IN") problems.push("country is not IN");
  const methods = address?.shipping_methods;
  if (!Array.isArray(methods) || methods.length === 0) return [...problems, "no shipping_methods"];
  for (const m of methods) {
    for (const k of ["id", "name", "description"]) if (typeof m[k] !== "string") problems.push(`${k} is not text`);
    for (const k of ["serviceable", "cod"]) if (typeof m[k] !== "boolean") problems.push(`${k} is not true/false`);
    for (const k of ["shipping_fee", "cod_fee"]) {
      if (!Number.isInteger(m[k]) || m[k] < 0) problems.push(`${k} is not a whole number of paise`);
    }
  }
  return problems;
}

async function ask(total, zips) {
  const res = await fetch(`${base}/api/magic/shipping-info`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-magic-test-token": token },
    body: JSON.stringify({
      order_id: "rcpt_script_test",
      test_subtotal: total,
      addresses: zips.map((z, i) => ({ id: String(i), zipcode: z, state_code: "", country: "IN" })),
    }),
    signal: AbortSignal.timeout(30000),
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body, isTest: res.headers.get("x-magic-test") === "1" };
}

console.log(`Checking ${base}/api/magic/shipping-info`);
console.log(
  `Rule: ${slabs ? `slabs ${slabsArg}, above -> free` : `₹${charge} below ₹${freeFrom}, free from ₹${freeFrom}`}; ` +
  `COD ${codFee === null ? "off" : `on, fee ₹${codFee}`}\n`
);

// 1. Is test mode reachable?
let first;
try {
  first = await ask(1000, [pincodes[0]]);
} catch (e) {
  console.log(`✗ Could not reach the site: ${e.message}`);
  process.exit(1);
}
if (first.status === 404) {
  console.log("✗ 404: test mode is not active. Check MAGIC_SHIPPING_TEST_TOKEN in Vercel is the same value, and that you redeployed.");
  process.exit(1);
}
if (first.status === 401) {
  console.log("✗ 401: the request was refused. Is RAZORPAY_MAGIC_SHIPPING_SECRET set in Vercel? Remove it (shipping secret is Disabled in Razorpay).");
  process.exit(1);
}
if (first.status !== 200) {
  console.log(`✗ Unexpected HTTP ${first.status}: ${JSON.stringify(first.body).slice(0, 200)}`);
  process.exit(1);
}
if (!first.isTest) {
  console.log("✗ The site answered, but not in test mode: the token does not match MAGIC_SHIPPING_TEST_TOKEN on the server (or it is not set there; redeploy after adding it).");
  process.exit(1);
}
console.log("✓ Test mode reachable (HTTP 200)\n");

// 2. Each cart total, all pincodes at once (one request per total, like Razorpay)
for (const total of totals) {
  const zips = [...pincodes, FAKE_PINCODE];
  const { status, body, isTest } = await ask(total, zips);
  const want = expectedCharge(total);
  console.log(`Cart ₹${total}: expect delivery ${want === 0 ? "FREE" : `₹${want}`}`);
  if (status !== 200 || !isTest || !Array.isArray(body?.addresses) || body.addresses.length !== zips.length) {
    fail(`bad answer: HTTP ${status} ${JSON.stringify(body).slice(0, 160)}`);
    continue;
  }
  body.addresses.forEach((addr, i) => {
    const zip = zips[i];
    const m = addr?.shipping_methods?.[0];
    const problems = checkFormat(addr, zip);
    if (problems.length) return fail(`${zip}: format: ${problems.join("; ")}`);

    if (zip === FAKE_PINCODE) {
      if (m.serviceable) fail(`${zip} (fake pincode) is marked serviceable`);
      else console.log(`   ✓ ${zip}: not serviceable (correct for a fake pincode)`);
      return;
    }
    if (!m.serviceable) return warn(`${zip}: not serviceable. Shiprocket found no courier from your warehouse.`);

    const gotRupees = m.shipping_fee / 100;
    if (gotRupees !== want) fail(`${zip}: delivery ₹${gotRupees}, expected ₹${want}`);

    let codNote;
    if (codFee === null) {
      if (m.cod) fail(`${zip}: COD offered but COD is off`);
      codNote = "COD off";
    } else if (m.cod) {
      if (m.cod_fee / 100 !== codFee) fail(`${zip}: COD fee ₹${m.cod_fee / 100}, expected ₹${codFee}`);
      codNote = `COD ₹${m.cod_fee / 100}`;
    } else {
      codNote = "COD not available here (Shiprocket: no COD courier, or no answer)";
    }
    if (gotRupees === want) console.log(`   ✓ ${zip}: delivery ${gotRupees === 0 ? "FREE" : `₹${gotRupees}`}, ${codNote}. "${m.description}"`);
  });
}

console.log(
  `\n${failures === 0 ? "✓ ALL CHECKS PASSED" : `✗ ${failures} check(s) failed`}` +
  (warnings ? ` (${warnings} warning(s): see "!" lines)` : "")
);
process.exit(failures === 0 ? 0 : 1);
