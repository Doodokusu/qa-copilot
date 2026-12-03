/**
 * Kritik PII türleri için algoritmik checksum doğrulayıcıları.
 *
 * Neden checksum kullanıyoruz?
 * Sadece "\d{11}" veya "\d{16}" regex'i kullanmak; 11 haneli sipariş numaralarını,
 * 16 haneli kargo takip kodlarını veya zaman damgalarını yanlışlıkla maskeler (false positive).
 * Checksum doğrulaması sayesinde gerçek PII yakalanırken iş verisi bozulmaz.
 */

/**
 * Türkiye Cumhuriyeti Kimlik Numarası (TCKN) algoritmik doğrulaması:
 * - 11 rakamdan oluşur, 0 ile başlayamaz.
 * - 10. hane: ((tek sıra toplamı * 7) - çift sıra toplamı) mod 10
 * - 11. hane: ilk 10 hanenin toplamı mod 10
 */
export function isValidTckn(value: string): boolean {
  if (!/^[1-9]\d{10}$/.test(value)) return false;
  const digits = Array.from(value, Number);
  const oddSum = digits[0]! + digits[2]! + digits[4]! + digits[6]! + digits[8]!;
  const evenSum = digits[1]! + digits[3]! + digits[5]! + digits[7]!;
  const d10 = (((oddSum * 7 - evenSum) % 10) + 10) % 10;
  if (digits[9] !== d10) return false;
  const first10Sum = digits.slice(0, 10).reduce((acc, n) => acc + n, 0);
  return digits[10] === first10Sum % 10;
}

/**
 * Türkiye IBAN (TR + 24 alfanümerik = 26 karakter) ISO 7064 Mod-97 doğrulaması.
 */
export function isValidTrIban(raw: string): boolean {
  const compact = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^TR\d{2}[0-9A-Z]{22}$/.test(compact)) return false;

  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;

  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    const expanded = code >= 65 && code <= 90 ? String(code - 55) : ch;
    for (const digitChar of expanded) {
      remainder = (remainder * 10 + Number(digitChar)) % 97;
    }
  }

  return remainder === 1;
}

/**
 * Ödeme kartları (13–19 hane) için ISO/IEC 7812 Luhn algoritması doğrulaması.
 */
export function isValidLuhn(raw: string): boolean {
  const digits = raw.replace(/[\s-]+/g, '');
  if (!/^\d{13,19}$/.test(digits)) return false;

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (shouldDouble) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}
