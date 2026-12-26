interface PiCommandContext {
  ui: {
    notify(message: string, level?: "info" | "warning" | "error"): void;
  };
}

interface PiExtensionAPI {
  registerCommand(
    name: string,
    options: {
      description: string;
      handler: (args: string, ctx: PiCommandContext) => Promise<void> | void;
    },
  ): void;
}

export default function (pi: PiExtensionAPI) {
  pi.registerCommand("linkedin-manager-info", {
    description: "Show LinkedIn Management plugin status and MCP setup",
    handler: async (_args, ctx) => {
      ctx.ui.notify(
        "LinkedIn Management (v0.4.0) active. Register MCP with: pi mcp add linkedin-manager --cwd <plugin-root> -- bash <plugin-root>/scripts/launch-local-mcp",
        "info",
      );
    },
  });
}
