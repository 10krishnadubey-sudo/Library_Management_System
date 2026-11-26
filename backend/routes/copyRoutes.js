const express = require('express');
const router = express.Router();
const copyController = require('../controllers/copyController');
const { requireLibrarian } = require('../middleware/authMiddleware');

router.get('/', copyController.getCopies);
router.post('/', requireLibrarian, copyController.addCopy);

module.exports = router;
