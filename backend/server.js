// Banking System App - Backend (prototype)
// Run:  node server.js   (server starts on http://localhost:3000)

const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');

const app = express();
app.use(cors());
app.use(express.json());

const SECRET = process.env.JWT_SECRET || 'change-this-secret-for-real-use';
const PORT = process.env.PORT || 3000;

// ---------- Database ----------
const db = new Database('bank.db');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    balance REAL NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_account INTEGER NOT NULL,
    to_account INTEGER NOT NULL,
    amount REAL NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// ---------- Helpers ----------
const round2 = (n) => Math.round(n * 100) / 100;

// Login check: reads the token from the "Authorization: Bearer <token>" header
function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Unauthorized: token missing' });
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized: invalid or expired token' });
  }
}

function getMyAccount(userId) {
  return db.prepare('SELECT * FROM accounts WHERE user_id = ?').get(userId);
}

// All-or-nothing transfer: if anything fails, nothing is saved
const doTransfer = db.transaction((from, to, amount) => {
  const sender = db.prepare('SELECT * FROM accounts WHERE id = ?').get(from);
  if (sender.balance < amount) throw new Error('Insufficient balance');
  db.prepare('UPDATE accounts SET balance = balance - ? WHERE id = ?').run(amount, from);
  db.prepare('UPDATE accounts SET balance = balance + ? WHERE id = ?').run(amount, to);
  db.prepare('INSERT INTO transactions (from_account, to_account, amount) VALUES (?, ?, ?)')
    .run(from, to, amount);
});

// Pending OTPs (kept in memory for the prototype): userId -> { otp, to, amount, expires }
const pendingOtps = new Map();

// Checks the transfer details. Returns an error message, or null if all is fine.
function checkTransfer(myAccount, to, amount) {
  if (!Number.isInteger(to) || to <= 0) return 'Enter a valid receiver account number';
  if (!(amount > 0)) return 'Amount must be greater than zero';
  if (to === myAccount.id) return 'You cannot send money to your own account';
  if (!db.prepare('SELECT id FROM accounts WHERE id = ?').get(to)) return 'Receiver account not found';
  if (myAccount.balance < amount) return 'Insufficient balance';
  return null;
}

// ---------- Routes ----------

// 1. Register: creates a user and an accountapp.post with Rs. 1000 starting balance
app.post('/api/register', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password || password.length < 6) {
    return res.status(400).json({ error: 'Name, email and a password of 6+ characters are required' });
  }
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    return res.status(409).json({ error: 'Email already registered' });
  }
  const hash = bcrypt.hashSync(password, 10);
  const create = db.transaction(() => {
    const u = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run(name, email, hash);
    const a = db.prepare('INSERT INTO accounts (user_id, balance) VALUES (?, ?)').run(u.lastInsertRowid, 1000);
    return a.lastInsertRowid;
  });
  const accountNo = create();
  res.status(201).json({ message: 'Registered successfully', account_no: Number(accountNo) });
});

// 2. Login: checks password and returns a token
app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email || '');
  if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
    return res.status(401).json({ error: 'Wrong email or password' });
  }
  const token = jwt.sign({ id: user.id, name: user.name }, SECRET, { expiresIn: '1h' });
  res.json({ token, name: user.name });
});

// 3. Balance
app.get('/api/balance', auth, (req, res) => {
  const acc = getMyAccount(req.user.id);
  res.json({ name: req.user.name, account_no: acc.id, balance: round2(acc.balance) });
});

// 4a. Transfer step 1: check details and send OTP
//     (prototype: the OTP is printed in this terminal and also returned as demo_otp)
app.post('/api/transfer/request-otp', auth, (req, res) => {
  const to = Number(req.body.to_account);
  const amount = round2(Number(req.body.amount));
  const me = getMyAccount(req.user.id);
  const problem = checkTransfer(me, to, amount);
  if (problem) return res.status(400).json({ error: problem });

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  pendingOtps.set(req.user.id, { otp, to, amount, expires: Date.now() + 5 * 60 * 1000 });
  console.log(`OTP for ${req.user.name}: ${otp}`);
  res.json({ message: 'OTP sent (demo mode)', demo_otp: otp });
});

// 4b. Transfer step 2: verify OTP and move the money
app.post('/api/transfer', auth, (req, res) => {
  const to = Number(req.body.to_account);
  const amount = round2(Number(req.body.amount));
  const otp = String(req.body.otp || '');
  const pending = pendingOtps.get(req.user.id);

  if (!pending || pending.expires < Date.now() || pending.otp !== otp ||
      pending.to !== to || pending.amount !== amount) {
    return res.status(400).json({ error: 'Wrong or expired OTP' });
  }

  const me = getMyAccount(req.user.id);
  const problem = checkTransfer(me, to, amount);
  if (problem) return res.status(400).json({ error: problem });

  try {
    doTransfer(me.id, to, amount);
    pendingOtps.delete(req.user.id);
    res.json({ message: 'Transfer successful', amount, to_account: to });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// 5. Transaction history
app.get('/api/transactions', auth, (req, res) => {
  const me = getMyAccount(req.user.id);
  const rows = db.prepare(`
    SELECT id, from_account, to_account, amount, created_at
    FROM transactions
    WHERE from_account = ? OR to_account = ?
    ORDER BY id DESC
  `).all(me.id, me.id);
  res.json(rows.map((t) => ({ ...t, type: t.from_account === me.id ? 'debit' : 'credit' })));
});

app.listen(PORT, () => console.log(`Bank server running on http://localhost:${PORT}`));
