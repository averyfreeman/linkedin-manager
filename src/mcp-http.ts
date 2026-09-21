import { readFileSync } from "node:fs";
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { AdjunctError, toAdjunctError } from "./errors.js";
import { createDefaultMcpService, createMcpServer } from "./mcp.js";
import type { LinkedInAdjunct } from "./service.js";

export interface HttpMcpOptions {
  host?: string;
  port?: number;
  authToken?: string;
  tlsKeyFile?: string;
  tlsCertFile?: string;
  remoteProviderConfigured?: boolean;
  service?: LinkedInAdjunct;
}

export interface HttpMcpServerHandle {
  host: string;
  port: number;
  protocol: "http" | "https";
  close(): Promise<void>;
}

function isLoopback(host: string): boolean {
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}

function jsonResponse(response: ServerResponse, status: number, body: unknown): void {
  response.statusCode = status;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.end(JSON.stringify(body));
}

function authorized(request: IncomingMessage, token: string | undefined, loopback: boolean): boolean {
  if (!token) return loopback;
  return request.headers.authorization === `Bearer ${token}`;
}

function requestPath(request: IncomingMessage): string {
  return new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`).pathname;
}

function errorBody(error: unknown): { error: { code: string; message: string; retryable: boolean } } {
  const adjunctError = toAdjunctError(error);
  return { error: { code: adjunctError.code, message: adjunctError.message, retryable: adjunctError.retryable } };
}

export async function startHttpMcpServer(options: HttpMcpOptions = {}): Promise<HttpMcpServerHandle> {
  const host = options.host ?? process.env.MCP_HTTP_HOST ?? "127.0.0.1";
  const port = options.port ?? Number(process.env.MCP_HTTP_PORT ?? "8787");
  const authToken = options.authToken ?? process.env.MCP_AUTH_TOKEN;
  const tlsKeyFile = options.tlsKeyFile ?? process.env.MCP_TLS_KEY_FILE;
  const tlsCertFile = options.tlsCertFile ?? process.env.MCP_TLS_CERT_FILE;
  const loopback = isLoopback(host);

  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new AdjunctError("MCP_HTTP_PORT must be an integer between 1 and 65535.", { code: "INVALID_INPUT" });
  }
  if (!loopback && !authToken) {
    throw new AdjunctError("A bearer token is required when the MCP HTTP server is not loopback-bound.", { code: "INVALID_INPUT" });
  }
  if (!loopback && (!tlsKeyFile || !tlsCertFile)) {
    throw new AdjunctError("Non-loopback MCP HTTP requires MCP_TLS_KEY_FILE and MCP_TLS_CERT_FILE for HTTPS.", { code: "INVALID_INPUT" });
  }
  if (!loopback && !options.remoteProviderConfigured) {
    throw new AdjunctError("A non-loopback MCP server requires an explicit remote browser provider; local CDP is refused.", { code: "REMOTE_PROVIDER_REQUIRED" });
  }

  const service = options.service ?? createDefaultMcpService();
  const handleRequest = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const pathname = requestPath(request);
    if (pathname === "/healthz" && request.method === "GET") {
      jsonResponse(response, 200, { ok: true, service: "linkedin-chatgpt-adjunct", transport: "streamable-http" });
      return;
    }
    if (pathname !== "/mcp") {
      jsonResponse(response, 404, { error: { code: "NOT_FOUND", message: "Use /mcp or /healthz.", retryable: false } });
      return;
    }
    if (!authorized(request, authToken, loopback)) {
      response.setHeader("www-authenticate", "Bearer");
      jsonResponse(response, 401, { error: { code: "MCP_AUTH_REQUIRED", message: "A valid bearer token is required.", retryable: false } });
      return;
    }

    const server = createMcpServer(service);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    response.once("close", () => {
      void transport.close().catch(() => undefined);
      void server.close().catch(() => undefined);
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(request, response);
    } catch (error) {
      if (!response.headersSent) jsonResponse(response, 500, errorBody(error));
    }
  };

  const tlsEnabled = Boolean(tlsKeyFile && tlsCertFile);
  const server = tlsEnabled
    ? createHttpsServer({ key: readFileSync(tlsKeyFile as string), cert: readFileSync(tlsCertFile as string) }, handleRequest)
    : createHttpServer(handleRequest);

  server.listen(port, host);
  await once(server, "listening");
  return {
    host,
    port,
    protocol: tlsEnabled ? "https" : "http",
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
      await service.dispose();
    },
  };
}

export async function runHttpMcpServer(): Promise<void> {
  const handle = await startHttpMcpServer();
  process.stderr.write(`linkedin-adjunct MCP listening on ${handle.protocol}://${handle.host}:${handle.port}/mcp\n`);
  const shutdown = (): void => {
    void handle.close().finally(() => process.exit(0));
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runHttpMcpServer().catch((error) => {
    const adjunctError = toAdjunctError(error);
    process.stderr.write(`${JSON.stringify({ error: { code: adjunctError.code, message: adjunctError.message } })}\n`);
    process.exitCode = adjunctError.exitCode;
  });
}
