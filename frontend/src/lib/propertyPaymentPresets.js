/**
 * Copy only payment details from a saved source property or shared invoice profile.
 * The receiving property's identity (name/address) and invoice branding are not copied.
 * Returning a new object ensures cancelling the edit does not change the source or target.
 */
export const PROPERTY_PAYMENT_COPY_FIELDS = Object.freeze([
  "payment_bank_name",
  "payment_account_number",
  "payment_account_holder",
  "payment_transfer_note",
  "payment_qr_image",
  "payment_notes",
]);

export function copyPropertyPaymentDetails(currentProperty, savedSource) {
  const updated = { ...currentProperty };
  for (const field of PROPERTY_PAYMENT_COPY_FIELDS) {
    // Empty strings are intentional: do not leave a stale QR, note or bank detail.
    updated[field] = String(savedSource?.[field] ?? "");
  }
  return updated;
}
