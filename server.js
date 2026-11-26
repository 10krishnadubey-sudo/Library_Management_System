require('dotenv').config();

const express = require('express');
const path = require('path');
const session = require('express-session');

// Backend modules
const { pool, testDbConnection } = require('./backend/config/db');
const { initHoldCron } = require('./backend/utils/holdCron');
const { errorHandler } = require('./backend/middleware/errorMiddleware');

// Route modules
const authRoutes = require('./backend/routes/authRoutes');
const bookRoutes = require('./backend/routes/bookRoutes');
const categoryRoutes = require('./backend/routes/categoryRoutes');
const copyRoutes = require('./backend/routes/copyRoutes');
const loanRoutes = require('./backend/routes/loanRoutes');
const memberRoutes = require('./backend/routes/memberRoutes');
const librarianRoutes = require('./backend/routes/librarianRoutes');

const app = express();

// Trust reverse proxy (Railway, Heroku, etc.) in production
if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
}

// Request parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session configuration
const sessionSecret = process.env.SESSION_SECRET || 'readwell-dev-session-secret-change-in-production';
if (!process.env.SESSION_SECRET && process.env.NODE_ENV === 'production') {
    console.warn('⚠️ WARNING: SESSION_SECRET is not set in environment variables! Using fallback secret. Please configure SESSION_SECRET on Railway.');
}

const isProduction = process.env.NODE_ENV === 'production';
const isCookieSecure = process.env.COOKIE_SECURE === 'true' || (isProduction && process.env.COOKIE_SECURE !== 'false');

app.use(session({
    name: 'readwell.sid',
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: isCookieSecure,
        maxAge: 1000 * 60 * 60 * 2
    }
}));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/books', bookRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/copies', copyRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/member', memberRoutes);
app.use('/api/librarian', librarianRoutes);

// Test database route
app.get('/api/test-db', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT DATABASE() AS database_name');
        res.json({
            success: true,
            message: 'MySQL connection successful!',
            database: rows[0].database_name
        });
    } catch (error) {
        console.error('*** ACTUAL DATABASE ERROR CODE:', error.code);
        console.error('*** ACTUAL DATABASE ERROR MESSAGE:', error.message);

        res.status(500).json({
            success: false,
            code: error.code,
            message: error.message
        });
    }
});

// Static frontend serving
app.use(express.static(path.join(__dirname, 'frontend')));
app.use('/frontend', express.static(path.join(__dirname, 'frontend')));
app.use('/css', express.static(path.join(__dirname, 'frontend', 'css')));
app.use('/js', express.static(path.join(__dirname, 'frontend', 'js')));
app.use('/member', express.static(path.join(__dirname, 'frontend', 'member')));
app.use('/librarian', express.static(path.join(__dirname, 'frontend', 'librarian')));

// Compatibility for static assets requested directly at root
app.use(express.static(path.join(__dirname, 'frontend', 'css')));
app.use(express.static(path.join(__dirname, 'frontend', 'js')));

// Home route
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'frontend', 'index.html'));
});

// Member page route aliases
const memberPages = [
    'member-dashboard.html',
    'my-loans.html',
    'my-holds.html',
    'my-fines.html',
    'my-payments.html'
];
memberPages.forEach((page) => {
    app.get(`/${page}`, (req, res) => {
        res.sendFile(path.join(__dirname, 'frontend', 'member', page));
    });
});

// Librarian page route aliases
const librarianPages = [
    'librarian-dashboard.html',
    'book-management.html',
    'loans-returns.html',
    'holds-reservations.html',
    'fines-charges.html',
    'payments.html'
];
librarianPages.forEach((page) => {
    app.get(`/${page}`, (req, res) => {
        res.sendFile(path.join(__dirname, 'frontend', 'librarian', page));
    });
});

// Central error handling middleware
app.use(errorHandler);

// Initialize background cron for hold expirations (every minute)
initHoldCron();

// Start the server
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const server = app.listen(PORT, HOST, () => {
    console.log(`Server running at http://${HOST}:${PORT}`);
});

server.on('error', (error) => {
    console.error('Server startup error:', error.message);
});

// Startup DB connectivity test
testDbConnection();

// Graceful shutdown
function handleShutdown(signal) {
    console.log(`\nReceived ${signal}. Starting graceful shutdown...`);
    server.close(async () => {
        console.log('HTTP server stopped.');
        try {
            await pool.end();
            console.log('Database pool connection closed.');
        } catch (poolErr) {
            console.error('Error closing database pool:', poolErr.message);
        }
        process.exit(0);
    });

    setTimeout(() => {
        console.error('Forced shutdown: Timed out waiting for connections to close.');
        process.exit(1);
    }, 10000).unref();
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

module.exports = { app, server };
