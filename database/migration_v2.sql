USE japanese_restaurant_pos;

INSERT INTO app_settings (setting_key, setting_value)
VALUES ('senior_pwd_discount_rate', '0.20')
ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value);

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

ALTER TABLE orders
  ADD COLUMN order_type ENUM('dine_in', 'takeout') NOT NULL DEFAULT 'takeout',
  ADD COLUMN table_id INT UNSIGNED NULL,
  ADD COLUMN vat_exempt_sales DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN discount_type ENUM('none', 'senior', 'pwd') NOT NULL DEFAULT 'none',
  ADD COLUMN discount_rate DECIMAL(5,4) NOT NULL DEFAULT 0,
  ADD COLUMN discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  ADD CONSTRAINT fk_orders_dining_table FOREIGN KEY (table_id) REFERENCES dining_tables(id);

ALTER TABLE order_items
  ADD COLUMN eligible_quantity INT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0;

ALTER TABLE products
  ADD COLUMN image_data MEDIUMBLOB NULL,
  ADD COLUMN image_mime_type VARCHAR(50) NULL;
