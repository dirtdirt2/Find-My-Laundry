export function requireAuth(req, res, next) {
    if (!req.session?.userId) {
        return res.status(401).json({
            message: 'You must be logged in to access this resource.',
        });
    }

    req.user = {
        id: req.session.userId,
    };

    next();
}