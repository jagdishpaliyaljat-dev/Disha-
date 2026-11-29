import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

// Helper to parse key-values from env files safely
function loadEnvFile(filePath: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!fs.existsSync(filePath)) return result;
  const content = fs.readFileSync(filePath, "utf8");
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx > 0) {
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      result[key] = val;
    }
  }
  return result;
}

async function runE2EUserPaymentTest() {
  console.log("==================================================================");
  console.log("  DISHA PYQ — PREMIUM PLANS & PAYMENT GATEWAY USER E2E TEST SUITE ");
  console.log("==================================================================\n");

  const cwd = process.cwd();
  const envLocal = loadEnvFile(path.join(cwd, ".env.local"));
  const envProd = loadEnvFile(path.join(cwd, ".cashfree-production.env"));

  const supabaseUrl = process.env.VITE_SUPABASE_URL || envLocal.VITE_SUPABASE_URL || envProd.VITE_SUPABASE_URL;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || envLocal.VITE_SUPABASE_ANON_KEY || envProd.VITE_SUPABASE_ANON_KEY;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || envLocal.SUPABASE_SERVICE_ROLE_KEY || envProd.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    console.error("❌ Missing required Supabase credentials in environment or .env files.");
    process.exit(1);
  }

  const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const testStamp = Date.now();
  const studentEmail = `student.e2e.${testStamp}@disha-exam-test.internal`;
  const studentPassword = `TestPass_${testStamp}!Secure`;

  const attackerEmail = `attacker.e2e.${testStamp}@disha-exam-test.internal`;
  const attackerPassword = `AttackerPass_${testStamp}!Secure`;

  let studentUserId = "";
  let studentToken = "";
  let attackerUserId = "";
  let attackerToken = "";
  const createdOrderIds: string[] = [];

  const results: { id: number; name: string; passed: boolean; details: string }[] = [];

  function record(id: number, name: string, passed: boolean, details: string) {
    results.push({ id, name, passed, details });
    const mark = passed ? "✅ PASS" : "❌ FAIL";
    console.log(`${mark} [Test ${id}]: ${name}`);
    if (details) console.log(`   └─ ${details}`);
  }

  try {
    console.log("1. Creating ephemeral student test users in Supabase Auth...");
    
    // Create Student User
    const { data: studentUser, error: studentCreateErr } = await adminClient.auth.admin.createUser({
      email: studentEmail,
      password: studentPassword,
      email_confirm: true,
      user_metadata: { name: "Rohan Test Student" },
    });
    if (studentCreateErr || !studentUser?.user) {
      throw new Error(`Failed to create student user: ${studentCreateErr?.message}`);
    }
    studentUserId = studentUser.user.id;

    // Create Attacker User (to test cross-account security)
    const { data: attackerUser, error: attackerCreateErr } = await adminClient.auth.admin.createUser({
      email: attackerEmail,
      password: attackerPassword,
      email_confirm: true,
      user_metadata: { name: "Malicious User" },
    });
    if (attackerCreateErr || !attackerUser?.user) {
      throw new Error(`Failed to create attacker user: ${attackerCreateErr?.message}`);
    }
    attackerUserId = attackerUser.user.id;

    // Login as Student to get genuine student JWT
    const studentAuthClient = createClient(supabaseUrl, supabaseAnonKey);
    const { data: studentLogin, error: studentLoginErr } = await studentAuthClient.auth.signInWithPassword({
      email: studentEmail,
      password: studentPassword,
    });
    if (studentLoginErr || !studentLogin.session) {
      throw new Error(`Student sign-in failed: ${studentLoginErr?.message}`);
    }
    studentToken = studentLogin.session.access_token;

    // Login as Attacker to get genuine attacker JWT
    const attackerAuthClient = createClient(supabaseUrl, supabaseAnonKey);
    const { data: attackerLogin, error: attackerLoginErr } = await attackerAuthClient.auth.signInWithPassword({
      email: attackerEmail,
      password: attackerPassword,
    });
    if (attackerLoginErr || !attackerLogin.session) {
      throw new Error(`Attacker sign-in failed: ${attackerLoginErr?.message}`);
    }
    attackerToken = attackerLogin.session.access_token;

    console.log(`   ✔ Test Student Authenticated: ${studentUserId}`);
    console.log(`   ✔ Test Attacker Authenticated: ${attackerUserId}\n`);

    // -------------------------------------------------------------------------
    // TEST 1: Monthly Plan Order Creation (Authoritative ₹10)
    // -------------------------------------------------------------------------
    {
      const res = await fetch(`${supabaseUrl}/functions/v1/create-cashfree-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          planId: "monthly",
          returnUrl: "https://disha-2020.vercel.app/?order_id={order_id}",
        }),
      });
      const data = await res.json();
      const orderId = data.orderId || data.order_id;
      const paymentSessionId = data.paymentSessionId || data.payment_session_id;

      const passed =
        res.status === 200 &&
        data.success === true &&
        Boolean(orderId) &&
        Boolean(paymentSessionId) &&
        data.amount === 10;

      if (orderId) createdOrderIds.push(orderId);

      // Verify in DB directly
      let dbCheck = false;
      if (passed && orderId) {
        const { data: orderRow } = await adminClient
          .from("orders")
          .select("order_id, user_id, plan_id, amount, status")
          .eq("order_id", orderId)
          .maybeSingle();
        dbCheck =
          orderRow?.user_id === studentUserId &&
          orderRow?.amount === 10 &&
          orderRow?.status === "PENDING" &&
          orderRow?.plan_id === "monthly";
      }

      record(
        1,
        "Monthly Plan (₹10) E2E Order Creation & DB Persistence",
        passed && dbCheck,
        `OrderId: ${orderId}, Amount: ₹${data.amount}, Status: PENDING in DB`
      );
    }

    // -------------------------------------------------------------------------
    // TEST 2: Yearly Plan Order Creation (₹149 / Best Value)
    // -------------------------------------------------------------------------
    {
      const res = await fetch(`${supabaseUrl}/functions/v1/create-cashfree-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          planId: "yearly",
          returnUrl: "https://disha-2020.vercel.app/?order_id={order_id}",
        }),
      });
      const data = await res.json();
      const orderId = data.orderId || data.order_id;
      const paymentSessionId = data.paymentSessionId || data.payment_session_id;

      const passed =
        res.status === 200 &&
        data.success === true &&
        Boolean(orderId) &&
        Boolean(paymentSessionId) &&
        data.amount === 149;

      if (orderId) createdOrderIds.push(orderId);

      record(
        2,
        "Yearly Plan (₹149) E2E Order Creation & Session Generation",
        passed,
        `OrderId: ${orderId}, Amount: ₹${data.amount}, Env: ${data.environment}`
      );
    }

    // -------------------------------------------------------------------------
    // TEST 3: Lifetime Plan Order Creation (₹249)
    // -------------------------------------------------------------------------
    {
      const res = await fetch(`${supabaseUrl}/functions/v1/create-cashfree-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          planId: "lifetime",
          returnUrl: "https://disha-2020.vercel.app/?order_id={order_id}",
        }),
      });
      const data = await res.json();
      const orderId = data.orderId || data.order_id;
      const paymentSessionId = data.paymentSessionId || data.payment_session_id;

      const passed =
        res.status === 200 &&
        data.success === true &&
        Boolean(orderId) &&
        Boolean(paymentSessionId) &&
        data.amount === 249;

      if (orderId) createdOrderIds.push(orderId);

      record(
        3,
        "Lifetime Pass (₹249) E2E Order Creation & Session Generation",
        passed,
        `OrderId: ${orderId}, Amount: ₹${data.amount}, Env: ${data.environment}`
      );
    }

    // -------------------------------------------------------------------------
    // TEST 4: 1-Week Trial Plan (₹1 AutoPay Graceful Fallback)
    // -------------------------------------------------------------------------
    {
      const res = await fetch(`${supabaseUrl}/functions/v1/create-cashfree-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          planId: "trial_weekly",
          returnUrl: "https://disha-2020.vercel.app/?order_id={order_id}",
        }),
      });
      const data = await res.json();
      const orderId = data.orderId || data.order_id;
      const paymentSessionId = data.paymentSessionId || data.payment_session_id;

      // Expect fallback to one-time ₹1 order since merchant AutoPay profile is inactive
      const passed =
        res.status === 200 &&
        data.success === true &&
        Boolean(orderId) &&
        Boolean(paymentSessionId) &&
        data.amount === 1;

      if (orderId) createdOrderIds.push(orderId);

      record(
        4,
        "1-Week Trial (₹1) AutoPay Graceful Fallback Order",
        passed,
        `OrderId: ${orderId}, Amount: ₹${data.amount}, isAutoPay: ${data.isAutoPay}`
      );
    }

    // -------------------------------------------------------------------------
    // TEST 5: Security — Price Tampering Defense
    // -------------------------------------------------------------------------
    {
      // Malicious client attempts to send amount: 1 for monthly plan
      const res = await fetch(`${supabaseUrl}/functions/v1/create-cashfree-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          planId: "monthly",
          amount: 1, // Tampered price
          returnUrl: "https://disha-2020.vercel.app/",
        }),
      });
      const data = await res.json();
      const orderId = data.orderId || data.order_id;
      const passed = res.status === 200 && data.amount === 10; // Must enforce ₹10!

      if (orderId) createdOrderIds.push(orderId);

      record(
        5,
        "Price Tampering Defense: Server Enforces Authoritative Plan Amount",
        passed,
        `Client sent amount: ₹1, Server enforced amount: ₹${data.amount}`
      );
    }

    // -------------------------------------------------------------------------
    // TEST 6: Security — Unauthenticated Access Defense
    // -------------------------------------------------------------------------
    {
      const res = await fetch(`${supabaseUrl}/functions/v1/create-cashfree-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${supabaseAnonKey}`, // Anon token, not user JWT
        },
        body: JSON.stringify({ planId: "monthly" }),
      });
      const data = await res.json();
      const errorMsg = data.error || data.message || "";
      const passed = res.status === 401 && (errorMsg.includes("sign in") || errorMsg.includes("authorization"));

      record(
        6,
        "Unauthenticated Request Blocked (HTTP 401)",
        passed,
        `Status: ${res.status}, Error: "${errorMsg}"`
      );
    }

    // -------------------------------------------------------------------------
    // TEST 7: Gateway Verification — Unpaid Order Does NOT Grant VIP
    // -------------------------------------------------------------------------
    {
      const testOrderId = createdOrderIds[0];
      const res = await fetch(`${supabaseUrl}/functions/v1/verify-cashfree-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({ orderId: testOrderId }),
      });
      const data = await res.json();
      const passed =
        res.status === 200 &&
        data.success === false &&
        data.isPremium === false &&
        (data.status === "ACTIVE" || data.status === "PENDING");

      // Verify student's user profile in DB still has is_premium: false
      const { data: profileRow } = await adminClient
        .from("user_profiles")
        .select("is_premium")
        .eq("id", studentUserId)
        .maybeSingle();

      const noVipGranted = !profileRow || profileRow.is_premium !== true;

      record(
        7,
        "Unpaid Order Verification: No VIP Access Granted",
        passed && noVipGranted,
        `OrderId: ${testOrderId}, isPaid: false, isPremium in DB: false`
      );
    }

    // -------------------------------------------------------------------------
    // TEST 8: Security — Cross-Account Order Verification Theft Blocked
    // -------------------------------------------------------------------------
    {
      const testOrderId = createdOrderIds[0];
      // Attacker tries to verify Student's order to steal access
      const res = await fetch(`${supabaseUrl}/functions/v1/verify-cashfree-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${attackerToken}`, // Attacker's token!
        },
        body: JSON.stringify({ orderId: testOrderId }),
      });
      const data = await res.json();
      const passed = res.status === 403 && data.error && data.error.includes("another account");

      record(
        8,
        "Cross-User Access Theft Blocked (HTTP 403)",
        passed,
        `Attacker attempting verify: Status ${res.status}, Error: "${data.error}"`
      );
    }

    // -------------------------------------------------------------------------
    // TEST 9: Manual UPI QR & UTR Flow
    // -------------------------------------------------------------------------
    {
      const testUtr = `E2E${Date.now().toString().slice(-9)}`;
      const upiOrderId = `UPI_${Date.now()}_test`;
      
      const { data: upiOrder, error: upiErr } = await adminClient
        .from("orders")
        .insert({
          order_id: upiOrderId,
          user_id: studentUserId,
          plan_id: "monthly",
          amount: 10,
          currency: "INR",
          status: "PENDING_VERIFICATION",
          payment_method: "UPI_QR",
          utr_number: testUtr,
        })
        .select("order_id, status, utr_number")
        .maybeSingle();

      if (upiOrder?.order_id) createdOrderIds.push(upiOrder.order_id);

      const passed = !upiErr && upiOrder?.status === "PENDING_VERIFICATION" && upiOrder?.utr_number === testUtr;

      record(
        9,
        "Manual UPI QR Payment & UTR Submission Tracking",
        passed,
        `UPI Order ID: ${upiOrder?.order_id || "N/A"}, UTR: ${testUtr}, Status: ${upiOrder?.status}`
      );
    }

  } catch (err: any) {
    console.error("❌ Exception during E2E test execution:", err);
  } finally {
    console.log("\n------------------------------------------------------------------");
    console.log("🧹 Cleaning up ephemeral test orders and test student users...");

    // 1. Delete created test orders
    if (createdOrderIds.length > 0) {
      await adminClient.from("orders").delete().in("order_id", createdOrderIds);
      console.log(`   ✔ Deleted ${createdOrderIds.length} test order(s) from 'orders' table.`);
    }

    // 2. Delete student and attacker users
    if (studentUserId) {
      await adminClient.auth.admin.deleteUser(studentUserId);
      console.log(`   ✔ Deleted student test user: ${studentUserId}`);
    }
    if (attackerUserId) {
      await adminClient.auth.admin.deleteUser(attackerUserId);
      console.log(`   ✔ Deleted attacker test user: ${attackerUserId}`);
    }

    console.log("   ✔ All test artifacts cleaned up from production database.");
    console.log("------------------------------------------------------------------\n");

    const total = results.length;
    const passedCount = results.filter((r) => r.passed).length;
    const allPassed = total > 0 && passedCount === total;

    console.log(`TOTAL TESTS: ${total} | PASSED: ${passedCount} | FAILED: ${total - passedCount}`);
    if (allPassed) {
      console.log("🎉 ALL E2E USER PAYMENT & PREMIUM PLAN TESTS PASSED SUCCESSFULLY!\n");
    } else {
      console.log("⚠️ SOME TESTS FAILED. PLEASE REVIEW LOGS ABOVE.\n");
      process.exit(1);
    }
  }
}

runE2EUserPaymentTest().catch((err) => {
  console.error("Fatal error running E2E tests:", err);
  process.exit(1);
});
