// asUser() without the user's permission (2026-11-20, 16:20 to 18:17 UTC: every admin read and the AP-2 callback
// screen failed). Forge throws when "the user initiating the request has not granted permission to the app", and
// "If this error isn't caught, the user is prompted to grant access to the app" (requestJira docs, VERIFIED
// 2026-11-20). Safi must therefore let this one error through its UI resolvers, never turn it into "no" or into the
// generic error. In the logs it appeared as errorType NEEDS_AUTHENTICATION_ERR.
export const AUTH_ERROR = 'NEEDS_AUTHENTICATION_ERR';
export const isAuthError = (e) => e?.name === AUTH_ERROR || e?.code === AUTH_ERROR || e?.constructor?.name === AUTH_ERROR;
