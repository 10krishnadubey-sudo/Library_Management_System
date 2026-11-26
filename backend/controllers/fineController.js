const { pool } = require('../config/db');

// GET /api/librarian/fines (librarian only)
async function getAllFines(req, res) {
    try {
        const [fines] = await pool.query(`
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
        console.error('Librarian fines error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load fines.'
        });
    }
}

// GET /api/librarian/unpaid-fines (librarian only)
async function getUnpaidFines(req, res) {
    try {
        const [fines] = await pool.query(`
            SELECT
                f.Fine_ID,
                f.Loan_ID,
                f.Charge_Type,
                f.Amount,
                f.Charge_Date,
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
        console.error('Unpaid fines error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Unable to load unpaid fines.'
        });
    }
}

module.exports = {
    getAllFines,
    getUnpaidFines
};
