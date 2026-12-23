/**
 * Lê uma lista escrita ou colada, com um item por linha: "5 cx de saco interno".
 * O número do começo vira a quantidade; sem número, fica null.
 */
export function parseItems(text) {
  return text.split('\n')
    .map((line) => line.replace(/[\u200B-\u200F\u2060\uFEFF]/g, '').replace(/^[\s•·*–-]+/, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((line) => {
      const match = line.match(/^(\d+(?:[.,]\d+)*)(?: ?x)? (.+)$/i);
      const quantity = match ? Number(match[1].replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.')) : NaN;
      return Number.isFinite(quantity) ? { quantity, description: match[2] } : { quantity: null, description: line };
    });
}
