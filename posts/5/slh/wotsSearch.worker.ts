// Runs in a second thread: tries message variants until one has digits the
// attacker can reach. It never gives up, the page has to terminate it.
import { base2b, checksumDigits, sha256, utf8 } from './core';

export interface SearchJob {
    template: string;     // message text, {} is replaced by 1, 2, 3, ...
    min: number[];        // lowest known node per chain
    len1: number;         // message digits
    len2: number;         // checksum digits (0 when the checksum is off)
    exclude: string[];    // digit strings of the signed messages
}
export type SearchUpdate = { tries: number; found: boolean };

const REPORT_EVERY = 10000;

self.onmessage = (e: MessageEvent<SearchJob>) => {
    const { template, min, len1, len2, exclude } = e.data;
    const fill = (n: number) => (template.includes('{}') ? template.replace('{}', String(n)) : `${template} ${n}`);
    for (let i = 1; ; i++) {
        const candidate = fill(i);
        let d = base2b(sha256(utf8(candidate)), 4, len1);
        if (len2) d = d.concat(checksumDigits(d, 4, len2));
        if (d.every((x, c) => x >= min[c]) && !exclude.includes(d.join())) {
            self.postMessage({ tries: i, found: true } satisfies SearchUpdate);
            return;
        }
        if (i % REPORT_EVERY === 0) self.postMessage({ tries: i, found: false } satisfies SearchUpdate);
    }
};
