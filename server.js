const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();

// ============================================
// MIDDLEWARE
// ============================================
app.use(express.json());
app.use(express.static('public'));

// ============================================
// CONFIGURATION (EASY TO CHANGE)
// ============================================
const JWT_SECRET = process.env.JWT_SECRET || 'spendora-secret-key-2024';
const PORT = process.env.PORT || 3000;

// MongoDB Connection - CHANGE THIS TO YOUR MONGODB ATLAS URL
// For deployment: Use environment variable
// For local: Use localhost
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/spendora';

// ============================================
// CONNECT TO DATABASE
// ============================================
console.log('🔄 Connecting to MongoDB...');

mongoose.connect(MONGODB_URI)
  .then(() => {
    console.log('✅ MongoDB Connected Successfully!');
    console.log('📊 Database ready to use');
  })
  .catch((err) => {
    console.error('❌ MongoDB Connection FAILED!');
    console.error('Error:', err.message);
    console.log('\n💡 SOLUTION:');
    console.log('1. If using MongoDB Atlas, check your connection string');
    console.log('2. Make sure your IP is whitelisted (0.0.0.0/0)');
    console.log('3. Verify username and password are correct');
    console.log('4. OR use local MongoDB: mongodb://localhost:27017/spendora\n');
  });

// ============================================
// DATABASE SCHEMAS (STRUCTURE)
// ============================================

// User Schema - What information we store about each user
const UserSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  name: { type: String, default: 'User' },
  currency: { type: String, default: 'USD' },
  theme: { type: String, default: 'light' },
  totalIncome: { type: Number, default: 0 },
  totalExpense: { type: Number, default: 0 },
  savingsGoal: { type: Number, default: 0 },
  monthlyBudget: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});

// Expense Schema - What information we store about each expense
const ExpenseSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  amount: { type: Number, required: true },
  date: { type: Date, required: true },
  category: { type: String, default: 'Other' },
  paymentMethod: { type: String, default: 'cash' },
  createdAt: { type: Date, default: Date.now }
});

// Savings Bank Schema - Virtual bank account for savings
const SavingsBankSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  totalSavings: { type: Number, default: 0 },
  pin: { type: String, default: null }, // Hashed PIN for security
  currency: { type: String, default: 'USD' },
  isLocked: { type: Boolean, default: true },
  unlockDate: { type: Date, default: null },
  autoSavePercentage: { type: Number, default: 10 }, // Auto-save 10% of each expense
  transactions: [{
    amount: { type: Number, required: true },
    note: { type: String, default: '' },
    date: { type: Date, default: Date.now },
    type: { type: String, default: 'deposit' } // deposit or withdrawal
  }],
  createdAt: { type: Date, default: Date.now }
});

// Create Models
const User = mongoose.model('User', UserSchema);
const Expense = mongoose.model('Expense', ExpenseSchema);
const SavingsBank = mongoose.model('SavingsBank', SavingsBankSchema);

// ============================================
// AUTHENTICATION MIDDLEWARE
// ============================================
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Please login first' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Session expired, please login again' });
    }
    req.userId = user.userId;
    next();
  });
}

// ============================================
// API ROUTES
// ============================================

// SIGNUP
app.post('/signup', async (req, res) => {
  try {
    const { email, password, name } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ error: 'Email already registered' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = new User({
      email,
      password: hashedPassword,
      name: name || 'User'
    });

    await newUser.save();
    console.log('✅ New user created:', email);

    const token = jwt.sign({ userId: newUser._id }, JWT_SECRET, { expiresIn: '30d' });

    res.status(201).json({
      success: true,
      token,
      user: { id: newUser._id, email: newUser.email, name: newUser.name }
    });
  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// LOGIN
app.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ error: 'Invalid email or password' });
    }

    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      return res.status(400).json({ error: 'Invalid email or password' });
    }

    console.log('✅ User logged in:', email);

    const token = jwt.sign({ userId: user._id }, JWT_SECRET, { expiresIn: '30d' });

    res.json({
      success: true,
      token,
      user: { id: user._id, email: user.email, name: user.name }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET PROFILE
app.get('/profile', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.userId).select('-password');
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// UPDATE PROFILE
app.put('/profile', authenticateToken, async (req, res) => {
  try {
    const { name, currency, theme, totalIncome, savingsGoal, monthlyBudget } = req.body;

    const updateData = {};
    if (name) updateData.name = name;
    if (currency) updateData.currency = currency;
    if (theme) updateData.theme = theme;
    if (totalIncome !== undefined) updateData.totalIncome = totalIncome;
    if (savingsGoal !== undefined) updateData.savingsGoal = savingsGoal;
    if (monthlyBudget !== undefined) updateData.monthlyBudget = monthlyBudget;

    const user = await User.findByIdAndUpdate(req.userId, updateData, { new: true }).select('-password');
    res.json({ success: true, user });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET EXPENSES
app.get('/expenses', authenticateToken, async (req, res) => {
  try {
    const expenses = await Expense.find({ userId: req.userId }).sort({ date: -1 });
    res.json(expenses);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ADD EXPENSE
app.post('/expenses', authenticateToken, async (req, res) => {
  try {
    const { title, amount, date, category, paymentMethod } = req.body;

    if (!title || !amount || !date) {
      return res.status(400).json({ error: 'Title, amount, and date required' });
    }

    const newExpense = new Expense({
      userId: req.userId,
      title,
      amount: parseFloat(amount),
      date,
      category: category || 'Other',
      paymentMethod: paymentMethod || 'cash'
    });

    await newExpense.save();

    const expenses = await Expense.find({ userId: req.userId });
    const totalExpense = expenses.reduce((sum, exp) => sum + exp.amount, 0);
    await User.findByIdAndUpdate(req.userId, { totalExpense });

    res.status(201).json({ success: true, expense: newExpense });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// UPDATE EXPENSE
app.put('/expenses/:id', authenticateToken, async (req, res) => {
  try {
    const { title, amount, date, category, paymentMethod } = req.body;
    
    const expense = await Expense.findOne({ _id: req.params.id, userId: req.userId });
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found' });
    }

    if (title) expense.title = title;
    if (amount) expense.amount = parseFloat(amount);
    if (date) expense.date = date;
    if (category) expense.category = category;
    if (paymentMethod) expense.paymentMethod = paymentMethod;

    await expense.save();

    const expenses = await Expense.find({ userId: req.userId });
    const totalExpense = expenses.reduce((sum, exp) => sum + exp.amount, 0);
    await User.findByIdAndUpdate(req.userId, { totalExpense });

    res.json({ success: true, expense });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE EXPENSE
app.delete('/expenses/:id', authenticateToken, async (req, res) => {
  try {
    const expense = await Expense.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found' });
    }

    const expenses = await Expense.find({ userId: req.userId });
    const totalExpense = expenses.reduce((sum, exp) => sum + exp.amount, 0);
    await User.findByIdAndUpdate(req.userId, { totalExpense });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ============================================
// SAVINGS BANK ROUTES
// ============================================

// GET SAVINGS BANK
app.get('/savings-bank', authenticateToken, async (req, res) => {
  try {
    let savingsBank = await SavingsBank.findOne({ userId: req.userId });
    
    if (!savingsBank) {
      return res.status(404).json({ error: 'Savings bank not found' });
    }

    // Check if should be unlocked (3 months = 90 days)
    const createdDate = new Date(savingsBank.createdAt);
    const unlockDate = new Date(createdDate.getTime() + (90 * 24 * 60 * 60 * 1000));
    const isUnlocked = new Date() >= unlockDate;
    
    if (isUnlocked && savingsBank.isLocked) {
      savingsBank.isLocked = false;
      savingsBank.unlockDate = unlockDate;
      await savingsBank.save();
    }

    res.json(savingsBank);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// CREATE SAVINGS BANK
app.post('/savings-bank', authenticateToken, async (req, res) => {
  try {
    // Check if already exists
    let savingsBank = await SavingsBank.findOne({ userId: req.userId });
    if (savingsBank) {
      return res.json(savingsBank);
    }

    // Get user's currency
    const user = await User.findById(req.userId);
    
    // Create new savings bank
    savingsBank = new SavingsBank({
      userId: req.userId,
      currency: user.currency || 'USD',
      isLocked: true
    });

    await savingsBank.save();
    console.log('✅ Savings bank created for user:', user.email);

    res.status(201).json(savingsBank);
  } catch (error) {
    console.error('Create savings bank error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// DEPOSIT TO SAVINGS BANK
app.post('/savings-bank/deposit', authenticateToken, async (req, res) => {
  try {
    const { amount, note } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Invalid amount' });
    }

    let savingsBank = await SavingsBank.findOne({ userId: req.userId });
    
    if (!savingsBank) {
      // Create if doesn't exist
      const user = await User.findById(req.userId);
      savingsBank = new SavingsBank({
        userId: req.userId,
        currency: user.currency || 'USD'
      });
    }

    // Add transaction
    savingsBank.transactions.push({
      amount: parseFloat(amount),
      note: note || 'Manual deposit',
      date: new Date(),
      type: 'deposit'
    });

    // Update total
    savingsBank.totalSavings += parseFloat(amount);

    await savingsBank.save();
    console.log('✅ Deposit made:', amount);

    res.json({ success: true, savingsBank });
  } catch (error) {
    console.error('Deposit error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// SET PIN
app.put('/savings-bank/set-pin', authenticateToken, async (req, res) => {
  try {
    const { pin } = req.body;

    if (!pin || pin.length !== 4) {
      return res.status(400).json({ error: 'PIN must be 4 digits' });
    }

    // Hash the PIN
    const hashedPin = await bcrypt.hash(pin, 10);

    const savingsBank = await SavingsBank.findOneAndUpdate(
      { userId: req.userId },
      { pin: hashedPin },
      { new: true }
    );

    if (!savingsBank) {
      return res.status(404).json({ error: 'Savings bank not found' });
    }

    console.log('✅ PIN set for savings bank');
    res.json({ success: true, message: 'PIN set successfully' });
  } catch (error) {
    console.error('Set PIN error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// VERIFY PIN
app.post('/savings-bank/verify-pin', authenticateToken, async (req, res) => {
  try {
    const { pin } = req.body;

    const savingsBank = await SavingsBank.findOne({ userId: req.userId });
    
    if (!savingsBank || !savingsBank.pin) {
      return res.status(400).json({ error: 'PIN not set' });
    }

    const isValid = await bcrypt.compare(pin, savingsBank.pin);
    
    res.json({ valid: isValid });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// AUTO-SAVE FROM EXPENSE (Called when expense is added)
app.post('/savings-bank/auto-save', authenticateToken, async (req, res) => {
  try {
    const { expenseAmount } = req.body;

    let savingsBank = await SavingsBank.findOne({ userId: req.userId });
    
    if (!savingsBank) {
      return res.status(404).json({ error: 'Savings bank not found' });
    }

    // Calculate auto-save amount (default 10%)
    const autoSaveAmount = (expenseAmount * savingsBank.autoSavePercentage) / 100;

    if (autoSaveAmount > 0) {
      savingsBank.transactions.push({
        amount: autoSaveAmount,
        note: 'Auto-save from expense',
        date: new Date(),
        type: 'deposit'
      });

      savingsBank.totalSavings += autoSaveAmount;
      await savingsBank.save();
    }

    res.json({ success: true, autoSaveAmount });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ============================================
// START SERVER
// ============================================
app.listen(PORT, '0.0.0.0', () => {
  console.log('\n═══════════════════════════════════════════');
  console.log('   🚀 SPENDORA SERVER RUNNING');
  console.log('═══════════════════════════════════════════');
  console.log(`📱 Local: http://localhost:${PORT}`);
  console.log(`🌐 Network: http://YOUR_IP_ADDRESS:${PORT}`);
  console.log('   (Find your IP with: ipconfig or ifconfig)');
  console.log('═══════════════════════════════════════════\n');
});
