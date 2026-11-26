const { pool } = require('../config/db');

// GET /api/copies
async function getCopies(req, res) {
    try {
        const bookId = Number(req.query.bookId);

        let query = `
            SELECT
                c.Copy_ID,
                c.Book_ID,
                c.Accession_Number,
                c.Copy_Status,
                c.Replacement_Cost,
                b.Title
            FROM Copy c
            JOIN Book b ON b.Book_ID = c.Book_ID
        `;
        const params = [];

        if (Number.isSafeInteger(bookId) && bookId > 0) {
            query += ' WHERE c.Book_ID = ?';
            params.push(bookId);
        }

        query += ' ORDER BY c.Accession_Number ASC';

        const [copies] = await pool.execute(query, params);
        return res.json(copies);

    } catch (error) {
        console.error('Get copies error:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Unable to load copies.'
        });
    }
}

// POST /api/copies (librarian only)
async function addCopy(req, res) {
    const id = Number(req.body.bookId);
    const accession = String(req.body.accessionNumber || '').trim();
    const cost = Number(req.body.replacementCost);

    if (!Number.isSafeInteger(id) || id <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Please select a valid book.'
        });
    }

    if (!accession || accession.length > 50) {
        return res.status(400).json({
            success: false,
            message: 'Accession number must be between 1 and 50 characters.'
        });
    }

    if (!Number.isFinite(cost) || cost < 0) {
        return res.status(400).json({
            success: false,
            message: 'Replacement cost must be a positive number.'
        });
    }

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Lock the parent book record.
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

        // Insert the physical copy.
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

        let allocated = false;

        if (waitingHolds.length > 0) {
            const holdId = waitingHolds[0].Hold_ID;

            // Allocate the new copy to the waiting reservation.
            const [updateResult] = await connection.execute(
                `UPDATE Hold
                 SET Copy_ID = ?,
                     Hold_Status = 'READY',
                     Allocation_Date = CURRENT_TIMESTAMP,
                     Expiry_Date = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 48 HOUR)
                 WHERE Hold_ID = ?
                   AND Hold_Status = 'WAITING'`,
                [newCopyId, holdId]
            );

            if (updateResult.affectedRows !== 1) {
                throw new Error(
                    'The waiting hold could not be allocated.'
                );
            }

            allocated = true;
        }

        await connection.commit();

        const message = allocated
            ? 'Copy added successfully and assigned to the oldest waiting reservation.'
            : 'Copy added successfully.';

        return res.status(201).json({
            success: true,
            message,
            copyId: newCopyId,
            allocated
        });

    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        console.error('Add copy error:', error.message);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'A copy with this accession number already exists.'
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to add the copy. Please try again.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

module.exports = {
    getCopies,
    addCopy
};
