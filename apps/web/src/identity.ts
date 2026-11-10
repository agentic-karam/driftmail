const KEY = "driftmail.device.v1";
/** Anonymous device identity: a random id kept on the device until the player signs in. */
export function deviceId(): string {
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(KEY, id);
  }
  return id;
}
