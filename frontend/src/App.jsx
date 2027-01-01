
import { useState } from 'react';
import './App.css';

const API = 'https://banking-system-api-2lhz.onrender.com/api';

function App() {
  const [token, setToken] = useState(localStorage.getItem('bank_token') || '');
  const [user, setUser] = useState(localStorage.getItem('bank_name') || '');
  const [account, setAccount] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [transfer, setTransfer] = useState({ to_account: '', amount: '' });
  const [otp, setOtp] = useState('');
  const [demoOtp, setDemoOtp] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  async function request(path, method = 'GET', body = null, auth = false) {
    const response = await fetch(API + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: `Bearer ${token}` } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });

    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Something went wrong');
    return data;
  }

  async function loadDashboard(currentToken = token) {
    const headers = { Authorization: `Bearer ${currentToken}` };
    const [balanceResponse, transactionResponse] = await Promise.all([
      fetch(API + '/balance', { headers }),
      fetch(API + '/transactions', { headers })
    ]);

    if (!balanceResponse.ok || !transactionResponse.ok) {
      throw new Error('Could not load account information');
    }

    setAccount(await balanceResponse.json());
    setTransactions(await transactionResponse.json());
  }

  async function handleAuth(e) {
    e.preventDefault();
    setLoading(true);
    setMessage('');

    try {
      if (mode === 'register') {
        await request('/register', 'POST', form);
        setMessage('Registration successful! Please login.');
        setMode('login');
      } else {
        const data = await request('/login', 'POST', {
          email: form.email,
          password: form.password
        });

        localStorage.setItem('bank_token', data.token);
        localStorage.setItem('bank_name', data.name);
        setToken(data.token);
        setUser(data.name);
        await loadDashboard(data.token);
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function getOtp(e) {
    e.preventDefault();
    setMessage('');
    try {
      const data = await request('/transfer/request-otp', 'POST', {
        to_account: Number(transfer.to_account),
        amount: Number(transfer.amount)
      }, true);
      setDemoOtp(data.demo_otp);
      setMessage('Demo OTP: ' + data.demo_otp);
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function confirmTransfer(e) {
    e.preventDefault();
    setMessage('');
    try {
      const data = await request('/transfer', 'POST', {
        to_account: Number(transfer.to_account),
        amount: Number(transfer.amount),
        otp
      }, true);

      setMessage(data.message);
      setOtp('');
      setDemoOtp('');
      setTransfer({ to_account: '', amount: '' });
      await loadDashboard();
    } catch (error) {
      setMessage(error.message);
    }
  }

  function logout() {
    localStorage.removeItem('bank_token');
    localStorage.removeItem('bank_name');
    setToken('');
    setUser('');
    setAccount(null);
    setTransactions([]);
    setMessage('');
  }

  if (!token) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <div className="brand-mark">N</div>
          <h1>NexaBank</h1>
          <p className="muted">Your money. Your control.</p>

          <div className="auth-tabs">
            <button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setMessage(''); }}>Login</button>
            <button className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setMessage(''); }}>Register</button>
          </div>

          <form onSubmit={handleAuth}>
            {mode === 'register' && (
              <label>Full name
                <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Your name" />
              </label>
            )}
            <label>Email address
              <input required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" />
            </label>
            <label>Password
              <input required type="password" minLength="6" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="Minimum 6 characters" />
            </label>
            <button className="primary-btn" disabled={loading}>{loading ? 'Please wait...' : mode === 'login' ? 'Login to account' : 'Create account'}</button>
          </form>
          {message && <p className="notice">{message}</p>}
          <p className="small-note">Demo banking prototype · No real money involved</p>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">N</span> NexaBank</div>
        <p className="side-label">MENU</p>
        <a className="nav-item selected">▦ &nbsp; Overview</a>
        <a className="nav-item" href="#transfer">↗ &nbsp; Transfer money</a>
        <a className="nav-item" href="#transactions">◷ &nbsp; Transactions</a>
        <div className="sidebar-bottom">
          <p className="side-label">ACCOUNT</p>
          <button className="nav-item logout" onClick={logout}>↪ &nbsp; Logout</button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div><p className="muted">Welcome back,</p><h2>{user}</h2></div>
          <div className="avatar">{user.charAt(0).toUpperCase()}</div>
        </header>

        {message && <div className="notice dashboard-notice">{message}</div>}

        <section className="welcome-row">
          <div><h1>Dashboard</h1><p className="muted">Here's your account overview.</p></div>
          <span className="demo-tag">DEMO ACCOUNT</span>
        </section>

        {account ? (
          <section className="balance-card">
            <div><p>Total available balance</p><h2>₹{Number(account.balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</h2><span>Account number: {account.account_no}</span></div>
            <div className="card-symbol">N</div>
          </section>
        ) : <p>Loading account...</p>}

        <section className="stats-grid">
          <div className="stat-card"><span>Account holder</span><h3>{user}</h3><p>Verified demo profile</p></div>
          <div className="stat-card"><span>Account number</span><h3>{account?.account_no || '—'}</h3><p>NexaBank savings account</p></div>
          <div className="stat-card"><span>Transactions</span><h3>{transactions.length}</h3><p>Recorded activities</p></div>
        </section>

        <section className="content-grid">
          <div className="panel" id="transfer">
            <h2>Transfer money</h2>
            <p className="muted">Send funds to another demo account.</p>
            <form onSubmit={getOtp}>
              <label>Receiver account number
                <input required type="number" min="1" value={transfer.to_account} onChange={e => setTransfer({ ...transfer, to_account: e.target.value })} placeholder="Enter account number" />
              </label>
              <label>Amount (₹)
                <input required type="number" min="0.01" step="0.01" value={transfer.amount} onChange={e => setTransfer({ ...transfer, amount: e.target.value })} placeholder="Enter amount" />
              </label>
              <button className="primary-btn">Request demo OTP</button>
            </form>

            {demoOtp && (
              <form className="otp-form" onSubmit={confirmTransfer}>
                <p className="muted">Demo OTP: <strong>{demoOtp}</strong></p>
                <label>Enter OTP
                  <input required maxLength="6" value={otp} onChange={e => setOtp(e.target.value)} placeholder="6-digit OTP" />
                </label>
                <button className="primary-btn">Confirm transfer</button>
              </form>
            )}
          </div>

          <div className="panel" id="transactions">
            <h2>Recent transactions</h2>
            <p className="muted">Your latest account activity.</p>
            {transactions.length === 0 ? <p className="empty">No transactions yet.</p> : (
              <div className="transaction-list">
                {transactions.map(t => (
                  <div className="transaction" key={t.id}>
                    <div><strong>{t.type === 'debit' ? 'Money sent' : 'Money received'}</strong><p>{new Date(t.created_at + 'Z').toLocaleString()}</p></div>
                    <strong className={t.type === 'debit' ? 'debit' : 'credit'}>{t.type === 'debit' ? '-' : '+'}₹{Number(t.amount).toFixed(2)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
        <footer>© 2026 NexaBank · Educational prototype only</footer>
      </main>
    </div>
  );
}

export default App;
