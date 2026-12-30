import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { NextRequest } from "next/server";
import { db } from "@shared/db/db";
import { POST } from "../../app/api/webhooks/gateway/route";

process.env.PAYMENT_GATEWAY = "manual";

const requisicao = () =>
  new NextRequest("http://localhost/api/webhooks/gateway", {
    method: "POST",
    body: JSON.stringify({
      event: "PAYMENT_CONFIRMED",
      payment: { id: "pay_x", subscription: "sub_x", value: 99, externalReference: "xconstrucao|u|p|mensal" },
    }),
  });

const cair = async () => {
  throw new Error("connection refused");
};

describe("webhook com o banco indisponível", () => {
  afterEach(() => mock.restoreAll());

  it("responde 500 quando não dá para gravar o log (o gateway reenvia)", async () => {
    mock.method(console, "error", () => {});
    mock.method(db, "execute", cair);
    assert.equal((await POST(requisicao())).status, 500);
  });

  it("responde 500 quando o banco cai ao aplicar o evento, sem marcar ignored", async () => {
    mock.method(console, "error", () => {});
    mock.method(console, "warn", () => {});
    const consultas: string[] = [];
    mock.method(db, "execute", async (q: unknown) => {
      consultas.push(JSON.stringify(q));
      return { rows: consultas.length === 1 ? [{ id: "log_x" }] : [] };
    });
    mock.method(db, "transaction", cair);
    assert.equal((await POST(requisicao())).status, 500);
    assert.ok(consultas.some((q) => q.includes("'failed'")));
    assert.ok(!consultas.some((q) => q.includes("ignored")));
  });
});
