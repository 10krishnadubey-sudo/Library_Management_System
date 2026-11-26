const { pool } = require('../config/db');

// POST /api/loans/issue (librarian only)
async function issueLoan(req, res) {
    const memberId = Number(req.body.memberId);
    const copyId = Number(req.body.copyId);

    if (
        !Number.isSafeInteger(memberId) || memberId <= 0 ||
        !Number.isSafeInteger(copyId) || copyId <= 0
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
                message: 'Books can only be issued to active members.'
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
                message: 'This book copy is not available for borrowing.'
            });
        }

        // Reject if this copy is reserved for a ready hold.
        const [readyHolds] = await connection.execute(
            `SELECT Hold_ID
             FROM Hold
             WHERE Copy_ID = ?
               AND Hold_Status = 'READY'
             LIMIT 1
             FOR UPDATE`,
            [copyId]
        );

        if (readyHolds.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: 'This copy is reserved for a member waiting to collect it.'
            });
        }

        // Verify that the member has not reached the active loan limit (max 3).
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
                message: 'This member has already borrowed the maximum limit of 3 books.'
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

        // Create the loan with a 14-day borrowing period.
        const [loanResult] = await connection.execute(
            `INSERT INTO Loan
                (Member_ID, Copy_ID, Librarian_ID,
                 Issue_Date, Due_Date, Return_Date, Loan_Status)
             VALUES (?, ?, ?, CURRENT_DATE,
                     DATE_ADD(CURRENT_DATE, INTERVAL 14 DAY),
                     NULL, 'ACTIVE')`,
            [memberId, copyId, req.session.user.id]
        );

        // Mark the copy as issued.
        await connection.execute(
            `UPDATE Copy
             SET Copy_Status = 'ISSUED'
             WHERE Copy_ID = ?`,
            [copyId]
        );

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: 'Book issued successfully.',
            loanId: loanResult.insertId
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Issue loan error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to issue the book. Please try again.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// POST /api/loans/:id/return (librarian only)
async function returnLoan(req, res) {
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
                message: 'This loan is already completed.'
            });
        }

        // Lock the physical copy.
        const [copies] = await connection.execute(
            `SELECT Copy_ID, Book_ID, Copy_Status
             FROM Copy
             WHERE Copy_ID = ?
             FOR UPDATE`,
            [loan.Copy_ID]
        );

        if (copies.length === 0) {
            await connection.rollback();

            return res.status(500).json({
                success: false,
                message: 'Associated book copy could not be found.'
            });
        }

        const copy = copies[0];

        if (copy.Copy_Status !== 'ISSUED') {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'This copy is not marked as issued.'
            });
        }

        // Calculate overdue days and fine amount.
        const [overdueRows] = await connection.execute(
            `SELECT GREATEST(DATEDIFF(CURRENT_DATE, Due_Date), 0)
                    AS Overdue_Days
             FROM Loan
             WHERE Loan_ID = ?`,
            [loanId]
        );

        const overdueDays = Number(overdueRows[0].Overdue_Days);
        const overdueFine = overdueDays * 10;

        // Mark the loan as returned.
        await connection.execute(
            `UPDATE Loan
             SET Return_Date = CURRENT_DATE,
                 Loan_Status = 'RETURNED'
             WHERE Loan_ID = ?
               AND Loan_Status = 'ACTIVE'`,
            [loanId]
        );

        // Make the physical copy available again.
        await connection.execute(
            `UPDATE Copy
             SET Copy_Status = 'AVAILABLE'
             WHERE Copy_ID = ?`,
            [loan.Copy_ID]
        );

        // Record overdue charge if applicable.
        if (overdueFine > 0) {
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
                [loanId, overdueFine]
            );
        }

        // Check for waiting reservations for this title.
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

        let allocated = false;

        if (waitingHolds.length > 0) {
            const holdId = waitingHolds[0].Hold_ID;

            // Reserve the copy for the oldest waiting hold.
            await connection.execute(
                `UPDATE Hold
                 SET Copy_ID = ?,
                     Hold_Status = 'READY',
                     Allocation_Date = CURRENT_TIMESTAMP,
                     Expiry_Date = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 48 HOUR)
                 WHERE Hold_ID = ?
                   AND Hold_Status = 'WAITING'`,
                [copy.Copy_ID, holdId]
            );

            // Change copy status from AVAILABLE to RESERVED.
            await connection.execute(
                `UPDATE Copy
                 SET Copy_Status = 'RESERVED'
                 WHERE Copy_ID = ?`,
                [copy.Copy_ID]
            );

            allocated = true;
        }

        await connection.commit();

        let message = 'Book returned successfully.';

        if (overdueFine > 0) {
            message += ` An overdue fine of ₹${overdueFine.toFixed(2)} (${overdueDays} days) has been recorded.`;
        }

        if (allocated) {
            message += ' The copy has been reserved for the next member waiting in the queue.';
        }

        return res.json({
            success: true,
            message,
            overdueDays,
            overdueFine,
            allocated
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Return loan error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to return the book. Please try again.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

// POST /api/loans/:id/lost (librarian only)
async function markLost(req, res) {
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
                message: 'Only active loans can be marked as lost.'
            });
        }

        // Lock the physical copy.
        const [copies] = await connection.execute(
            `SELECT Copy_ID, Copy_Status, Replacement_Cost
             FROM Copy
             WHERE Copy_ID = ?
             FOR UPDATE`,
            [loan.Copy_ID]
        );

        if (copies.length === 0) {
            await connection.rollback();

            return res.status(500).json({
                success: false,
                message: 'Associated book copy could not be found.'
            });
        }

        const copy = copies[0];
        const replacementCost = Number(copy.Replacement_Cost);

        if (!Number.isFinite(replacementCost) || replacementCost <= 0) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'The copy has no valid replacement cost. Update its replacement cost before marking it as lost.'
            });
        }

        // Calculate overdue days and fine up to today.
        const [overdueRows] = await connection.execute(
            `SELECT GREATEST(DATEDIFF(CURRENT_DATE, Due_Date), 0)
                    AS Overdue_Days
             FROM Loan
             WHERE Loan_ID = ?`,
            [loanId]
        );

        const overdueDays = Number(overdueRows[0].Overdue_Days);
        const overdueFine = overdueDays * 10;

        // Record overdue charge if any.
        if (overdueFine > 0) {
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
                [loanId, overdueFine]
            );
        }

        // Record replacement charge for the lost book.
        await connection.execute(
            `INSERT INTO Fine
                (Loan_ID, Charge_Type, Amount, Charge_Date, Fine_Status)
             VALUES (?, 'REPLACEMENT', ?, CURRENT_DATE, 'UNPAID')
             ON DUPLICATE KEY UPDATE
                Fine_ID = Fine_ID`,
            [loanId, replacementCost]
        );

        // Mark loan as lost.
        await connection.execute(
            `UPDATE Loan
             SET Loan_Status = 'LOST'
             WHERE Loan_ID = ?`,
            [loanId]
        );

        // Mark copy as lost.
        await connection.execute(
            `UPDATE Copy
             SET Copy_Status = 'LOST'
             WHERE Copy_ID = ?`,
            [loan.Copy_ID]
        );

        await connection.commit();

        let message = `Book marked as lost. Replacement charge of ₹${replacementCost.toFixed(2)} has been recorded.`;

        if (overdueFine > 0) {
            message += ` Overdue fine of ₹${overdueFine.toFixed(2)} (${overdueDays} days) was also finalized.`;
        }

        return res.json({
            success: true,
            message,
            overdueFine,
            replacementCost
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Mark lost error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'Unable to mark the book as lost. Please try again.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

module.exports = {
    issueLoan,
    returnLoan,
    markLost
};
