const { pool } = require('../config/db');

// POST /api/librarian/holds/:id/collect (librarian only)
async function confirmCollection(req, res) {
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

        if (members.length === 0 || members[0].Account_Status !== 'ACTIVE') {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'Only active members can collect reserved books.'
            });
        }

        // Lock the reserved physical copy.
        const [copies] = await connection.execute(
            `SELECT Copy_ID, Book_ID, Copy_Status
             FROM Copy
             WHERE Copy_ID = ?
             FOR UPDATE`,
            [hold.Copy_ID]
        );

        if (copies.length === 0) {
            await connection.rollback();

            return res.status(500).json({
                success: false,
                message: 'Reserved book copy could not be found.'
            });
        }

        const copy = copies[0];

        if (copy.Copy_Status !== 'AVAILABLE' && copy.Copy_Status !== 'RESERVED') {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'The reserved copy is not ready for pickup.'
            });
        }

        // Check for other ready holds pointing to the same copy.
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

        const outstandingFines = Number(fineRows[0].Outstanding_Fines);
        const currentOverdue = Number(overdueRows[0].Current_Overdue);
        const totalOutstanding = outstandingFines + currentOverdue;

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

module.exports = {
    confirmCollection
};
