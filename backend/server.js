
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const app = express();

app.use(cors());
app.use(express.json());

const SECRET = process.env.JWT_SECRET;
const PORT = process.env.PORT || 3000;

if (!SECRET || !process.env.DATABASE_URL) {
  throw new Error('JWT_SECRET and DATABASE_URL must be configured');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes('localhost')
    ? false
    : { rejectUnauthorized: false }
});

const round2 = n => Math.round(n * 100) / 100;

const pendingOtps = new Map();

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ')
    ? header.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({ error: 'Token missing' });
  }

  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

async function getMyAccount(userId) {
  const result = await pool.query(
    'SELECT * FROM accounts WHERE user_id = $1',
    [userId]
  );
  return result.rows[0];
}

async function checkTransfer(myAccount, to, amount) {
  if (!Number.isInteger(to) || to <= 0)
    return 'Enter a valid receiver account number';

  if (!(amount > 0))
    return 'Amount must be greater than zero';

  if (to === myAccount.id)
    return 'You cannot send money to your own account';

  const receiver = await pool.query(
    'SELECT id FROM accounts WHERE id = $1',
    [to]
  );

  if (!receiver.rows.length)
    return 'Receiver account not found';

  if (Number(myAccount.balance) < amount)
    return 'Insufficient balance';

  return null;
}

// Create database tables
async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      user_id BIGINT UNIQUE NOT NULL REFERENCES users(id),
      balance NUMERIC(12,2) NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      from_account BIGINT NOT NULL REFERENCES accounts(id),
      to_account BIGINT NOT NULL REFERENCES accounts(id),
      amount NUMERIC(12,2) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );
  `);

  console.log('PostgreSQL connected and tables ready');
}

// Register
app.post('/api/register', async (req, res) => {
  const { name, email, password } = req.body || {};

  if (!name || !email || !password || password.length < 6) {
    return res.status(400).json({
      error: 'Name, email and password of 6+ characters required'
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const hash = await bcrypt.hash(password, 10);

    const user = await client.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) RETURNING id',
      [name, email, hash]
    );

    const account = await client.query(
      'INSERT INTO accounts (user_id, balance) VALUES ($1,$2) RETURNING id',
      [user.rows[0].id, 1000]
    );

    await client.query('COMMIT');

    res.status(201).json({
      message: 'Registered successfully',
      account_no: Number(account.rows[0].id)
    });

  } catch (error) {
    await client.query('ROLLBACK');

    if (error.code === '23505') {
      return res.status(409).json({ error: 'Email already registered' });
    }

    res.status(500).json({ error: 'Registration failed' });

  } finally {
    client.release();
  }
});

// Login
app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};

    const result = await pool.query(
      'SELECT * FROM users WHERE email = $1',
      [email || '']
    );

    const user = result.rows[0];

    if (!user || !(await bcrypt.compare(password || '', user.password_hash))) {
      return res.status(401).json({ error: 'Wrong email or password' });
    }

    const token = jwt.sign(
      { id: Number(user.id), name: user.name },
      SECRET,
      { expiresIn: '1h' }
    );

    res.json({ token, name: user.name });

  } catch {
    res.status(500).json({ error: 'Login failed' });
  }
});

// Balance
app.get('/api/balance', auth, async (req, res) => {
  try {
    const acc = await getMyAccount(req.user.id);

    if (!acc) return res.status(404).json({ error: 'Account not found' });

    res.json({
      name: req.user.name,
      account_no: Number(acc.id),
      balance: round2(Number(acc.balance))
    });

  } catch {
    res.status(500).json({ error: 'Could not fetch balance' });
  }
});

// Request OTP
app.post('/api/transfer/request-otp', auth, async (req, res) => {
  try {
    const to = Number(req.body.to_account);
    const amount = round2(Number(req.body.amount));

    const me = await getMyAccount(req.user.id);

    if (!me) return res.status(404).json({ error: 'Account not found' });

    const problem = await checkTransfer(me, to, amount);

    if (problem) return res.status(400).json({ error: problem });

    const otp = String(Math.floor(100000 + Math.random() * 900000));

    pendingOtps.set(req.user.id, {
      otp,
      to,
      amount,
      expires: Date.now() + 5 * 60 * 1000
    });

    console.log(`Demo OTP for ${req.user.name}: ${otp}`);

    res.json({
      message: 'OTP generated in demo mode',
      demo_otp: otp
    });

  } catch {
    res.status(500).json({ error: 'Could not generate OTP' });
  }
});

// Transfer
app.post('/api/transfer', auth, async (req, res) => {
  const to = Number(req.body.to_account);
  const amount = round2(Number(req.body.amount));
  const otp = String(req.body.otp || '');

  const pending = pendingOtps.get(req.user.id);

  if (!pending || pending.expires < Date.now() ||
      pending.otp !== otp || pending.to !== to ||
      pending.amount !== amount) {
    return res.status(400).json({ error: 'Wrong or expired OTP' });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const senderResult = await client.query(
      'SELECT * FROM accounts WHERE user_id = $1 FOR UPDATE',
      [req.user.id]
    );

    const sender = senderResult.rows[0];

    if (!sender) throw new Error('Account not found');

    const receiverResult = await client.query(
      'SELECT * FROM accounts WHERE id = $1 FOR UPDATE',
      [to]
    );

    const receiver = receiverResult.rows[0];

    if (!receiver) throw new Error('Receiver account not found');
    if (Number(sender.id) === Number(receiver.id))
      throw new Error('Cannot transfer to own account');
    if (Number(sender.balance) < amount)
      throw new Error('Insufficient balance');

    await client.query(
      'UPDATE accounts SET balance = balance - $1 WHERE id = $2',
      [amount, sender.id]
    );

    await client.query(
      'UPDATE accounts SET balance = balance + $1 WHERE id = $2',
      [amount, receiver.id]
    );

    await client.query(
      'INSERT INTO transactions (from_account, to_account, amount) VALUES ($1,$2,$3)',
      [sender.id, receiver.id, amount]
    );

    await client.query('COMMIT');

    pendingOtps.delete(req.user.id);

    res.json({
      message: 'Transfer successful',
      amount,
      to_account: to
    });

  } catch (error) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: error.message });

  } finally {
    client.release();
  }
});

// Transaction history
app.get('/api/transactions', auth, async (req, res) => {
  try {
    const me = await getMyAccount(req.user.id);

    if (!me) return res.status(404).json({ error: 'Account not found' });

    const result = await pool.query(`
      SELECT id, from_account, to_account, amount, created_at
      FROM transactions
      WHERE from_account = $1 OR to_account = $1
      ORDER BY id DESC
    `, [me.id]);

    res.json(result.rows.map(t => ({
      ...t,
      id: Number(t.id),
      from_account: Number(t.from_account),
      to_account: Number(t.to_account),
      amount: Number(t.amount),
      type: Number(t.from_account) === Number(me.id) ? 'debit' : 'credit'
    })));

  } catch {
    res.status(500).json({ error: 'Could not fetch transactions' });
  }
});

// Start server
initializeDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Bank server running on port ${PORT}`);
    });
  })
  .catch(error => {
    console.error('Database startup failed:', error);
    process.exit(1);
  });
