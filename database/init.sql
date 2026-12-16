
CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO products (name, price, quantity)
VALUES
    ('Rice 5kg', 6500, 30),
    ('Cooking Oil 1L', 3500, 50),
    ('Sugar 1kg', 1800, 40),
    ('Milk 1L', 1500, 25),
    ('Bread', 1200, 35);
