// Says any announcement from a few recorded pieces (pa-pieces.js) when there is no whole recorded line (pa-audio.js).
// Each piece is a station name, a "Coney Island–bound Q express train.", a list item like "N," and so on.
// paPlan(text) = [[piece, seconds of quiet after it], ...] or null; paParts(text) = just the pieces.

const WORD = 0.07, COMMA = 0.12, STOP = 0.3;   // gaps: inside a sentence, after a comma, between sentences
const LAST = 'the last stop on this train. Everyone please leave the train.';

// "N, Q and R" -> N, / Q, / and R trains.   one route -> R trains.
function list(s) {
  const rs = s.split(/, | and /);
  if (rs.length === 1) return [[`${rs[0]} trains.`, 0]];
  return [...rs.slice(0, -1).map(r => [`${r},`, COMMA]), [`and ${rs[rs.length - 1]} trains.`, 0]];
}

export function paPlan(text) {
  let m;
  if (/^(Stand clear|Ladies and gentlemen|This is the shuttle to)/.test(text)) return [[text, 0]];
  if ((m = text.match(/^This is (an?) (.+–bound \S+(?: express| local)? train\.) The next stop is (.+)\.$/)))
    return [[`This is ${m[1]}`, WORD], [m[2], STOP], ['The next stop is', WORD], [m[3], 0]];
  if ((m = text.match(/^The next stop is (.+)\.$/))) return [['The next stop is', WORD], [m[1], 0]];
  if ((m = text.match(/^Attention, please\. (Downtown|Uptown) (\S+) trains are delayed because of signal problems\. We apologize for the inconvenience\.$/)))
    return [['Attention, please.', STOP], [m[1], WORD], [`${m[2]} trains are delayed because of signal problems.`, STOP], ['We apologize for the inconvenience.', 0]];
  if ((m = text.match(/^This is (.+?)(, the last stop on this train\. Everyone please leave the train)?\.(?: Transfer is available to the (.+) trains\.)?$/))) {
    const out = [['This is', WORD], [m[1], m[2] ? COMMA : STOP]];
    if (m[2]) out.push([LAST, STOP]);
    if (m[3]) out.push(['Transfer is available to the', WORD], ...list(m[3]));
    out[out.length - 1][1] = 0;
    return out;
  }
  return null;
}
export const paParts = text => paPlan(text)?.map(p => p[0]) ?? null;
