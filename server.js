require('dotenv').config();

const express = require('express');
const mysql = require('mysql2/promise');

const path = require('path');
const session = require('express-session');
const bcrypt = require('bcrypt');
const cron = require('node-cron');
const app = express();



// Trust reverse proxy (Railway, etc.) in production
if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session secret validation
const sessionSecret = process.env.SESSION_SECRET || 'readwell-dev-session-secret-change-in-production';
if (!process.env.SESSION_SECRET && process.env.NODE_ENV === 'production') {
    console.warn('⚠️ WARNING: SESSION_SECRET is not set in environment variables! Using fallback secret. Please configure SESSION_SECRET on Railway.');
}

const isProduction = process.env.NODE_ENV === 'production';
const isCookieSecure = process.env.COOKIE_SECURE === 'true' || (isProduction && process.env.COOKIE_SECURE !== 'false');

// Session configuration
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

// Serve frontend files
app.use(express.static(path.join(__dirname, 'public')));

// Database configuration supporting standard DB_* and Railway MYSQL* environment variables
const dbHost = process.env.DB_HOST || process.env.MYSQLHOST || 'localhost';
const dbPort = Number(process.env.DB_PORT || process.env.MYSQLPORT || 3306);
const dbUser = process.env.DB_USER || process.env.MYSQLUSER || 'root';
const dbPassword = process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : (process.env.MYSQLPASSWORD || '');
const dbName = process.env.DB_NAME || process.env.MYSQLDATABASE || 'library_management';

console.log('--- DB CONFIG CHECK ---');
console.log('Host:', dbHost);
console.log('Port:', dbPort);
console.log('Database:', dbName);
console.log('User configured?:', dbUser ? 'Yes' : 'No');
console.log('Password exists?:', dbPassword ? 'Yes' : 'No');
console.log('-----------------------');

const dbConfig = {
    host: dbHost,
    port: dbPort,
    user: dbUser,
    password: dbPassword,
    database: dbName,
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true
};

if (process.env.DB_SSL === 'true' || process.env.MYSQL_SSL === 'true') {
    dbConfig.ssl = { rejectUnauthorized: false };
}

const pool = mysql.createPool(dbConfig);

// Verify database connection at startup and provide clear failure diagnostics
pool.getConnection()
    .then((connection) => {
        console.log(`✅ Database connection established successfully (database: "${dbName}" on ${dbHost}:${dbPort})`);
        connection.release();
    })
    .catch((error) => {
        console.error('❌ Database connection failed on startup:');
        console.error(`   Error code: ${error.code || 'UNKNOWN'}`);
        console.error(`   Error message: ${error.message}`);
        console.error('   Please check your database service and environment variables (DB_HOST/MYSQLHOST, DB_PORT/MYSQLPORT, DB_USER/MYSQLUSER, DB_PASSWORD/MYSQLPASSWORD, DB_NAME/MYSQLDATABASE).');
    });

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/api/test-db', async (req, res) => {
    console.log('>>> SUCCESS: /api/test-db route was reached!'); // <--- This will prove if the request reached here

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


// Get all books with their total and available copies
app.get('/api/books', async (req, res) => {
    try {
        const [rows] = await pool.query(`
            SELECT
                b.Book_ID,
                b.Title,
                b.Author,
                b.Publisher,
                b.Publication_Year,
                c.Category_Name,

                COUNT(cp.Copy_ID) AS Total_Copies,

                COALESCE(
                    SUM(
                        CASE
                            WHEN cp.Copy_Status = 'AVAILABLE'
                            THEN 1
                            ELSE 0
                        END
                    ),
                    0
                ) AS Available_Copies

            FROM Book b

            JOIN Category c
                ON c.Category_ID = b.Category_ID

            LEFT JOIN Copy cp
                ON cp.Book_ID = b.Book_ID

            GROUP BY
                b.Book_ID,
                b.Title,
                b.Author,
                b.Publisher,
                b.Publication_Year,
                c.Category_Name

            ORDER BY b.Title ASC
        `);

        res.json(rows);

    } catch (error) {
        console.error('Book catalogue error:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to load the book catalogue.'
        });
    }
});

  // Get all book categories
app.get('/api/categories', async (req, res) => {
    try {
        const [categories] = await pool.execute(
            `SELECT Category_ID, Category_Name
             FROM Category
             ORDER BY Category_Name`
        );

        res.json(categories);

    } catch (error) {
        console.error('Categories error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load categories.'
        });
    }
});

 // POST: Add a new book (librarian only)
app.post('/api/books', requireLibrarian, async (req, res) => {
    try {
        const title = String(req.body.title || '').trim();
        const author = String(req.body.author || '').trim();
        const publisher = String(req.body.publisher || '').trim();
        const year = Number(req.body.year);
        const categoryId = Number(req.body.category);

        // Validate required fields
        if (
            !title ||
            !author ||
            !publisher ||
            !req.body.year ||
            !req.body.category
        ) {
            return res.status(400).json({
                success: false,
                message: 'Please fill in all book details.'
            });
        }

        // Validate text lengths
        if (
            title.length > 255 ||
            author.length > 255 ||
            publisher.length > 255
        ) {
            return res.status(400).json({
                success: false,
                message: 'Book details must not exceed 255 characters.'
            });
        }

        // Validate publication year and category
        const currentYear = new Date().getFullYear();

        if (
            !Number.isInteger(year) ||
            year < 1901 ||
            year > currentYear
        ) {
            return res.status(400).json({
                success: false,
                message: 'Please enter a valid publication year.'
            });
        }

        if (
            !Number.isSafeInteger(categoryId) ||
            categoryId <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: 'Please select a valid category.'
            });
        }

        // Verify that the category exists
        const [categories] = await pool.execute(
            `SELECT Category_ID
             FROM Category
             WHERE Category_ID = ?`,
            [categoryId]
        );

        if (categories.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'The selected category does not exist.'
            });
        }

        // Insert the new book
        const [result] = await pool.execute(
            `INSERT INTO Book
                (Library_ID, Category_ID, Title, Author,
                 Publisher, Publication_Year)
             VALUES (1, ?, ?, ?, ?, ?)`,
            [categoryId, title, author, publisher, year]
        );

        return res.status(201).json({
            success: true,
            message: 'Book added successfully.',
            bookId: result.insertId
        });

    } catch (error) {
        console.error('Add book error:', error.code || error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to add the book. Please try again.'
        });
    }
});
 
// MEMBER REGISTRATION
app.post('/api/auth/register', async (req, res) => {
    try {
        const name = String(req.body.name || '').trim();
        const email = String(req.body.email || '').trim().toLowerCase();
        const phone = String(req.body.phone || '').trim();
        const password = String(req.body.password || '');

        if (!name || !email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Name, email and password are required.'
            });
        }

        if (name.length > 100 || email.length > 100 || phone.length > 15) {
            return res.status(400).json({
                success: false,
                message: 'One or more fields are too long.'
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({
                success: false,
                message: 'Please enter a valid email address.'
            });
        }

        if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
            return res.status(400).json({
                success: false,
                message: 'Password must be at least 8 characters and no more than 72 bytes.'
            });
        }

        // Prevent an email from being used for both account types.
        const [existingMembers] = await pool.execute(
            'SELECT Member_ID FROM Member WHERE Email = ?',
            [email]
        );

        const [existingLibrarians] = await pool.execute(
            'SELECT Librarian_ID FROM Librarian WHERE Email = ?',
            [email]
        );

        if (existingMembers.length > 0 || existingLibrarians.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'An account with this email already exists.'
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        await pool.execute(
            `INSERT INTO Member
                (Member_Name, Email, Phone, Password_Hash, Account_Status)
             VALUES (?, ?, ?, ?, 'PENDING')`,
            [name, email, phone || null, passwordHash]
        );

        return res.status(201).json({
            success: true,
            message: 'Registration successful! Your account is awaiting librarian approval.'
        });

    } catch (error) {
        console.error('Registration error:', error.code || error.message);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'An account with this email already exists.'
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Registration failed. Please try again.'
        });
    }
});


// LOGIN
app.post('/api/auth/login', async (req, res) => {
    try {
        const email = String(req.body.email || '').trim().toLowerCase();
        const password = String(req.body.password || '');

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required.'
            });
        }

        // Check member accounts first.
        const [members] = await pool.execute(
            `SELECT Member_ID, Member_Name, Email, Password_Hash, Account_Status
             FROM Member
             WHERE Email = ?
             LIMIT 1`,
            [email]
        );

        let user = null;
        let role = null;

        if (members.length > 0) {
            user = members[0];
            role = 'member';
        } else {
            // If no member exists, check librarian accounts.
            const [librarians] = await pool.execute(
                `SELECT Librarian_ID, Librarian_Name, Email,
                        Password_Hash, Account_Status
                 FROM Librarian
                 WHERE Email = ?
                 LIMIT 1`,
                [email]
            );

            if (librarians.length > 0) {
                user = librarians[0];
                role = 'librarian';
            }
        }

        if (!user || !(await bcrypt.compare(password, user.Password_Hash))) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.'
            });
        }

        if (user.Account_Status !== 'ACTIVE') {
            const message = role === 'member'
                ? 'Your account is awaiting approval or is currently suspended.'
                : 'This librarian account is inactive.';

            return res.status(403).json({
                success: false,
                message
            });
        }

        // Regenerate the session after successful authentication.
        req.session.regenerate((sessionError) => {
            if (sessionError) {
                console.error('Session error:', sessionError.message);

                return res.status(500).json({
                    success: false,
                    message: 'Unable to start your session. Please try again.'
                });
            }

            req.session.user = {
                id: role === 'member' ? user.Member_ID : user.Librarian_ID,
                name: role === 'member' ? user.Member_Name : user.Librarian_Name,
                email: user.Email,
                role
            };

            req.session.save((saveError) => {
                if (saveError) {
                    console.error('Session save error:', saveError.message);

                    return res.status(500).json({
                        success: false,
                        message: 'Unable to complete login. Please try again.'
                    });
                }

                return res.json({
                    success: true,
                    message: 'Login successful.',
                    redirect: role === 'member'
                        ? '/member-dashboard.html'
                        : '/librarian-dashboard.html'
                });
            });
        });

    } catch (error) {
        console.error('Login error:', error.code || error.message);

        return res.status(500).json({
            success: false,
            message: 'Login failed. Please try again.'
        });
    }
});


// Check whether a user is logged in as a librarian
function requireLibrarian(req, res, next) {
    if (!req.session.user) {
        return res.status(401).json({
            success: false,
            message: 'Please log in first.'
        });
    }

    if (req.session.user.role !== 'librarian') {
        return res.status(403).json({
            success: false,
            message: 'Only librarians can perform this action.'
        });
    }

    next();
}
// ============================================
// MEMBER AUTHENTICATION
// ============================================

function requireMember(req, res, next) {
    if (!req.session.user) {
        return res.status(401).json({
            success: false,
            message: 'Please log in first.'
        });
    }

    if (req.session.user.role !== 'member') {
        return res.status(403).json({
            success: false,
            message: 'Members only.'
        });
    }

    next();
}


// ============================================
// MEMBER DASHBOARD API
// ============================================

app.get('/api/member/dashboard', requireMember, async (req, res) => {
    try {
        const memberId = req.session.user.id;

        const [members] = await pool.execute(
            `SELECT Member_ID, Member_Name, Email, Account_Status
             FROM Member
             WHERE Member_ID = ?`,
            [memberId]
        );

        if (members.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'Member account not found.'
            });
        }

        const member = members[0];

        if (member.Account_Status !== 'ACTIVE') {
            return res.status(403).json({
                success: false,
                message: 'Your account is not active.'
            });
        }

        const [loans] = await pool.execute(
            `SELECT COUNT(*) AS total
             FROM Loan
             WHERE Member_ID = ?
               AND Loan_Status = 'ACTIVE'`,
            [memberId]
        );

        const [due] = await pool.execute(
            `SELECT COUNT(*) AS total
             FROM Loan
             WHERE Member_ID = ?
               AND Loan_Status = 'ACTIVE'
               AND Due_Date >= CURRENT_DATE
               AND Due_Date <= DATE_ADD(CURRENT_DATE, INTERVAL 3 DAY)`,
            [memberId]
        );

        const [holds] = await pool.execute(
            `SELECT COUNT(*) AS total
             FROM Hold
             WHERE Member_ID = ?
               AND Hold_Status IN ('WAITING', 'READY')`,
            [memberId]
        );

        const [fines] = await pool.execute(
            `SELECT COALESCE(SUM(f.Amount), 0) AS total
             FROM Fine f
             INNER JOIN Loan l ON l.Loan_ID = f.Loan_ID
             WHERE l.Member_ID = ?
               AND f.Fine_Status = 'UNPAID'`,
            [memberId]
        );

        const [overdue] = await pool.execute(
            `SELECT COALESCE(
                SUM(GREATEST(DATEDIFF(CURRENT_DATE, Due_Date), 0) * 10),
                0
             ) AS total
             FROM Loan
             WHERE Member_ID = ?
               AND Loan_Status = 'ACTIVE'`,
            [memberId]
        );

        const [recentLoans] = await pool.execute(
            `SELECT
                l.Loan_ID,
                l.Issue_Date,
                l.Due_Date,
                l.Loan_Status,
                b.Title,
                GREATEST(DATEDIFF(CURRENT_DATE, l.Due_Date), 0)
                    AS daysOverdue
             FROM Loan l
             INNER JOIN Copy c ON c.Copy_ID = l.Copy_ID
             INNER JOIN Book b ON b.Book_ID = c.Book_ID
             WHERE l.Member_ID = ?
               AND l.Loan_Status = 'ACTIVE'
             ORDER BY l.Due_Date ASC
             LIMIT 5`,
            [memberId]
        );

        const [recentHolds] = await pool.execute(
            `SELECT
                h.Hold_ID,
                h.Request_Date,
                h.Hold_Status,
                h.Expiry_Date,
                b.Title
             FROM Hold h
             INNER JOIN Book b ON b.Book_ID = h.Book_ID
             WHERE h.Member_ID = ?
               AND h.Hold_Status IN ('WAITING', 'READY')
             ORDER BY h.Request_Date DESC
             LIMIT 5`,
            [memberId]
        );

        return res.json({
            success: true,

            member: {
                Member_ID: member.Member_ID,
                Member_Name: member.Member_Name,
                Email: member.Email
            },

            summary: {
                booksBorrowed: Number(loans[0].total),
                upcomingDue: Number(due[0].total),
                activeReservations: Number(holds[0].total),
                outstandingCharges:
                    Number(fines[0].total) + Number(overdue[0].total)
            },

            recentLoans,
            recentHolds
        });

    } catch (error) {
        console.error('Member dashboard error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to load your dashboard.'
        });
    }
});

// Get all reservations belonging to the logged-in member
app.get('/api/member/holds', requireMember, async (req, res) => {
    try {
        const memberId = req.session.user.id;

        const [holds] = await pool.query(
            `SELECT
                h.Hold_ID,
                h.Member_ID,
                h.Book_ID,
                h.Copy_ID,
                h.Request_Date,
                h.Hold_Status,
                h.Allocation_Date,
                h.Expiry_Date,
                b.Title,
                b.Author
             FROM Hold h
             JOIN Book b ON h.Book_ID = b.Book_ID
             WHERE h.Member_ID = ?
             ORDER BY h.Request_Date DESC`,
            [memberId]
        );

        res.json({
            success: true,
            holds: holds
        });

    } catch (error) {
        console.error('Error fetching member holds:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to load your reservations.'
        });
    }
});

// Get all fines belonging to the logged-in member
app.get('/api/member/fines', requireMember, async (req, res) => {
    try {
        const memberId = req.session.user.id;

        const [fines] = await pool.query(
            `SELECT
                f.Fine_ID,
                f.Loan_ID,
                f.Charge_Type,
                f.Amount,
                f.Charge_Date,
                f.Fine_Status,
                b.Title,
                b.Author
             FROM Fine f
             JOIN Loan l ON f.Loan_ID = l.Loan_ID
             JOIN Copy c ON l.Copy_ID = c.Copy_ID
             JOIN Book b ON c.Book_ID = b.Book_ID
             WHERE l.Member_ID = ?
             ORDER BY f.Charge_Date DESC, f.Fine_ID DESC`,
            [memberId]
        );

        res.json({
            success: true,
            fines: fines
        });

    } catch (error) {
        console.error('Error fetching member fines:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to load your fine records.'
        });
    }
});

// Get payment history belonging to the logged-in member
app.get('/api/member/payments', requireMember, async (req, res) => {
    try {
        const memberId = req.session.user.id;

        const [payments] = await pool.query(
            `SELECT
                p.Payment_ID,
                p.Fine_ID,
                p.Payment_Date,
                p.Amount_Paid,
                p.Payment_Method,
                p.Payment_Status,
                f.Charge_Type,
                f.Amount AS Fine_Amount,
                b.Title,
                b.Author
             FROM Payment p
             JOIN Fine f ON p.Fine_ID = f.Fine_ID
             JOIN Loan l ON f.Loan_ID = l.Loan_ID
             JOIN Copy c ON l.Copy_ID = c.Copy_ID
             JOIN Book b ON c.Book_ID = b.Book_ID
             WHERE l.Member_ID = ?
             ORDER BY p.Payment_Date DESC, p.Payment_ID DESC`,
            [memberId]
        );

        res.json({
            success: true,
            payments: payments
        });

    } catch (error) {
        console.error('Error fetching member payments:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to load your payment history.'
        });
    }
});

// Get all loans belonging to the logged-in member
app.get('/api/member/loans', requireMember, async (req, res) => {
    try {
        const memberId = req.session.user.id;

        const [loans] = await pool.query(
            `SELECT
                l.Loan_ID,
                l.Issue_Date,
                l.Due_Date,
                l.Return_Date,
                l.Loan_Status,
                b.Title,
                b.Author
             FROM Loan l
             JOIN Copy c ON l.Copy_ID = c.Copy_ID
             JOIN Book b ON c.Book_ID = b.Book_ID
             WHERE l.Member_ID = ?
             ORDER BY l.Issue_Date DESC`,
            [memberId]
        );

        res.json({
            success: true,
            loans: loans
        });

    } catch (error) {
        console.error('Error fetching member loans:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to load your loan records.'
        });
    }
});

 // Logout
app.post('/api/auth/logout', (req, res) => {
    if (!req.session) {
        return res.json({
            success: true,
            message: 'Logged out successfully.'
        });
    }

    req.session.destroy((error) => {
        if (error) {
            console.error('Logout error:', error);

            return res.status(500).json({
                success: false,
                message: 'Unable to log out. Please try again.'
            });
        }

        res.clearCookie('readwell.sid');

        return res.json({
            success: true,
            message: 'Logged out successfully.'
        });
    });
});

// Get all pending member registrations
app.get('/api/librarian/pending-members', requireLibrarian, async (req, res) => {
    try {
        const [members] = await pool.execute(
            `SELECT Member_ID, Member_Name, Email, Phone, Registration_Date
             FROM Member
             WHERE Account_Status = 'PENDING'
             ORDER BY Registration_Date ASC`
        );

        res.json({
            success: true,
            members
        });

    } catch (error) {
        console.error('Pending members error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load pending members.'
        });
    }
});

// Approve a pending member
app.patch('/api/librarian/members/:id/approve', requireLibrarian, async (req, res) => {
    try {
        const memberId = Number(req.params.id);

        if (!Number.isSafeInteger(memberId) || memberId <= 0) {
            return res.status(400).json({
                success: false,
                message: 'Invalid member ID.'
            });
        }

        const [result] = await pool.execute(
            `UPDATE Member
             SET Account_Status = 'ACTIVE'
             WHERE Member_ID = ?
               AND Account_Status = 'PENDING'`,
            [memberId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: 'Pending member not found or already processed.'
            });
        }

        res.json({
            success: true,
            message: 'Member approved successfully.'
        });

    } catch (error) {
        console.error('Member approval error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to approve member.'
        });
    }
});
// GET: Display all physical copies
app.get('/api/copies', async (req, res) => {
    try {
        const [copies] = await pool.execute(`
            SELECT
                c.Copy_ID,
                c.Book_ID,
                c.Accession_Number,
                c.Copy_Status,
                c.Replacement_Cost,
                b.Title
            FROM Copy c
            JOIN Book b ON c.Book_ID = b.Book_ID
            ORDER BY c.Copy_ID DESC
        `);

        res.json(copies);

    } catch (error) {
        console.error('Fetch copies error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load physical copies.'
        });
    }
});


// POST: Add a new physical copy (librarian only)
// POST: Add a physical copy and allocate it to the oldest waiting hold
app.post('/api/copies', requireLibrarian, async (req, res) => {
    let connection;

    try {
        const { bookId, accessionNumber, replacementCost } = req.body;

        const id = Number(bookId);
        const accession = typeof accessionNumber === 'string'
            ? accessionNumber.trim()
            : '';

        const cost = Number(replacementCost);

        if (
            !Number.isSafeInteger(id) ||
            id <= 0 ||
            !accession ||
            accession.length > 50 ||
            replacementCost === '' ||
            replacementCost === null ||
            replacementCost === undefined ||
            !Number.isFinite(cost) ||
            cost < 0 ||
            cost > 99999999.99
        ) {
            return res.status(400).json({
                success: false,
                message: 'Please enter valid physical copy details.'
            });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Lock the book to coordinate simultaneous copy additions.
        const [books] = await connection.execute(
            `SELECT Book_ID
             FROM Book
             WHERE Book_ID = ?
             FOR UPDATE`,
            [id]
        );

        if (books.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: 'The selected book does not exist.'
            });
        }

        // Add the new physical copy.
        const [copyResult] = await connection.execute(
            `INSERT INTO Copy
                (Book_ID, Accession_Number, Copy_Status,
                 Acquisition_Date, Replacement_Cost)
             VALUES (?, ?, 'AVAILABLE', CURRENT_DATE, ?)`,
            [id, accession, cost]
        );

        const newCopyId = copyResult.insertId;

        // Find the oldest waiting reservation for this book.
        const [waitingHolds] = await connection.execute(
            `SELECT Hold_ID
             FROM Hold
             WHERE Book_ID = ?
               AND Hold_Status = 'WAITING'
             ORDER BY Request_Date ASC, Hold_ID ASC
             LIMIT 1
             FOR UPDATE`,
            [id]
        );

        let holdAllocated = false;

        if (waitingHolds.length > 0) {
            const holdId = waitingHolds[0].Hold_ID;

            // Allocate the new copy and start the 48-hour window.
            const [updateResult] = await connection.execute(
                `UPDATE Hold
                 SET Copy_ID = ?,
                     Hold_Status = 'READY',
                     Allocation_Date = CURRENT_TIMESTAMP,
                     Expiry_Date = DATE_ADD(
                         CURRENT_TIMESTAMP,
                         INTERVAL 48 HOUR
                     )
                 WHERE Hold_ID = ?
                   AND Hold_Status = 'WAITING'`,
                [newCopyId, holdId]
            );

            if (updateResult.affectedRows !== 1) {
                throw new Error(
                    'The waiting hold could not be allocated.'
                );
            }

            holdAllocated = true;
        }

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: holdAllocated
                ? 'Physical copy added and allocated to the oldest waiting member for 48 hours.'
                : 'Physical copy added successfully.',
            copyId: newCopyId,
            holdAllocated
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'This accession number already exists.'
            });
        }

        console.error('Add copy error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to add physical copy.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});
     
// GET: Load approved members for issuing books
app.get('/api/librarian/active-members', requireLibrarian, async (req, res) => {
    try {
        const [members] = await pool.execute(`
            SELECT Member_ID, Member_Name, Email
            FROM Member
            WHERE Account_Status = 'ACTIVE'
            ORDER BY Member_Name ASC
        `);

        res.json({
            success: true,
            members
        });

    } catch (error) {
        console.error('Load active members error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load approved members.'
        });
    }
});


// GET: Load available physical copies
app.get('/api/librarian/available-copies', requireLibrarian, async (req, res) => {
    try {
        const [copies] = await pool.execute(`
            SELECT
                c.Copy_ID,
                c.Book_ID,
                c.Accession_Number,
                b.Title,
                b.Author
            FROM Copy c
            JOIN Book b ON b.Book_ID = c.Book_ID
            WHERE c.Copy_Status = 'AVAILABLE'
              AND NOT EXISTS (
                  SELECT 1
                  FROM Hold h
                  WHERE h.Copy_ID = c.Copy_ID
                    AND h.Hold_Status = 'READY'
              )
            ORDER BY b.Title ASC, c.Accession_Number ASC
        `);

        res.json({
            success: true,
            copies
        });

    } catch (error) {
        console.error('Load available copies error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load available copies.'
        });
    }
});


// GET: Load active loans
app.get('/api/librarian/active-loans', requireLibrarian, async (req, res) => {
    try {
        const [loans] = await pool.execute(`
            SELECT
                l.Loan_ID,
                m.Member_Name,
                b.Title,
                c.Accession_Number,
                l.Issue_Date,
                l.Due_Date,
                l.Loan_Status
            FROM Loan l
            JOIN Member m ON m.Member_ID = l.Member_ID
            JOIN Copy c ON c.Copy_ID = l.Copy_ID
            JOIN Book b ON b.Book_ID = c.Book_ID
            WHERE l.Loan_Status = 'ACTIVE'
            ORDER BY l.Due_Date ASC
        `);

        res.json({
            success: true,
            loans
        });

    } catch (error) {
        console.error('Load active loans error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load active loans.'
        });
    }
});

// POST: Issue a book to a member
app.post('/api/loans/issue', requireLibrarian, async (req, res) => {
    const memberId = Number(req.body.memberId);
    const copyId = Number(req.body.copyId);

    if (
        !Number.isSafeInteger(memberId) ||
        memberId <= 0 ||
        !Number.isSafeInteger(copyId) ||
        copyId <= 0
    ) {
        return res.status(400).json({
            success: false,
            message: 'Please select a valid member and book copy.'
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Lock the member record while checking borrowing eligibility.
        const [members] = await connection.execute(
            `SELECT Member_ID, Account_Status
             FROM Member
             WHERE Member_ID = ?
             FOR UPDATE`,
            [memberId]
        );

        if (members.length === 0 || members[0].Account_Status !== 'ACTIVE') {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'This member is not approved or active.'
            });
        }

        // Lock the selected physical copy.
        const [copies] = await connection.execute(
            `SELECT Copy_ID, Book_ID, Copy_Status
             FROM Copy
             WHERE Copy_ID = ?
             FOR UPDATE`,
            [copyId]
        );

        if (copies.length === 0 || copies[0].Copy_Status !== 'AVAILABLE') {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'This book copy is not available.'
            });
        }

        // A copy allocated to a READY hold must not be issued to another member.
        const [readyHolds] = await connection.execute(
            `SELECT Hold_ID
             FROM Hold
             WHERE Copy_ID = ?
               AND Hold_Status = 'READY'
             LIMIT 1`,
            [copyId]
        );

        if (readyHolds.length > 0) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'This copy is reserved for a member with a ready hold.'
            });
        }

        // Check the member's current active loans.
        const [loanCounts] = await connection.execute(
            `SELECT COUNT(*) AS Active_Loans
             FROM Loan
             WHERE Member_ID = ?
               AND Loan_Status = 'ACTIVE'`,
            [memberId]
        );

        if (Number(loanCounts[0].Active_Loans) >= 3) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'This member has reached the maximum limit of 3 active loans.'
            });
        }

        // Calculate outstanding unpaid fines and current overdue charges.
        const [fineRows] = await connection.execute(
            `SELECT COALESCE(SUM(Amount), 0) AS Outstanding_Fines
             FROM Fine
             WHERE Fine_Status = 'UNPAID'
               AND Loan_ID IN (
                   SELECT Loan_ID
                   FROM Loan
                   WHERE Member_ID = ?
               )`,
            [memberId]
        );

        const [overdueRows] = await connection.execute(
            `SELECT COALESCE(
                 SUM(GREATEST(DATEDIFF(CURRENT_DATE, Due_Date), 0) * 10),
                 0
             ) AS Current_Overdue
             FROM Loan
             WHERE Member_ID = ?
               AND Loan_Status = 'ACTIVE'`,
            [memberId]
        );

        const outstandingFines = Number(fineRows[0].Outstanding_Fines);
        const currentOverdue = Number(overdueRows[0].Current_Overdue);
        const totalOutstanding = outstandingFines + currentOverdue;

        if (totalOutstanding > 100) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: `Borrowing blocked. Outstanding charges are ₹${totalOutstanding.toFixed(2)}. Please clear them first.`
            });
        }

        // Create the loan with a due date 14 days from today.
        await connection.execute(
            `INSERT INTO Loan
                (Member_ID, Copy_ID, Librarian_ID,
                 Issue_Date, Due_Date, Return_Date, Loan_Status)
             VALUES (?, ?, ?, CURRENT_DATE,
                     DATE_ADD(CURRENT_DATE, INTERVAL 14 DAY),
                     NULL, 'ACTIVE')`,
            [memberId, copyId, req.session.user.id]
        );

        // Mark the physical copy as issued.
        await connection.execute(
            `UPDATE Copy
             SET Copy_Status = 'ISSUED'
             WHERE Copy_ID = ?`,
            [copyId]
        );

        await connection.commit();

        res.status(201).json({
            success: true,
            message: 'Book issued successfully. It is due in 14 days.'
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Issue book error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to issue the book. Please try again.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// POST: Return a book, calculate overdue fine, and allocate waiting hold
app.post('/api/loans/:id/return', requireLibrarian, async (req, res) => {
    const loanId = Number(req.params.id);

    if (!Number.isSafeInteger(loanId) || loanId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid loan ID.'
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();

        await connection.beginTransaction();

        // 1. Lock and verify the loan.
        const [loans] = await connection.execute(
            `SELECT Loan_ID, Member_ID, Copy_ID, Due_Date, Loan_Status
             FROM Loan
             WHERE Loan_ID = ?
             FOR UPDATE`,
            [loanId]
        );

        if (loans.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: 'Loan record not found.'
            });
        }

        const loan = loans[0];

        if (loan.Loan_Status !== 'ACTIVE') {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'This book has already been returned or is no longer on loan.'
            });
        }

        // 2. Lock the physical copy.
        const [copies] = await connection.execute(
            `SELECT Copy_ID, Book_ID, Copy_Status
             FROM Copy
             WHERE Copy_ID = ?
             FOR UPDATE`,
            [loan.Copy_ID]
        );

        if (copies.length === 0) {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: 'The physical copy associated with this loan was not found.'
            });
        }

        const copy = copies[0];

        if (copy.Copy_Status !== 'ISSUED') {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: 'The physical copy is not marked as issued.'
            });
        }

        // 3. Calculate overdue days using the database date.
        const [overdueRows] = await connection.execute(
            `SELECT GREATEST(DATEDIFF(CURRENT_DATE, Due_Date), 0)
                    AS Overdue_Days
             FROM Loan
             WHERE Loan_ID = ?`,
            [loanId]
        );

        const overdueDays = Number(overdueRows[0].Overdue_Days);
        const fineAmount = overdueDays * 10;

        // 4. Mark the loan as returned.
        await connection.execute(
            `UPDATE Loan
             SET Return_Date = CURRENT_DATE,
                 Loan_Status = 'RETURNED'
             WHERE Loan_ID = ?
               AND Loan_Status = 'ACTIVE'`,
            [loanId]
        );

        // 5. Make the physical copy available.
        await connection.execute(
            `UPDATE Copy
             SET Copy_Status = 'AVAILABLE'
             WHERE Copy_ID = ?`,
            [loan.Copy_ID]
        );

        // 6. Save the overdue fine if the book is late.
        if (fineAmount > 0) {
            await connection.execute(
                `INSERT INTO Fine
                    (Loan_ID, Charge_Type, Amount, Charge_Date, Fine_Status)
                 VALUES (?, 'OVERDUE', ?, CURRENT_DATE, 'UNPAID')
                 ON DUPLICATE KEY UPDATE
                    Amount = IF(
                        Fine_Status = 'UNPAID',
                        VALUES(Amount),
                        Amount
                    )`,
                [loanId, fineAmount]
            );
        }

        // 7. Find the oldest waiting reservation for this book.
        // The transaction remains open while the hold is allocated.
        const [waitingHolds] = await connection.execute(
            `SELECT Hold_ID
             FROM Hold
             WHERE Book_ID = ?
               AND Hold_Status = 'WAITING'
             ORDER BY Request_Date ASC, Hold_ID ASC
             LIMIT 1
             FOR UPDATE`,
            [copy.Book_ID]
        );

        let holdAllocated = false;

        if (waitingHolds.length > 0) {
            const holdId = waitingHolds[0].Hold_ID;

            // 8. Allocate the returned copy for 48 hours.
            const [allocationResult] = await connection.execute(
                `UPDATE Hold
                 SET Copy_ID = ?,
                     Hold_Status = 'READY',
                     Allocation_Date = CURRENT_TIMESTAMP,
                     Expiry_Date = DATE_ADD(
                         CURRENT_TIMESTAMP,
                         INTERVAL 48 HOUR
                     )
                 WHERE Hold_ID = ?
                   AND Hold_Status = 'WAITING'`,
                [loan.Copy_ID, holdId]
            );

            holdAllocated = allocationResult.affectedRows === 1;

          
        }

        // 9. Commit the complete operation once.
        await connection.commit();

        let message = overdueDays > 0
            ? `Book returned successfully. Overdue: ${overdueDays} day(s). Fine: ₹${fineAmount.toFixed(2)}.`
            : 'Book returned successfully. No overdue fine.';

        if (holdAllocated) {
            message +=
                ' The returned copy has been allocated to the next waiting member for 48 hours.';
        }

        return res.json({
            success: true,
            message,
            overdueDays,
            fineAmount,
            holdAllocated
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Return book error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to return the book. Please try again.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// POST: Mark an active loan as lost
app.post('/api/loans/:id/lost', requireLibrarian, async (req, res) => {
    const loanId = Number(req.params.id);

    if (!Number.isSafeInteger(loanId) || loanId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid loan ID.'
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Lock the loan record.
        const [loans] = await connection.execute(
            `SELECT Loan_ID, Copy_ID, Due_Date, Loan_Status
             FROM Loan
             WHERE Loan_ID = ?
             FOR UPDATE`,
            [loanId]
        );

        if (loans.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: 'Loan record not found.'
            });
        }

        const loan = loans[0];

        if (loan.Loan_Status !== 'ACTIVE') {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'Only an active loan can be marked as lost.'
            });
        }

        // Lock the physical copy and retrieve its replacement cost.
        const [copies] = await connection.execute(
            `SELECT Copy_ID, Copy_Status, Replacement_Cost
             FROM Copy
             WHERE Copy_ID = ?
             FOR UPDATE`,
            [loan.Copy_ID]
        );

        if (copies.length === 0 || copies[0].Copy_Status !== 'ISSUED') {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'The physical copy is not currently issued.'
            });
        }

        const replacementCost = Number(copies[0].Replacement_Cost);

        if (!Number.isFinite(replacementCost) || replacementCost <= 0) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'The copy has no valid replacement cost. Update its replacement cost before marking it as lost.'
            });
        }

        // Calculate overdue charges up to the loss date.
        const [overdueRows] = await connection.execute(
            `SELECT GREATEST(DATEDIFF(CURRENT_DATE, Due_Date), 0)
                    AS Overdue_Days
             FROM Loan
             WHERE Loan_ID = ?`,
            [loanId]
        );

        const overdueDays = Number(overdueRows[0].Overdue_Days);
        const overdueAmount = overdueDays * 10;

        // Preserve any overdue charge finalized before the loss.
        // If the book is already overdue, finalize its overdue charge now.
        if (overdueAmount > 0) {
            await connection.execute(
                `INSERT INTO Fine
                    (Loan_ID, Charge_Type, Amount, Charge_Date, Fine_Status)
                 VALUES (?, 'OVERDUE', ?, CURRENT_DATE, 'UNPAID')
                 ON DUPLICATE KEY UPDATE
                    Amount = IF(
                        Fine_Status = 'UNPAID',
                        GREATEST(Amount, VALUES(Amount)),
                        Amount
                    )`,
                [loanId, overdueAmount]
            );
        }

        // Create the replacement charge.
        await connection.execute(
            `INSERT INTO Fine
                (Loan_ID, Charge_Type, Amount, Charge_Date, Fine_Status)
             VALUES (?, 'REPLACEMENT', ?, CURRENT_DATE, 'UNPAID')
             ON DUPLICATE KEY UPDATE
                Fine_ID = Fine_ID`,
            [loanId, replacementCost]
        );

        // Mark the loan as lost.
        await connection.execute(
            `UPDATE Loan
             SET Loan_Status = 'LOST'
             WHERE Loan_ID = ?`,
            [loanId]
        );

        // Mark the physical copy as lost.
        await connection.execute(
            `UPDATE Copy
             SET Copy_Status = 'LOST'
             WHERE Copy_ID = ?`,
            [loan.Copy_ID]
        );

        await connection.commit();

        return res.json({
            success: true,
            message: `Book marked as lost. Replacement charge: ₹${replacementCost.toFixed(2)}.`,
            replacementCost,
            overdueDays,
            overdueAmount
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Mark book lost error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to mark the book as lost.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// ============================================
// FINES & CHARGES APIs
// ============================================

// GET: Retrieve all fines for the librarian
app.get('/api/librarian/fines', requireLibrarian, async (req, res) => {
    try {
        const [fines] = await pool.execute(`
            SELECT
                f.Fine_ID,
                f.Loan_ID,
                f.Charge_Type,
                f.Amount,
                f.Charge_Date,
                f.Fine_Status,
                m.Member_ID,
                m.Member_Name,
                m.Email,
                b.Title,
                c.Accession_Number
            FROM Fine f
            JOIN Loan l ON l.Loan_ID = f.Loan_ID
            JOIN Member m ON m.Member_ID = l.Member_ID
            JOIN Copy c ON c.Copy_ID = l.Copy_ID
            JOIN Book b ON b.Book_ID = c.Book_ID
            ORDER BY
                CASE
                    WHEN f.Fine_Status = 'UNPAID' THEN 0
                    ELSE 1
                END,
                f.Charge_Date DESC,
                f.Fine_ID DESC
        `);

        res.json({
            success: true,
            fines
        });

    } catch (error) {
        console.error('Load fines error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load fines and charges.'
        });
    }
});

// Get unpaid fines for the Payments Management page
app.get('/api/librarian/unpaid-fines', requireLibrarian, async (req, res) => {
    try {
        const [fines] = await pool.execute(`
            SELECT
                f.Fine_ID,
                f.Loan_ID,
                f.Charge_Type,
                f.Amount,
                f.Charge_Date,
                f.Fine_Status,
                m.Member_ID,
                m.Member_Name,
                m.Email,
                b.Title,
                c.Accession_Number
            FROM Fine f
            JOIN Loan l ON l.Loan_ID = f.Loan_ID
            JOIN Member m ON m.Member_ID = l.Member_ID
            JOIN Copy c ON c.Copy_ID = l.Copy_ID
            JOIN Book b ON b.Book_ID = c.Book_ID
            WHERE f.Fine_Status = 'UNPAID'
            ORDER BY f.Charge_Date ASC, f.Fine_ID ASC
        `);

        res.json({
            success: true,
            fines
        });

    } catch (error) {
        console.error('Load unpaid fines error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load unpaid fines.'
        });
    }
});


// Get payment history
app.get('/api/librarian/payments', requireLibrarian, async (req, res) => {
    try {
        const [payments] = await pool.execute(`
            SELECT
                p.Payment_ID,
                p.Fine_ID,
                p.Payment_Date,
                p.Amount_Paid,
                p.Payment_Method,
                p.Payment_Status,
                f.Fine_Status,
                m.Member_Name,
                b.Title
            FROM Payment p
            JOIN Fine f ON f.Fine_ID = p.Fine_ID
            JOIN Loan l ON l.Loan_ID = f.Loan_ID
            JOIN Member m ON m.Member_ID = l.Member_ID
            JOIN Copy c ON c.Copy_ID = l.Copy_ID
            JOIN Book b ON b.Book_ID = c.Book_ID
            ORDER BY p.Payment_Date DESC, p.Payment_ID DESC
        `);

        res.json({
            success: true,
            payments
        });

    } catch (error) {
        console.error('Load payment history error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load payment history.'
        });
    }
});
// POST: Record payment for an unpaid fine
app.post('/api/librarian/fines/:id/pay', requireLibrarian, async (req, res) => {
    const fineId = Number(req.params.id);
    const method = String(req.body.paymentMethod || '').toUpperCase();

    if (!Number.isSafeInteger(fineId) || fineId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid fine ID.'
        });
    }

    if (!['CASH', 'UPI'].includes(method)) {
        return res.status(400).json({
            success: false,
            message: 'Please select CASH or UPI as the payment method.'
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Lock the fine to prevent duplicate payments.
        const [fines] = await connection.execute(
            `SELECT Fine_ID, Amount, Fine_Status
             FROM Fine
             WHERE Fine_ID = ?
             FOR UPDATE`,
            [fineId]
        );

        if (fines.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: 'Fine record not found.'
            });
        }

        const fine = fines[0];

        if (fine.Fine_Status !== 'UNPAID') {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: 'This fine has already been paid.'
            });
        }

        const amount = Number(fine.Amount);

        if (!Number.isFinite(amount) || amount <= 0) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'Invalid fine amount.'
            });
        }

        // Record the received payment.
        await connection.execute(
            `INSERT INTO Payment
                (Fine_ID, Payment_Date, Amount_Paid,
                 Payment_Method, Payment_Status)
             VALUES (?, CURRENT_TIMESTAMP, ?, ?, 'SUCCESSFUL')`,
            [fineId, amount, method]
        );

        // Mark the fine as paid.
        await connection.execute(
            `UPDATE Fine
             SET Fine_Status = 'PAID'
             WHERE Fine_ID = ?
               AND Fine_Status = 'UNPAID'`,
            [fineId]
        );

        await connection.commit();

        return res.json({
            success: true,
            message: 'Payment recorded successfully.',
            fineId,
            amountPaid: amount,
            paymentMethod: method
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Record payment error:', error.code || error.message);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'A payment record already exists for this fine.'
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to record payment. Please try again.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// ============================================
// HOLDS & RESERVATIONS APIs
// ============================================


// GET: Load approved members for hold creation
app.get('/api/librarian/hold-members', requireLibrarian, async (req, res) => {
    try {
        const [members] = await pool.execute(`
            SELECT Member_ID, Member_Name, Email
            FROM Member
            WHERE Account_Status = 'ACTIVE'
            ORDER BY Member_Name ASC
        `);

        res.json({
            success: true,
            members
        });

    } catch (error) {
        console.error('Load hold members error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load approved members.'
        });
    }
});


// GET: Load books that have no available physical copies
app.get('/api/librarian/hold-books', requireLibrarian, async (req, res) => {
    try {
        const [books] = await pool.execute(`
            SELECT
                b.Book_ID,
                b.Title,
                b.Author,
                COUNT(c.Copy_ID) AS Total_Copies
            FROM Book b
            JOIN Copy c ON c.Book_ID = b.Book_ID
            GROUP BY b.Book_ID, b.Title, b.Author
            HAVING SUM(
                CASE
                    WHEN c.Copy_Status = 'AVAILABLE'
                     AND NOT EXISTS (
                         SELECT 1
                         FROM Hold h
                         WHERE h.Copy_ID = c.Copy_ID
                           AND h.Hold_Status = 'READY'
                     )
                    THEN 1
                    ELSE 0
                END
            ) = 0
            ORDER BY b.Title ASC
        `);

        res.json({
            success: true,
            books
        });

    } catch (error) {
        console.error('Load hold books error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load books for reservations.'
        });
    }
});


// GET: Load all hold records
app.get('/api/librarian/holds', requireLibrarian, async (req, res) => {
    try {
        const [holds] = await pool.execute(`
            SELECT
                h.Hold_ID,
                h.Member_ID,
                m.Member_Name,
                h.Book_ID,
                b.Title,
                h.Copy_ID,
                c.Accession_Number,
                h.Request_Date,
                h.Hold_Status,
                h.Allocation_Date,
                h.Expiry_Date
            FROM Hold h
            JOIN Member m ON m.Member_ID = h.Member_ID
            JOIN Book b ON b.Book_ID = h.Book_ID
            LEFT JOIN Copy c ON c.Copy_ID = h.Copy_ID
            ORDER BY h.Request_Date DESC, h.Hold_ID DESC
        `);

        res.json({
            success: true,
            holds
        });

    } catch (error) {
        console.error('Load holds error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load hold records.'
        });
    }
});

 // POST: Create a hold for an unavailable book
app.post('/api/librarian/holds', requireLibrarian, async (req, res) => {
    const memberId = Number(req.body.memberId);
    const bookId = Number(req.body.bookId);

    if (
        !Number.isSafeInteger(memberId) || memberId <= 0 ||
        !Number.isSafeInteger(bookId) || bookId <= 0
    ) {
        return res.status(400).json({
            success: false,
            message: 'Please select a valid member and book.'
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Lock the member record.
        const [members] = await connection.execute(
            `SELECT Member_ID, Account_Status
             FROM Member
             WHERE Member_ID = ?
             FOR UPDATE`,
            [memberId]
        );

        if (members.length === 0 || members[0].Account_Status !== 'ACTIVE') {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'Only approved, active members can place holds.'
            });
        }

        // Lock the book record.
        const [books] = await connection.execute(
            `SELECT Book_ID
             FROM Book
             WHERE Book_ID = ?
             FOR UPDATE`,
            [bookId]
        );

        if (books.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: 'Book not found.'
            });
        }

        // Ensure this book has at least one physical copy.
        const [copies] = await connection.execute(
            `SELECT Copy_ID, Copy_Status
             FROM Copy
             WHERE Book_ID = ?
             FOR UPDATE`,
            [bookId]
        );

        if (copies.length === 0) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'This book has no physical copies and cannot be reserved yet.'
            });
        }

        // A hold is allowed only when no unreserved copy is available.
        const [availableCopies] = await connection.execute(
            `SELECT c.Copy_ID
             FROM Copy c
             WHERE c.Book_ID = ?
               AND c.Copy_Status = 'AVAILABLE'
               AND NOT EXISTS (
                   SELECT 1
                   FROM Hold h
                   WHERE h.Copy_ID = c.Copy_ID
                     AND h.Hold_Status = 'READY'
               )
             LIMIT 1
             FOR UPDATE`,
            [bookId]
        );

        if (availableCopies.length > 0) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'A copy is currently available. This book cannot be reserved.'
            });
        }

        // Prevent a member from reserving a book they are already borrowing.
const [activeLoans] = await connection.execute(
    `SELECT l.Loan_ID
     FROM Loan l
     JOIN Copy c ON c.Copy_ID = l.Copy_ID
     WHERE l.Member_ID = ?
       AND c.Book_ID = ?
       AND l.Loan_Status = 'ACTIVE'
     LIMIT 1`,
    [memberId, bookId]
);

if (activeLoans.length > 0) {
    await connection.rollback();

    return res.status(409).json({
        success: false,
        message: 'This member is already borrowing this book and cannot place another hold.'
    });
}

        // Prevent duplicate active holds for the same member and book.
        const [existingHolds] = await connection.execute(
            `SELECT Hold_ID
             FROM Hold
             WHERE Member_ID = ?
               AND Book_ID = ?
               AND Hold_Status IN ('WAITING', 'READY')
             LIMIT 1`,
            [memberId, bookId]
        );

        if (existingHolds.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: 'This member already has an active hold for this book.'
            });
        }

        // Save the hold in the waiting queue.
        await connection.execute(
            `INSERT INTO Hold
                (Member_ID, Book_ID, Copy_ID, Request_Date, Hold_Status,
                 Allocation_Date, Expiry_Date)
             VALUES (?, ?, NULL, CURRENT_TIMESTAMP, 'WAITING', NULL, NULL)`,
            [memberId, bookId]
        );

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: 'Hold created successfully. The member has been added to the waiting queue.'
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Create hold error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to create the hold.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// ============================================
// MEMBER: PLACE A BOOK HOLD
// ============================================

app.post('/api/member/holds', requireMember, async (req, res) => {

    const memberId = Number(req.session.user.id);
    const bookId = Number(req.body.bookId);

    if (
        !Number.isSafeInteger(memberId) ||
        memberId <= 0 ||
        !Number.isSafeInteger(bookId) ||
        bookId <= 0
    ) {
        return res.status(400).json({
            success: false,
            message: 'Invalid member or book information.'
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();

        await connection.beginTransaction();

        // 1. Verify and lock the member account.
        const [members] = await connection.execute(
            `SELECT Member_ID, Account_Status
             FROM Member
             WHERE Member_ID = ?
             FOR UPDATE`,
            [memberId]
        );

        if (
            members.length === 0 ||
            members[0].Account_Status !== 'ACTIVE'
        ) {
            await connection.rollback();

            return res.status(403).json({
                success: false,
                message: 'Only approved, active members can place holds.'
            });
        }

        // 2. Lock the selected book.
        const [books] = await connection.execute(
            `SELECT Book_ID, Title
             FROM Book
             WHERE Book_ID = ?
             FOR UPDATE`,
            [bookId]
        );

        if (books.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: 'Book not found.'
            });
        }

        // 3. Lock the book's physical copies.
        const [copies] = await connection.execute(
            `SELECT Copy_ID, Copy_Status
             FROM Copy
             WHERE Book_ID = ?
             FOR UPDATE`,
            [bookId]
        );

        if (copies.length === 0) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'This book has no physical copies to reserve.'
            });
        }

        // 4. A hold is allowed only if no unreserved
        // available copy exists.
        const [availableCopies] = await connection.execute(
            `SELECT c.Copy_ID
             FROM Copy c
             WHERE c.Book_ID = ?
               AND c.Copy_Status = 'AVAILABLE'
               AND NOT EXISTS (
                   SELECT 1
                   FROM Hold h
                   WHERE h.Copy_ID = c.Copy_ID
                     AND h.Hold_Status = 'READY'
               )
             LIMIT 1`,
            [bookId]
        );

        if (availableCopies.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: 'A copy is available. You can borrow this book without placing a hold.'
            });
        }

        // 5. Prevent a hold if the member is already
        // borrowing this book.
        const [activeLoans] = await connection.execute(
            `SELECT l.Loan_ID
             FROM Loan l
             INNER JOIN Copy c ON c.Copy_ID = l.Copy_ID
             WHERE l.Member_ID = ?
               AND c.Book_ID = ?
               AND l.Loan_Status = 'ACTIVE'
             LIMIT 1`,
            [memberId, bookId]
        );

        if (activeLoans.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: 'You are already borrowing this book and cannot place another hold.'
            });
        }

        // 6. Prevent duplicate active holds.
        const [existingHolds] = await connection.execute(
            `SELECT Hold_ID
             FROM Hold
             WHERE Member_ID = ?
               AND Book_ID = ?
               AND Hold_Status IN ('WAITING', 'READY')
             LIMIT 1`,
            [memberId, bookId]
        );

        if (existingHolds.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: 'You already have an active reservation for this book.'
            });
        }

        // 7. Add the member to the waiting queue.
        const [holdResult] = await connection.execute(
            `INSERT INTO Hold
                (
                    Member_ID,
                    Book_ID,
                    Copy_ID,
                    Request_Date,
                    Hold_Status,
                    Allocation_Date,
                    Expiry_Date
                )
             VALUES (?, ?, NULL, CURRENT_TIMESTAMP, 'WAITING', NULL, NULL)`,
            [memberId, bookId]
        );

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: 'Reservation placed successfully! You have been added to the waiting queue.',
            holdId: holdResult.insertId
        });

    } catch (error) {

        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Member hold error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to place your reservation. Please try again.'
        });

    } finally {

        if (connection) {
            connection.release();
        }

    }
}); 

  // POST: Confirm collection of a reserved book
app.post(
    '/api/librarian/holds/:id/collect',
    requireLibrarian,
    async (req, res) => {
        const holdId = Number(req.params.id);

        if (!Number.isSafeInteger(holdId) || holdId <= 0) {
            return res.status(400).json({
                success: false,
                message: 'Invalid hold ID.'
            });
        }

        let connection;

        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();

            // Lock the hold record.
            const [holds] = await connection.execute(
                `SELECT Hold_ID, Member_ID, Book_ID, Copy_ID, Hold_Status
                 FROM Hold
                 WHERE Hold_ID = ?
                 FOR UPDATE`,
                [holdId]
            );

            if (holds.length === 0) {
                await connection.rollback();

                return res.status(404).json({
                    success: false,
                    message: 'Hold record not found.'
                });
            }

            const hold = holds[0];

            if (hold.Hold_Status !== 'READY' || !hold.Copy_ID) {
    await connection.rollback();

    return res.status(400).json({
        success: false,
        message: 'This hold is not ready for collection.'
    });
}

// Reject collection if the 48-hour deadline has passed.
const [expiryRows] = await connection.execute(
    `SELECT Expiry_Date <= CURRENT_TIMESTAMP AS Is_Expired
     FROM Hold
     WHERE Hold_ID = ?`,
    [holdId]
);

if (
    expiryRows.length === 0 ||
    Number(expiryRows[0].Is_Expired) === 1
) {
    await connection.rollback();

    return res.status(400).json({
        success: false,
        message: 'The collection deadline has passed. This hold can no longer be collected.'
    });
}

            // Lock the member record.
            const [members] = await connection.execute(
                `SELECT Member_ID, Account_Status
                 FROM Member
                 WHERE Member_ID = ?
                 FOR UPDATE`,
                [hold.Member_ID]
            );

            if (
                members.length === 0 ||
                members[0].Account_Status !== 'ACTIVE'
            ) {
                await connection.rollback();

                return res.status(400).json({
                    success: false,
                    message: 'This member is not approved or active.'
                });
            }

            // Lock the allocated copy.
            const [copies] = await connection.execute(
                `SELECT Copy_ID, Book_ID, Copy_Status
                 FROM Copy
                 WHERE Copy_ID = ?
                 FOR UPDATE`,
                [hold.Copy_ID]
            );

            if (
                copies.length === 0 ||
                copies[0].Book_ID !== hold.Book_ID ||
                copies[0].Copy_Status !== 'AVAILABLE'
            ) {
                await connection.rollback();

                return res.status(400).json({
                    success: false,
                    message: 'The reserved copy is no longer available.'
                });
            }

            // Confirm that this copy is reserved for this hold.
            const [otherReadyHolds] = await connection.execute(
                `SELECT Hold_ID
                 FROM Hold
                 WHERE Copy_ID = ?
                   AND Hold_Status = 'READY'
                   AND Hold_ID <> ?
                 LIMIT 1
                 FOR UPDATE`,
                [hold.Copy_ID, holdId]
            );

            if (otherReadyHolds.length > 0) {
                await connection.rollback();

                return res.status(409).json({
                    success: false,
                    message: 'This copy is associated with another ready hold.'
                });
            }

            // Check the member's active loan limit.
            const [loanCounts] = await connection.execute(
                `SELECT COUNT(*) AS Active_Loans
                 FROM Loan
                 WHERE Member_ID = ?
                   AND Loan_Status = 'ACTIVE'`,
                [hold.Member_ID]
            );

            if (Number(loanCounts[0].Active_Loans) >= 3) {
                await connection.rollback();

                return res.status(400).json({
                    success: false,
                    message: 'This member has reached the maximum limit of 3 active loans.'
                });
            }

            // Calculate existing unpaid fines.
            const [fineRows] = await connection.execute(
                `SELECT COALESCE(SUM(Amount), 0) AS Outstanding_Fines
                 FROM Fine
                 WHERE Fine_Status = 'UNPAID'
                   AND Loan_ID IN (
                       SELECT Loan_ID
                       FROM Loan
                       WHERE Member_ID = ?
                   )`,
                [hold.Member_ID]
            );

            // Calculate overdue charges on current active loans.
            const [overdueRows] = await connection.execute(
                `SELECT COALESCE(
                    SUM(GREATEST(DATEDIFF(CURRENT_DATE, Due_Date), 0) * 10),
                    0
                 ) AS Current_Overdue
                 FROM Loan
                 WHERE Member_ID = ?
                   AND Loan_Status = 'ACTIVE'`,
                [hold.Member_ID]
            );

            const outstandingFines =
                Number(fineRows[0].Outstanding_Fines);

            const currentOverdue =
                Number(overdueRows[0].Current_Overdue);

            const totalOutstanding =
                outstandingFines + currentOverdue;

            if (totalOutstanding > 100) {
                await connection.rollback();

                return res.status(400).json({
                    success: false,
                    message: `Collection blocked. Outstanding charges are ₹${totalOutstanding.toFixed(2)}. Please clear them first.`
                });
            }

            // Create the loan with a 14-day borrowing period.
            const [loanResult] = await connection.execute(
                `INSERT INTO Loan
                    (Member_ID, Copy_ID, Librarian_ID,
                     Issue_Date, Due_Date, Return_Date, Loan_Status)
                 VALUES (?, ?, ?, CURRENT_DATE,
                         DATE_ADD(CURRENT_DATE, INTERVAL 14 DAY),
                         NULL, 'ACTIVE')`,
                [
                    hold.Member_ID,
                    hold.Copy_ID,
                    req.session.user.id
                ]
            );

            // Mark the copy as issued.
            await connection.execute(
                `UPDATE Copy
                 SET Copy_Status = 'ISSUED'
                 WHERE Copy_ID = ?`,
                [hold.Copy_ID]
            );

            // Mark the hold as fulfilled.
            const [updateResult] = await connection.execute(
                `UPDATE Hold
                 SET Hold_Status = 'FULFILLED'
                 WHERE Hold_ID = ?
                   AND Hold_Status = 'READY'
                   AND Copy_ID = ?`,
                [holdId, hold.Copy_ID]
            );

            if (updateResult.affectedRows !== 1) {
                throw new Error(
                    'Hold status could not be updated. Transaction cancelled.'
                );
            }

            await connection.commit();

            return res.json({
                success: true,
                message: 'Collection confirmed. The book has been issued successfully.',
                loanId: loanResult.insertId
            });

        } catch (error) {
            if (connection) {
                await connection.rollback().catch(() => {});
            }

            console.error('Confirm collection error:', error.message);

            return res.status(500).json({
                success: false,
                message: 'Unable to confirm collection. Please try again.'
            });

        } finally {
            if (connection) {
                connection.release();
            }
        }
    }
);

// Automatically expire overdue holds and reallocate their copies
async function processExpiredHolds() {
    let connection;

    try {
        connection = await pool.getConnection();

        // Find READY holds whose collection deadline has passed.
        const [expiredHolds] = await connection.execute(
            `SELECT Hold_ID
             FROM Hold
             WHERE Hold_Status = 'READY'
               AND Expiry_Date <= CURRENT_TIMESTAMP
             ORDER BY Expiry_Date ASC, Hold_ID ASC`
        );

        for (const expiredHold of expiredHolds) {
            await connection.beginTransaction();

            try {
                // Lock the hold and verify that it is still expired.
                const [holds] = await connection.execute(
                    `SELECT Hold_ID, Book_ID, Copy_ID, Hold_Status
                     FROM Hold
                     WHERE Hold_ID = ?
                     FOR UPDATE`,
                    [expiredHold.Hold_ID]
                );

                if (
                    holds.length === 0 ||
                    holds[0].Hold_Status !== 'READY'
                ) {
                    await connection.rollback();
                    continue;
                }

                const hold = holds[0];

                if (!hold.Copy_ID) {
                    await connection.execute(
                        `UPDATE Hold
                         SET Hold_Status = 'EXPIRED'
                         WHERE Hold_ID = ?
                           AND Hold_Status = 'READY'`,
                        [hold.Hold_ID]
                    );

                    await connection.commit();
                    continue;
                }

                // Lock the reserved physical copy.
                const [copies] = await connection.execute(
                    `SELECT Copy_ID, Book_ID, Copy_Status
                     FROM Copy
                     WHERE Copy_ID = ?
                     FOR UPDATE`,
                    [hold.Copy_ID]
                );

                // Expire the hold and release its copy association.
                await connection.execute(
                    `UPDATE Hold
                     SET Hold_Status = 'EXPIRED',
                         Copy_ID = NULL
                     WHERE Hold_ID = ?
                       AND Hold_Status = 'READY'`,
                    [hold.Hold_ID]
                );

                // If the copy is still available, offer it to the
                // oldest waiting hold for the same book.
                if (
                    copies.length > 0 &&
                    copies[0].Book_ID === hold.Book_ID &&
                    copies[0].Copy_Status === 'AVAILABLE'
                ) {
                    const [waitingHolds] = await connection.execute(
                        `SELECT Hold_ID
                         FROM Hold
                         WHERE Book_ID = ?
                           AND Hold_Status = 'WAITING'
                         ORDER BY Request_Date ASC, Hold_ID ASC
                         LIMIT 1
                         FOR UPDATE`,
                        [hold.Book_ID]
                    );

                    if (waitingHolds.length > 0) {
                        const nextHoldId = waitingHolds[0].Hold_ID;

                        await connection.execute(
                            `UPDATE Hold
                             SET Copy_ID = ?,
                                 Hold_Status = 'READY',
                                 Allocation_Date = CURRENT_TIMESTAMP,
                                 Expiry_Date = DATE_ADD(
                                     CURRENT_TIMESTAMP,
                                     INTERVAL 48 HOUR
                                 )
                             WHERE Hold_ID = ?
                               AND Hold_Status = 'WAITING'`,
                            [hold.Copy_ID, nextHoldId]
                        );
                    }
                }

                await connection.commit();

            } catch (error) {
                await connection.rollback();
                console.error(
                    `Failed to process expired hold ${expiredHold.Hold_ID}:`,
                    error.message
                );
            }
        }

    } catch (error) {
        console.error('Expired hold processing error:', error.message);

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// Check for expired holds every minute
cron.schedule('* * * * *', () => {
    processExpiredHolds();
});

// Central error handling middleware
app.use((err, req, res, next) => {
    console.error('Unhandled application error:', err);
    if (res.headersSent) {
        return next(err);
    }
    return res.status(500).json({
        success: false,
        message: 'An unexpected server error occurred.'
    });
});

// Start the server
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const server = app.listen(PORT, HOST, () => {
    console.log(`Server running at http://${HOST}:${PORT}`);
});

server.on('error', (error) => {
    console.error('Server startup error:', error.message);
});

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
 