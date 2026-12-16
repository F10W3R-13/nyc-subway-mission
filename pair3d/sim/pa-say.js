// What the train announcer says, built from the subway facts (net.js), so any trip has its announcements.
// The same few sentence shapes the recorded lines use: pa-audio.js plays a recorded line when it has one.
import { STATIONS, LINES, linesAt, complexOf } from './net.js';

const ORDER = ['N', 'Q', 'R', 'W', '1', '2', '3', '4', '5', '6', '7', 'A', 'C', 'E', 'B', 'D', 'F', 'M', 'S'];
const list = rs => (rs.length > 1 ? `${rs.slice(0, -1).join(', ')} and ${rs[rs.length - 1]}` : rs[0]);
// every route you can change to at a station (its whole complex), minus the one you are on
export function transfers(st, route) {
  const rs = new Set();
  for (const k of complexOf(st)) for (const l of linesAt(k)) for (const r of l.routes) rs.add(r);
  rs.delete(route);
  return ORDER.filter(r => rs.has(r));
}
export const intro = (route, line, dir, nextSt) => {
  const L = LINES[line], R = L.route[route], dest = R.to[dir === 'down' ? 0 : 1];
  if (L.shuttle) return `This is the shuttle to ${dest === 'Times Sq' ? 'Times Square' : dest}.`;
  const kind = L.routes.some(q => L.route[q].ex) ? (R.ex ? ' express' : ' local') : '';
  return `This is ${/^[AEIOU8]/.test(dest) ? 'an' : 'a'} ${dest}–bound ${route}${kind} train. The next stop is ${STATIONS[nextSt].say}.`;
};
export const next = st => `The next stop is ${STATIONS[st].say}.`;
export function arrive(st, route, last = false) {
  const x = transfers(st, route), end = last ? ', the last stop on this train. Everyone please leave the train' : '';
  return `This is ${STATIONS[st].say}${end}.${x.length ? ` Transfer is available to the ${list(x)} trains.` : ''}`;
}
export const delayed = (dir, route) => `Attention, please. ${dir === 'down' ? 'Downtown' : 'Uptown'} ${route} trains are delayed because of signal problems. We apologize for the inconvenience.`;
export const HOLD = 'Ladies and gentlemen, we are being held momentarily by the train dispatcher. Thank you for your patience.';
export const CLOSING = 'Stand clear of the closing doors, please.';
