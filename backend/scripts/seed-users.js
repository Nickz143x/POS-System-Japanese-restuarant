const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '.env') });
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');

async function seedUsers() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'japanese_restaurant_pos'
  });

  try {
    const accounts = [
      { username: 'admin', password: 'Admin123!', name: 'Store Administrator', role: 'admin' },
      { username: 'cashier', password: 'Cashier123!', name: 'Demo Cashier', role: 'cashier' }
    ];

    for (const account of accounts) {
      const passwordHash = await bcrypt.hash(account.password, 12);
      await connection.execute(
        `INSERT INTO users (username, password_hash, display_name, role)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE username = VALUES(username)`,
        [account.username, passwordHash, account.name, account.role]
      );
    }

    console.log('Demo accounts are ready: admin / Admin123! and cashier / Cashier123!');
  } finally {
    await connection.end();
  }
}

seedUsers().catch((error) => {
  console.error('Unable to seed demo users:', error.message);
  process.exitCode = 1;
});
