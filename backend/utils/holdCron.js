const cron = require('node-cron');
const { pool } = require('../config/db');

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

                if (copies.length === 0) {
                    await connection.execute(
                        `UPDATE Hold
                         SET Hold_Status = 'EXPIRED',
                             Copy_ID = NULL
                         WHERE Hold_ID = ?
                           AND Hold_Status = 'READY'`,
                        [hold.Hold_ID]
                    );

                    await connection.commit();
                    continue;
                }

                const copy = copies[0];

                // Expire the hold and disconnect the physical copy.
                await connection.execute(
                    `UPDATE Hold
                     SET Hold_Status = 'EXPIRED',
                         Copy_ID = NULL
                     WHERE Hold_ID = ?
                       AND Hold_Status = 'READY'`,
                    [hold.Hold_ID]
                );

                // Find the next waiting reservation for the same book title.
                const [nextHolds] = await connection.execute(
                    `SELECT Hold_ID
                     FROM Hold
                     WHERE Book_ID = ?
                       AND Hold_Status = 'WAITING'
                     ORDER BY Request_Date ASC, Hold_ID ASC
                     LIMIT 1
                     FOR UPDATE`,
                    [copy.Book_ID]
                );

                if (nextHolds.length > 0) {
                    const nextHold = nextHolds[0];

                    // Allocate the copy to the next waiting member.
                    await connection.execute(
                        `UPDATE Hold
                         SET Copy_ID = ?,
                             Hold_Status = 'READY',
                             Allocation_Date = CURRENT_TIMESTAMP,
                             Expiry_Date = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 48 HOUR)
                         WHERE Hold_ID = ?
                           AND Hold_Status = 'WAITING'`,
                        [copy.Copy_ID, nextHold.Hold_ID]
                    );
                } else {
                    // Make the physical copy available again.
                    await connection.execute(
                        `UPDATE Copy
                         SET Copy_Status = 'AVAILABLE'
                         WHERE Copy_ID = ?`,
                        [copy.Copy_ID]
                    );
                }

                await connection.commit();

            } catch (innerError) {
                if (connection) {
                    await connection.rollback().catch(() => {});
                }

                console.error(
                    `Hold expiration failed for Hold_ID ${expiredHold.Hold_ID}:`,
                    innerError.message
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

function initHoldCron() {
    return cron.schedule('* * * * *', () => {
        processExpiredHolds();
    });
}

module.exports = {
    processExpiredHolds,
    initHoldCron
};
