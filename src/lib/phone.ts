// Pakistani mobile numbers: 03XX XXXXXXX (11 digits), also typed as +92 3XX XXXXXXX, 92..., 0092... or 3XX....
// Checkout refuses anything else, so a number with a digit missing or extra never reaches an order.

function mobileDigits(input: string) {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("0092")) digits = digits.slice(4);
  else if (digits.startsWith("92") && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

/** The number as 03XXXXXXXXX, or null when it is not a Pakistani mobile number. */
export function normalizePkMobile(input?: string | null): string | null {
  const digits = mobileDigits(String(input ?? ""));
  return /^3\d{9}$/.test(digits) ? `0${digits}` : null;
}

/** 03001234567 → "0300 1234567", easy to read back. */
export function formatPkMobile(normalized: string) {
  return `${normalized.slice(0, 4)} ${normalized.slice(4)}`;
}

/** Why the number is not accepted, in words a shopper understands; null when it is fine. */
export function phoneProblem(input?: string | null): string | null {
  const raw = String(input ?? "").trim();
  if (!raw) return "Please enter your mobile number.";
  if (normalizePkMobile(raw)) return null;
  if (/[a-z]/i.test(raw)) return "A mobile number has digits only, like 0300 1234567.";
  let digits = mobileDigits(raw);
  // +92 with a digit missing or extra: count it the way it is written with a 0 in front.
  if (digits.startsWith("923")) digits = digits.slice(2);
  if (digits && !digits.startsWith("3")) return "Enter a mobile number that starts with 03, like 0300 1234567.";
  const typed = digits.length + 1; // with the leading 0
  return `A mobile number has 11 digits, like 0300 1234567. You typed ${typed}. Please check it.`;
}
