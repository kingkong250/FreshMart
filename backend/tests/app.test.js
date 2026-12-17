jest.mock("pg", () => {
  const mockQuery = jest.fn();
  const mockClient = {
    query: jest.fn(),
    release: jest.fn(),
  };
  const mockConnect = jest.fn(() => Promise.resolve(mockClient));

  return {
    Pool: jest.fn(() => ({
      query: mockQuery,
      connect: mockConnect,
    })),
    __mockQuery: mockQuery,
    __mockClient: mockClient,
    __mockConnect: mockConnect,
  };
});

const request = require("supertest");
const { app } = require("../src/app");
const { hashPassword, signToken } = require("../src/auth");
const { __mockQuery, __mockClient, __mockConnect } = require("pg");

describe("FreshMart API Tests", () => {
  const authToken = signToken({
    id: 1,
    username: "admin",
    fullName: "FreshMart Administrator",
    role: "Administrator",
  });
  const authHeader = `Bearer ${authToken}`;

  beforeEach(() => {
    __mockQuery.mockReset();
    __mockClient.query.mockReset();
    __mockClient.release.mockReset();
    __mockConnect.mockClear();
  });

  describe("GET /", () => {
    test("should return the welcome message", async () => {
      const response = await request(app).get("/");

      expect(response.status).toBe(200);
      expect(response.body.message).toBe(
        "Welcome to FreshMart Management System"
      );
      expect(response.body.status).toBe("Running");
    });
  });

  describe("GET /api/health", () => {
    test("should confirm database connection", async () => {
      __mockQuery.mockResolvedValueOnce({ rows: [{ "?column?": 1 }] });

      const response = await request(app).get("/api/health");

      expect(response.status).toBe(200);
      expect(response.body.database).toBe("Connected");
    });

    test("should return 503 when database is unavailable", async () => {
      __mockQuery.mockRejectedValueOnce(
        new Error("Database unavailable")
      );

      const response = await request(app).get("/api/health");

      expect(response.status).toBe(503);
      expect(response.body.database).toBe("Disconnected");
    });
  });

  describe("Authentication", () => {
    test("POST /api/auth/login should return token for valid credentials", async () => {
      const testPass = "secret-pass";
      __mockQuery.mockResolvedValueOnce({
        rows: [
          {
            id: 1,
            username: "admin",
            full_name: "FreshMart Administrator",
            role: "Administrator",
            password_hash: hashPassword(testPass),
          },
        ],
      });

      const response = await request(app)
        .post("/api/auth/login")
        .send({ username: "admin", password: testPass });

      expect(response.status).toBe(200);
      expect(response.body.token).toBeTruthy();
      expect(response.body.user.username).toBe("admin");
    });

    test("POST /api/auth/login should reject invalid credentials", async () => {
      __mockQuery.mockResolvedValueOnce({ rows: [] });

      const response = await request(app)
        .post("/api/auth/login")
        .send({ username: "admin", password: "wrong" });

      expect(response.status).toBe(401);
    });

    test("GET /api/auth/me should require a valid token", async () => {
      const unauth = await request(app).get("/api/auth/me");
      expect(unauth.status).toBe(401);

      const authed = await request(app)
        .get("/api/auth/me")
        .set("Authorization", authHeader);
      expect(authed.status).toBe(200);
      expect(authed.body.user.username).toBe("admin");
    });

    test("POST /api/auth/logout should confirm logout", async () => {
      const response = await request(app).post("/api/auth/logout");
      expect(response.status).toBe(200);
      expect(response.body.loggedOut).toBe(true);
    });

    test("protected routes should reject unauthenticated callers", async () => {
      const response = await request(app).get("/api/products");
      expect(response.status).toBe(401);
    });
  });

  describe("Products CRUD", () => {
    test("GET /api/products should return all products", async () => {
      const products = [
        { id: 1, name: "Milk", price: 1500, quantity: 20 },
        { id: 2, name: "Bread", price: 1000, quantity: 15 },
      ];

      __mockQuery.mockResolvedValueOnce({ rows: products });

      const response = await request(app)
        .get("/api/products")
        .set("Authorization", authHeader);

      expect(response.status).toBe(200);
      expect(response.body).toEqual(products);
    });

    test("GET /api/products should return 500 when retrieving products fails", async () => {
      __mockQuery.mockRejectedValueOnce(new Error("Query error"));

      const response = await request(app)
        .get("/api/products")
        .set("Authorization", authHeader);

      expect(response.status).toBe(500);
      expect(response.body.error).toBe("Unable to retrieve products");
    });

    test("POST /api/products should reject missing product information", async () => {
      const response = await request(app)
        .post("/api/products")
        .set("Authorization", authHeader)
        .send({ name: "Milk" });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe(
        "Name, price and quantity are required"
      );
    });

    test("POST /api/products should reject negative prices", async () => {
      const response = await request(app)
        .post("/api/products")
        .set("Authorization", authHeader)
        .send({
          name: "Milk",
          price: -100,
          quantity: 10,
        });

      expect(response.status).toBe(400);
    });

    test("POST /api/products should reject whitespace-only or oversized product names", async () => {
      const blankRes = await request(app)
        .post("/api/products")
        .set("Authorization", authHeader)
        .send({ name: "   ", price: 100, quantity: 5 });

      expect(blankRes.status).toBe(400);

      const longRes = await request(app)
        .post("/api/products")
        .set("Authorization", authHeader)
        .send({ name: "a".repeat(151), price: 100, quantity: 5 });

      expect(longRes.status).toBe(400);
    });

    test("POST /api/products should reject non-finite prices and non-integer quantities", async () => {
      const badPriceRes = await request(app)
        .post("/api/products")
        .set("Authorization", authHeader)
        .send({ name: "Milk", price: "100", quantity: 5 });

      expect(badPriceRes.status).toBe(400);

      const badQtyRes = await request(app)
        .post("/api/products")
        .set("Authorization", authHeader)
        .send({ name: "Milk", price: 100, quantity: 2.5 });

      expect(badQtyRes.status).toBe(400);
    });

    test("POST /api/products should create a product successfully and trim name", async () => {
      const product = {
        id: 3,
        name: "Rice",
        price: 2500,
        quantity: 30,
      };

      __mockQuery.mockResolvedValueOnce({
        rows: [product],
      });

      const response = await request(app)
        .post("/api/products")
        .set("Authorization", authHeader)
        .send({
          name: "  Rice  ",
          price: 2500,
          quantity: 30,
        });

      expect(response.status).toBe(201);
      expect(response.body).toEqual(product);
      expect(__mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("INSERT INTO products"),
        ["Rice", 2500, 30]
      );
    });

    test("POST /api/products should return 500 when creating a product fails", async () => {
      __mockQuery.mockRejectedValueOnce(new Error("Insert failed"));

      const response = await request(app)
        .post("/api/products")
        .set("Authorization", authHeader)
        .send({ name: "Rice", price: 2500, quantity: 30 });

      expect(response.status).toBe(500);
      expect(response.body.error).toBe("Unable to create product");
    });

    test("PUT /api/products/:id should update an existing product", async () => {
      const updated = { id: 1, name: "Milk 1L", price: 1600, quantity: 40 };
      __mockQuery.mockResolvedValueOnce({ rows: [updated] });

      const response = await request(app)
        .put("/api/products/1")
        .set("Authorization", authHeader)
        .send({ name: "Milk 1L", price: 1600, quantity: 40 });

      expect(response.status).toBe(200);
      expect(response.body).toEqual(updated);
    });

    test("PUT /api/products/:id should reject invalid ID and handle missing product", async () => {
      const badId = await request(app)
        .put("/api/products/abc")
        .set("Authorization", authHeader)
        .send({ name: "Milk", price: 100, quantity: 5 });
      expect(badId.status).toBe(400);

      __mockQuery.mockResolvedValueOnce({ rows: [] });
      const missing = await request(app)
        .put("/api/products/999")
        .set("Authorization", authHeader)
        .send({ name: "Milk", price: 100, quantity: 5 });
      expect(missing.status).toBe(404);
    });

    test("DELETE /api/products/:id should delete a product", async () => {
      __mockQuery.mockResolvedValueOnce({ rows: [{ id: 1 }] });

      const response = await request(app)
        .delete("/api/products/1")
        .set("Authorization", authHeader);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ deleted: true, id: 1 });
    });
  });

  describe("POS Sales, Customers, Suppliers & Reports", () => {
    test("POST /api/sales should record a sale and award loyalty points", async () => {
      const saleRow = {
        id: 10,
        product_id: 1,
        product_name: "Rice 5kg",
        quantity: 2,
        unit_price: 6500,
        total_amount: 13000,
        branch: "Kigali Main",
        customer_id: 4,
      };

      __mockClient.query
        .mockResolvedValueOnce({}) // BEGIN
        .mockResolvedValueOnce({
          rows: [{ id: 1, name: "Rice 5kg", price: "6500.00", quantity: 10 }],
        }) // SELECT FOR UPDATE
        .mockResolvedValueOnce({}) // UPDATE products
        .mockResolvedValueOnce({ rows: [saleRow] }) // INSERT sales
        .mockResolvedValueOnce({}) // UPDATE customers
        .mockResolvedValueOnce({}); // COMMIT

      const response = await request(app)
        .post("/api/sales")
        .set("Authorization", authHeader)
        .send({ productId: 1, quantity: 2, branch: "Kigali Main", customerId: 4 });

      expect(response.status).toBe(201);
      expect(response.body).toEqual(saleRow);
      expect(__mockClient.release).toHaveBeenCalled();
    });

    test("POST /api/sales should reject insufficient stock", async () => {
      __mockClient.query
        .mockResolvedValueOnce({}) // BEGIN
        .mockResolvedValueOnce({
          rows: [{ id: 1, name: "Rice 5kg", price: "6500.00", quantity: 1 }],
        }) // SELECT FOR UPDATE
        .mockResolvedValueOnce({}); // COMMIT

      const response = await request(app)
        .post("/api/sales")
        .set("Authorization", authHeader)
        .send({ productId: 1, quantity: 5, branch: "Kigali Main" });

      expect(response.status).toBe(400);
      expect(response.body.error).toContain("Insufficient stock");
    });

    test("GET/POST /api/customers should list and register customers", async () => {
      const customer = { id: 1, name: "Aline", phone: "+250788111222", loyalty_points: 0 };
      __mockQuery.mockResolvedValueOnce({ rows: [customer] });

      const listRes = await request(app)
        .get("/api/customers")
        .set("Authorization", authHeader);
      expect(listRes.status).toBe(200);
      expect(listRes.body).toEqual([customer]);

      __mockQuery.mockResolvedValueOnce({ rows: [customer] });
      const createRes = await request(app)
        .post("/api/customers")
        .set("Authorization", authHeader)
        .send({ name: "Aline", phone: "+250788111222" });
      expect(createRes.status).toBe(201);
    });

    test("GET/POST /api/suppliers and /api/supplier-orders should work", async () => {
      const supplier = { id: 1, name: "Kigali Agro", contact: "+250788000", category: "Grains" };
      __mockQuery.mockResolvedValueOnce({ rows: [supplier] });
      const listRes = await request(app)
        .get("/api/suppliers")
        .set("Authorization", authHeader);
      expect(listRes.status).toBe(200);

      __mockQuery.mockResolvedValueOnce({ rows: [supplier] });
      const addRes = await request(app)
        .post("/api/suppliers")
        .set("Authorization", authHeader)
        .send({ name: "Kigali Agro", contact: "+250788000", category: "Grains" });
      expect(addRes.status).toBe(201);

      const orderRow = { id: 7, supplier_id: 1, product_id: 2, quantity: 20, status: "Received" };
      __mockClient.query
        .mockResolvedValueOnce({}) // BEGIN
        .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // SELECT supplier
        .mockResolvedValueOnce({ rows: [{ id: 2 }] }) // UPDATE product
        .mockResolvedValueOnce({ rows: [orderRow] }) // INSERT order
        .mockResolvedValueOnce({}); // COMMIT

      const orderRes = await request(app)
        .post("/api/supplier-orders")
        .set("Authorization", authHeader)
        .send({ supplierId: 1, productId: 2, quantity: 20 });
      expect(orderRes.status).toBe(201);
      expect(orderRes.body).toEqual(orderRow);
    });

    test("GET /api/reports/summary should return aggregated report data", async () => {
      __mockQuery
        .mockResolvedValueOnce({
          rows: [{ total_transactions: 3, total_revenue: "15000", total_units_sold: 6 }],
        })
        .mockResolvedValueOnce({
          rows: [{ branch: "Kigali Main", transactions: 3, revenue: "15000" }],
        })
        .mockResolvedValueOnce({
          rows: [{ id: 4, name: "Milk 1L", quantity: 10, price: "1500.00" }],
        });

      const response = await request(app)
        .get("/api/reports/summary")
        .set("Authorization", authHeader);

      expect(response.status).toBe(200);
      expect(response.body.totals.total_transactions).toBe(3);
      expect(response.body.byBranch).toHaveLength(1);
      expect(response.body.lowStock).toHaveLength(1);
    });
  });
});
