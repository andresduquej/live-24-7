// Firma del acceso desde la tienda al editor de Live (A8).
import { createHmac } from "node:crypto";

export const SSO_MAX_SECONDS = 120;

/** HMAC-SHA256 hex de «sso.<marca>.<exp>.<nonce>» con LIVE_SSO_SECRETO. */
export function ssoSignature(secret: string, marca: string, exp: string, nonce: string) {
  return createHmac("sha256", secret).update(`sso.${marca}.${exp}.${nonce}`).digest("hex");
}
