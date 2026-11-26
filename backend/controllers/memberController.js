const { pool } = require('../config/db');

// GET /api/member/dashboard (member only)
async function getDashboard(req, res) {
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
                message: 'Your account is pending approval or has been suspended.'
            });
        }

        const [activeLoans] = await pool.execute(
            `SELECT COUNT(*) AS total
             FROM Loan
             WHERE Member_ID = ?
               AND Loan_Status = 'ACTIVE'`,
            [memberId]
        );

        const [overdueLoans] = await pool.execute(
            `SELECT COUNT(*) AS total
             FROM Loan
             WHERE Member_ID = ?
               AND Loan_Status = 'ACTIVE'
               AND Due_Date < CURRENT_DATE`,
            [memberId]
        );

        const [activeHolds] = await pool.execute(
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
                b.Author
             FROM Loan l
             INNER JOIN Copy c ON c.Copy_ID = l.Copy_ID
             INNER JOIN Book b ON b.Book_ID = c.Book_ID
             WHERE l.Member_ID = ?
             ORDER BY l.Issue_Date DESC, l.Loan_ID DESC
             LIMIT 5`,
            [memberId]
        );

        const [recentHolds] = await pool.execute(
            `SELECT
                h.Hold_ID,
                h.Request_Date,
                h.Hold_Status,
                h.Expiry_Date,
                b.Title,
                b.Author
             FROM Hold h
             INNER JOIN Book b ON b.Book_ID = h.Book_ID
             WHERE h.Member_ID = ?
             ORDER BY h.Request_Date DESC, h.Hold_ID DESC
             LIMIT 5`,
            [memberId]
        );

        res.json({
            success: true,
            member: {
                id: member.Member_ID,
                name: member.Member_Name,
                email: member.Email,
                status: member.Account_Status
            },
            stats: {
                activeLoans: Number(activeLoans[0].total),
                overdueLoans: Number(overdueLoans[0].total),
                activeHolds: Number(activeHolds[0].total),
                unpaidFines: Number(fines[0].total),
                currentOverdue: Number(overdue[0].total),
                totalPayable: Number(fines[0].total) + Number(overdue[0].total)
            },
            recentLoans,
            recentHolds
        });

    } catch (error) {
        console.error('Member dashboard error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load member dashboard.'
        });
    }
}

// GET /api/member/holds (member only)
async function getHolds(req, res) {
    try {
        const memberId = req.session.user.id;

        const [holds] = await pool.execute(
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
                b.Author,
                c.Accession_Number
             FROM Hold h
             JOIN Book b ON b.Book_ID = h.Book_ID
             LEFT JOIN Copy c ON c.Copy_ID = h.Copy_ID
             WHERE h.Member_ID = ?
             ORDER BY h.Request_Date DESC, h.Hold_ID DESC`,
            [memberId]
        );

        res.json({
            success: true,
            holds
        });

    } catch (error) {
        console.error('Member holds error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load your holds.'
        });
    }
}

// GET /api/member/fines (member only)
async function getFines(req, res) {
    try {
        const memberId = req.session.user.id;

        const [fines] = await pool.execute(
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
            fines
        });

    } catch (error) {
        console.error('Member fines error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load your fines.'
        });
    }
}

// GET /api/member/payments (member only)
async function getPayments(req, res) {
    try {
        const memberId = req.session.user.id;

        const [payments] = await pool.execute(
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
            payments
        });

    } catch (error) {
        console.error('Member payments error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load your payments.'
        });
    }
}

// GET /api/member/loans (member only)
async function getLoans(req, res) {
    try {
        const memberId = req.session.user.id;

        const [loans] = await pool.execute(
            `SELECT
                l.Loan_ID,
                l.Issue_Date,
                l.Due_Date,
                l.Return_Date,
                l.Loan_Status,
                b.Title,
                b.Author,
                c.Accession_Number
             FROM Loan l
             JOIN Copy c ON l.Copy_ID = c.Copy_ID
             JOIN Book b ON c.Book_ID = b.Book_ID
             WHERE l.Member_ID = ?
             ORDER BY l.Issue_Date DESC, l.Loan_ID DESC`,
            [memberId]
        );

        res.json({
            success: true,
            loans
        });

    } catch (error) {
        console.error('Member loans error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load your loans.'
        });
    }
}

// POST /api/member/holds (member only)
async function createHold(req, res) {
    const bookId = Number(req.body.bookId);
    const memberId = req.session.user.id;

    if (!Number.isSafeInteger(bookId) || bookId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Please select a valid book.'
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // 1. Verify that the logged-in member exists and has ACTIVE status.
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
                message: 'Only active members can place reservations.'
            });
        }

        // 2. Verify that the requested book exists in the catalogue.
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
                message: 'The selected book does not exist.'
            });
        }

        // 3. Count total physical copies and available copies.
        const [copyCounts] = await connection.execute(
            `SELECT
                COUNT(Copy_ID) AS Total_Copies,
                COALESCE(
                    SUM(CASE WHEN Copy_Status = 'AVAILABLE' THEN 1 ELSE 0 END),
                    0
                ) AS Available_Copies
             FROM Copy
             WHERE Book_ID = ?`,
            [bookId]
        );

        const totalCopies = Number(copyCounts[0].Total_Copies);
        const availableCopies = Number(copyCounts[0].Available_Copies);

        if (totalCopies === 0) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'This book has no physical copies in the library inventory.'
            });
        }

        if (availableCopies > 0) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'This book currently has available copies. Please borrow one directly instead of placing a reservation.'
            });
        }

        // 4. Prevent duplicate active holds by the same member for the same book.
        const [existingHolds] = await connection.execute(
            `SELECT Hold_ID
             FROM Hold
             WHERE Member_ID = ?
               AND Book_ID = ?
               AND Hold_Status IN ('WAITING', 'READY')
             LIMIT 1
             FOR UPDATE`,
            [memberId, bookId]
        );

        if (existingHolds.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: 'You already have an active reservation for this book.'
            });
        }

        // 5. Prevent members from placing a hold on a book copy they currently have borrowed.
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

            return res.status(400).json({
                success: false,
                message: 'You already have an active loan for a copy of this book.'
            });
        }

        // 6. Check outstanding unpaid fines and current overdue charges.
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
                message: `Reservation blocked. Outstanding charges are ₹${totalOutstanding.toFixed(2)}. Please clear them before placing holds.`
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
            message: 'Unable to place reservation. Please try again.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

module.exports = {
    getDashboard,
    getHolds,
    getFines,
    getPayments,
    getLoans,
    createHold
};
