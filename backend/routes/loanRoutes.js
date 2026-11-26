const express = require('express');
const router = express.Router();
const loanController = require('../controllers/loanController');
const { requireLibrarian } = require('../middleware/authMiddleware');

router.post('/issue', requireLibrarian, loanController.issueLoan);
router.post('/:id/return', requireLibrarian, loanController.returnLoan);
router.post('/:id/lost', requireLibrarian, loanController.markLost);

module.exports = router;
