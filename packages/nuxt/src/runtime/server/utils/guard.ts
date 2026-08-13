/** Whether a POSTed RPC method may be forwarded to the MSMP client. */
export function isAllowed(
  method: string,
  allowedMethods: string[] | "*",
  denyMethods: string[],
): boolean {
  if (!method.startsWith("minecraft:")) return false;
  if (denyMethods.includes(method)) return false;
  if (allowedMethods === "*") return true;
  return allowedMethods.includes(method);
}
