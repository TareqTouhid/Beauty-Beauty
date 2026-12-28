// lib/booking.js as a browser script, so the app page plans appointments with the same code the server enforces.
export function browserRules(source) {
  const body = source.replace(/\r\n/g, '\n').replace(/^export /gm, '');
  return `window.BBRules=(function(){\n${body}\nreturn{planSlot,listSlots,validateBooking,LATE_GRACE_MIN};})();`;
}
