// The one mark of aicoworkerr. A round table with a sheet on it, and somebody sitting beside it. Read together it says "ai".
// Everything we make carries it small, as "by aicoworkerr"; no coworker or product has a logo of its own.
const BODY = 'M25 18a20 20 0 1 0 14.500 33.780V52a6.500 6.500 0 0 0 13 0V25a6.500 6.500 0 0 0-13 0v-.780A20 20 0 0 0 25 18Zm-8.600 12.300 11.400-1.600 7.200 5.200 1.300 9.400a2.600 2.600 0 0 1-2.200 2.900l-13.600 1.900a2.600 2.600 0 0 1-2.900-2.200l-1.900-13.200a2.200 2.200 0 0 1 .700-2.400Z';
export const MARK = `<path fill="currentColor" fill-rule="evenodd" d="${BODY}"/><circle class="nod" cx="46" cy="9.500" r="6.700" fill="#FF6A3D"/>`;
export const TILE = `<rect width="64" height="64" rx="15" fill="#16171D"/><g transform="translate(8.900 7.500) scale(.8)"><path fill="#fff" fill-rule="evenodd" d="${BODY}"/><circle class="nod" cx="46" cy="9.500" r="6.700" fill="#FF6A3D"/></g>`;
export const LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true">${TILE}</svg>`;
export const BY = `<a class="by-ai" href="https://aicoworkerr.si/">by <svg viewBox="2 0 54 62" aria-hidden="true">${MARK}</svg> aicoworkerr</a>`;
