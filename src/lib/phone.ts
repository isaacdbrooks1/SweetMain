// US phone numbers: owners type them any way they like; we keep the 10 digits.

// "(541) 555-0123", "541.555.0123" or "+1 541 555 0123" all become "5415550123".
// Returns null if it isn't a 10-digit number.
export function cleanPhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? digits : null;
}

// "5415550123" becomes "(541) 555-0123".
export function formatPhone(digits: string): string {
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function telLink(digits: string): string {
  return `tel:+1${digits}`;
}
