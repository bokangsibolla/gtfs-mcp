/**
 * End-to-end MCP check: spins up the built server over stdio, does the protocol
 * handshake, lists tools, and calls one. Proves it works as a real MCP server.
 *
 * Build first (npm run build), then:  npm run mcp-smoke
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: "node",
  args: ["dist/index.js"],
});

const client = new Client({ name: "mcp-smoke", version: "0.0.0" });
await client.connect(transport);

const tools = await client.listTools();
console.log("tools:", tools.tools.map((t) => t.name).join(", "));

const res = await client.callTool({
  name: "search_feeds",
  arguments: { query: "Casco Bay", include_inactive: true, limit: 2 },
});
const text =
  Array.isArray(res.content) && res.content[0]?.type === "text"
    ? res.content[0].text
    : JSON.stringify(res);
console.log("search_feeds ->", text.slice(0, 600));

await client.close();
console.log("\nMCP SMOKE OK");
