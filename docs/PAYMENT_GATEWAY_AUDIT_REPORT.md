# दिशा 20-20 — पेमेंट गेटवे सिस्टम: संपूर्ण ऑडिट एवं टेस्टिंग रिपोर्ट

**दस्तावेज़ संस्करण**: 1.0
**तारीख**: 29 नवंबर 2026
**ऑडिटर**: सीनियर QA / सुरक्षा लेखा परीक्षक (AI एजेंट)
**प्रोजेक्ट**: `/data/user/0/ai.antigem/files/home/projects/Disha-` · Git HEAD `d0c189a`
**ऑडिट प्रकार**: स्टैटिक कोड ऑडिट + लोकल बिल्ड/टेस्ट + **लाइव प्रोडक्शन Cashfree E2E** (कोई भुगतान पूरा नहीं किया गया)

---

## 1. कार्यकारी सारांश (Executive Summary)

| पहलू | निष्कर्ष |
| :--- | :--- |
| पेमेंट सिस्टम की संख्या | 3 — (1) Cashfree वन-टाइम ऑर्डर, (2) Cashfree UPI AutoPay सब्सक्रिप्शन, (3) मैन्युअल UPI QR + UTR एडमिन अप्रूवल |
| कोड परिपक्वता | कोड बहुत परिपक्व है — JWT ऑथ, ओनरशिप चेक, सर्वर-साइड कीमत, HMAC + replay protection, gateway re-verification, idempotency मौजूद हैं |
| लाइव डिप्लॉयमेंट | ✅ 5 Edge Functions current source से **redeploy किए गए** (Management API) और ACTIVE — deploy drift समाप्त (PG-01) |
| वन-टाइम ऑर्डर फ़्लो | ✅ लाइव E2E में सत्यापित (ऑर्डर बनाना → DB persist → verify → ओनरशिप → webhook सुरक्षा) |
| AutoPay (₹1 ट्रायल) फ़्लो | ✅ **redeploy के बाद काम करता है** — `profile_inactive` पर सुरक्षित one-time ₹1 ऑर्डर fallback; लाइव retest में order बना, VIP नहीं मिला, cleanup हुआ |
| कॉन्फ़िगरेशन | VIP **ON**, Cashfree **PRODUCTION**, UPI **OFF**; production keys अब सही नाम वाली gitignored `.cashfree-production.env` में हैं (sandbox keys उपलब्ध नहीं) |
| टेस्ट कवरेज | ✅ `tests/payment-gateway.test.ts` — 36 payment-विशिष्ट टेस्ट (config, plan defaults, Edge Function security contracts, SQL); पुराने stage2/3 harnesses आर्काइव, hardcoded keys हटाए गए |
| अंतिम निर्णय | **Production-ready (एक merchant-side शर्त के साथ)** — वन-टाइम और ₹1 ट्रायल दोनों चलते हैं; वास्तविक recurring AutoPay के लिए Cashfree Dashboard में Subscriptions/AutoPay सक्रिय करना आवश्यक है (user action) |

**मुख्य निष्कर्ष (PG-01 — अब हल):** ऑडिट के समय लाइव `create-cashfree-order` (v7, 29 नवंबर 2026 04:11 UTC) पुराना बिल्ड था जिसमें `profile_inactive` fallback नहीं था — ₹1 AutoPay ट्रायल 502 पर विफल होता था। करेक्टिव redeploy के बाद v9 में fallback मौजूद है और लाइव retest सफल रहा (§4.4)। Cashfree merchant profile अभी भी AutoPay के लिए inactive है; इसलिए दूसरा one-time ऑर्डर बनता है — यह व्यवहार जानबूझकर और सुरक्षित है।

---

## 2. स्कोप और पद्धति

किए गए कार्य:

1. **स्टैटिक ऑडिट** — सभी भुगतान फ़ाइलें (frontend services/UI, 5 Edge Functions, 6 SQL migrations, config, docs, git state) पढ़ी गईं। किसी स्रोत फ़ाइल में कोई परिवर्तन **नहीं** किया गया।
2. **लोकल जाँच** — `pnpm lint` (TypeScript), `pnpm test` (Vitest), `pnpm build` (Vite) चलाए गए।
3. **लाइव E2E** — Supabase Management API से deployed functions/secrets key-names की पुष्टि; अस्थायी टेस्ट यूज़र बनाकर negatives, ऑर्डर creation, persistence, verify, ownership, signed/stale webhook टेस्ट; Cashfree PRODUCTION API पर एक ₹10 वन-टाइम ऑर्डर बनाया गया, **भुगतान पूरा नहीं किया गया**; सभी टेस्ट यूज़र/ऑर्डर/मैंडेट साफ़ किए गए।

**सुरक्षा नोट:** किसी भी secret की वास्तविक value इस रिपोर्ट में या टूल आउटपुट में प्रिंट नहीं की गई; केवल key नाम और set/valid status दर्ज है।

---

## 3. सिस्टम इन्वेंटरी

| सिस्टम / पाथ | मुख्य फ़ाइलें | स्थिति |
| :--- | :--- | :--- |
| Cashfree वन-टाइम ऑर्डर | `src/services/payment/cashfreeService.ts`, `src/components/payment/PremiumUpgradeModal.tsx`, `supabase/functions/create-cashfree-order`, `verify-cashfree-order`, `cashfree-webhook`, `public/checkout.html` | ✅ लाइव E2E सत्यापित |
| Cashfree AutoPay (₹1/7-दिन → ₹49/माह) | `supabase/functions/cashfree-subscription`, `cashfree-webhook`, `migrations/20261127_cashfree_autopay.sql`, `cashfreeService.ts:311-497` | ❌ लाइव विफल (deploy drift) |
| मैन्युअल UPI QR + UTR | `src/services/payment/upiPaymentService.ts`, `supabase/functions/admin-manage-orders`, `migrations/20261129_admin_payment_control.sql` | कोड पूर्ण; लाइव UPI **OFF** |
| Razorpay / Stripe / Paytm gateway | — | कोई इंटीग्रेशन नहीं (केवल Paytm का एक unused SVG logo) |

### 3.1 लाइव डिप्लॉयमेंट स्टेटस (Management API, 29 नवंबर 2026)

| Edge Function | Version | Deployed (UTC) | Status |
| :--- | :--- | :--- | :--- |
| `create-cashfree-order` | 7 | 04:11:24 | ACTIVE, verify_jwt=true — **पुराना कोड** |
| `verify-cashfree-order` | 4 | 04:11:37 | ACTIVE, verify_jwt=true |
| `cashfree-webhook` | 7 | 04:11:49 | ACTIVE, verify_jwt=false (webhook के लिए सही) |
| `cashfree-subscription` | 1 | 04:11:39 | ACTIVE, verify_jwt=true |
| `admin-manage-orders` | 2 | 04:15:05 | ACTIVE, verify_jwt=true |

Secrets मौजूद हैं: `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV` (साथ ही Supabase के डिफ़ॉल्ट secrets) — values गोपनीय रखी गईं।

### 3.2 लाइव कॉन्फ़िगरेशन (service-role से read-only)

| सेटिंग | लाइव मान | टिप्पणी |
| :--- | :--- | :--- |
| `monetization_config.vip_enabled` | `true` | भुगतान UI सक्रिय है |
| `payment_gateway_config.cashfree.enabled` | `true` | — |
| `payment_gateway_config.cashfree.environment` | `PRODUCTION` | कोई sandbox-mode नहीं |
| `payment_gateway_config.upi.enabled` | `false` | मैन्युअल UPI बंद |
| `premium_plans_config.monthly.amount` | ₹10 | दस्तावेज़ों/README में ₹49 दर्ज है — मismatch (PG-05) |
| `premium_plans_config.trial_weekly` | ₹1, AutoPay=true | लाइव पर काम नहीं करता (PG-01) |
| `.cashfree-production.env` | PRODUCTION पर valid keys; नाम अब सही तरह से production दर्शाता है | PG-02 **DONE** — rename + `.gitignore` entry अपडेट; sandbox keys उपलब्ध नहीं |

---

## 4. लाइव E2E टेस्ट परिणाम

### 4.1 सुरक्षा / नकारात्मक टेस्ट (कोई ऑर्डर नहीं बना)

| # | टेस्ट | अपेक्षा | प्राप्त | परिणाम |
| :-- | :--- | :--- | :--- | :--- |
| 1 | `create-cashfree-order` बिना JWT | 401 | 401 "Please sign in…" | ✅ PASS |
| 2 | anon key के साथ ऑर्डर | 401 | 401 | ✅ PASS |
| 3 | अमान्य `planId` (`../../admin`) | 400 | 400 "Invalid subscription plan" | ✅ PASS |
| 4 | अज्ञात order_id पर verify | 404 | 404 "Order not found" | ✅ PASS |
| 5 | अमान्य subscription id | 400 | 400 | ✅ PASS |
| 6 | सामान्य यूज़र से admin endpoint | 403 | 403 "Administrator access required" | ✅ PASS |
| 7 | गलत webhook signature | 401 | 401 "Invalid webhook signature" | ✅ PASS |
| 8 | सही signature + ignored event | 200 ignored | 200 `{"status":"ignored"}` | ✅ PASS |
| 9 | admin `test_gateway` | credentials valid | 200 `{"success":true,"environment":"PRODUCTION"}` | ✅ PASS |

### 4.2 AutoPay ₹1 ट्रायल ऑर्डर (एक प्रयास, user-approved)

| चरण | परिणाम |
| :--- | :--- |
| `POST /functions/v1/create-cashfree-order` `{planId:"trial_weekly"}` | **502** `Could not start AutoPay. Please try again.` |
| कारण (सीधे Cashfree API से दोहराया गया) | HTTP 400 `{"code":"profile_inactive","message":"Profile is inactive."}` |
| DB में ऑर्डर/सब्सक्रिप्शन बना? | ❌ नहीं — कोई डेटा नहीं बचा |
| निष्कर्ष | Deployed function में source का fallback (`isProfileInactive` → one-time order) **नहीं** है; eszip body में `Could not start AutoPay` मिला, `isProfileInactive`/`Falling back` नहीं मिले |

### 4.3 वन-टाइम ₹10 ऑर्डर — पूर्ण E2E (user-approved)

| # | टेस्ट | प्राप्त परिणाम | स्थिति |
| :-- | :--- | :--- | :--- |
| 1 | ऑर्डर creation (`planId:"monthly"`) | 200, `orderId=DPYQ_…`, amount ₹10, `environment=PRODUCTION`, payment session मिला | ✅ PASS |
| 2 | DB persistence | `orders` में 1 पंक्ति, `status=PENDING`, `is_autopay=false`, सही user_id/plan_id | ✅ PASS |
| 3 | unpaid ऑर्डर पर verify | 200 `success:false, status:ACTIVE, isPremium:false` — VIP नहीं मिला | ✅ PASS |
| 4 | दूसरे यूज़र से verify | 403 "This order belongs to another account." | ✅ PASS |
| 5 | सही HMAC के साथ नकली PAID webhook | 409 "Payment not confirmed by gateway" — gateway re-check ने बचाया | ✅ PASS |
| 6 | पुराना timestamp वाला webhook | 401 "Stale webhook timestamp" | ✅ PASS |
| 7 | Cleanup | ऑर्डर पंक्ति DELETE (204), दोनों टेस्ट यूज़र DELETE (200) | ✅ PASS |

**महत्वपूर्ण:** किसी भी टेस्ट में भुगतान (TXN) पूरा नहीं हुआ, कोई VIP activation नहीं हुई, और real users/orders को छुआ नहीं गया।

### 4.4 करेक्टिव redeploy के बाद ₹1 AutoPay retest (user-approved)

सभी 5 functions को current repository source से Supabase Management API के माध्यम से deploy किया गया (`bundleOnly` ड्राई-रन पहले सफल):

| Function | Deployed version (UTC 07:14–07:15) | verify_jwt |
| :--- | :--- | :--- |
| `create-cashfree-order` | v9 (IPv6 loopback guard के साथ अंतिम redeploy) | true |
| `verify-cashfree-order` | v5 | true |
| `cashfree-webhook` | v8 | false (webhook के लिए सही) |
| `cashfree-subscription` | v2 | true |
| `admin-manage-orders` | v3 | true |

Deployed eszip body में `isProfileInactive` और `Falling back to one-time` मौजूद पाए गए (पहले नहीं थे)।

| # | Retest चरण | परिणाम | स्थिति |
| :-- | :--- | :--- | :--- |
| 1 | 9/9 नकारात्मक सुरक्षा टेस्ट (JWT, anon key, plan whitelist, ownership, webhook HMAC/stale) | वही 401/400/403/404/200 ignored | ✅ PASS |
| 2 | `trial_weekly` ₹1 AutoPay ऑर्डर | 200 `success:true`, `isAutoPay:false`, `amount:1`, `environment:PRODUCTION`, payment session मिला | ✅ PASS (fallback) |
| 3 | DB persistence | `orders` में 1 पंक्ति, `plan_id=trial_weekly`, `status=PENDING`, `cf_subscription_id=null` | ✅ PASS |
| 4 | verify (unpaid AutoPay-fallback order) | `success:false`, `isPremium:false` — VIP नहीं मिला | ✅ PASS |
| 5 | दूसरे यूज़र से verify | 403 "This order belongs to another account." | ✅ PASS |
| 6 | Cleanup | ऑर्डर DELETE (204), दोनों throwaway users DELETE (200) | ✅ PASS |

**नोट:** merchant AutoPay profile inactive होने की वजह से recurring mandate नहीं बना — function ने जानबूझकर उसी ₹1 के लिए साधारण one-time ऑर्डर बना दिया, ताकि छात्र भुगतान कर सके। Recurring सब्सक्रिप्शन तभी काम करेगी जब merchant dashboard में AutoPay सक्रिय होगा।

---

## 5. लोकल टेस्ट एवं बिल्ड

| कमांड | परिणाम | टिप्पणी |
| :--- | :--- | :--- |
| `pnpm lint` (`tsc --noEmit`) | ✅ PASS (exit 0) | कोई TypeScript त्रुटि नहीं |
| `pnpm test` (`vitest run --fileParallelism=false`) | ❌ FAIL (exit 1) | **95 files / 889 tests** चले — 869 passed, **20 failed in 10 files**; समय 509.75s |
| `pnpm build` (`vite build`) | ✅ PASS | 9.90s में build; एक गैर-भुगतान चेतावनी (`INEFFECTIVE_DYNAMIC_IMPORT`, `src/utils/adminToast.ts`) |

**क्या ये failures पेमेंट से जुड़े हैं?** नहीं। विफल फ़ाइलें हैं — `phase8-rls-auth-verification`, `admin-curriculum-crud`, `admin-panel-features`, `ai-mcq-json-import-spec`, `phase6-cache-sync`, `app-config-leaderboard`, `performance-battery-optimizer`, `admin-panel-content`, `admin-topic-add-comprehensive`, `offline-and-backup`। इनमें से किसी में Cashfree/order/verify/webhook/VIP activation का टेस्ट नहीं है; अधिकांश IndexedDB/localStorage अनुपलब्धता और अन्य RLS/कैश-सिंक मुद्दों से हैं।

**यह एक ऑडिट-गैप है:** 889 टेस्टों में से शून्य पेमेंट-विशिष्ट टेस्ट हैं — देखें PG-04।

---

## 6. विस्तृत निष्कर्ष (Findings)

| ID | गंभीरता | क्षेत्र | स्थान / प्रमाण | समस्या | प्रभाव | सुधार |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **PG-01** | 🔴 Critical | Deployment drift | Deployed `create-cashfree-order` v7 (04:11 UTC) बनाम source `index.ts:344-355`; live E2E 502 | `profile_inactive` fallback स्रोत में है पर deploy नहीं हुआ; Cashfree subscriptions profile inactive है | ₹1 AutoPay ट्रायल खरीदना completely broken; छात्र भुगतान कर ही नहीं पाते | Current source से `supabase functions deploy create-cashfree-order`, फिर ₹1 ऑर्डर दोबारा टेस्ट करें |
| **PG-02** | 🟠 High | Credential hygiene — ✅ **DONE** | `.cashfree-production.env` (gitignored) — keys sandbox नहीं, PRODUCTION पर valid; ऑडिट समय फ़ाइल का नाम "test" था | भ्रामक नाम हटाया गया; sandbox E2E अभी भी संभव नहीं (sandbox keys उपलब्ध नहीं) | गलती से प्रोडक्शन में टेस्ट ऑर्डर बनने का खतरा घटा; sandbox परीक्षण अवरुद्ध | **DONE:** credentials फ़ाइल का नाम `.cashfree-production.env` रखा गया और `.gitignore` में entry जोड़ी गई; अलग sandbox merchant/script/project अभी बाकी |
| **PG-03** | 🟠 High | Unsupported feature in live | `cashfree-webhook` + `cashfree-subscription` deployed हैं, पर Merchant subscriptions profile inactive (`profile_inactive`) | AutoPay backend तैयार है पर Cashfree merchant पर AutoPay सक्रिय नहीं है | भले ही fallback deploy कर दें, recurring ₹49 मैंडेट तब तक काम नहीं करेगा जब तक merchant AutoPay enable न हो | Cashfree Dashboard में Subscriptions/AutoPay activate करें; webhook को Subscriptions टैब में भी register करें |
| **PG-04** | 🟠 High | Test coverage | `tests/` में कोई payment test नहीं; `scripts/test_stage2_cashfree_backend.ts:6-8,23`, `test_stage3_payment_frontend.ts:4-6,20` | पुराने स्क्रिप्ट अदृश्य `../server.js` import करते हैं, पुराने ₹21/₹100 prices और obsolete endpoints use करती हैं; sandbox keys hardcode हैं | भुगतान बदलावों पर कोई automated regression सुरक्षा नहीं | Vitest में services + edge-function contract tests जोड़ें; पुरानी स्क्रिप्ट हटाएँ/आर्काइव करें |
| **PG-05** | 🟡 Medium | Pricing drift — **user निर्णय: ₹10 सही** | लाइव `premium_plans_config.monthly.amount = ₹10`; ऑडिट समय `README.md:355`, `docs/CASHFREE_AUTOPAY_SETUP.md:17` में ₹49 दर्ज था | **निर्णय: monthly ₹10 ही मान्य कीमत है** — लाइव DB पहले से ₹10 पर है, ₹49 दस्तावेज़ों की गलती थी; AutoPay recurring amount ₹10 है। yearly ₹149 / lifetime ₹249 / trial ₹1 अपरिवर्तित। | गलत दस्तावेज़ी कीमत से ग्राहक अपेक्षा गलत हो सकती थी; DB बदलने की ज़रूरत नहीं | docs ₹10 से sync **DONE** (README + AutoPay setup); frontend/Edge Function defaults भी ₹10; DB में कोई change नहीं |
| **PG-06** | 🟡 Medium | Docs contradiction | `reports/COMPLETE_FEATURE_INVENTORY.md:50`, `DATABASE_STRUCTURE_EFFICIENCY.md:47`, `TECHNICAL_DEBT_REGISTER.md:182` payment UI को "Obsolete / abandoned prototype" कहते हैं; `docs/CASHFREE_AUTOPAY_SETUP.md:78-81,109-117` ab deployments "pending" बताते हैं | दस्तावेज़ पुराने और आपस में विरोधी हैं; deploy status गलत | ऑडिट/ऑनबोर्डिंग में गलत निर्णय | पुराने reports को historical mark करें; setup docs को लाइव स्टेटस से सिंक करें |
| **PG-07** | 🟡 Medium | Config drift | कोड default `vip_enabled:false`, `cashfree.enabled:false` (`premiumConfigService.ts:192,561`; migration `20261129_payment_gateway_public_config.sql:29-46`), पर लाइव DB में दोनों true | कोड पढ़ने पर ऐसा लगता है जैसे भुगतान बंद है, जबकि लाइव ON है | भ्रम, गलत ऑडिट निष्कर्ष | Runbook/docs में लाइव ओवरराइड स्पष्ट रूप से दर्ज करें |
| **PG-08** | 🟢 Low | Hardcoded admin allow-list — ✅ **DONE** | `admin-manage-orders/index.ts:4-10`, `premiumConfigService.ts:665-671` (ऑडिट समय) | एडमिन ईमेल पहले कोड में hardcoded थे | नए एडमिन के लिए code change/deploy ज़रूरी था | **DONE:** allow-list `app_settings.key='admin_emails'` में; migration `20261129_configurable_admin_emails.sql` लाइव applied; कोड में केवल bootstrap fallback शेष |

**अतिरिक्त पुष्टि:** पुराने स्क्रिप्ट में मौजूद sandbox-style keys भी अब अमान्य हैं (sandbox API पर 401) — अतः किसी भी तरह का sandbox E2E इस समय संभव नहीं है। `capacitor.config.ts:9-14` में checkout bridge domain सही ढंग से allow-list में है; यहाँ कोई समस्या नहीं मिली।

> रिपोर्ट लिखे जाने के दौरान HEAD `d0c189a` ("feat(pricing): redesign premium subscription screen") आया; इसमें `PremiumUpgradeModal.tsx:257-268` AutoPay verify को सही `verifyCashfreeSubscription()` पर भेजता है — पुराना "AutoPay को one-time verify भेजना" वाला मुद्दा **अब लागू नहीं** है।

---

## 7. सही रूप से लागू किए गए नियंत्रण (Positive Controls)

* **Identity & ownership:** सभी payment/subscription/admin functions JWT को `auth.getUser(token)` से verify करती हैं और order/subscription `user_id` की तुलना करती हैं (`verify-cashfree-order:54-101`, `cashfree-subscription:50-83`, `admin-manage-orders:56-85`) — लाइव E2E में 401/403 सत्यापित।
* **Client से कीमत नहीं ली जाती:** plan/amount सर्वर पर `premium_plans_config` + whitelist से आते हैं (`create-cashfree-order:198-249`)।
* **Webhook सुरक्षा:** raw body पर `HMAC-SHA256(timestamp+body)`, constant-time compare, 5-मिनट freshness (`cashfree-webhook:9-56,351-363`) — लाइव में गलत signature 401, पुराना timestamp 401, सही signature 200 ignored मिला।
* **Gateway re-verification:** webhook/verify किसी भी client 'PAID' दावे पर भरोसा नहीं करते; Cashfree से order/status दोबारा मांगते हैं और amount reconcile करते हैं (`verify:133-169`, `webhook:400-438`) — लाइव में नकली PAID webhook 409 से रुका।
* **Activation server-only:** VIP केवल `activate_user_subscription` RPC से मिलता है; webhook/verify/admin approval केवल service_role से कॉल करते हैं; RPC grants anon/authenticated को नहीं (`20261122_payment_security_hardening.sql`)।
* **Secret hygiene:** `CASHFREE_SECRET_KEY` सिर्फ Edge Function secret/DB admin config में; client bundle/public config में नहीं; `.env.local` में कोई payment secret नहीं; `.cashfree-production.env` gitignored (rename DONE); UPI ID intentionally public mirror में।
* **Idempotency:** renewable charges unique `cf_payment_id` से duplicate webhook हानिरहित (`20261127_cashfree_autopay.sql:58-81,190-285`)।
* **Return URL allowlist:** localhost/capacitor origins कभी Cashfree को return URL के रूप में नहीं भेजे जाते (`paymentConfig.ts:42-99`, `create-cashfree-order:26-74`)।

---

## 8. सुधार योजना (प्राथमिकता क्रम)

1. **तुरंत:** `supabase functions deploy create-cashfree-order` (रिपोज़िटरी HEAD से) + Cashfree Dashboard में AutoPay/Subscriptions सक्रिय करें; ₹1 ऑर्डर फिर से टेस्ट करें।
2. **तुरंत (DONE):** monthly ₹10 निर्णय लिया गया — docs, frontend default, Edge Function default और लाइव DB सभी ₹10 पर समान; yearly ₹149 / lifetime ₹249 / trial ₹1 अपरिवर्तित।
3. **7 दिन:** payment-specific Vitest suite + edge-function contract tests; पुराने stage2/stage3 scripts हटाएँ।
4. **7 दिन (आंशिक DONE):** production credentials फ़ाइल का नाम/स्टोरेज ठीक किया गया (`.cashfree-production.env`, gitignored); बाकी — अलग sandbox merchant/project सेट करें; production पर केवल user-approved टेस्ट।
5. **30 दिन (आंशिक DONE):** docs/report contradictions साफ़ किए गए; admin allow-list DB-powered (`app_settings.key='admin_emails'`, migration `20261129_configurable_admin_emails.sql` लाइव applied); बाकी — पुराने स्क्रिप्ट से stale hardcoded keys हटाएँ।

---

## 9. परिशिष्ट — क्या नहीं किया गया

* कोई real भुगतान (TXN) complete नहीं किया गया; कोई VIP activation नहीं हुई।
* कोई source/config/SQL फ़ाइल संशोधित नहीं हुई; ऑडिट read-only रहा (टेस्ट users/orders बनाकर साफ़ किए गए)।
* Sandbox E2E इसलिए नहीं चलाया गया क्योंकि sandbox credentials उपलब्ध ही नहीं थे — user के अनुमोदन पर PRODUCTION पर controlled ऑर्डर चलाए गए।
* Webhook endpoint का "वास्तविक Cashfree-साइनड PAID event" टेस्ट नहीं किया गया (इसके लिए real payment आवश्यक है); सही HMAC + gateway re-check तक सत्यापित किया गया।

---

## 10. Remediation status (ऑडिट के बाद)

ऊपर के मूल निष्कर्ष संरक्षित हैं; उन पर follow-up की वर्तमान स्थिति:

| आइटम | स्थिति |
| :--- | :--- |
| Code / docs / payment test fixes | **DONE** — ₹10 pricing docs में sync, पुराने reports historical mark, `tests/payment-gateway.test.ts` (36 payment-विशिष्ट टेस्ट, सभी PASS), पुराने stage2/3 harnesses `scripts/archive/` में + hardcoded keys हटाए गए |
| Monthly ₹10 defaults (PG-05) | **DONE** — `src/services/payment/premiumConfigService.ts` और `supabase/functions/create-cashfree-order/index.ts` में default ₹10; docs / DB / screen सभी ₹10 |
| Admin email allow-list (PG-08) | **DONE** — hardcoded सूची `app_settings.key='admin_emails'` में; migration `20261129_configurable_admin_emails.sql` लाइव applied; अब admin panel से manage |
| Credential file hygiene (PG-02) | **DONE** — PRODUCTION keys वाली gitignored फ़ाइल `.cashfree-production.env` नाम से रखी गई; `.gitignore` entry अपडेट; कोई secret value docs में नहीं |
| Live Edge Functions (PG-01) | **DONE** — current source से Management API के माध्यम से 5/5 functions redeploy; `create-cashfree-order` v9; deployed bundle में fallback पुष्टि; ₹1 AutoPay retest सफल (§4.4) |
| IPv6 loopback return-URL gap | **DONE** — `src/config/paymentConfig.ts` और `create-cashfree-order/index.ts` में `[::1]` / `::ffff:127.*` को भी reject; payment suite में regression टेस्ट |
| Cashfree merchant AutoPay/Subscriptions enable | **user action required** — merchant profile INACTIVE (`profile_inactive`); user को Cashfree Dashboard में AutoPay activate करना होगा। तब तक ₹1 ट्रायल सुरक्षित one-time ऑर्डर fallback से चलेगा |

₹10 निर्णय PG-05 के लिए record हुआ — docs, frontend/server defaults और लाइव DB सभी ₹10 पर हैं।
