const bcrypt = require('bcrypt');
const { pool } = require('../config/db');

// POST /api/auth/register
async function register(req, res) {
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
}

// POST /api/auth/login
async function login(req, res) {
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
}

// POST /api/auth/logout
function logout(req, res) {
    if (!req.session) {
        return res.json({
            success: true,
            message: 'Logged out successfully.'
        });
    }

    req.session.destroy((error) => {
        if (error) {
            console.error('Logout error:', error.message);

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
}

module.exports = {
    register,
    login,
    logout
};
