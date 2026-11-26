const express = require('express');
const router = express.Router();
const bookController = require('../controllers/bookController');
const { requireLibrarian } = require('../middleware/authMiddleware');

router.get('/', bookController.getAllBooks);
router.post('/', requireLibrarian, bookController.addBook);

module.exports = router;
