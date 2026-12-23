import { readFile } from "node:fs/promises";
import { join } from "node:path";

const initializer = `window.ui = SwaggerUIBundle({
  url: "/api/docs/openapi.json",
  dom_id: "#swagger-ui",
  deepLinking: true,
  displayRequestDuration: true,
  defaultModelsExpandDepth: 0,
  withCredentials: true,
  persistAuthorization: false,
  validatorUrl: null
});`;
const assets: Record<string, string> = {
  "swagger-ui.css": "text/css; charset=utf-8",
  "swagger-ui-bundle.js": "text/javascript; charset=utf-8",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ asset: string }> },
) {
  const { asset } = await params;
  if (asset === "initializer.js") {
    return new Response(initializer, {
      headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  }
  const contentType = assets[asset];
  if (!Object.hasOwn(assets, asset)) {
    return Response.json({ error: "Resurs nije pronađen." }, { status: 404 });
  }
  // An allowlist above prevents arbitrary reads. Docker ships all production node_modules.
  const contents = await readFile(join(process.cwd(), "node_modules/swagger-ui-dist", asset));
  return new Response(contents, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
