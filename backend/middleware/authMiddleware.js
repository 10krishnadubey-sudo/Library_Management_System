function requireLogin(req, res, next) {
    if (!req.session || !req.session.user) {
        return res.status(401).json({
            success: false,
            message: 'Please log in first.'
        });
    }
    next();
}

function requireLibrarian(req, res, next) {
    if (!req.session || !req.session.user) {
        return res.status(401).json({
            success: false,
            message: 'Please log in first.'
        });
    }

    if (req.session.user.role !== 'librarian') {
        return res.status(403).json({
            success: false,
            message: 'Only librarians can perform this action.'
        });
    }

    next();
}

function requireMember(req, res, next) {
    if (!req.session || !req.session.user) {
        return res.status(401).json({
            success: false,
            message: 'Please log in first.'
        });
    }

    if (req.session.user.role !== 'member') {
        return res.status(403).json({
            success: false,
            message: 'Members only.'
        });
    }

    next();
}

module.exports = {
    requireLogin,
    requireLibrarian,
    requireMember
};
