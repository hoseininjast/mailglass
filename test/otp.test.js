import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findOtp } from '../extension/src/lib/otp.js';

const otp = (title, summary = '') => findOtp({ title, summary });

test('common English formats', () => {
  assert.equal(otp('Your verification code', 'Use 482913 to sign in. It expires in 10 minutes.'), '482913');
  assert.equal(otp('G-123456 is your Google verification code'), '123456');
  assert.equal(otp('Your login code: 482 913'), '482913');
  assert.equal(otp('Security code', 'Enter 7302-1185 to continue'), '73021185');
  assert.equal(otp('1234 is your PIN'), '1234');
});

test('Persian text and digits', () => {
  assert.equal(otp('کد تأیید شما', 'کد ورود: ۵۸۲۹۱۴'), '582914');
  assert.equal(otp('رمز یکبار مصرف ۴۸۲۹۱۳ می‌باشد'), '482913');
});

test('no code keyword, no answer', () => {
  assert.equal(otp('Invoice 448812 for March', 'Total due 120'), '');
  assert.equal(otp('Dinner on Friday?', 'Call me at 5551234'), '');
});

test('years, prices, times and decimals are not codes', () => {
  assert.equal(otp('Your code for the 2026 conference'), '');
  assert.equal(otp('Promo code inside', 'Save 1500 $ today'), '');
  assert.equal(otp('Login alert', 'New sign-in at 10:45 from 192.168.1.20'), '');
  assert.equal(otp('Your code', 'Expires 2026, code 9921'), '9921');
});
