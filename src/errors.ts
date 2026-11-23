/** An error whose message is already written for the end user. */
export class PortalError extends Error {
  constructor(
    message: string,
    /** Underlying technical cause, shown as a short detail line. */
    public detail?: string,
  ) {
    super(message);
    this.name = 'PortalError';
  }
}

const firstLine = (s: string) => s.split('\n')[0].replace(/\u001b\[[0-9;]*m/g, '').trim().slice(0, 300);

/** Turns any error into a message a non-technical user can act on. */
export function describeError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  let message: string;
  let detail: string | undefined;

  if (e instanceof PortalError) {
    message = e.message;
    detail = e.detail;
  } else if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK_CHANGED|ERR_ADDRESS_UNREACHABLE|ENOTFOUND|EAI_AGAIN/.test(raw)) {
    message = 'The portal could not be reached. Check the internet connection and try again.';
    detail = firstLine(raw);
  } else if (/ERR_CONNECTION|ERR_TIMED_OUT|ERR_SSL|ERR_CERT|ERR_EMPTY_RESPONSE|ECONNRESET|ECONNREFUSED|ETIMEDOUT|HTTP 5\d\d/.test(raw)) {
    message = 'The portal is not responding. It may be down for maintenance; try again in a few minutes.';
    detail = firstLine(raw);
  } else if ((e instanceof Error && e.name === 'TimeoutError') || /Timeout \d+ms exceeded/.test(raw)) {
    message = 'The portal took too long to respond. Try again; if it keeps happening the portal may be slow or down.';
    detail = firstLine(raw);
  } else if (/Target (page, context or browser|closed)|browser has been closed|Browser closed/i.test(raw)) {
    message = 'The browser used to read the portal stopped unexpectedly. Try again.';
    detail = firstLine(raw);
  } else {
    message = 'Something unexpected went wrong while reading the portal.';
    detail = firstLine(raw);
  }

  return detail ? `${message}\n(Technical detail: ${detail})` : message;
}
