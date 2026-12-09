// Next.js exposes these DOM aliases; Node 24 types expose Options only under node:url.
// Keep them tied to the runtime types until Next.js and @types/node agree on these names.
import type { URLPatternOptions as NodeURLPatternOptions } from 'node:url';

declare global {
  type URLPatternInput = string | URLPatternInit;
  type URLPatternOptions = NodeURLPatternOptions;
}
