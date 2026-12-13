// Swapping phone numbers with NPCs. The game handles every number request itself (never the AI), so nobody invents a phone number.
import { G } from './core.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ASK = /\b(?:(?:your|ur) (?:phone |cell )?(?:number|digits|#)(?!\s*(?:one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|\d))|(?:swap|trade|exchange|share) (?:our |phone )?(?:numbers|digits)|can i (?:text|call) you(?!\s+(?:an?|the|a cab|a car)\b))/i;

export const asksForNumber = (text) => ASK.test(String(text || ''));
export const NO_FAKE_NUMBERS = 'Never say, spell out or invent a phone number; the game exchanges numbers itself.';
export const OFFER_LINES = [
  'This has been fun — want to swap numbers?',
  'You\'re easy to talk to. Give me your number and we can keep in touch?',
  'We should stay in touch. Swap numbers?',
  'Hey, let\'s trade numbers. I\'ll tell you when something good is happening.',
];
const DECLINES = [
  'Ha, I don\'t really give my number out to people I just met. But I\'m sure I\'ll see you around.',
  'Nice try! I keep my number pretty close. Good talking, though.',
  'Oh, I\'m not really a number-swapping person. No offense!',
  'Maybe if we keep running into each other. For now, let\'s just enjoy the night.',
];
export const declineNumber = () => pick(DECLINES);

/** A named NPC agrees: they are saved to Messages. `info` comes from npcs.contactInfo(n). Returns their reply. */
export function swapNumbers(info) {
  const apps = G.mods.apps;
  if (!info || !apps?.addContact) return 'Ugh, my phone just died. Catch me another time!';
  if (apps.isContact(info.id)) return 'You\'ve already got my number! Text me anytime.';
  if (apps.isBlocked(info.id)) return declineNumber();
  return apps.addContact(info, { greet: true }) ? 'Sure! Here, I\'ll put it in your phone. Text me anytime.' : 'Looks like your phone\'s full. Make some room and ask me again!';
}
