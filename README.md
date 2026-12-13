# Japanese Restaurant POS

A web-based, JavaScript point-of-sale demo for a Japanese restaurant, using a Yoshinoya-inspired sample menu. The product catalog, descriptions, prices, stock, image URLs, store name, currency, VAT rate, staff accounts, and receipts are read from MySQL. The included sample data is illustrative and can be changed in the database.

## Requirements

- Node.js 18 or newer
- XAMPP with MySQL/MariaDB running

## Setup with XAMPP

1. Start **MySQL** in the XAMPP Control Panel.
2. Open phpMyAdmin at `http://localhost/phpmyadmin`, import `database/schema.sql`, or run its contents in the SQL tab. It creates the `japanese_restaurant_pos` database, sample menu, and dining-room tables.
3. Copy `.env.example` to `.env`. For a standard XAMPP install, the defaults work when MySQL's `root` account has no password. Change `DB_PASSWORD` if yours differs, and set a private `SESSION_SECRET`.
4. From this folder, run:

   ```sh
   npm.cmd install
   npm.cmd run seed:users
   npm.cmd run seed:images
   npm.cmd start
   ```

5. Open `http://localhost:3000`.

## Demo sign-ins

- Administrator: `admin` / `Admin123!`
- Cashier: `cashier` / `Cashier123!`

Change these passwords before using the app beyond a local classroom demo.

## Roles and features

- **Cashier:** browse/search products, create orders, review recent sales, check stock, calculate subtotal, VAT, payment, and change, and print a receipt.
- **Dine-in/takeout:** choose a table from the database-backed floor plan for dine-in, or switch to takeout.
- **Senior Citizen/PWD:** apply the 20% discount only to marked eligible quantities. Marked items are VAT-exempt; other order items retain VAT.
- **Receipt history:** view and reprint saved receipt details, including service type, table, and discount breakdown.
- **Administrator:** cashier features plus add, retrieve, update, and archive products, view archived products, and restore an archived item.
- Archiving is a soft delete (`products.is_archived`); archived items stay in the database and do not appear in cashier search.
- Order posting checks stock and payment again on the server, locks the affected product rows in a transaction, decrements inventory, and stores receipt/item price snapshots.

## Database structure

`database/schema.sql` is the complete database setup:

- `app_settings` — store identity, currency, VAT rate, and Senior/PWD discount rate.
- `users` — usernames, bcrypt password hashes, role, and enabled status.
- `categories` — menu group names and display order.
- `products` — descriptions, prices, stock, uploaded image bytes/MIME types or an optional image URL, and archive state.
- `dining_tables` — table labels, seats, zones, and floor-plan positions.
- `orders` — cashier, receipt, service type/table, VAT, discount, totals, payment, and change.
- `order_items` — purchased item/price/quantity snapshots and eligible discounted quantities.

Uploaded product photos are stored as binary data in `products.image_data` with their MIME type in `products.image_mime_type`. The `seed:images` command imports the sample photos into MySQL and clears their external URLs, so the POS serves them from the database afterward. Administrators can upload PNG/JPG/WebP photos up to 5 MB, or use an image URL instead. Sample-photo import needs internet access once; if unavailable, upload local photos through Menu Management. This demo uses Express's in-memory session store and is intended for a local XAMPP/classroom demonstration, not production deployment.

### Updating an existing installation

If you already imported the earlier version of `schema.sql`, run `database/migration_v2.sql` once in phpMyAdmin's SQL tab to add dining tables, discount/receipt fields, and photo storage. Then run `npm.cmd run seed:images` to store the sample photos locally in MySQL. Do not run that migration again after it succeeds. Fresh installations should import `database/schema.sql` only.

## Project folders

- `backend/` — Express API, MySQL connection, and database seed scripts.
- `database/` — MySQL schema and one-time migration scripts.
- `public/` — browser UI (HTML, CSS, and JavaScript).
- `package.json` — project commands and dependencies.
- `.env` — local database connection settings; copy from `.env.example`.
