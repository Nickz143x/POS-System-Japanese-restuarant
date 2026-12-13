const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '.env') });
const mysql = require('mysql2/promise');

const maxImageBytes = 5 * 1024 * 1024;
const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);

async function seedImages() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'japanese_restaurant_pos'
  });

  try {
    const [products] = await connection.query(
      `SELECT id, name, image_url AS imageUrl
       FROM products
       WHERE image_url <> '' AND image_data IS NULL`
    );
    for (const product of products) {
      const response = await fetch(product.imageUrl);
      if (!response.ok) throw new Error(`Image download failed for ${product.name}: HTTP ${response.status}`);
      const mimeType = (response.headers.get('content-type') || '').split(';')[0].toLowerCase();
      if (!allowedTypes.has(mimeType)) throw new Error(`Unsupported image format for ${product.name}: ${mimeType || 'unknown'}`);
      const image = Buffer.from(await response.arrayBuffer());
      if (!image.length || image.length > maxImageBytes) {
        throw new Error(`Image for ${product.name} must be smaller than 5 MB.`);
      }
      await connection.execute(
        `UPDATE products
         SET image_data = ?, image_mime_type = ?, image_url = ''
         WHERE id = ? AND image_data IS NULL`,
        [image, mimeType, product.id]
      );
      console.log(`Stored photo in MySQL: ${product.name}`);
    }
    await connection.execute(
      "UPDATE products SET image_url = '' WHERE image_data IS NOT NULL AND image_url <> ''"
    );
    if (!products.length) console.log('All product photos are already stored in MySQL.');
  } finally {
    await connection.end();
  }
}

seedImages().catch((error) => {
  console.error('Unable to store sample photos:', error.message);
  process.exitCode = 1;
});
