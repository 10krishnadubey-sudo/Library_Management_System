const { pool } = require('../config/db');

// GET /api/librarian/pending-members
async function getPendingMembers(req, res) {
    try {
        const [members] = await pool.execute(
            `SELECT Member_ID, Member_Name, Email, Phone, Registration_Date
             FROM Member
             WHERE Account_Status = 'PENDING'
             ORDER BY Registration_Date ASC`
        );

        return res.json({
            success: true,
            members
        });

    } catch (error) {
        console.error('Pending members error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to load pending member applications.'
        });
    }
}

// PATCH /api/librarian/members/:id/approve
async function approveMember(req, res) {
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
                message: 'Pending member not found or already approved.'
            });
        }

        return res.json({
            success: true,
            message: 'Member account approved successfully.'
        });

    } catch (error) {
        console.error('Approve member error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to approve member account.'
        });
    }
}

// GET /api/librarian/active-members
async function getActiveMembers(req, res) {
    try {
        const [members] = await pool.query(`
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
        console.error('Active members error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load active members.'
        });
    }
}

// GET /api/librarian/available-copies
async function getAvailableCopies(req, res) {
    try {
        const [copies] = await pool.query(`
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
        console.error('Available copies error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load available book copies.'
        });
    }
}

// GET /api/librarian/active-loans
async function getActiveLoans(req, res) {
    try {
        const [loans] = await pool.query(`
            SELECT
                l.Loan_ID,
                m.Member_Name,
                b.Title,
                c.Accession_Number,
                l.Issue_Date,
                l.Due_Date,
                GREATEST(DATEDIFF(CURRENT_DATE, l.Due_Date), 0) AS Overdue_Days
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
        console.error('Active loans error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load active loans.'
        });
    }
}

// GET /api/librarian/hold-members
async function getHoldMembers(req, res) {
    try {
        const [members] = await pool.query(`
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
        console.error('Hold members error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load active members.'
        });
    }
}

// GET /api/librarian/hold-books
async function getHoldBooks(req, res) {
    try {
        const [books] = await pool.query(`
            SELECT
                b.Book_ID,
                b.Title,
                b.Author,
                COUNT(c.Copy_ID) AS Total_Copies,
                COALESCE(
                    SUM(CASE WHEN c.Copy_Status = 'AVAILABLE' THEN 1 ELSE 0 END),
                    0
                ) AS Available_Copies
            FROM Book b
            JOIN Copy c ON c.Book_ID = b.Book_ID
            GROUP BY b.Book_ID, b.Title, b.Author
            HAVING Available_Copies = 0
            ORDER BY b.Title ASC
        `);

        res.json({
            success: true,
            books
        });

    } catch (error) {
        console.error('Hold books error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load reservable books.'
        });
    }
}

// GET /api/librarian/holds
async function getAllHolds(req, res) {
    try {
        const [holds] = await pool.query(`
            SELECT
                h.Hold_ID,
                h.Hold_Status,
                h.Request_Date,
                h.Allocation_Date,
                h.Expiry_Date,
                m.Member_ID,
                m.Member_Name,
                m.Email,
                b.Book_ID,
                b.Title,
                b.Author,
                c.Copy_ID,
                c.Accession_Number
            FROM Hold h
            JOIN Member m ON m.Member_ID = h.Member_ID
            JOIN Book b ON b.Book_ID = h.Book_ID
            LEFT JOIN Copy c ON c.Copy_ID = h.Copy_ID
            ORDER BY
                CASE
                    WHEN h.Hold_Status = 'READY' THEN 0
                    WHEN h.Hold_Status = 'WAITING' THEN 1
                    ELSE 2
                END,
                h.Request_Date ASC
        `);

        res.json({
            success: true,
            holds
        });

    } catch (error) {
        console.error('Librarian holds error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load holds.'
        });
    }
}

// POST /api/librarian/holds
async function createHold(req, res) {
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

        // 1. Verify that the member exists and is active.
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
                message: 'Reservations can only be created for active members.'
            });
        }

        // 2. Verify that the requested book exists.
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
                message: 'This book has no copies in the library inventory.'
            });
        }

        if (availableCopies > 0) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'This book has available copies. Issue a copy directly instead of placing a hold.'
            });
        }

        // 4. Prevent duplicate active holds for the same member and book.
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
                message: 'This member already has an active reservation for this book.'
            });
        }

        // 5. Prevent members from reserving a book they currently have borrowed.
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
                message: 'This member currently has an active loan for this book.'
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

        // 7. Insert the new waiting reservation.
        const [holdResult] = await connection.execute(
            `INSERT INTO Hold
                (Member_ID, Book_ID, Copy_ID, Request_Date, Hold_Status,
                 Allocation_Date, Expiry_Date)
             VALUES (?, ?, NULL, CURRENT_TIMESTAMP, 'WAITING', NULL, NULL)`,
            [memberId, bookId]
        );

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: 'Reservation placed successfully and member added to waiting queue.',
            holdId: holdResult.insertId
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Librarian create hold error:', error.message);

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
    getPendingMembers,
    approveMember,
    getActiveMembers,
    getAvailableCopies,
    getActiveLoans,
    getHoldMembers,
    getHoldBooks,
    getAllHolds,
    createHold
};
