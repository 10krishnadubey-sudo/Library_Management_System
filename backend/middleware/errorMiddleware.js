function errorHandler(err, req, res, next) {
    console.error('Unhandled application error:', err);
    if (res.headersSent) {
        return next(err);
    }
    return res.status(500).json({
        success: false,
        message: 'An unexpected server error occurred.'
    });
}

module.exports = {
    errorHandler
};
