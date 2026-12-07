/**
 * Jira proje arama metni katlama. `toLocaleLowerCase('tr')` büyük `I`'yı noktasız `ı` yapar: "DPI - Inventory"
 * adı "tcı - ınflight" olur ve kullanıcının yazdığı "dpi" / "inventory" eşleşmez. Burada Türkçe ve İngilizce
 * i-varyantlarının hepsi (`I`, `İ`, `ı`, `i`) tek `i`'ye katlanır; diğer harfler yerel ayardan bağımsız küçültülür.
 */
export function foldProjectSearchText(value: string): string {
  return value
    .trim()
    .replace(/[Iİı]/g, 'i')
    .toLowerCase()
    .replace(/i̇/g, 'i') // "İ".toLowerCase() ayrık nokta bırakabilir
    .replace(/\s+/g, ' ');
}

/** Proje anahtarında veya adında (katlanmış) sorgu geçiyor mu. Sorgu katlanmış olarak verilmelidir. */
export function projectMatchesFoldedQuery(project: { key: string; name: string }, foldedQuery: string): boolean {
  if (!foldedQuery) return true;
  return foldProjectSearchText(project.key).includes(foldedQuery) || foldProjectSearchText(project.name).includes(foldedQuery);
}
