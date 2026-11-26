const { pool } = require('../config/db');

// GET /api/librarian/payments (librarian only)
async function getAllPayments(req, res) {
    try {
        const [payments] = await pool.query(`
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
        console.error('Librarian payments error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load payments.'
        });
    }
}

// POST /api/librarian/fines/:id/pay (librarian only)
async function recordPayment(req, res) {
    const fineId = Number(req.params.id);
    const method = String(req.body.paymentMethod || '').trim().toUpperCase();

    if (!Number.isSafeInteger(fineId) || fineId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid fine ID.'
        });
    }

    if (method !== 'CASH' && method !== 'UPI') {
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

            return res.status(400).json({
                success: false,
                message: 'This fine has already been paid.'
            });
        }

        // Prevent duplicate payment entry.
        const [existingPayments] = await connection.execute(
            `SELECT Payment_ID
             FROM Payment
             WHERE Fine_ID = ?
             LIMIT 1
             FOR UPDATE`,
            [fineId]
        );

        if (existingPayments.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: 'A payment has already been recorded for this fine.'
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
            message: `Payment of ₹${amount.toFixed(2)} received successfully via ${method}.`,
            amountPaid: amount
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Fine payment error:', error.message);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'A payment has already been recorded for this fine.'
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to process payment. Please try again.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

module.exports = {
    getAllPayments,
    recordPayment
};
