CREATE DATABASE IF NOT EXISTS japanese_restaurant_pos
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE japanese_restaurant_pos;

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL
);

INSERT INTO app_settings (setting_key, setting_value) VALUES
  ('store_name', 'Yoshinoya'),
  ('store_subtitle', 'Japanese Kitchen'),
  ('currency', 'PHP'),
  ('vat_rate', '0.12'),
  ('senior_pwd_discount_rate', '0.20')
ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value);

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(60) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(100) NOT NULL,
  role ENUM('admin', 'cashier') NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS products (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_id INT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  price DECIMAL(10,2) NOT NULL,
  stock INT UNSIGNED NOT NULL DEFAULT 0,
  image_url VARCHAR(1000) NOT NULL DEFAULT '',
  image_data MEDIUMBLOB NULL,
  image_mime_type VARCHAR(50) NULL,
  is_archived TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id),
  INDEX idx_products_active_category (is_archived, category_id, name)
);

CREATE TABLE IF NOT EXISTS dining_tables (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  table_number VARCHAR(20) NOT NULL UNIQUE,
  seats TINYINT UNSIGNED NOT NULL,
  zone VARCHAR(60) NOT NULL DEFAULT 'Main dining room',
  floor_row TINYINT UNSIGNED NOT NULL,
  floor_column TINYINT UNSIGNED NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1
);

INSERT INTO dining_tables (table_number, seats, zone, floor_row, floor_column) VALUES
  ('T1', 2, 'Main dining room', 1, 1),
  ('T2', 4, 'Main dining room', 1, 2),
  ('T3', 4, 'Main dining room', 1, 3),
  ('T4', 2, 'Main dining room', 1, 4),
  ('T5', 2, 'Main dining room', 2, 1),
  ('T6', 4, 'Main dining room', 2, 2),
  ('T7', 4, 'Main dining room', 2, 3),
  ('T8', 2, 'Main dining room', 2, 4)
ON DUPLICATE KEY UPDATE
  seats = VALUES(seats),
  zone = VALUES(zone),
  floor_row = VALUES(floor_row),
  floor_column = VALUES(floor_column);

CREATE TABLE IF NOT EXISTS orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  receipt_number VARCHAR(32) NOT NULL UNIQUE,
  cashier_id INT UNSIGNED NOT NULL,
  order_type ENUM('dine_in', 'takeout') NOT NULL DEFAULT 'takeout',
  table_id INT UNSIGNED NULL,
  subtotal DECIMAL(10,2) NOT NULL,
  vat_rate DECIMAL(5,4) NOT NULL,
  vat_exempt_sales DECIMAL(10,2) NOT NULL DEFAULT 0,
  vat_amount DECIMAL(10,2) NOT NULL,
  discount_type ENUM('none', 'senior', 'pwd') NOT NULL DEFAULT 'none',
  discount_rate DECIMAL(5,4) NOT NULL DEFAULT 0,
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  total DECIMAL(10,2) NOT NULL,
  amount_paid DECIMAL(10,2) NOT NULL,
  change_due DECIMAL(10,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_orders_cashier FOREIGN KEY (cashier_id) REFERENCES users(id),
  CONSTRAINT fk_orders_dining_table FOREIGN KEY (table_id) REFERENCES dining_tables(id),
  INDEX idx_orders_created_at (created_at)
);

CREATE TABLE IF NOT EXISTS order_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NULL,
  product_name VARCHAR(120) NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  eligible_quantity INT UNSIGNED NOT NULL DEFAULT 0,
  line_total DECIMAL(10,2) NOT NULL,
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
  INDEX idx_order_items_order (order_id)
);

INSERT INTO categories (name, sort_order) VALUES
  ('Beef Bowls', 1),
  ('Japanese Favorites', 2),
  ('Sides', 3),
  ('Drinks', 4)
ON DUPLICATE KEY UPDATE sort_order = VALUES(sort_order);

INSERT INTO products (category_id, name, description, price, stock, image_url)
SELECT c.id, p.name, p.description, p.price, p.stock, p.image_url
FROM (
  SELECT 'Beef Bowls' AS category_name, 'Gyudon Beef Bowl' AS name,
    'Thin-sliced beef and onions simmered in a savory Japanese sauce over steamed rice.' AS description,
    189.00 AS price, 35 AS stock,
    'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=85' AS image_url
  UNION ALL SELECT 'Beef Bowls', 'Teriyaki Chicken Bowl',
    'Grilled chicken glazed with teriyaki sauce, served over rice.', 179.00, 28,
    'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=85'
  UNION ALL SELECT 'Beef Bowls', 'Beef & Shrimp Combo',
    'A hearty beef bowl served with crispy golden shrimp.', 229.00, 18,
    'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=900&q=85'
  UNION ALL SELECT 'Japanese Favorites', 'Chicken Katsu Curry',
    'Crispy chicken cutlet with Japanese curry and steamed rice.', 219.00, 20,
    'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=900&q=85'
  UNION ALL SELECT 'Japanese Favorites', 'Salmon Teriyaki',
    'Pan-seared salmon with teriyaki glaze and rice.', 259.00, 12,
    'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=900&q=85'
  UNION ALL SELECT 'Sides', 'Gyoza (5 pcs)',
    'Pan-fried Japanese dumplings with a crisp base.', 99.00, 30,
    'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=900&q=85'
  UNION ALL SELECT 'Sides', 'Miso Soup',
    'Traditional miso soup with tofu and scallions.', 49.00, 40,
    'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85'
  UNION ALL SELECT 'Drinks', 'Iced Green Tea',
    'Refreshing unsweetened Japanese-style green tea.', 59.00, 45,
    'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=900&q=85'
) AS p
JOIN categories c ON c.name = p.category_name
WHERE NOT EXISTS (SELECT 1 FROM products existing WHERE existing.name = p.name);
