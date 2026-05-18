import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

interface ManifestWorkflow {
  id: string;
  trigger: string;
  file: string;
  routes: string[];
}

interface WorkflowManifest {
  version: number;
  workflows: ManifestWorkflow[];
}

interface WorkflowNode {
  name: string;
  type: string;
  retryOnFail?: boolean;
  maxTries?: number;
  parameters?: {
    url?: string;
  };
}

interface WorkflowDefinition {
  name: string;
  nodes: WorkflowNode[];
  connections: Record<string, unknown>;
}

describe("n8n workflow templates", () => {
  const n8nRoot = join(process.cwd(), "infra", "n8n");
  const manifestPath = join(n8nRoot, "workflow-manifest.json");
  const envExamplePath = join(n8nRoot, ".env.example");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as WorkflowManifest;

  it("tracks importable workflow files for every manifest entry", () => {
    expect(manifest.version).toBeGreaterThanOrEqual(1);
    expect(manifest.workflows.length).toBeGreaterThan(0);
    expect(existsSync(envExamplePath)).toBe(true);

    for (const workflow of manifest.workflows) {
      const workflowPath = join(n8nRoot, workflow.file);
      expect(existsSync(workflowPath)).toBe(true);

      const definition = JSON.parse(readFileSync(workflowPath, "utf8")) as WorkflowDefinition;
      expect(typeof definition.name).toBe("string");
      expect(definition.name.length).toBeGreaterThan(0);
      expect(Array.isArray(definition.nodes)).toBe(true);
      expect(definition.nodes.length).toBeGreaterThan(0);
      expect(Object.keys(definition.connections).length).toBeGreaterThan(0);

      const httpNodes = definition.nodes.filter((node) => node.type === "n8n-nodes-base.httpRequest");
      expect(httpNodes.length).toBeGreaterThan(0);

      for (const route of workflow.routes) {
        expect(httpNodes.some((node) => typeof node.parameters?.url === "string" && node.parameters.url.includes(route))).toBe(true);
      }

      for (const node of httpNodes) {
        expect(node.retryOnFail).toBe(true);
        expect(node.maxTries).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
