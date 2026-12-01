const bcrypt = require('bcryptjs');
const { pool } = require('./db');

async function main() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Set a valid ADMIN_EMAIL in the environment.');
  }
  if (password.length < 14) {
    throw new Error('ADMIN_PASSWORD must be at least 14 characters.');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO admin_users (email, password_hash)
     VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash,
       is_active = TRUE, updated_at = now()`,
    [email, passwordHash]
  );
  console.log(`Admin credentials created/updated for ${email}. Remove credentials from the environment after this command.`);
}

main().catch((error) => {
  console.error('Could not create admin:', error.message);
  process.exitCode = 1;
}).finally(async () => {
  await pool.end();
});
