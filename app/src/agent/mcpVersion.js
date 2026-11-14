// Version of the tool descriptions Safi exposes over rovo:mcp. Any change to a tool's key, name, description
// or inputs must bump this and add a new pin in test/mcp.test.js (THREAT-MODEL.md D7, rug-pull hygiene):
// a client that approved version N can then see that the tools changed.
export const MCP_TOOLS_VERSION = 1;
