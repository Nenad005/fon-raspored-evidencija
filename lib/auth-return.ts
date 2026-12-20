// Only QR attendance pages may override the normal post-login destination.
export function attendanceReturn(value: unknown) {
  return typeof value === "string" && /^\/prisustvo\/[1-9]\d*\/[A-Za-z0-9_-]{43}$/.test(value) ? value : "";
}
