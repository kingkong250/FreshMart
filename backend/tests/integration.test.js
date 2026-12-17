const request = require("supertest");
const { app, pool } = require("../src/app");
const { ensureSchema } = require("../src/dbInit");

describe("FreshMart PostgreSQL Integration Tests", () => {
  const createdProductIds = [];
  const createdSaleIds = [];
  let authHeader = "";

  beforeAll(async () => {
    await ensureSchema();
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({
        username: "admin",
        password: process.env.DEFAULT_ADMIN_PASS || "admin123",
      });
    expect(loginRes.status).toBe(200);
    authHeader = `Bearer ${loginRes.body.token}`;
  });

  afterAll(async () => {
    if (createdSaleIds.length > 0) {
      await pool.query("DELETE FROM sales WHERE id = ANY($1::int[])", [
        createdSaleIds,
      ]);
    }
    if (createdProductIds.length > 0) {
      await pool.query("DELETE FROM products WHERE id = ANY($1::int[])", [
        createdProductIds,
      ]);
    }
    await pool.end();
  });

  test("GET /api/health confirms live database connection", async () => {
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: "OK",
      database: "Connected",
    });
  });

  test("GET /api/products requires authentication and retrieves rows", async () => {
    const unauth = await request(app).get("/api/products");
    expect(unauth.status).toBe(401);

    const response = await request(app)
      .get("/api/products")
      .set("Authorization", authHeader);

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
  });

  test("POST /api/products, PUT /api/products/:id, and POST /api/sales work end-to-end", async () => {
    const uniqueName = `Integration Test Item ${Date.now()}`;
    const createResponse = await request(app)
      .post("/api/products")
      .set("Authorization", authHeader)
      .send({
        name: uniqueName,
        price: 2000,
        quantity: 10,
      });

    expect(createResponse.status).toBe(201);
    const productId = createResponse.body.id;
    createdProductIds.push(productId);

    const updateResponse = await request(app)
      .put(`/api/products/${productId}`)
      .set("Authorization", authHeader)
      .send({
        name: uniqueName,
        price: 2500,
        quantity: 15,
      });

    expect(updateResponse.status).toBe(200);
    expect(updateResponse.body.quantity).toBe(15);

    const saleResponse = await request(app)
      .post("/api/sales")
      .set("Authorization", authHeader)
      .send({
        productId,
        quantity: 3,
        branch: "Kigali Main",
      });

    expect(saleResponse.status).toBe(201);
    expect(Number(saleResponse.body.total_amount)).toBe(7500);
    createdSaleIds.push(saleResponse.body.id);

    const listResponse = await request(app)
      .get("/api/products")
      .set("Authorization", authHeader);
    const updatedProduct = listResponse.body.find((item) => item.id === productId);
    expect(updatedProduct.quantity).toBe(12);

    const reportResponse = await request(app)
      .get("/api/reports/summary")
      .set("Authorization", authHeader);
    expect(reportResponse.status).toBe(200);
    expect(reportResponse.body.totals).toBeDefined();
  });
});
