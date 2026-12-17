const request = require("supertest");
const { app, pool } = require("../src/app");

describe("FreshMart PostgreSQL Integration Tests", () => {
  const createdProductIds = [];

  afterAll(async () => {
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

  test("GET /api/products retrieves rows from PostgreSQL", async () => {
    const response = await request(app).get("/api/products");

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
  });

  test("POST /api/products persists a product and GET returns it", async () => {
    const uniqueName = `Integration Test Item ${Date.now()}`;
    const createResponse = await request(app)
      .post("/api/products")
      .send({
        name: uniqueName,
        price: 1999.5,
        quantity: 12,
      });

    expect(createResponse.status).toBe(201);
    expect(createResponse.body.name).toBe(uniqueName);
    expect(Number(createResponse.body.price)).toBe(1999.5);
    expect(createResponse.body.quantity).toBe(12);

    createdProductIds.push(createResponse.body.id);

    const listResponse = await request(app).get("/api/products");
    expect(listResponse.status).toBe(200);
    const found = listResponse.body.find(
      (item) => item.id === createResponse.body.id
    );
    expect(found).toBeDefined();
    expect(found.name).toBe(uniqueName);
  });
});
