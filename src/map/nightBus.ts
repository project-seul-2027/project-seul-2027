/** Kakao restituisce a volte più numeri per la stessa tratta. Solo N + cifre è un bus notturno di Seul. */
export const nightBusNames = (names: readonly string[]): string[] =>
  [...new Set(names.flatMap(name => name.split('/')).map(name => name.trim().toUpperCase()).filter(name => /^N\d{2,4}$/.test(name)))];
