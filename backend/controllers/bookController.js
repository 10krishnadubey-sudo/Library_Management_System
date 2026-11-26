const { pool } = require('../config/db');

// GET /api/books
async function getAllBooks(req, res) {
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
}

// GET /api/categories
async function getAllCategories(req, res) {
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
}

// POST /api/books (librarian only)
async function addBook(req, res) {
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
}

module.exports = {
    getAllBooks,
    getAllCategories,
    addBook
};
