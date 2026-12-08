/**
 * Find a one-time code (OTP) in a message's subject + snippet, so it can be
 * copied without opening the mail. Only answers when the text talks about a
 * code (English or Persian keywords); otherwise returns ''.
 */

const KEYWORD = /\b(otp|code|passcode|pin|verification|verify|one[- ]time|2fa|login|sign[- ]in|security)\b|کد|رمز|تأیید|تایید|یکبار|ورود/i;
// 4–8 digits, or two groups of 3–4 split by a space or dash ("482 913", "G-123456" → 123456).
const CANDIDATE = /(?<![\d.,:/])(\d{3,4}[ -]\d{3,4}|\d{4,8})(?![\d.,:/%]|\s?(?:%|\$|€|£|تومان|ریال|usd|eur))/gi;

/** Persian and Arabic-Indic digits to ASCII. @param {string} s */
function asciiDigits(s) {
  return s.replace(/[۰-۹٠-٩]/g, (d) => String((d.charCodeAt(0) & 0xf)));
}

/**
 * @param {{ title?: string, summary?: string }} entry
 * @returns {string} The code, digits only, or ''
 */
export function findOtp(entry) {
  const text = asciiDigits(`${entry.title || ''} \n ${entry.summary || ''}`);
  const kw = KEYWORD.exec(text);
  if (!kw) return '';
  const found = [...text.matchAll(CANDIDATE)]
    .map((m) => ({ at: m.index, code: m[1].replace(/[ -]/g, '') }))
    .filter((c) => c.code.length >= 4 && c.code.length <= 8)
    // A lone 19xx/20xx is far more often a year than a code.
    .filter((c) => !(c.code.length === 4 && /^(19|20)\d\d$/.test(c.code)));
  if (!found.length) return '';
  // Prefer the first number after the keyword ("Your code is 123456"), else the nearest before it.
  return (found.find((c) => c.at >= kw.index) || found[found.length - 1]).code;
}
