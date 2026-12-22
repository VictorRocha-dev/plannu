/** A schema.org block for search engines. `<` is escaped so no text in the data can close the script tag. A data block does not run, so the CSP nonce is not needed. */
export function JsonLd({ data }: { data: object | null }) {
  if (!data) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
