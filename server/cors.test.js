import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { localDevelopmentCors } from "./cors.js";

async function createTestServer() {
  const app = express();
  app.use(localDevelopmentCors);
  app.all("/api/transcribe", (_request, response) => {
    response.json({ status: "ok" });
  });

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return server;
}

function closeServer(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

test("allows local browser requests and preflight from Expo web", async (t) => {
  const server = await createTestServer();
  t.after(() => closeServer(server));
  const url = `http://127.0.0.1:${server.address().port}/api/transcribe`;
  const origin = "http://localhost:8081";

  const response = await fetch(url, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);

  const preflight = await fetch(url, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.match(preflight.headers.get("access-control-allow-methods"), /POST/);
  assert.match(preflight.headers.get("access-control-allow-headers"), /Content-Type/i);
});

test("does not grant CORS access to non-local origins", async (t) => {
  const server = await createTestServer();
  t.after(() => closeServer(server));

  const response = await fetch(
    `http://127.0.0.1:${server.address().port}/api/transcribe`,
    { headers: { Origin: "https://example.com" } }
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});
