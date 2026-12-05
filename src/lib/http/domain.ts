/** "www.acme.co.uk" to "acme.co.uk", "careers.acme.com" to "acme.com": the part a posting would mention. */
export function siteDomain(host: string): string {
  const labels = host
    .toLowerCase()
    .replace(/^www\./, "")
    .split(".");
  const twoPartSuffix = labels.length >= 3 && /^(co|com|org|net|ac|gov)$/.test(labels[labels.length - 2]);
  return labels.slice(twoPartSuffix ? -3 : -2).join(".");
}
