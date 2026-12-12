import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import app from '../src/app.js';
import { disconnectPrisma, prisma } from '../src/config/prisma.js';
import { hashOtp, hashVerificationOtp } from '../src/utils/crypto.js';

let server;
let rootUrl;
let baseUrl;

async function createSamplePngBuffer(color = { r: 121, g: 85, b: 217 }) {
  return sharp({
    create: {
      width: 64,
      height: 64,
      channels: 3,
      background: color,
    },
  })
    .png()
    .toBuffer();
}

async function apiJson(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function issueDeterministicTestOtp(email, otp) {
  const user = await prisma.user.findUnique({ where: { email } });
  assert.ok(user, 'Expected user to exist');

  const now = new Date();
  await prisma.emailVerificationToken.updateMany({
    where: { userId: user.id, usedAt: null, invalidatedAt: null },
    data: { invalidatedAt: now },
  });

  return prisma.emailVerificationToken.create({
    data: {
      userId: user.id,
      tokenHash: hashVerificationOtp(user.id, otp),
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
    },
  });
}

async function issueDeterministicResetOtp(email, otp) {
  const user = await prisma.user.findUnique({ where: { email } });
  assert.ok(user, 'Expected user to exist');

  const now = new Date();
  await prisma.passwordResetToken.updateMany({
    where: { userId: user.id, invalidatedAt: null },
    data: { invalidatedAt: now },
  });

  return prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash: hashOtp(user.id, 'password_reset', otp),
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
    },
  });
}

test.before(async () => {
  process.env.NODE_ENV = 'test';
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      rootUrl = `http://127.0.0.1:${addr.port}`;
      baseUrl = `${rootUrl}/api/v1`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await disconnectPrisma();
});

test('GiftMimo Backend End-to-End Integration Suite', async (t) => {
  const suffix = Date.now();
  const initialUserAEmail = `priya.initial.${suffix}@example.com`;
  const userAEmail = `priya.test.${suffix}@example.com`;
  const userBEmail = `rahul.test.${suffix}@example.com`;
  const password = 'Password123!';

  let userATokens;
  let userBTokens;
  let verificationToken;
  let profileId;
  let giftId;
  let occasionId;
  let senderId;
  let moneyId1;
  let moneyId2;
  let secondProfileId;

  await t.test('GET / returns public API status and welcome message', async () => {
    const res = await fetch(`${rootUrl}/`);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.success, true);
    assert.equal(data.name, 'GiftMimo API');
    assert.equal(data.version, 'v1');
    assert.equal(data.status, 'running');
    assert.equal(typeof data.message, 'string');
  });

  await t.test('GET /health returns ok for Render health monitoring without DB ping', async () => {
    const res = await fetch(`${rootUrl}/health`);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.success, true);
    assert.equal(data.status, 'ok');
    assert.equal(data.service, 'giftmimo-api');
  });

  await t.test('GET /health returns ok without DB ping', async () => {
    const { status, data } = await apiJson('/health');
    assert.equal(status, 200);
    assert.equal(data.success, true);
    assert.equal(data.data.status, 'ok');
    assert.equal(typeof data.data.integrations.googleAuthConfigured, 'boolean');
    assert.equal(typeof data.data.integrations.emailConfigured, 'boolean');
  });

  await t.test('POST /auth/register rejects invalid payload', async () => {
    const { status, data } = await apiJson('/auth/register', {
      method: 'POST',
      body: { fullName: '', email: 'not-an-email', password: '123' },
    });
    assert.equal(status, 400);
    assert.equal(data.success, false);
    assert.equal(data.error.code, 'VALIDATION_ERROR');
  });

  await t.test('Mandatory 6-digit OTP verification flow: register, change email, cooldown, wrong/expired/max attempts, verify, duplicate check', async () => {
    // 1. Register creates pending unverified account without issuing session tokens
    const reg = await apiJson('/auth/register', {
      method: 'POST',
      body: { fullName: 'Priya Sharma', email: initialUserAEmail, password },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.data.requiresEmailVerification, true);
    assert.equal(reg.data.data.tokens, undefined);
    assert.ok(reg.data.data.verificationToken);
    verificationToken = reg.data.data.verificationToken;

    // 2. Unverified login is blocked with 403 EMAIL_NOT_VERIFIED
    const unverifiedLogin = await apiJson('/auth/login', {
      method: 'POST',
      body: { email: initialUserAEmail, password },
    });
    assert.equal(unverifiedLogin.status, 403);
    assert.equal(unverifiedLogin.data.error.code, 'EMAIL_NOT_VERIFIED');

    // 3. Seed active OTP on initial email, then change email -> previous OTP must be invalidated
    const oldOtpRecord = await issueDeterministicTestOtp(initialUserAEmail, '111222');

    // Cooldown enforced when resending immediately after a newly created token
    const cooldownRes = await apiJson('/auth/resend-verification', {
      method: 'POST',
      body: { email: initialUserAEmail },
    });
    assert.equal(cooldownRes.status, 429);
    assert.equal(cooldownRes.data.error.code, 'OTP_COOLDOWN');

    const changed = await apiJson('/auth/change-verification-email', {
      method: 'POST',
      body: { verificationToken, newEmail: userAEmail },
    });
    assert.equal(changed.status, 200);
    assert.equal(changed.data.data.email, userAEmail);
    verificationToken = changed.data.data.verificationToken;

    const reloadedOldOtp = await prisma.emailVerificationToken.findUnique({
      where: { id: oldOtpRecord.id },
    });
    assert.ok(reloadedOldOtp.invalidatedAt);

    // 4. Old email can no longer verify
    const verifyOldEmail = await apiJson('/auth/verify-email', {
      method: 'POST',
      body: { email: initialUserAEmail, otp: '111222' },
    });
    assert.equal(verifyOldEmail.status, 400);

    // 5. Expired OTP check
    const expiredRec = await issueDeterministicTestOtp(userAEmail, '222333');
    await prisma.emailVerificationToken.update({
      where: { id: expiredRec.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expiredAttempt = await apiJson('/auth/verify-email', {
      method: 'POST',
      body: { email: userAEmail, otp: '222333' },
    });
    assert.equal(expiredAttempt.status, 400);
    assert.equal(expiredAttempt.data.error.code, 'OTP_EXPIRED');

    // 6. Incorrect OTP attempts up to max 5 -> 5th locks/invalidates the OTP
    await issueDeterministicTestOtp(userAEmail, '482913');
    for (let i = 1; i <= 4; i++) {
      const wrong = await apiJson('/auth/verify-email', {
        method: 'POST',
        body: { email: userAEmail, otp: '000000' },
      });
      assert.equal(wrong.status, 400);
      assert.equal(wrong.data.error.code, 'INVALID_OTP');
      assert.equal(wrong.data.error.details.attemptsRemaining, 5 - i);
    }
    const fifthWrong = await apiJson('/auth/verify-email', {
      method: 'POST',
      body: { email: userAEmail, otp: '000000' },
    });
    assert.equal(fifthWrong.status, 429);
    assert.equal(fifthWrong.data.error.code, 'OTP_MAX_ATTEMPTS');

    // Even the real OTP cannot be used once max attempts exceeded
    const afterLock = await apiJson('/auth/verify-email', {
      method: 'POST',
      body: { email: userAEmail, otp: '482913' },
    });
    assert.equal(afterLock.status, 400);

    // 7. Issue fresh OTP -> previous OTP invalidated -> verify succeeds and issues tokens
    const firstFresh = await issueDeterministicTestOtp(userAEmail, '555666');
    await issueDeterministicTestOtp(userAEmail, '739104');
    const firstReloaded = await prisma.emailVerificationToken.findUnique({
      where: { id: firstFresh.id },
    });
    assert.ok(firstReloaded.invalidatedAt);

    const verified = await apiJson('/auth/verify-email', {
      method: 'POST',
      body: { email: userAEmail, otp: '739104' },
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.data.data.user.emailVerified, true);
    assert.ok(verified.data.data.tokens.accessToken);
    assert.ok(verified.data.data.tokens.refreshToken);
    userATokens = verified.data.data.tokens;

    // 8. Duplicate verification is prevented
    const duplicateVerify = await apiJson('/auth/verify-email', {
      method: 'POST',
      body: { email: userAEmail, otp: '739104' },
    });
    assert.equal(duplicateVerify.status, 409);
    assert.equal(duplicateVerify.data.error.code, 'ALREADY_VERIFIED');

    // 9. Login and /users/me succeed once verified
    const login = await apiJson('/auth/login', {
      method: 'POST',
      body: { email: userAEmail, password },
    });
    assert.equal(login.status, 200);
    userATokens = login.data.data.tokens;

    const me = await apiJson('/users/me', { token: userATokens.accessToken });
    assert.equal(me.status, 200);
    assert.equal(me.data.data.user.fullName, 'Priya Sharma');
  });

  await t.test('POST /auth/refresh rotates tokens and detects reuse', async () => {
    const firstRefresh = userATokens.refreshToken;
    const rotated = await apiJson('/auth/refresh', {
      method: 'POST',
      body: { refreshToken: firstRefresh },
    });
    assert.equal(rotated.status, 200);
    assert.notEqual(rotated.data.data.tokens.refreshToken, firstRefresh);
    userATokens = rotated.data.data.tokens;

    const reuse = await apiJson('/auth/refresh', {
      method: 'POST',
      body: { refreshToken: firstRefresh },
    });
    assert.equal(reuse.status, 401);
    assert.equal(reuse.data.error.code, 'TOKEN_REUSE_DETECTED');

    const relogin = await apiJson('/auth/login', {
      method: 'POST',
      body: { email: userAEmail, password },
    });
    assert.equal(relogin.status, 200);
    userATokens = relogin.data.data.tokens;
  });

  await t.test('Forgot password 6-digit OTP flow: anti-enumeration, cooldown, expired/wrong/max attempts, purpose isolation, single-use resetToken, and session revocation', async () => {
    const unknownEmail = `unknown.${suffix}@example.com`;
    const newPassword = 'NewPassword456!';

    // 1. Unknown email returns uniform 200 without leaking existence, and enforces 60s cooldown
    const unknownFirst = await apiJson('/auth/forgot-password', {
      method: 'POST',
      body: { email: unknownEmail },
    });
    assert.equal(unknownFirst.status, 200);
    assert.equal(unknownFirst.data.data.resetToken, undefined);

    const unknownCooldown = await apiJson('/auth/forgot-password', {
      method: 'POST',
      body: { email: unknownEmail },
    });
    assert.equal(unknownCooldown.status, 429);
    assert.equal(unknownCooldown.data.error.code, 'OTP_COOLDOWN');

    // 2. Real user forgot-password issues OTP (and enforces 60s cooldown)
    const forgotRes = await apiJson('/auth/forgot-password', {
      method: 'POST',
      body: { email: userAEmail },
    });
    assert.equal(forgotRes.status, 200);
    assert.equal(forgotRes.data.data.resetToken, undefined);

    const cooldownRes = await apiJson('/auth/forgot-password', {
      method: 'POST',
      body: { email: userAEmail },
    });
    assert.equal(cooldownRes.status, 429);
    assert.equal(cooldownRes.data.error.code, 'OTP_COOLDOWN');

    // 3. Cannot reset password directly without verified resetToken
    const bypassAttempt = await apiJson('/auth/reset-password', {
      method: 'POST',
      body: { resetToken: 'a'.repeat(64), newPassword },
    });
    assert.equal(bypassAttempt.status, 400);
    assert.equal(bypassAttempt.data.error.code, 'INVALID_RESET_TOKEN');

    // 4. Expired OTP fails
    const expiredReset = await issueDeterministicResetOtp(userAEmail, '135790');
    await prisma.passwordResetToken.update({
      where: { id: expiredReset.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expiredVerify = await apiJson('/auth/verify-reset-otp', {
      method: 'POST',
      body: { email: userAEmail, otp: '135790' },
    });
    assert.equal(expiredVerify.status, 400);
    assert.equal(expiredVerify.data.error.code, 'OTP_EXPIRED');

    // 5. Wrong OTP attempts up to max 5 -> locks OTP
    await issueDeterministicResetOtp(userAEmail, '246810');
    for (let i = 1; i <= 4; i++) {
      const wrong = await apiJson('/auth/verify-reset-otp', {
        method: 'POST',
        body: { email: userAEmail, otp: '999999' },
      });
      assert.equal(wrong.status, 400);
      assert.equal(wrong.data.error.code, 'INVALID_OTP');
      assert.equal(wrong.data.error.details.attemptsRemaining, 5 - i);
    }
    const fifthWrong = await apiJson('/auth/verify-reset-otp', {
      method: 'POST',
      body: { email: userAEmail, otp: '999999' },
    });
    assert.equal(fifthWrong.status, 429);
    assert.equal(fifthWrong.data.error.code, 'OTP_MAX_ATTEMPTS');

    // Real OTP is unusable after max attempts lock
    const afterLock = await apiJson('/auth/verify-reset-otp', {
      method: 'POST',
      body: { email: userAEmail, otp: '246810' },
    });
    assert.equal(afterLock.status, 400);

    // 6. Issuing a fresh OTP invalidates prior OTP; email_verification OTP cannot satisfy password_reset
    const staleOtp = await issueDeterministicResetOtp(userAEmail, '333444');
    await issueDeterministicTestOtp(userAEmail, '777888');
    const crossPurposeVerify = await apiJson('/auth/verify-reset-otp', {
      method: 'POST',
      body: { email: userAEmail, otp: '777888' },
    });
    assert.equal(crossPurposeVerify.status, 400);

    await issueDeterministicResetOtp(userAEmail, '852963');
    const reloadedStale = await prisma.passwordResetToken.findUnique({
      where: { id: staleOtp.id },
    });
    assert.ok(reloadedStale.invalidatedAt);

    // 7. Verify 6-digit OTP returns single-use resetToken and OTP cannot be reused
    const verifiedReset = await apiJson('/auth/verify-reset-otp', {
      method: 'POST',
      body: { email: userAEmail, otp: '852963' },
    });
    assert.equal(verifiedReset.status, 200);
    assert.ok(verifiedReset.data.data.resetToken);
    const resetToken = verifiedReset.data.data.resetToken;

    const reuseOtp = await apiJson('/auth/verify-reset-otp', {
      method: 'POST',
      body: { email: userAEmail, otp: '852963' },
    });
    assert.equal(reuseOtp.status, 400);

    // 8. Reset password succeeds, revokes prior refresh tokens, prevents resetToken reuse
    const oldRefreshToken = userATokens.refreshToken;
    const resetRes = await apiJson('/auth/reset-password', {
      method: 'POST',
      body: { resetToken, newPassword },
    });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.data.data.reset, true);

    const reuseResetToken = await apiJson('/auth/reset-password', {
      method: 'POST',
      body: { resetToken, newPassword: 'AnotherPassword789!' },
    });
    assert.equal(reuseResetToken.status, 400);
    assert.equal(reuseResetToken.data.error.code, 'INVALID_RESET_TOKEN');

    const revokedRefresh = await apiJson('/auth/refresh', {
      method: 'POST',
      body: { refreshToken: oldRefreshToken },
    });
    assert.equal(revokedRefresh.status, 401);

    // 9. Old password fails, new password succeeds
    const oldLogin = await apiJson('/auth/login', {
      method: 'POST',
      body: { email: userAEmail, password },
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await apiJson('/auth/login', {
      method: 'POST',
      body: { email: userAEmail, password: newPassword },
    });
    assert.equal(newLogin.status, 200);
    userATokens = newLogin.data.data.tokens;
  });

  await t.test('POST /auth/google rejects invalid token (or returns 503 if unconfigured)', async () => {
    const { status, data } = await apiJson('/auth/google', {
      method: 'POST',
      body: { idToken: 'fake-token-longer-than-10-chars' },
    });
    assert.ok(
      (status === 401 && data.error.code === 'INVALID_GOOGLE_TOKEN') ||
        (status === 503 && data.error.code === 'GOOGLE_AUTH_NOT_CONFIGURED')
    );
  });

  await t.test('Family Profile CRUD works for User A', async () => {
    const created = await apiJson('/family-profiles', {
      method: 'POST',
      token: userATokens.accessToken,
      body: { name: 'Aarav', type: 'CHILD' },
    });
    assert.equal(created.status, 201);
    profileId = created.data.data.profile.id;

    const list = await apiJson('/family-profiles', { token: userATokens.accessToken });
    assert.equal(list.status, 200);
    assert.equal(list.data.data.profiles.length, 1);
  });

  await t.test('POST /gifts rejects spoofed non-image buffer', async () => {
    const form = new FormData();
    form.append('image', new Blob(['not an image payload'], { type: 'image/jpeg' }), 'fake.jpg');
    const res = await fetch(`${baseUrl}/gifts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userATokens.accessToken}` },
      body: form,
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.error.code, 'INVALID_IMAGE_CONTENT');
  });

  await t.test('POST /gifts uploads to Cloudinary, creates sender & occasion, returns signed URLs', async () => {
    const png = await createSamplePngBuffer();
    const form = new FormData();
    form.append('image', new Blob([png], { type: 'image/png' }), 'teddy.png');
    form.append('title', 'Teddy bear');
    form.append('senderName', 'Nani');
    form.append('occasionName', 'First Birthday');
    form.append('familyProfileId', profileId);
    form.append('category', 'Toys');
    form.append('notes', 'Brought from Delhi');

    const res = await fetch(`${baseUrl}/gifts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userATokens.accessToken}` },
      body: form,
    });
    const body = await res.json();
    assert.equal(res.status, 201);
    const gift = body.data.gift;
    giftId = gift.id;
    senderId = gift.sender.id;
    occasionId = gift.occasion.id;

    assert.equal(gift.title, 'Teddy bear');
    assert.equal(gift.sender.name, 'Nani');
    assert.equal(gift.occasion.name, 'First Birthday');
    assert.ok(gift.imageUrl.includes('/authenticated/'));
    assert.ok(gift.imageUrl.includes('/s--'));
    assert.ok(gift.thumbnailUrl.includes('/s--'));

    const imgFetch = await fetch(gift.thumbnailUrl);
    assert.equal(imgFetch.status, 200);
  });

  await t.test('GET /gifts supports search, filtering, and sender/occasion detail routes', async () => {
    const searchRes = await apiJson('/gifts?q=Nani', { token: userATokens.accessToken });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.data.length, 1);

    const occRes = await apiJson(`/occasions/${occasionId}`, { token: userATokens.accessToken });
    assert.equal(occRes.status, 200);
    assert.equal(occRes.data.data.gifts.length, 1);
    assert.equal(occRes.data.data.occasion.giftsCount, 1);
    assert.equal(occRes.data.data.occasion.totalMoneyPaise, 0);
    assert.equal(occRes.data.data.occasion.familyProfiles.length, 1);
    assert.equal(occRes.data.data.occasion.familyProfiles[0].id, profileId);
    assert.equal(occRes.data.data.moneyGifts.length, 0);

    const senderRes = await apiJson(`/senders/${senderId}`, { token: userATokens.accessToken });
    assert.equal(senderRes.status, 200);
    assert.equal(senderRes.data.data.gifts.length, 1);
  });

  await t.test('Cross-account isolation blocks User B from User A resources', async () => {
    const regB = await apiJson('/auth/register', {
      method: 'POST',
      body: { fullName: 'Rahul Verma', email: userBEmail, password },
    });
    assert.equal(regB.status, 201);

    await issueDeterministicTestOtp(userBEmail, '619402');
    const verifyB = await apiJson('/auth/verify-email', {
      method: 'POST',
      body: { email: userBEmail, otp: '619402' },
    });
    assert.equal(verifyB.status, 200);
    userBTokens = verifyB.data.data.tokens;

    const getGift = await apiJson(`/gifts/${giftId}`, { token: userBTokens.accessToken });
    assert.equal(getGift.status, 404);

    const delGift = await apiJson(`/gifts/${giftId}`, {
      method: 'DELETE',
      token: userBTokens.accessToken,
    });
    assert.equal(delGift.status, 404);

    const getOccasion = await apiJson(`/occasions/${occasionId}`, {
      token: userBTokens.accessToken,
    });
    assert.equal(getOccasion.status, 404);

    const getSender = await apiJson(`/senders/${senderId}`, { token: userBTokens.accessToken });
    assert.equal(getSender.status, 404);
  });

  await t.test('PATCH /gifts/:id updates metadata and replaces image cleanly', async () => {
    const newPng = await createSamplePngBuffer({ r: 37, g: 133, b: 90 });
    const form = new FormData();
    form.append('image', new Blob([newPng], { type: 'image/png' }), 'teddy-v2.png');
    form.append('title', 'Soft Plush Teddy Bear');

    const res = await fetch(`${baseUrl}/gifts/${giftId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${userATokens.accessToken}` },
      body: form,
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.data.gift.title, 'Soft Plush Teddy Bear');
  });

  await t.test('Money gift CRUD, exact paise precision, totals, search/filtering, and isolation', async () => {
    // Reject invalid money payloads (0, negative, >2 decimals, missing sender)
    const invalidAmt = await apiJson('/money', {
      method: 'POST',
      token: userATokens.accessToken,
      body: { amount: '12.345', senderName: 'Nani' },
    });
    assert.equal(invalidAmt.status, 400);
    assert.equal(invalidAmt.data.error.code, 'VALIDATION_ERROR');

    const zeroAmt = await apiJson('/money', {
      method: 'POST',
      token: userATokens.accessToken,
      body: { amountPaise: 0, senderName: 'Nani' },
    });
    assert.equal(zeroAmt.status, 400);

    // Create first money gift (₹1,500.50 -> 150050 paise without float error)
    const create1 = await apiJson('/money', {
      method: 'POST',
      token: userATokens.accessToken,
      body: {
        amount: '1,500.50',
        senderName: 'Nani',
        relationship: 'Grandmother',
        familyProfileId: profileId,
        occasionName: 'Eid',
        receivedDate: '2026-04-10T10:00:00.000Z',
        notes: 'Eidi blessing',
      },
    });
    assert.equal(create1.status, 201);
    assert.equal(create1.data.data.moneyGift.amountPaise, 150050);
    moneyId1 = create1.data.data.moneyGift.id;

    // Create second money gift from the SAME sender ("Nani") for a new child profile ("Zoya")
    const create2 = await apiJson('/money', {
      method: 'POST',
      token: userATokens.accessToken,
      body: {
        amountPaise: 50000, // ₹500
        senderName: 'Nani',
        relationship: 'Grandmother',
        recipientName: 'Zoya',
        occasionName: 'First Birthday',
        receivedDate: '2026-04-15T12:00:00.000Z',
      },
    });
    assert.equal(create2.status, 201);
    moneyId2 = create2.data.data.moneyGift.id;
    secondProfileId = create2.data.data.moneyGift.familyProfile.id;
    assert.equal(create2.data.data.moneyGift.familyProfile.name, 'Zoya');

    // Physical gifts remain strictly separate (only 1 physical gift)
    const physicalGifts = await apiJson('/gifts', { token: userATokens.accessToken });
    assert.equal(physicalGifts.data.pagination.total, 1);

    // Summary totals & per-recipient breakdown match exact paise
    const summary1 = await apiJson('/money/summary', { token: userATokens.accessToken });
    assert.equal(summary1.status, 200);
    assert.equal(summary1.data.data.summary.totalPaise, 200050);
    assert.equal(summary1.data.data.summary.totalCount, 2);
    const zoyaRow = summary1.data.data.summary.byRecipient.find(
      (r) => r.familyProfileId === secondProfileId
    );
    assert.equal(zoyaRow.totalPaise, 50000);

    // Search and filters (recipient, occasion, date range)
    const byRecipient = await apiJson(`/money?familyProfileId=${secondProfileId}`, {
      token: userATokens.accessToken,
    });
    assert.equal(byRecipient.status, 200);
    assert.equal(byRecipient.data.data.length, 1);
    assert.equal(byRecipient.data.data[0].id, moneyId2);

    const byDate = await apiJson('/money?fromDate=2026-04-12&toDate=2026-04-20&q=Eidi', {
      token: userATokens.accessToken,
    });
    assert.equal(byDate.status, 200);
    assert.equal(byDate.data.data.length, 0);

    const byDateMatch = await apiJson('/money?fromDate=2026-04-01&toDate=2026-04-12&q=Eidi', {
      token: userATokens.accessToken,
    });
    assert.equal(byDateMatch.status, 200);
    assert.equal(byDateMatch.data.data.length, 1);

    // Cross-account isolation blocks User B from User A money records
    const getOther = await apiJson(`/money/${moneyId1}`, { token: userBTokens.accessToken });
    assert.equal(getOther.status, 404);
    const patchOther = await apiJson(`/money/${moneyId1}`, {
      method: 'PATCH',
      token: userBTokens.accessToken,
      body: { amountPaise: 100 },
    });
    assert.equal(patchOther.status, 404);
    const delOther = await apiJson(`/money/${moneyId1}`, {
      method: 'DELETE',
      token: userBTokens.accessToken,
    });
    assert.equal(delOther.status, 404);
    const summaryB = await apiJson('/money/summary', { token: userBTokens.accessToken });
    assert.equal(summaryB.data.data.summary.totalPaise, 0);

    // Edit record updates totals automatically (₹1,500.50 -> ₹2,100.00 = 210000 paise)
    const patch1 = await apiJson(`/money/${moneyId1}`, {
      method: 'PATCH',
      token: userATokens.accessToken,
      body: { amount: '2100', notes: 'Updated Eidi note' },
    });
    assert.equal(patch1.status, 200);
    assert.equal(patch1.data.data.moneyGift.amountPaise, 210000);

    const summaryAfterEdit = await apiJson('/money/summary', { token: userATokens.accessToken });
    assert.equal(summaryAfterEdit.data.data.summary.totalPaise, 260000);

    // Occasions list & detail include total money, associated family members, gift photos, and money records
    const occasionsList = await apiJson(`/occasions?familyProfileId=${secondProfileId}`, {
      token: userATokens.accessToken,
    });
    assert.equal(occasionsList.status, 200);
    assert.equal(occasionsList.data.data.occasions.length, 1);
    const birthdayOcc = occasionsList.data.data.occasions[0];
    assert.equal(birthdayOcc.id, occasionId);
    assert.equal(birthdayOcc.giftsCount, 1);
    assert.equal(birthdayOcc.moneyCount, 1);
    assert.equal(birthdayOcc.totalMoneyPaise, 50000);
    assert.equal(birthdayOcc.familyProfiles.length, 2);
    assert.equal(birthdayOcc.giftThumbnails.length, 1);
    assert.equal(birthdayOcc.recentMoneyGifts.length, 1);

    const occasionDetailWithMoney = await apiJson(`/occasions/${occasionId}`, {
      token: userATokens.accessToken,
    });
    assert.equal(occasionDetailWithMoney.status, 200);
    assert.equal(occasionDetailWithMoney.data.data.occasion.totalMoneyPaise, 50000);
    assert.equal(occasionDetailWithMoney.data.data.gifts.length, 1);
    assert.equal(occasionDetailWithMoney.data.data.moneyGifts.length, 1);
    assert.equal(occasionDetailWithMoney.data.data.moneyGifts[0].id, moneyId2);

    // Delete record updates totals automatically
    const del2 = await apiJson(`/money/${moneyId2}`, {
      method: 'DELETE',
      token: userATokens.accessToken,
    });
    assert.equal(del2.status, 200);

    const summaryAfterDelete = await apiJson('/money/summary', {
      token: userATokens.accessToken,
    });
    assert.equal(summaryAfterDelete.data.data.summary.totalPaise, 210000);
    assert.equal(summaryAfterDelete.data.data.summary.totalCount, 1);
  });

  await t.test('DELETE /gifts/:id and DELETE /users/me clean up test accounts and assets', async () => {
    const delGift = await apiJson(`/gifts/${giftId}`, {
      method: 'DELETE',
      token: userATokens.accessToken,
    });
    assert.equal(delGift.status, 200);

    const delA = await apiJson('/users/me', {
      method: 'DELETE',
      token: userATokens.accessToken,
    });
    assert.equal(delA.status, 200);

    const delB = await apiJson('/users/me', {
      method: 'DELETE',
      token: userBTokens.accessToken,
    });
    assert.equal(delB.status, 200);
  });
});
