const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const express = require('express');
const session = require('express-session');
const mysql = require('mysql2/promise');

const app = express();
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'japanese_restaurant_pos',
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true
});

app.use(express.json({ limit: '8mb' }));
app.use(session({
  name: 'restaurant.pos.sid',
  secret: process.env.SESSION_SECRET || 'local-demo-only-change-this-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: false, maxAge: 8 * 60 * 60 * 1000 }
}));

const publicDirectory = path.resolve(__dirname, '..', 'public');
app.use(express.static(publicDirectory));

function sendError(res, status, message) {
  return res.status(status).json({ error: message });
}

function requireLogin(req, res, next) {
  if (!req.session.user) return sendError(res, 401, 'Please sign in first.');
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.user || req.session.user.role !== 'admin') {
    return sendError(res, 403, 'Administrator access is required.');
  }
  next();
}

function toCents(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100);
}

function validateProduct(body) {
  const categoryId = Number(body.categoryId);
  const price = Number(body.price);
  const stock = Number(body.stock);
  if (!Number.isInteger(categoryId) || categoryId < 1) return 'Choose a valid category.';
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 120) {
    return 'Product name is required and must be 120 characters or fewer.';
  }
  if (!Number.isFinite(price) || price < 0 || price > 99999999) return 'Enter a valid product price.';
  if (!Number.isInteger(stock) || stock < 0 || stock > 4294967295) return 'Stock must be a whole number of zero or more.';
  if (typeof body.description !== 'string' || body.description.length > 500) return 'Description must be 500 characters or fewer.';
  if (typeof body.imageUrl !== 'string' || body.imageUrl.length > 1000) return 'Image URL must be 1000 characters or fewer.';
  if (body.imageUrl && !/^https?:\/\/\S+$/i.test(body.imageUrl)) return 'Image URL must start with http:// or https://.';
  if (body.clearImage !== undefined && typeof body.clearImage !== 'boolean') return 'Image removal setting is invalid.';
  if (body.imageData) {
    if (body.imageUrl) return 'Upload a photo or provide an image URL, not both.';
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(body.imageMimeType)) {
      return 'Photo must be PNG, JPEG, or WebP format.';
    }
    if (typeof body.imageData !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.imageData)) {
      return 'Uploaded photo data is invalid.';
    }
    const imageBuffer = Buffer.from(body.imageData, 'base64');
    if (!imageBuffer.length || imageBuffer.length > 5 * 1024 * 1024 ||
        imageBuffer.toString('base64') !== body.imageData) {
      return 'Photo must be smaller than 5 MB and contain valid image data.';
    }
    const isPng = body.imageMimeType === 'image/png' &&
      imageBuffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isJpeg = body.imageMimeType === 'image/jpeg' &&
      imageBuffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
    const isWebp = body.imageMimeType === 'image/webp' &&
      imageBuffer.toString('ascii', 0, 4) === 'RIFF' &&
      imageBuffer.toString('ascii', 8, 12) === 'WEBP';
    if (!isPng && !isJpeg && !isWebp) return 'Photo contents do not match the selected image format.';
  } else if (body.imageMimeType) {
    return 'Photo data is missing.';
  }
  return null;
}

function getImageBuffer(body) {
  return body.imageData ? Buffer.from(body.imageData, 'base64') : null;
}

app.get('/api/session', async (req, res) => {
  try {
    const [settingsRows] = await pool.query(
      'SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN (?, ?, ?, ?, ?)',
      ['store_name', 'store_subtitle', 'currency', 'vat_rate', 'senior_pwd_discount_rate']
    );
    const settings = Object.fromEntries(settingsRows.map((row) => [row.setting_key, row.setting_value]));
    res.json({
      user: req.session.user || null,
      settings: {
        storeName: settings.store_name || 'Japanese Restaurant',
        subtitle: settings.store_subtitle || '',
        currency: settings.currency || 'PHP',
        vatRate: Number(settings.vat_rate || 0.12),
        seniorPwdDiscountRate: Number(settings.senior_pwd_discount_rate || 0.20)
      }
    });
  } catch (error) {
    console.error('Loading app settings failed:', error);
    sendError(res, 500, 'Unable to load restaurant settings.');
  }
});

app.post('/api/login', async (req, res) => {
  const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!username || !password) return sendError(res, 400, 'Enter your username and password.');

  try {
    const [rows] = await pool.execute(
      'SELECT id, username, password_hash, display_name, role FROM users WHERE username = ? AND is_active = 1',
      [username]
    );
    const account = rows[0];
    if (!account || !(await bcrypt.compare(password, account.password_hash))) {
      return sendError(res, 401, 'Incorrect username or password.');
    }
    req.session.regenerate((error) => {
      if (error) {
        console.error('Creating login session failed:', error);
        return sendError(res, 500, 'Unable to start your session.');
      }
      req.session.user = {
        id: account.id,
        username: account.username,
        displayName: account.display_name,
        role: account.role
      };
      res.json({ user: req.session.user });
    });
  } catch (error) {
    console.error('Login failed:', error);
    sendError(res, 500, 'Unable to sign in.');
  }
});

app.post('/api/logout', requireLogin, (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      console.error('Ending login session failed:', error);
      return sendError(res, 500, 'Unable to sign out.');
    }
    res.clearCookie('restaurant.pos.sid');
    res.json({ ok: true });
  });
});

app.get('/api/categories', requireLogin, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name FROM categories WHERE is_active = 1 ORDER BY sort_order, name'
    );
    res.json(rows);
  } catch (error) {
    console.error('Loading categories failed:', error);
    sendError(res, 500, 'Unable to load menu categories.');
  }
});

app.get('/api/tables', requireLogin, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, table_number AS tableNumber, seats, zone,
              floor_row AS floorRow, floor_column AS floorColumn
       FROM dining_tables WHERE is_active = 1
       ORDER BY floor_row, floor_column`
    );
    res.json(rows);
  } catch (error) {
    console.error('Loading dining tables failed:', error);
    sendError(res, 500, 'Unable to load dining tables.');
  }
});

app.get('/api/products', requireLogin, async (req, res) => {
  const includeArchived = req.query.includeArchived === '1' && req.session.user.role === 'admin';
  const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const conditions = [];
  const values = [];
  if (!includeArchived) conditions.push('p.is_archived = 0');
  if (search) {
    conditions.push('(p.name LIKE ? OR p.description LIKE ?)');
    values.push(`%${search}%`, `%${search}%`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const [rows] = await pool.execute(
      `SELECT p.id, p.category_id AS categoryId, c.name AS category, p.name, p.description,
              p.price, p.stock, p.image_url AS imageUrl, p.image_data IS NOT NULL AS hasImage,
              p.is_archived AS isArchived
       FROM products p JOIN categories c ON c.id = p.category_id
       ${where} ORDER BY c.sort_order, p.name`,
      values
    );
    res.json(rows);
  } catch (error) {
    console.error('Loading products failed:', error);
    sendError(res, 500, 'Unable to load products.');
  }
});

app.get('/api/products/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return sendError(res, 400, 'Invalid product ID.');
  try {
    const [rows] = await pool.execute(
      `SELECT id, category_id AS categoryId, name, description, price, stock,
              image_url AS imageUrl, image_data IS NOT NULL AS hasImage,
              is_archived AS isArchived
       FROM products WHERE id = ?`,
      [id]
    );
    if (!rows.length) return sendError(res, 404, 'Product not found.');
    res.json(rows[0]);
  } catch (error) {
    console.error('Retrieving product failed:', error);
    sendError(res, 500, 'Unable to retrieve product.');
  }
});

app.get('/api/products/:id/image', requireLogin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return sendError(res, 400, 'Invalid product ID.');
  try {
    const [rows] = await pool.execute(
      'SELECT image_data, image_mime_type FROM products WHERE id = ?',
      [id]
    );
    if (!rows.length || !rows[0].image_data) return sendError(res, 404, 'Product photo not found.');
    res.type(rows[0].image_mime_type).set('Cache-Control', 'private, max-age=3600').send(rows[0].image_data);
  } catch (error) {
    console.error('Loading product photo failed:', error);
    sendError(res, 500, 'Unable to load product photo.');
  }
});

app.post('/api/products', requireAdmin, async (req, res) => {
  const validationError = validateProduct(req.body);
  if (validationError) return sendError(res, 400, validationError);
  try {
    const [categoryRows] = await pool.execute(
      'SELECT id FROM categories WHERE id = ? AND is_active = 1',
      [Number(req.body.categoryId)]
    );
    if (!categoryRows.length) return sendError(res, 400, 'Selected category is not available.');
    const [result] = await pool.execute(
      `INSERT INTO products
       (category_id, name, description, price, stock, image_url, image_data, image_mime_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [Number(req.body.categoryId), req.body.name.trim(), req.body.description.trim(),
        Number(req.body.price).toFixed(2), Number(req.body.stock), req.body.imageUrl.trim(),
        getImageBuffer(req.body), req.body.imageData ? req.body.imageMimeType : null]
    );
    res.status(201).json({ id: result.insertId });
  } catch (error) {
    console.error('Creating product failed:', error);
    sendError(res, 500, 'Unable to create product.');
  }
});

app.put('/api/products/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return sendError(res, 400, 'Invalid product ID.');
  const validationError = validateProduct(req.body);
  if (validationError) return sendError(res, 400, validationError);
  try {
    const [categoryRows] = await pool.execute(
      'SELECT id FROM categories WHERE id = ? AND is_active = 1',
      [Number(req.body.categoryId)]
    );
    if (!categoryRows.length) return sendError(res, 400, 'Selected category is not available.');
    const imageBuffer = getImageBuffer(req.body);
    const imageChanged = Boolean(imageBuffer || req.body.imageUrl.trim() || req.body.clearImage);
    const imageFields = imageChanged
      ? ', image_url = ?, image_data = ?, image_mime_type = ?'
      : '';
    const values = [
      Number(req.body.categoryId), req.body.name.trim(), req.body.description.trim(),
      Number(req.body.price).toFixed(2), Number(req.body.stock), id
    ];
    if (imageChanged) {
      values.splice(5, 0,
        imageBuffer ? '' : req.body.clearImage ? '' : req.body.imageUrl.trim(),
        imageBuffer || null,
        imageBuffer ? req.body.imageMimeType : null);
    }
    const [result] = await pool.execute(
      `UPDATE products
       SET category_id = ?, name = ?, description = ?, price = ?, stock = ?${imageFields}
       WHERE id = ? AND is_archived = 0`,
      values
    );
    if (!result.affectedRows) return sendError(res, 404, 'Active product not found.');
    res.json({ ok: true });
  } catch (error) {
    console.error('Updating product failed:', error);
    sendError(res, 500, 'Unable to update product.');
  }
});

app.delete('/api/products/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return sendError(res, 400, 'Invalid product ID.');
  try {
    const [result] = await pool.execute(
      'UPDATE products SET is_archived = 1 WHERE id = ? AND is_archived = 0',
      [id]
    );
    if (!result.affectedRows) return sendError(res, 404, 'Active product not found.');
    res.json({ ok: true });
  } catch (error) {
    console.error('Archiving product failed:', error);
    sendError(res, 500, 'Unable to archive product.');
  }
});

app.post('/api/products/:id/restore', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return sendError(res, 400, 'Invalid product ID.');
  try {
    const [result] = await pool.execute(
      'UPDATE products SET is_archived = 0 WHERE id = ? AND is_archived = 1',
      [id]
    );
    if (!result.affectedRows) return sendError(res, 404, 'Archived product not found.');
    res.json({ ok: true });
  } catch (error) {
    console.error('Restoring product failed:', error);
    sendError(res, 500, 'Unable to restore product.');
  }
});

app.post('/api/orders', requireLogin, async (req, res) => {
  if (!Array.isArray(req.body.items) || req.body.items.length === 0 || req.body.items.length > 100) {
    return sendError(res, 400, 'Add at least one product to the order.');
  }
  const orderType = req.body.orderType;
  if (!['dine_in', 'takeout'].includes(orderType)) {
    return sendError(res, 400, 'Choose dine-in or takeout for this order.');
  }
  const tableId = orderType === 'dine_in' ? Number(req.body.tableId) : null;
  if (orderType === 'dine_in' && (!Number.isInteger(tableId) || tableId < 1)) {
    return sendError(res, 400, 'Select a table for dine-in orders.');
  }
  const discountType = req.body.discountType || 'none';
  if (!['none', 'senior', 'pwd'].includes(discountType)) {
    return sendError(res, 400, 'Choose a valid discount type.');
  }
  const quantities = new Map();
  for (const item of req.body.items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return sendError(res, 400, 'Each order item must be an object.');
    }
    const productId = Number(item.productId);
    const quantity = Number(item.quantity);
    const eligibleQuantity = Number(item.eligibleQuantity || 0);
    if (!Number.isInteger(productId) || productId < 1 || !Number.isInteger(quantity) || quantity < 1 ||
        !Number.isInteger(eligibleQuantity) || eligibleQuantity < 0 || eligibleQuantity > quantity) {
      return sendError(res, 400, 'Each order item needs valid quantities, including its eligible discount quantity.');
    }
    if (discountType === 'none' && eligibleQuantity > 0) {
      return sendError(res, 400, 'Choose Senior Citizen or PWD before marking eligible items.');
    }
    const existing = quantities.get(productId) || { quantity: 0, eligibleQuantity: 0 };
    quantities.set(productId, {
      quantity: existing.quantity + quantity,
      eligibleQuantity: existing.eligibleQuantity + eligibleQuantity
    });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const ids = [...quantities.keys()].sort((a, b) => a - b);
    let tableNumber = null;
    if (orderType === 'dine_in') {
      const [tableRows] = await connection.execute(
        'SELECT table_number FROM dining_tables WHERE id = ? AND is_active = 1 FOR UPDATE',
        [tableId]
      );
      if (!tableRows.length) {
        await connection.rollback();
        return sendError(res, 400, 'Selected table is not available.');
      }
      tableNumber = tableRows[0].table_number;
    }
    const [products] = await connection.query(
      `SELECT id, name, price, stock FROM products
       WHERE id IN (${ids.map(() => '?').join(',')}) AND is_archived = 0
       ORDER BY id FOR UPDATE`,
      ids
    );
    if (products.length !== ids.length) {
      await connection.rollback();
      return sendError(res, 400, 'One or more selected products are no longer available.');
    }
    const [settingsRows] = await connection.query(
      'SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN (?, ?)',
      ['vat_rate', 'senior_pwd_discount_rate']
    );
    const settings = Object.fromEntries(settingsRows.map((row) => [row.setting_key, row.setting_value]));
    const vatRate = Number(settings.vat_rate || 0.12);
    const discountRate = discountType === 'none' ? 0 : Number(settings.senior_pwd_discount_rate || 0.20);

    let subtotalCents = 0;
    let vatExemptSalesCents = 0;
    let discountCents = 0;
    const orderLines = [];
    for (const product of products) {
      const { quantity, eligibleQuantity } = quantities.get(product.id);
      if (quantity > product.stock) {
        await connection.rollback();
        return sendError(res, 400, `${product.name} has only ${product.stock} left in stock.`);
      }
      const unitPriceCents = toCents(product.price);
      const lineTotalCents = unitPriceCents * quantity;
      const lineVatExemptCents = unitPriceCents * eligibleQuantity;
      const lineDiscountCents = Math.round(lineVatExemptCents * discountRate);
      subtotalCents += lineTotalCents;
      vatExemptSalesCents += lineVatExemptCents;
      discountCents += lineDiscountCents;
      orderLines.push({
        product, quantity, eligibleQuantity, unitPriceCents, lineTotalCents,
        lineVatExemptCents, lineDiscountCents
      });
    }

    if (discountType !== 'none' && vatExemptSalesCents === 0) {
      await connection.rollback();
      return sendError(res, 400, 'Mark at least one eligible item quantity for the selected discount.');
    }
    const vatCents = Math.round((subtotalCents - vatExemptSalesCents) * vatRate);
    const totalCents = subtotalCents - discountCents + vatCents;
    const amountPaidCents = toCents(req.body.amountPaid);
    if (!Number.isSafeInteger(amountPaidCents) || amountPaidCents < totalCents) {
      await connection.rollback();
      return sendError(res, 400, 'Payment must be equal to or greater than the total.');
    }

    const receiptNumber = `YS-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const [orderResult] = await connection.execute(
      `INSERT INTO orders
       (receipt_number, cashier_id, order_type, table_id, subtotal, vat_rate,
        vat_exempt_sales, vat_amount, discount_type, discount_rate, discount_amount,
        total, amount_paid, change_due)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [receiptNumber, req.session.user.id, orderType, tableId,
        (subtotalCents / 100).toFixed(2), vatRate,
        (vatExemptSalesCents / 100).toFixed(2), (vatCents / 100).toFixed(2),
        discountType, discountRate, (discountCents / 100).toFixed(2),
        (totalCents / 100).toFixed(2),
        (amountPaidCents / 100).toFixed(2), ((amountPaidCents - totalCents) / 100).toFixed(2)]
    );

    for (const line of orderLines) {
      await connection.execute(
        `INSERT INTO order_items
         (order_id, product_id, product_name, unit_price, quantity, eligible_quantity, line_total, discount_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderResult.insertId, line.product.id, line.product.name,
          (line.unitPriceCents / 100).toFixed(2), line.quantity, line.eligibleQuantity,
          (line.lineTotalCents / 100).toFixed(2), (line.lineDiscountCents / 100).toFixed(2)]
      );
      await connection.execute('UPDATE products SET stock = stock - ? WHERE id = ?', [
        line.quantity, line.product.id
      ]);
    }
    await connection.commit();
    res.status(201).json({
      id: orderResult.insertId,
      receiptNumber,
      createdAt: new Date().toISOString(),
      cashier: req.session.user.displayName,
      orderType,
      tableNumber,
      discountType,
      discountRate,
      discountAmount: discountCents / 100,
      vatExemptSales: vatExemptSalesCents / 100,
      items: orderLines.map((line) => ({
        name: line.product.name,
        quantity: line.quantity,
        eligibleQuantity: line.eligibleQuantity,
        unitPrice: line.unitPriceCents / 100,
        lineTotal: line.lineTotalCents / 100,
        discountAmount: line.lineDiscountCents / 100
      })),
      subtotal: subtotalCents / 100,
      vatRate,
      vat: vatCents / 100,
      total: totalCents / 100,
      amountPaid: amountPaidCents / 100,
      change: (amountPaidCents - totalCents) / 100
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Processing order failed:', error);
    sendError(res, 500, 'Unable to process this order. Please try again.');
  } finally {
    if (connection) connection.release();
  }
});

app.get('/api/orders', requireLogin, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT o.id, o.receipt_number AS receiptNumber, o.order_type AS orderType,
              t.table_number AS tableNumber, o.discount_type AS discountType,
              o.discount_amount AS discountAmount, o.subtotal, o.vat_amount AS vat,
              o.total, o.amount_paid AS amountPaid, o.change_due AS changeDue,
              o.created_at AS createdAt, u.display_name AS cashier,
              (SELECT GROUP_CONCAT(CONCAT(oi.product_name, ' x', oi.quantity) ORDER BY oi.id SEPARATOR ', ')
               FROM order_items oi WHERE oi.order_id = o.id) AS items
       FROM orders o
       JOIN users u ON u.id = o.cashier_id
       LEFT JOIN dining_tables t ON t.id = o.table_id
       ORDER BY o.created_at DESC
       LIMIT 50`
    );
    res.json(rows);
  } catch (error) {
    console.error('Loading order history failed:', error);
    sendError(res, 500, 'Unable to load order history.');
  }
});

app.get('/api/orders/:id', requireLogin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return sendError(res, 400, 'Invalid order ID.');
  try {
    const [orderRows] = await pool.execute(
      `SELECT o.id, o.receipt_number AS receiptNumber, o.order_type AS orderType,
              t.table_number AS tableNumber, o.discount_type AS discountType,
              o.discount_rate AS discountRate, o.discount_amount AS discountAmount,
              o.subtotal, o.vat_rate AS vatRate, o.vat_exempt_sales AS vatExemptSales,
              o.vat_amount AS vat, o.total, o.amount_paid AS amountPaid,
              o.change_due AS changeDue, o.created_at AS createdAt, u.display_name AS cashier
       FROM orders o JOIN users u ON u.id = o.cashier_id
       LEFT JOIN dining_tables t ON t.id = o.table_id
       WHERE o.id = ?`,
      [id]
    );
    if (!orderRows.length) return sendError(res, 404, 'Receipt not found.');
    const [items] = await pool.execute(
      `SELECT product_name AS name, unit_price AS unitPrice, quantity,
              eligible_quantity AS eligibleQuantity, line_total AS lineTotal,
              discount_amount AS discountAmount
       FROM order_items WHERE order_id = ? ORDER BY id`,
      [id]
    );
    res.json({ ...orderRows[0], items });
  } catch (error) {
    console.error('Loading receipt details failed:', error);
    sendError(res, 500, 'Unable to load receipt details.');
  }
});

app.use('/api', (req, res) => sendError(res, 404, 'API endpoint not found.'));
app.get('*', (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log(`Japanese restaurant POS running at http://localhost:${port}`);
});

process.on('SIGINT', async () => {
  await pool.end();
  process.exit(0);
});
