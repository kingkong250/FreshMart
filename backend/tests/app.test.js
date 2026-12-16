
jest.mock("pg", () => {
  const mockQuery = jest.fn();

  return {
    Pool: jest.fn(() => ({
      query: mockQuery,
    })),
    __mockQuery: mockQuery,
  };
});

const request = require("supertest");
const { app } = require("../src/app");
const { __mockQuery } = require("pg");

describe("FreshMart API Tests", () => {
  beforeEach(() => {
    __mockQuery.mockReset();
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

  describe("GET /api/products", () => {
    test("should return all products", async () => {
      const products = [
        { id: 1, name: "Milk", price: 1500, quantity: 20 },
        { id: 2, name: "Bread", price: 1000, quantity: 15 },
      ];

      __mockQuery.mockResolvedValueOnce({ rows: products });

      const response = await request(app).get("/api/products");

      expect(response.status).toBe(200);
      expect(response.body).toEqual(products);
    });
  });

  describe("POST /api/products", () => {
    test("should reject missing product information", async () => {
      const response = await request(app)
        .post("/api/products")
        .send({ name: "Milk" });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe(
        "Name, price and quantity are required"
      );
    });

    test("should reject negative prices", async () => {
      const response = await request(app)
        .post("/api/products")
        .send({
          name: "Milk",
          price: -100,
          quantity: 10,
        });

      expect(response.status).toBe(400);
    });

    test("should create a product successfully", async () => {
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
        .send({
          name: "Rice",
          price: 2500,
          quantity: 30,
        });

      expect(response.status).toBe(201);
      expect(response.body).toEqual(product);
    });
  });
});
