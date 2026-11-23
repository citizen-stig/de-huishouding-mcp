// stdout carries the MCP protocol. Libraries (pdf.js in particular) print warnings with
// console.log, which would corrupt it, so route everything to stderr. Import this first.
console.log = (...args: unknown[]) => console.error(...args);
console.info = (...args: unknown[]) => console.error(...args);
console.debug = (...args: unknown[]) => console.error(...args);

export {};
