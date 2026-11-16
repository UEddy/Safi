// Version of the tool descriptions Safi exposes over rovo:mcp. Any change to a tool's key, name, description
// or inputs must bump this and add a new pin in test/mcp.test.js (THREAT-MODEL.md D7, rug-pull hygiene):
// a client that approved version N can then see that the tools changed.
// 2 (2026-11-16): the tools moved to their own action keys (mcp-is-safe-to-pay, mcp-get-case-status) and functions, so
// their callers are labelled as an AI agent over MCP. Names, descriptions and inputs unchanged.
export const MCP_TOOLS_VERSION = 2;
